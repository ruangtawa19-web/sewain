-- =====================================================================
-- SewaIn — aturan pengembalian barang (Milestone 2)
--  1. Penyewa menekan "Saya sudah mengembalikan" (waktu dicatat otomatis).
--  2. 48 jam setelah itu, kalau pemilik diam dan tidak ada laporan,
--     pesanan selesai otomatis (deposit kembali, pendapatan pemilik dicatat).
--  3. Penyewa yang tidak pernah menandai kembali: TIDAK ada refund otomatis.
--     Pesanan jadi "terlambat" dan muncul di Admin.
--  4. Pemilik atau penyewa bisa "Laporkan masalah": otomatis berhenti,
--     admin yang memutuskan.
-- Jalankan SETELAH 0003_booking_guards.sql. Aman dijalankan ulang.
-- =====================================================================

alter table public.bookings add column if not exists returned_at   timestamptz;  -- ditandai penyewa
alter table public.bookings add column if not exists problem_at    timestamptz;
alter table public.bookings add column if not exists problem_by    uuid references auth.users (id);
alter table public.bookings add column if not exists problem_note  text;
alter table public.bookings add column if not exists completed_how text;         -- owner | admin | auto

-- Inti penyelesaian pesanan (dipakai konfirmasi pemilik/admin dan otomatis).
create or replace function public.finish_booking(p_id uuid, p_how text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  b           public.bookings;
  v_refund_id uuid;
begin
  select * into b from public.bookings where id = p_id for update;
  if not found or b.status <> 'paid' then raise exception 'cannot_complete'; end if;

  update public.bookings
     set status = 'completed', completed_at = now(), completed_how = p_how,
         funds_status = 'released', commission_earned = b.platform_fee
   where id = p_id;
  if b.rental_amount - b.platform_fee > 0 then
    insert into public.payouts (booking_id, owner_id, amount) values (p_id, b.owner_id, b.rental_amount - b.platform_fee);
  end if;
  if b.deposit > 0 then
    insert into public.refunds (booking_id, renter_id, amount, kind)
    values (p_id, b.renter_id, b.deposit, 'deposit') returning id into v_refund_id;
  end if;
  return v_refund_id;
end;
$$;
revoke execute on function public.finish_booking(uuid, text) from public, anon, authenticated;

-- Pemilik (atau admin) mengonfirmasi barang sudah kembali.
create or replace function public.complete_booking(p_id uuid)
returns json
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  b     public.bookings;
  v_ref uuid;
  v_amt integer;
begin
  select * into b from public.bookings where id = p_id;
  if not found or v_uid is null or (b.owner_id <> v_uid and not public.is_admin()) then
    raise exception 'not_found';
  end if;
  if b.status <> 'paid' then raise exception 'cannot_complete'; end if;
  if now() < b.pickup_at then raise exception 'before_pickup'; end if;
  v_ref := public.finish_booking(p_id, case when b.owner_id = v_uid then 'owner' else 'admin' end);
  select amount into v_amt from public.refunds where id = v_ref;
  return json_build_object('refund_id', v_ref, 'amount', coalesce(v_amt, 0));
end;
$$;

-- Penyewa menandai barang sudah dikembalikan.
create or replace function public.mark_returned(p_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  b     public.bookings;
begin
  select * into b from public.bookings where id = p_id for update;
  if not found or v_uid is null or b.renter_id <> v_uid then raise exception 'not_found'; end if;
  if b.status <> 'paid' then raise exception 'cannot_complete'; end if;
  if now() < b.pickup_at then raise exception 'before_pickup'; end if;
  if b.returned_at is not null then return; end if;
  update public.bookings set returned_at = now() where id = p_id;
end;
$$;

-- Pemilik atau penyewa melaporkan masalah → otomatis berhenti, admin memutuskan.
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
  if b.status <> 'paid' then raise exception 'cannot_report'; end if;
  if v_note = '' then raise exception 'need_note'; end if;
  if b.problem_at is not null then return; end if;
  update public.bookings set problem_at = now(), problem_by = v_uid, problem_note = v_note where id = p_id;
end;
$$;

-- Selesai otomatis 48 jam setelah penyewa menandai kembali (tanpa laporan).
-- Dipanggil server (secret key) saat halaman pesanan / admin dibuka.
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
end;
$$;

revoke execute on function public.complete_booking(uuid), public.mark_returned(uuid),
  public.report_problem(uuid, text), public.auto_complete_bookings() from public, anon;
grant execute on function public.complete_booking(uuid), public.mark_returned(uuid),
  public.report_problem(uuid, text) to authenticated;
grant execute on function public.auto_complete_bookings(), public.finish_booking(uuid, text) to service_role;

-- Selesai.
