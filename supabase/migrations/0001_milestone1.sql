-- =====================================================================
-- SewaIn — Milestone 1
-- Jalankan seluruh file ini SEKALI di Supabase > SQL Editor > New query.
-- Aman dijalankan ulang (idempotent) untuk sebagian besar bagian.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1. Data referensi: kota & kategori
-- ---------------------------------------------------------------------
create table if not exists public.cities (
  id    smallint primary key,
  slug  text not null unique,
  name  text not null
);

create table if not exists public.categories (
  id       smallint primary key,
  slug     text not null unique,
  name_id  text not null,
  name_en  text not null,
  icon     text not null default 'cam'
);

insert into public.cities (id, slug, name) values
  (1, 'jakarta',  'Jakarta'),
  (2, 'bandung',  'Bandung'),
  (3, 'surabaya', 'Surabaya')
on conflict (id) do update set slug = excluded.slug, name = excluded.name;

insert into public.categories (id, slug, name_id, name_en, icon) values
  (1, 'kamera',      'Kamera',       'Cameras',       'cam'),
  (2, 'camping',     'Alat camping', 'Camping gear',  'tent'),
  (3, 'konsol-game', 'Konsol game',  'Game consoles', 'pad'),
  (4, 'drone',       'Drone',        'Drones',        'drone')
on conflict (id) do update set slug = excluded.slug, name_id = excluded.name_id,
  name_en = excluded.name_en, icon = excluded.icon;

-- ---------------------------------------------------------------------
-- 2. Profil pengguna + admin
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text not null default '',
  phone       text,
  city_id     smallint references public.cities (id),
  ktp_status  text not null default 'none'
              check (ktp_status in ('none', 'pending', 'approved', 'rejected')),
  created_at  timestamptz not null default now()
);

-- Daftar admin. Tidak bisa dibaca/diubah dari aplikasi, hanya lewat SQL Editor.
create table if not exists public.admins (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

create or replace function public.is_verified()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and ktp_status = 'approved');
$$;

-- Buat profil otomatis setiap ada user baru (email atau Google).
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1))
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Buat profil untuk user yang sudah terdaftar sebelum SQL ini dijalankan.
insert into public.profiles (id, full_name)
select id, coalesce(raw_user_meta_data ->> 'full_name', raw_user_meta_data ->> 'name', split_part(email, '@', 1))
from auth.users
on conflict (id) do nothing;

-- Info publik pemilik (nama + status terverifikasi). Nomor HP TIDAK ikut.
create or replace view public.public_profiles as
  select id, full_name, (ktp_status = 'approved') as is_verified, created_at
  from public.profiles;

-- ---------------------------------------------------------------------
-- 3. Verifikasi KTP
-- ---------------------------------------------------------------------
create table if not exists public.ktp_verifications (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  name_on_ktp  text not null,
  ktp_path     text not null,       -- path di bucket privat "ktp"
  selfie_path  text,                -- opsional: selfie sambil pegang KTP
  status       text not null default 'pending'
               check (status in ('pending', 'approved', 'rejected')),
  admin_note   text,
  reviewed_by  uuid references auth.users (id),
  reviewed_at  timestamptz,
  created_at   timestamptz not null default now()
);
create index if not exists ktp_verifications_status_idx on public.ktp_verifications (status, created_at);
create index if not exists ktp_verifications_user_idx on public.ktp_verifications (user_id);

-- Sinkronkan status KTP ke profil.
create or replace function public.sync_ktp_status()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.profiles set ktp_status = new.status where id = new.user_id;
  return new;
end;
$$;

drop trigger if exists ktp_status_sync on public.ktp_verifications;
create trigger ktp_status_sync
  after insert or update of status on public.ktp_verifications
  for each row execute function public.sync_ktp_status();

-- Pengguna tidak bisa menyetujui KTP sendiri: paksa status 'pending' saat insert.
create or replace function public.ktp_force_pending()
returns trigger language plpgsql as $$
begin
  new.status := 'pending';
  new.admin_note := null;
  new.reviewed_by := null;
  new.reviewed_at := null;
  return new;
end;
$$;

drop trigger if exists ktp_force_pending on public.ktp_verifications;
create trigger ktp_force_pending
  before insert on public.ktp_verifications
  for each row execute function public.ktp_force_pending();

-- ---------------------------------------------------------------------
-- 4. Barang sewaan + foto
-- ---------------------------------------------------------------------
create table if not exists public.items (
  id               uuid primary key default gen_random_uuid(),
  owner_id         uuid not null references auth.users (id) on delete cascade,
  title            text not null check (char_length(title) between 3 and 120),
  description      text not null default '',
  category_id      smallint not null references public.categories (id),
  city_id          smallint not null references public.cities (id),
  area             text not null default '',            -- kecamatan / daerah
  price_per_day    integer not null check (price_per_day >= 1000),
  deposit          integer not null default 0 check (deposit >= 0),
  is_available     boolean not null default true,
  available_from   date,
  available_until  date,
  created_at       timestamptz not null default now(),
  check (available_until is null or available_from is null or available_until >= available_from)
);
create index if not exists items_search_idx on public.items (city_id, category_id, price_per_day);
create index if not exists items_owner_idx on public.items (owner_id);

create table if not exists public.item_photos (
  id          uuid primary key default gen_random_uuid(),
  item_id     uuid not null references public.items (id) on delete cascade,
  path        text not null,   -- path di bucket publik "item-photos"
  position    smallint not null default 0,
  created_at  timestamptz not null default now()
);
create index if not exists item_photos_item_idx on public.item_photos (item_id, position);

