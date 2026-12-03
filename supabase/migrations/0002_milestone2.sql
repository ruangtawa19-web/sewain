-- =====================================================================
-- SewaIn — Milestone 2: pemesanan, kalender, pembayaran (Xendit),
-- dana ditahan + komisi 10%, pembatalan & refund, chat.
-- Jalankan SETELAH 0001_milestone1.sql. Aman dijalankan ulang.
-- =====================================================================

create extension if not exists btree_gist with schema extensions;

-- ---------------------------------------------------------------------
-- 1. Tabel
-- ---------------------------------------------------------------------
create table if not exists public.bookings (
  id                uuid primary key default gen_random_uuid(),
  code              text not null unique,               -- kode pesanan (external_id di Xendit)
  item_id           uuid not null references public.items (id) on delete restrict,
  item_title        text not null,
  owner_id          uuid not null references auth.users (id),
  renter_id         uuid not null references auth.users (id),
  start_date        date not null,
  end_date          date not null,
  days              integer not null check (days between 1 and 30),
  pickup_at         timestamptz not null,
  return_due_at     timestamptz not null,
  price_per_day     integer not null,
  rental_amount     integer not null,
  deposit           integer not null,
  platform_fee      integer not null,                   -- 10% dari biaya sewa
  total_amount      integer not null,                   -- sewa + deposit (yang dibayar penyewa)
  status            text not null default 'pending_payment'
                    check (status in ('pending_payment', 'paid', 'completed', 'cancelled', 'expired')),
  funds_status      text not null default 'none'
                    check (funds_status in ('none', 'held', 'released', 'refunded')),
  expires_at        timestamptz not null,               -- batas waktu bayar
  snap_token        text,
  snap_url          text,
  payment_type      text,
  midtrans_txn_id   text,
  paid_at           timestamptz,
  commission_earned integer not null default 0,         -- komisi SewaIn final
  completed_at      timestamptz,
  cancelled_at      timestamptz,
  cancelled_by      uuid references auth.users (id),
  cancel_reason     text,
  created_at        timestamptz not null default now(),
  check (end_date >= start_date)
);
create index if not exists bookings_renter_idx on public.bookings (renter_id, created_at desc);
create index if not exists bookings_owner_idx on public.bookings (owner_id, created_at desc);
create index if not exists bookings_item_idx on public.bookings (item_id, start_date);

-- Tanggal yang sama tidak bisa dipesan dua kali (pesanan aktif saja).
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'bookings_no_overlap') then
    alter table public.bookings add constraint bookings_no_overlap
      exclude using gist (item_id with =, daterange(start_date, end_date, '[]') with &&)
      where (status in ('pending_payment', 'paid'));
  end if;
end $$;

-- Uang yang harus dikembalikan ke penyewa (otomatis lewat payment gateway, atau manual oleh admin).
create table if not exists public.refunds (
  id            uuid primary key default gen_random_uuid(),
  booking_id    uuid not null references public.bookings (id) on delete cascade,
  renter_id     uuid not null references auth.users (id),
  amount        integer not null check (amount > 0),
  kind          text not null check (kind in ('cancel', 'owner_cancel', 'deposit', 'conflict')),
  status        text not null default 'manual' check (status in ('manual', 'done_auto', 'done_manual')),
  midtrans_ref  text,
  note          text,
  created_at    timestamptz not null default now(),
  done_at       timestamptz
);
create index if not exists refunds_status_idx on public.refunds (status, created_at);
create index if not exists refunds_booking_idx on public.refunds (booking_id);

-- Uang yang harus dibayarkan ke pemilik (sewa dikurangi komisi 10%).
create table if not exists public.payouts (
  id          uuid primary key default gen_random_uuid(),
  booking_id  uuid not null references public.bookings (id) on delete cascade,
  owner_id    uuid not null references auth.users (id),
  amount      integer not null check (amount > 0),
  status      text not null default 'to_pay' check (status in ('to_pay', 'paid')),
  note        text,
  created_at  timestamptz not null default now(),
  paid_at     timestamptz
);
create index if not exists payouts_status_idx on public.payouts (status, created_at);
create index if not exists payouts_owner_idx on public.payouts (owner_id);

