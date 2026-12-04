-- =====================================================================
-- SewaIn — perbaikan pemesanan sebelum demo Milestone 2
--  1. Maksimal 2 pesanan belum dibayar per akun, batas bayar 30 menit
--  2. Bentrok dicek per JAM (bukan per tanggal) + jeda 2 jam setelah
--     barang kembali, supaya penyewa berikutnya tidak bisa mengambil
--     barang sebelum barang dikembalikan.
-- Jalankan SETELAH 0002_milestone2.sql. Aman dijalankan ulang.
-- =====================================================================

-- Batas akhir jadwal sebuah pesanan = waktu kembali + 2 jam jeda cek barang.
alter table public.bookings add column if not exists blocked_until timestamptz;
update public.bookings set blocked_until = return_due_at + interval '2 hours' where blocked_until is null;
alter table public.bookings alter column blocked_until set not null;

-- Pesanan lama yang sudah lewat batas bayar dibebaskan dulu.
update public.bookings set status = 'expired' where status = 'pending_payment' and expires_at < now();

-- Ganti aturan bentrok: per tanggal → per jam.
alter table public.bookings drop constraint if exists bookings_no_overlap;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'bookings_no_overlap_time') then
    alter table public.bookings add constraint bookings_no_overlap_time
      exclude using gist (item_id with =, tstzrange(pickup_at, blocked_until, '[)') with &&)
      where (status in ('pending_payment', 'paid'));
  end if;
end $$;

-- Kalender: sekarang juga memberi tahu jam barang tersedia lagi.
drop function if exists public.item_busy_dates(uuid);
create or replace function public.item_busy_dates(p_item uuid)
returns table (start_date date, end_date date, pickup_at timestamptz, free_at timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  perform public.expire_stale_bookings(p_item);
  return query
    select b.start_date, b.end_date, b.pickup_at, b.blocked_until from public.bookings b
    where b.item_id = p_item and b.status in ('pending_payment', 'paid')
      and b.blocked_until >= now()
    order by b.pickup_at;
end;
$$;
grant execute on function public.item_busy_dates(uuid) to anon, authenticated;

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
  -- Maksimal 2 pesanan belum dibayar per akun (mencegah kalender diblokir).
  if (select count(*) from public.bookings
      where renter_id = v_uid and status = 'pending_payment' and expires_at >= now()) >= 2 then
    raise exception 'too_many_pending';
  end if;

  v_rental := v_item.price_per_day * p_days;
  begin
    insert into public.bookings (
      code, item_id, item_title, owner_id, renter_id, start_date, end_date, days,
      pickup_at, return_due_at, blocked_until, price_per_day, rental_amount, deposit, platform_fee,
      total_amount, expires_at
    ) values (
      'SW-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
      v_item.id, v_item.title, v_item.owner_id, v_uid, p_start, v_end, p_days,
      v_pickup, v_return, v_return + interval '2 hours', v_item.price_per_day, v_rental,
      v_item.deposit, round(v_rental * 0.10)::integer, v_rental + v_item.deposit,
      now() + interval '30 minutes'
    ) returning * into v_row;
  exception when exclusion_violation then
    raise exception 'dates_taken';
  end;
  return v_row;
end;
$$;
revoke execute on function public.create_booking(uuid, date, integer, time) from public, anon;
grant execute on function public.create_booking(uuid, date, integer, time) to authenticated;

-- Selesai.
