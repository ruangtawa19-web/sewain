-- =====================================================================
-- SewaIn — notifikasi email
--  * profiles.lang: bahasa email pengguna (ikut tombol ID/EN di website)
--  * email_log: catatan email terkirim, supaya email yang sama tidak
--    terkirim dua kali. Hanya server (secret key) yang bisa membaca/menulis.
-- Jalankan SETELAH 0005_late_fee.sql. Aman dijalankan ulang.
-- =====================================================================

alter table public.profiles add column if not exists lang text not null default 'id';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_lang_check') then
    alter table public.profiles add constraint profiles_lang_check check (lang in ('id', 'en'));
  end if;
end $$;
grant update (lang) on public.profiles to authenticated;

create table if not exists public.email_log (
  id          uuid primary key default gen_random_uuid(),
  booking_id  uuid not null references public.bookings (id) on delete cascade,
  kind        text not null,
  recipient   uuid not null references auth.users (id) on delete cascade,
  sent_at     timestamptz not null default now(),
  unique (booking_id, kind, recipient)
);
alter table public.email_log enable row level security;
revoke all on public.email_log from anon, authenticated;
grant select, insert, delete on public.email_log to service_role;

-- Selesai.