-- Chat: satu percakapan per barang per penyewa.
create table if not exists public.conversations (
  id               uuid primary key default gen_random_uuid(),
  item_id          uuid not null references public.items (id) on delete cascade,
  item_title       text not null default '',
  owner_id         uuid not null references auth.users (id) on delete cascade,
  renter_id        uuid not null references auth.users (id) on delete cascade,
  created_at       timestamptz not null default now(),
  last_message_at  timestamptz not null default now(),
  unique (item_id, renter_id)
);
create index if not exists conversations_owner_idx on public.conversations (owner_id, last_message_at desc);
create index if not exists conversations_renter_idx on public.conversations (renter_id, last_message_at desc);

create table if not exists public.messages (
  id               bigint generated always as identity primary key,
  conversation_id  uuid not null references public.conversations (id) on delete cascade,
  sender_id        uuid not null references auth.users (id) on delete cascade,
  body             text not null check (char_length(body) between 1 and 2000),
  created_at       timestamptz not null default now()
);
create index if not exists messages_conv_idx on public.messages (conversation_id, id);

-- ---------------------------------------------------------------------
-- 2. Fungsi pemesanan
-- ---------------------------------------------------------------------

-- Pesanan yang tidak dibayar sampai batas waktu jadi "expired" (tanggal dibuka lagi).
create or replace function public.expire_stale_bookings(p_item uuid default null)
returns void language sql security definer set search_path = public as $$
  update public.bookings set status = 'expired'
  where status = 'pending_payment' and expires_at < now()
    and (p_item is null or item_id = p_item);
$$;

-- Tanggal yang sudah dipesan untuk kalender (tanpa data penyewa).
create or replace function public.item_busy_dates(p_item uuid)
returns table (start_date date, end_date date)
language plpgsql security definer set search_path = public as $$
begin
  perform public.expire_stale_bookings(p_item);
  return query
    select b.start_date, b.end_date from public.bookings b
    where b.item_id = p_item and b.status in ('pending_payment', 'paid')
      and b.end_date >= (now() at time zone 'Asia/Jakarta')::date
    order by b.start_date;
end;
$$;

create or replace function public.create_booking(p_item uuid, p_start date, p_days integer, p_pickup time)
returns public.bookings
language plpgsql security definer set search_path = public as $$
declare
  v_uid     uuid := auth.uid();
  v_prof    public.profiles;
  v_item    public.items;
  v_end     date;
  v_pickup  timestamptz;
  v_rental  integer;
  v_row     public.bookings;
begin
  if v_uid is null then raise exception 'not_logged_in'; end if;
  select * into v_prof from public.profiles where id = v_uid;
  if v_prof.ktp_status is distinct from 'approved' then raise exception 'need_ktp'; end if;
  if coalesce(trim(v_prof.phone), '') = '' then raise exception 'need_phone'; end if;

  select * into v_item from public.items where id = p_item;
  if not found or not v_item.is_available then raise exception 'item_unavailable'; end if;
  if v_item.owner_id = v_uid then raise exception 'own_item'; end if;
  if p_days is null or p_days < 1 or p_days > 30 then raise exception 'bad_days'; end if;

  v_end := p_start + (p_days - 1);
  v_pickup := (p_start + p_pickup) at time zone 'Asia/Jakarta';
  if v_pickup < now() + interval '1 hour' then raise exception 'too_soon'; end if;
  if (v_item.available_from is not null and p_start < v_item.available_from)
     or (v_item.available_until is not null and v_end > v_item.available_until) then
    raise exception 'outside_window';
  end if;

  perform public.expire_stale_bookings(p_item);
  v_rental := v_item.price_per_day * p_days;

  begin
    insert into public.bookings (
      code, item_id, item_title, owner_id, renter_id, start_date, end_date, days,
      pickup_at, return_due_at, price_per_day, rental_amount, deposit, platform_fee,
      total_amount, expires_at
    ) values (
      'SW-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
      v_item.id, v_item.title, v_item.owner_id, v_uid, p_start, v_end, p_days,
      v_pickup, v_pickup + make_interval(days => p_days), v_item.price_per_day, v_rental,
      v_item.deposit, round(v_rental * 0.10)::integer, v_rental + v_item.deposit,
      now() + interval '60 minutes'
    ) returning * into v_row;
  exception when exclusion_violation then
    raise exception 'dates_taken';
  end;
  return v_row;
end;
$$;