-- ---------------------------------------------------------------------
-- 5. Row Level Security (RLS)
-- ---------------------------------------------------------------------
alter table public.cities            enable row level security;
alter table public.categories        enable row level security;
alter table public.profiles          enable row level security;
alter table public.admins            enable row level security;
alter table public.ktp_verifications enable row level security;
alter table public.items             enable row level security;
alter table public.item_photos       enable row level security;

-- cities / categories: semua orang boleh baca
drop policy if exists "cities read" on public.cities;
create policy "cities read" on public.cities for select using (true);
drop policy if exists "categories read" on public.categories;
create policy "categories read" on public.categories for select using (true);

-- profiles: hanya pemilik akun & admin yang bisa baca; pemilik bisa ubah data dasar
drop policy if exists "profiles read own" on public.profiles;
create policy "profiles read own" on public.profiles for select
  using (id = auth.uid() or public.is_admin());
drop policy if exists "profiles update own" on public.profiles;
create policy "profiles update own" on public.profiles for update
  using (id = auth.uid()) with check (id = auth.uid());

-- admins: tidak ada policy = tidak bisa diakses dari aplikasi

-- ktp_verifications: user lihat & kirim miliknya; admin lihat semua & ubah status
drop policy if exists "ktp read own or admin" on public.ktp_verifications;
create policy "ktp read own or admin" on public.ktp_verifications for select
  using (user_id = auth.uid() or public.is_admin());
drop policy if exists "ktp insert own" on public.ktp_verifications;
create policy "ktp insert own" on public.ktp_verifications for insert
  with check (user_id = auth.uid());
drop policy if exists "ktp admin update" on public.ktp_verifications;
create policy "ktp admin update" on public.ktp_verifications for update
  using (public.is_admin()) with check (public.is_admin());

-- items: publik lihat yang tersedia; pemilik lihat semua miliknya
drop policy if exists "items read" on public.items;
create policy "items read" on public.items for select
  using (is_available or owner_id = auth.uid() or public.is_admin());
drop policy if exists "items insert verified owner" on public.items;
create policy "items insert verified owner" on public.items for insert
  with check (owner_id = auth.uid() and public.is_verified());
drop policy if exists "items update own" on public.items;
create policy "items update own" on public.items for update
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists "items delete own" on public.items;
create policy "items delete own" on public.items for delete
  using (owner_id = auth.uid() or public.is_admin());

-- item_photos: ikut aturan barangnya
drop policy if exists "photos read" on public.item_photos;
create policy "photos read" on public.item_photos for select
  using (exists (select 1 from public.items i where i.id = item_id
                 and (i.is_available or i.owner_id = auth.uid() or public.is_admin())));
drop policy if exists "photos insert own" on public.item_photos;
create policy "photos insert own" on public.item_photos for insert
  with check (exists (select 1 from public.items i where i.id = item_id and i.owner_id = auth.uid()));
drop policy if exists "photos delete own" on public.item_photos;
create policy "photos delete own" on public.item_photos for delete
  using (exists (select 1 from public.items i where i.id = item_id and i.owner_id = auth.uid()));

-- ---------------------------------------------------------------------
-- 6. Hak akses API (dibutuhkan karena "Grant API access automatically" mati)
-- ---------------------------------------------------------------------
grant usage on schema public to anon, authenticated;

grant select on public.cities, public.categories, public.public_profiles to anon, authenticated;
grant select on public.items, public.item_photos to anon, authenticated;

grant select on public.profiles to authenticated;
revoke update on public.profiles from anon, authenticated;
grant update (full_name, phone, city_id) on public.profiles to authenticated;

grant select, insert on public.ktp_verifications to authenticated;
revoke update on public.ktp_verifications from anon, authenticated;
grant update (status, admin_note, reviewed_by, reviewed_at) on public.ktp_verifications to authenticated;

grant insert, update, delete on public.items to authenticated;
grant insert, delete on public.item_photos to authenticated;

revoke all on public.admins from anon, authenticated;

grant execute on function public.is_admin(), public.is_verified() to anon, authenticated;

-- ---------------------------------------------------------------------
-- 7. Storage: foto barang (publik) & KTP (PRIVAT)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('item-photos', 'item-photos', true,  5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('ktp',         'ktp',         false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = excluded.public,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Foto barang: siapa pun bisa lihat; user hanya upload/hapus di folder miliknya ({user_id}/...)
drop policy if exists "item photos public read" on storage.objects;
create policy "item photos public read" on storage.objects for select
  using (bucket_id = 'item-photos');
drop policy if exists "item photos upload own folder" on storage.objects;
create policy "item photos upload own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'item-photos' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "item photos delete own folder" on storage.objects;
create policy "item photos delete own folder" on storage.objects for delete to authenticated
  using (bucket_id = 'item-photos' and (storage.foldername(name))[1] = auth.uid()::text);

-- KTP: hanya pemiliknya & admin yang bisa lihat. Tidak ada yang bisa mengganti/menghapus dari aplikasi.
drop policy if exists "ktp upload own folder" on storage.objects;
create policy "ktp upload own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'ktp' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "ktp read own or admin" on storage.objects;
create policy "ktp read own or admin" on storage.objects for select to authenticated
  using (bucket_id = 'ktp' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

-- Selesai. Untuk menjadikan akunmu admin, lihat bagian "Jadikan saya admin" di README.
