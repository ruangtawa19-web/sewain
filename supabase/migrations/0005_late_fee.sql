-- =====================================================================
-- SewaIn — add-on denda telat + jeda per barang
--  * Denda = 1,5 × harga harian × hari telat (dibulatkan ke atas:
--    telat 3 jam = 1 hari). Waktu kembali = saat penyewa menekan
--    "Saya sudah mengembalikan", atau saat pemilik konfirmasi kalau
--    penyewa tidak pernah menekannya.
--  * Denda diambil dari deposit. Sisa deposit langsung dikembalikan.
--  * Bagian denda ditahan 48 jam. Selama itu penyewa/pemilik bisa
--    "Laporkan masalah"; admin bisa mengoreksi jam kembali.
--  * Setelah 48 jam (atau keputusan admin): denda ke pemilik dikurangi
--    komisi 10%.
--  * Denda lebih besar dari deposit → sisanya jadi utang penyewa;
--    penyewa tidak bisa memesan lagi sampai admin menandai lunas.
--  * Pemilik bisa mengatur jeda cek barang per barang (default 2 jam).
-- Jalankan SETELAH 0004_return_flow.sql. Aman dijalankan ulang.
-- =====================================================================

-- ---------- Jeda per barang ----------
alter table public.items add column if not exists gap_hours integer not null default 2;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'items_gap_hours_range') then
    alter table public.items add constraint items_gap_hours_range check (gap_hours between 0 and 72);
  end if;
end $$;

-- ---------- Kolom denda di pesanan ----------
alter table public.bookings add column if not exists gap_hours        integer not null default 2;
alter table public.bookings add column if not exists return_time      timestamptz;  -- waktu kembali yang dipakai
alter table public.bookings add column if not exists late_days        integer not null default 0;
alter table public.bookings add column if not exists late_fee         integer not null default 0;  -- total denda
alter table public.bookings add column if not exists late_fee_kept    integer not null default 0;  -- diambil dari deposit
alter table public.bookings add column if not exists late_fee_debt    integer not null default 0;  -- kekurangan (utang)
alter table public.bookings add column if not exists late_fee_status  text not null default 'none';
alter table public.bookings add column if not exists dispute_until    timestamptz;
alter table public.bookings add column if not exists debt_paid_at     timestamptz;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'bookings_late_fee_status_check') then
    alter table public.bookings add constraint bookings_late_fee_status_check
      check (late_fee_status in ('none', 'held', 'disputed', 'released'));
  end if;
end $$;

-- Jenis transfer ke pemilik & refund baru.
alter table public.payouts add column if not exists kind text not null default 'rental';
alter table public.refunds drop constraint if exists refunds_kind_check;
alter table public.refunds add constraint refunds_kind_check
  check (kind in ('cancel', 'owner_cancel', 'deposit', 'conflict', 'late_fee'));

-- Hitung denda (fungsi murni, dipakai di beberapa tempat).
create or replace function public.calc_late_fee(p_price integer, p_due timestamptz, p_returned timestamptz)
returns table (days integer, fee integer)
language sql immutable as $$
  select d, ceil(p_price * 1.5 * d)::integer
  from (select greatest(0, ceil(extract(epoch from (p_returned - p_due)) / 86400.0))::integer as d) x;
$$;