-- Pembatalan:
--  * penyewa, >= 24 jam sebelum ambil: sewa + deposit kembali 100%
--  * penyewa, < 24 jam sebelum ambil: 50% sewa + deposit penuh kembali;
--    50% sisanya untuk pemilik (dipotong komisi 10%)
--  * pemilik membatalkan: penyewa dapat 100% kembali
--  * setelah waktu ambil: tidak bisa dibatalkan
create or replace function public.cancel_booking(p_id uuid)
returns json
language plpgsql security definer set search_path = public as $$
declare
  v_uid        uuid := auth.uid();
  b            public.bookings;
  v_is_renter  boolean;
  v_ref_rental integer;
  v_retained   integer;
  v_comm       integer;
  v_refund     integer;
  v_refund_id  uuid;
begin
  select * into b from public.bookings where id = p_id for update;
  if not found or v_uid is null or (b.renter_id <> v_uid and b.owner_id <> v_uid) then
    raise exception 'not_found';
  end if;
  v_is_renter := b.renter_id = v_uid;

  if b.status = 'pending_payment' then
    update public.bookings set status = 'cancelled', cancelled_at = now(), cancelled_by = v_uid where id = p_id;
    return json_build_object('refund_id', null, 'amount', 0);
  end if;
  if b.status <> 'paid' then raise exception 'cannot_cancel'; end if;
  if now() >= b.pickup_at then raise exception 'after_pickup'; end if;

  if not v_is_renter or now() <= b.pickup_at - interval '24 hours' then
    v_ref_rental := b.rental_amount;
  else
    v_ref_rental := ceil(b.rental_amount / 2.0)::integer;
  end if;
  v_retained := b.rental_amount - v_ref_rental;
  v_comm := round(v_retained * 0.10)::integer;
  v_refund := v_ref_rental + b.deposit;

  update public.bookings
     set status = 'cancelled', cancelled_at = now(), cancelled_by = v_uid,
         cancel_reason = case when v_is_renter then 'renter' else 'owner' end,
         funds_status = case when v_retained > 0 then 'released' else 'refunded' end,
         commission_earned = v_comm
   where id = p_id;

  if v_refund > 0 then
    insert into public.refunds (booking_id, renter_id, amount, kind)
    values (p_id, b.renter_id, v_refund, case when v_is_renter then 'cancel' else 'owner_cancel' end)
    returning id into v_refund_id;
  end if;
  if v_retained - v_comm > 0 then
    insert into public.payouts (booking_id, owner_id, amount) values (p_id, b.owner_id, v_retained - v_comm);
  end if;
  return json_build_object('refund_id', v_refund_id, 'amount', v_refund);
end;
$$;

-- Pemilik mengonfirmasi barang sudah kembali: dana dilepas.
-- Pemilik dapat sewa - 10%, SewaIn dapat komisi 10%, deposit dikembalikan ke penyewa.
create or replace function public.complete_booking(p_id uuid)
returns json
language plpgsql security definer set search_path = public as $$
declare
  v_uid       uuid := auth.uid();
  b           public.bookings;
  v_refund_id uuid;
begin
  select * into b from public.bookings where id = p_id for update;
  if not found or v_uid is null or (b.owner_id <> v_uid and not public.is_admin()) then
    raise exception 'not_found';
  end if;
  if b.status <> 'paid' then raise exception 'cannot_complete'; end if;
  if now() < b.pickup_at then raise exception 'before_pickup'; end if;

  update public.bookings
     set status = 'completed', completed_at = now(), funds_status = 'released',
         commission_earned = b.platform_fee
   where id = p_id;
  if b.rental_amount - b.platform_fee > 0 then
    insert into public.payouts (booking_id, owner_id, amount) values (p_id, b.owner_id, b.rental_amount - b.platform_fee);
  end if;
  if b.deposit > 0 then
    insert into public.refunds (booking_id, renter_id, amount, kind)
    values (p_id, b.renter_id, b.deposit, 'deposit') returning id into v_refund_id;
  end if;
  return json_build_object('refund_id', v_refund_id, 'amount', b.deposit);
end;
$$;

-- Dipanggil HANYA oleh server (webhook pembayaran) dengan secret key.
create or replace function public.apply_payment(
  p_code text, p_status text, p_gross numeric, p_payment_type text, p_txn_id text
) returns text
language plpgsql security definer set search_path = public as $$
declare
  b public.bookings;
begin
  select * into b from public.bookings where code = p_code for update;
  if not found then return 'not_found'; end if;

  if p_status in ('settlement', 'capture') then
    if b.status in ('paid', 'completed') or b.paid_at is not null then return 'already'; end if;
    if p_gross is distinct from b.total_amount::numeric then return 'amount_mismatch'; end if;

    if b.status in ('pending_payment', 'expired') then
      begin
        update public.bookings
           set status = 'paid', funds_status = 'held', paid_at = now(),
               payment_type = p_payment_type, midtrans_txn_id = p_txn_id
         where id = b.id;
        return 'paid';
      exception when exclusion_violation then
        null; -- tanggal sudah diambil orang lain: kembalikan uangnya di bawah
      end;
    end if;

    -- Dibayar setelah dibatalkan / kedaluwarsa dan tanggal sudah terisi: refund penuh.
    update public.bookings
       set status = 'cancelled', cancelled_at = coalesce(cancelled_at, now()),
           cancel_reason = coalesce(cancel_reason, 'paid_after_expiry'),
           funds_status = 'refunded', paid_at = now(),
           payment_type = p_payment_type, midtrans_txn_id = p_txn_id
     where id = b.id;
    insert into public.refunds (booking_id, renter_id, amount, kind)
    values (b.id, b.renter_id, b.total_amount, 'conflict');
    return 'conflict_refund';

  elsif p_status in ('deny', 'cancel', 'expire', 'failure') then
    update public.bookings set status = 'expired' where id = b.id and status = 'pending_payment';
    return 'expired';
  end if;
  return 'ignored';
end;
$$;

-- Server menandai refund berhasil otomatis lewat payment gateway.
create or replace function public.mark_refund_auto(p_id uuid, p_ref text)
returns void language sql security definer set search_path = public as $$
  update public.refunds set status = 'done_auto', midtrans_ref = p_ref, done_at = now()
  where id = p_id and status = 'manual';
$$;