-- ---------- Penyelesaian pesanan (menggantikan versi 0004) ----------
create or replace function public.finish_booking(p_id uuid, p_how text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  b           public.bookings;
  v_ret       timestamptz;
  v_days      integer;
  v_fee       integer;
  v_kept      integer;
  v_refund_id uuid;
begin
  select * into b from public.bookings where id = p_id for update;
  if not found or b.status <> 'paid' then raise exception 'cannot_complete'; end if;

  v_ret := coalesce(b.returned_at, now());
  select days, fee into v_days, v_fee from public.calc_late_fee(b.price_per_day, b.return_due_at, v_ret);
  v_kept := least(v_fee, b.deposit);

  update public.bookings
     set status = 'completed', completed_at = now(), completed_how = p_how,
         funds_status = 'released', commission_earned = b.platform_fee,
         return_time = v_ret, late_days = v_days, late_fee = v_fee,
         late_fee_kept = v_kept, late_fee_debt = v_fee - v_kept,
         late_fee_status = case when v_fee > 0 then 'held' else 'none' end,
         dispute_until = case when v_fee > 0 then now() + interval '48 hours' end
   where id = p_id;
  if b.rental_amount - b.platform_fee > 0 then
    insert into public.payouts (booking_id, owner_id, amount, kind)
    values (p_id, b.owner_id, b.rental_amount - b.platform_fee, 'rental');
  end if;
  if b.deposit - v_kept > 0 then
    insert into public.refunds (booking_id, renter_id, amount, kind)
    values (p_id, b.renter_id, b.deposit - v_kept, 'deposit') returning id into v_refund_id;
  end if;
  return v_refund_id;
end;
$$;
revoke execute on function public.finish_booking(uuid, text) from public, anon, authenticated;

-- Denda yang ditahan dilepas ke pemilik (dikurangi komisi 10%).
create or replace function public.release_late_fee(p_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  b     public.bookings;
  v_com integer;
begin
  select * into b from public.bookings where id = p_id for update;
  if not found or b.late_fee_status not in ('held', 'disputed') then return; end if;
  v_com := round(b.late_fee_kept * 0.10)::integer;
  update public.bookings
     set late_fee_status = 'released', commission_earned = commission_earned + v_com
   where id = p_id;
  if b.late_fee_kept - v_com > 0 then
    insert into public.payouts (booking_id, owner_id, amount, kind)
    values (p_id, b.owner_id, b.late_fee_kept - v_com, 'late_fee');
  end if;
end;
$$;
revoke execute on function public.release_late_fee(uuid) from public, anon, authenticated;

-- Laporan masalah: juga boleh untuk sengketa denda selama 48 jam setelah selesai.
create or replace function public.report_problem(p_id uuid, p_note text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_uid  uuid := auth.uid();
  b      public.bookings;
  v_note text := left(trim(coalesce(p_note, '')), 500);
begin
  select * into b from public.bookings where id = p_id for update;
  if not found or v_uid is null or v_uid not in (b.owner_id, b.renter_id) then raise exception 'not_found'; end if;
  if v_note = '' then raise exception 'need_note'; end if;
  if b.status = 'paid' then
    if b.problem_at is not null then return; end if;
    update public.bookings set problem_at = now(), problem_by = v_uid, problem_note = v_note where id = p_id;
  elsif b.status = 'completed' and b.late_fee_status = 'held' and now() < b.dispute_until then
    update public.bookings
       set problem_at = now(), problem_by = v_uid, problem_note = v_note, late_fee_status = 'disputed'
     where id = p_id;
  else
    raise exception 'cannot_report';
  end if;
end;
$$;

-- Admin memutuskan sengketa denda. p_return = jam kembali yang benar (null = tetap).
create or replace function public.admin_resolve_late_fee(p_id uuid, p_return timestamptz)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  b           public.bookings;
  v_days      integer;
  v_fee       integer;
  v_kept      integer;
  v_refund_id uuid;
begin
  if not public.is_admin() then raise exception 'not_found'; end if;
  select * into b from public.bookings where id = p_id for update;
  if not found or b.status <> 'completed' or b.late_fee_status not in ('held', 'disputed') then
    raise exception 'cannot_complete';
  end if;
  if p_return is not null then
    if p_return < b.pickup_at then raise exception 'bad_return_time'; end if;
    select days, fee into v_days, v_fee from public.calc_late_fee(b.price_per_day, b.return_due_at, p_return);
    -- Deposit yang sudah dikembalikan tidak bisa ditarik lagi: kenaikan denda jadi utang.
    v_kept := least(v_fee, b.late_fee_kept);
    if b.late_fee_kept - v_kept > 0 then
      insert into public.refunds (booking_id, renter_id, amount, kind)
      values (p_id, b.renter_id, b.late_fee_kept - v_kept, 'late_fee') returning id into v_refund_id;
    end if;
    update public.bookings
       set return_time = p_return, late_days = v_days, late_fee = v_fee,
           late_fee_kept = v_kept, late_fee_debt = v_fee - v_kept
     where id = p_id;
  end if;
  perform public.release_late_fee(p_id);
  return v_refund_id;
end;
$$;

-- Admin menandai utang denda sudah dibayar penyewa (transfer manual) → diteruskan ke pemilik.
create or replace function public.admin_debt_paid(p_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  b     public.bookings;
  v_com integer;
begin
  if not public.is_admin() then raise exception 'not_found'; end if;
  select * into b from public.bookings where id = p_id for update;
  if not found or b.late_fee_debt <= 0 or b.debt_paid_at is not null then return; end if;
  v_com := round(b.late_fee_debt * 0.10)::integer;
  update public.bookings set debt_paid_at = now(), commission_earned = commission_earned + v_com where id = p_id;
  if b.late_fee_debt - v_com > 0 then
    insert into public.payouts (booking_id, owner_id, amount, kind)
    values (p_id, b.owner_id, b.late_fee_debt - v_com, 'late_fee');
  end if;
end;
$$;

-- Otomatis: selesaikan pesanan (48 jam setelah ditandai kembali) dan lepas denda (48 jam setelah selesai).
create or replace function public.auto_complete_bookings()
returns setof uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id  uuid;
  v_ref uuid;
begin
  for v_id in
    select id from public.bookings
     where status = 'paid' and problem_at is null
       and returned_at is not null and returned_at <= now() - interval '48 hours'
     for update skip locked
  loop
    v_ref := public.finish_booking(v_id, 'auto');
    if v_ref is not null then return next v_ref; end if;
  end loop;
  for v_id in
    select id from public.bookings
     where status = 'completed' and late_fee_status = 'held' and dispute_until <= now()
     for update skip locked
  loop
    perform public.release_late_fee(v_id);
  end loop;
end;
$$;

-- ---------- Pemesanan: jeda per barang + blokir kalau ada utang denda ----------
create or replace function public.create_booking(p_item uuid, p_start date, p_days integer, p_pickup time)
returns public.bookings
language plpgsql security definer set search_path = public as $$
declare
  v_uid     uuid := auth.uid();
  v_prof    public.profiles;
  v_item    public.items;
  v_end     date;
  v_pickup  timestamptz;
  v_return  timestamptz;
  v_rental  integer;
  v_row     public.bookings;
begin
  if v_uid is null then raise exception 'not_logged_in'; end if;
  select * into v_prof from public.profiles where id = v_uid;
  if v_prof.ktp_status is distinct from 'approved' then raise exception 'need_ktp'; end if;
  if coalesce(trim(v_prof.phone), '') = '' then raise exception 'need_phone'; end if;
  if exists (select 1 from public.bookings
             where renter_id = v_uid and late_fee_debt > 0 and debt_paid_at is null) then
    raise exception 'late_fee_debt';
  end if;

  select * into v_item from public.items where id = p_item;
  if not found or not v_item.is_available then raise exception 'item_unavailable'; end if;
  if v_item.owner_id = v_uid then raise exception 'own_item'; end if;
  if p_days is null or p_days < 1 or p_days > 30 then raise exception 'bad_days'; end if;

  v_end := p_start + (p_days - 1);
  v_pickup := (p_start + p_pickup) at time zone 'Asia/Jakarta';
  v_return := v_pickup + make_interval(days => p_days);
  if v_pickup < now() + interval '1 hour' then raise exception 'too_soon'; end if;
  if (v_item.available_from is not null and p_start < v_item.available_from)
     or (v_item.available_until is not null and v_end > v_item.available_until) then
    raise exception 'outside_window';
  end if;

  perform public.expire_stale_bookings(null);
  if (select count(*) from public.bookings
      where renter_id = v_uid and status = 'pending_payment' and expires_at >= now()) >= 2 then
    raise exception 'too_many_pending';
  end if;

  v_rental := v_item.price_per_day * p_days;
  begin
    insert into public.bookings (
      code, item_id, item_title, owner_id, renter_id, start_date, end_date, days,
      pickup_at, return_due_at, gap_hours, blocked_until, price_per_day, rental_amount, deposit, platform_fee,
      total_amount, expires_at
    ) values (
      'SW-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
      v_item.id, v_item.title, v_item.owner_id, v_uid, p_start, v_end, p_days,
      v_pickup, v_return, v_item.gap_hours, v_return + make_interval(hours => v_item.gap_hours),
      v_item.price_per_day, v_rental, v_item.deposit, round(v_rental * 0.10)::integer,
      v_rental + v_item.deposit, now() + interval '30 minutes'
    ) returning * into v_row;
  exception when exclusion_violation then
    raise exception 'dates_taken';
  end;
  return v_row;
end;
$$;

revoke execute on function public.calc_late_fee(integer, timestamptz, timestamptz) from public;
grant execute on function public.calc_late_fee(integer, timestamptz, timestamptz) to authenticated, service_role;
revoke execute on function public.create_booking(uuid, date, integer, time), public.report_problem(uuid, text),
  public.admin_resolve_late_fee(uuid, timestamptz), public.admin_debt_paid(uuid),
  public.auto_complete_bookings() from public, anon;
grant execute on function public.create_booking(uuid, date, integer, time), public.report_problem(uuid, text),
  public.admin_resolve_late_fee(uuid, timestamptz), public.admin_debt_paid(uuid) to authenticated;
grant execute on function public.auto_complete_bookings(), public.finish_booking(uuid, text),
  public.release_late_fee(uuid) to service_role;

-- Selesai.