-- Admin: tandai refund manual sudah ditransfer / pembayaran ke pemilik sudah dikirim.
create or replace function public.admin_refund_done(p_id uuid, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not_admin'; end if;
  update public.refunds set status = 'done_manual', note = nullif(trim(p_note), ''), done_at = now()
  where id = p_id and status = 'manual';
end;
$$;

create or replace function public.admin_payout_paid(p_id uuid, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not_admin'; end if;
  update public.payouts set status = 'paid', note = nullif(trim(p_note), ''), paid_at = now()
  where id = p_id and status = 'to_pay';
end;
$$;

-- Nomor HP pemilik & penyewa: HANYA setelah pesanan dibayar.
create or replace function public.booking_contacts(p_id uuid)
returns table (owner_name text, owner_phone text, renter_name text, renter_phone text)
language plpgsql security definer set search_path = public as $$
declare
  b public.bookings;
begin
  select * into b from public.bookings where id = p_id;
  if not found or auth.uid() is null then return; end if;
  if auth.uid() not in (b.renter_id, b.owner_id) and not public.is_admin() then return; end if;
  if b.status not in ('paid', 'completed') then return; end if;
  return query
    select o.full_name, o.phone, r.full_name, r.phone
    from public.profiles o, public.profiles r
    where o.id = b.owner_id and r.id = b.renter_id;
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Fungsi chat
-- ---------------------------------------------------------------------
create or replace function public.start_conversation(p_item uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_uid   uuid := auth.uid();
  v_item  public.items;
  v_id    uuid;
begin
  if v_uid is null then raise exception 'not_logged_in'; end if;
  select * into v_item from public.items where id = p_item;
  if not found then raise exception 'item_unavailable'; end if;
  if v_item.owner_id = v_uid then raise exception 'own_item'; end if;
  insert into public.conversations (item_id, item_title, owner_id, renter_id)
  values (v_item.id, v_item.title, v_item.owner_id, v_uid)
  on conflict (item_id, renter_id) do update set item_title = excluded.item_title
  returning id into v_id;
  return v_id;
end;
$$;

-- Sebelum dibayar, nomor HP / link WhatsApp di chat disembunyikan.
create or replace function public.messages_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  c public.conversations;
begin
  select * into c from public.conversations where id = new.conversation_id;
  new.body := trim(new.body);
  new.created_at := now();
  if not exists (
    select 1 from public.bookings b
    where b.item_id = c.item_id and b.renter_id = c.renter_id and b.status in ('paid', 'completed')
  ) then
    new.body := regexp_replace(new.body, '(\+62|62|0)[\s.-]?8([\s.-]?\d){7,12}', '[nomor disembunyikan]', 'g');
    new.body := regexp_replace(new.body, '(https?://)?(wa\.me|api\.whatsapp\.com|chat\.whatsapp\.com)\S*', '[link disembunyikan]', 'gi');
  end if;
  update public.conversations set last_message_at = now() where id = c.id;
  return new;
end;
$$;

drop trigger if exists messages_before_insert on public.messages;
create trigger messages_before_insert
  before insert on public.messages
  for each row execute function public.messages_before_insert();

-- ---------------------------------------------------------------------
-- 4. Row Level Security
-- ---------------------------------------------------------------------
alter table public.bookings      enable row level security;
alter table public.refunds       enable row level security;
alter table public.payouts       enable row level security;
alter table public.conversations enable row level security;
alter table public.messages      enable row level security;

-- Pesanan hanya bisa dibaca penyewa, pemilik, dan admin. Perubahan hanya lewat fungsi di atas.
drop policy if exists "bookings read parties" on public.bookings;
create policy "bookings read parties" on public.bookings for select
  using (renter_id = auth.uid() or owner_id = auth.uid() or public.is_admin());

drop policy if exists "refunds read renter or admin" on public.refunds;
create policy "refunds read renter or admin" on public.refunds for select
  using (renter_id = auth.uid() or public.is_admin()
         or exists (select 1 from public.bookings b where b.id = booking_id and b.owner_id = auth.uid()));

drop policy if exists "payouts read owner or admin" on public.payouts;
create policy "payouts read owner or admin" on public.payouts for select
  using (owner_id = auth.uid() or public.is_admin());

drop policy if exists "conversations read parties" on public.conversations;
create policy "conversations read parties" on public.conversations for select
  using (owner_id = auth.uid() or renter_id = auth.uid() or public.is_admin());

drop policy if exists "messages read parties" on public.messages;
create policy "messages read parties" on public.messages for select
  using (exists (select 1 from public.conversations c where c.id = conversation_id
                 and (c.owner_id = auth.uid() or c.renter_id = auth.uid() or public.is_admin())));

drop policy if exists "messages insert parties" on public.messages;
create policy "messages insert parties" on public.messages for insert
  with check (sender_id = auth.uid() and exists (
    select 1 from public.conversations c where c.id = conversation_id
      and (c.owner_id = auth.uid() or c.renter_id = auth.uid())));

-- ---------------------------------------------------------------------
-- 5. Hak akses API
-- ---------------------------------------------------------------------
grant usage on schema public to anon, authenticated, service_role;

grant select on public.bookings, public.refunds, public.payouts, public.conversations, public.messages to authenticated;
revoke insert, update, delete on public.bookings, public.refunds, public.payouts, public.conversations from anon, authenticated;
grant insert (conversation_id, sender_id, body) on public.messages to authenticated;

-- service_role = server (webhook pembayaran). Melewati RLS, hanya dipakai di server.
grant select, insert, update, delete on public.bookings, public.refunds, public.payouts,
  public.conversations, public.messages to service_role;
grant select on public.items, public.profiles to service_role;

-- Fungsi: secara default Postgres mengizinkan semua orang, jadi kita batasi satu per satu.
revoke execute on function public.expire_stale_bookings(uuid) from public, anon, authenticated;
revoke execute on function public.apply_payment(text, text, numeric, text, text) from public, anon, authenticated;
revoke execute on function public.mark_refund_auto(uuid, text) from public, anon, authenticated;
revoke execute on function public.create_booking(uuid, date, integer, time) from public, anon;
revoke execute on function public.cancel_booking(uuid) from public, anon;
revoke execute on function public.complete_booking(uuid) from public, anon;
revoke execute on function public.admin_refund_done(uuid, text) from public, anon;
revoke execute on function public.admin_payout_paid(uuid, text) from public, anon;
revoke execute on function public.booking_contacts(uuid) from public, anon;
revoke execute on function public.start_conversation(uuid) from public, anon;

grant execute on function public.item_busy_dates(uuid) to anon, authenticated;
grant execute on function public.create_booking(uuid, date, integer, time),
  public.cancel_booking(uuid), public.complete_booking(uuid),
  public.admin_refund_done(uuid, text), public.admin_payout_paid(uuid, text),
  public.booking_contacts(uuid), public.start_conversation(uuid) to authenticated;
grant execute on function public.apply_payment(text, text, numeric, text, text),
  public.mark_refund_auto(uuid, text), public.expire_stale_bookings(uuid) to service_role;
grant execute on function public.is_admin(), public.is_verified() to service_role;

-- ---------------------------------------------------------------------
-- 6. Realtime untuk chat
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages') then
    alter publication supabase_realtime add table public.messages;
  end if;
end $$;

-- Selesai.
