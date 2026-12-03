# SewaIn

Marketplace sewa barang P2P (kamera, alat camping, konsol game, drone) untuk Jakarta, Bandung, dan Surabaya.

**Teknologi:** Next.js (App Router, TypeScript, Tailwind) + Supabase (Postgres, Auth, Storage, RLS), di-deploy ke Vercel.

## Isi Milestone 1

| Fitur | Halaman |
| --- | --- |
| Beranda (hero, kategori, barang terbaru) | `/` |
| Cari & filter (kata kunci, kota, kategori, harga min/maks) | `/cari` |
| Detail barang (harga/hari + deposit berdampingan, rincian biaya) | `/barang/[id]` |
| Masuk / daftar dengan email atau Google, lupa kata sandi | `/masuk`, `/reset-password` |
| Profil + upload KTP (disimpan **privat**) | `/akun` |
| Barang saya (aktif/nonaktif, hapus) | `/barang-saya` |
| Upload barang + foto + perkiraan pendapatan (harga − 10%) | `/barang-saya/baru` |
| Admin: setujui / tolak KTP | `/admin` |

Bahasa Indonesia default, tombol ID / EN di kanan atas.

Belum termasuk (milestone berikutnya): pembayaran, pemesanan, chat, ulasan.

## Keamanan singkat

- Semua tabel memakai Row Level Security (RLS).
- Foto KTP ada di bucket `ktp` yang **privat**: hanya pemiliknya dan admin yang bisa melihat, lewat link sementara 5 menit.
- Pengguna tidak bisa menyetujui KTP sendiri atau menjadikan diri admin. Admin hanya bisa ditambah lewat SQL Editor.
- Hanya pengguna dengan KTP disetujui yang bisa menyewakan barang.
- Nomor HP tidak pernah ditampilkan ke publik.
- Aplikasi hanya memakai *publishable / anon key*. **Jangan pernah** memasukkan *secret / service_role key* ke Vercel atau ke kode.

---

## Panduan deploy (langkah demi langkah)

### 1. Jalankan SQL di Supabase

1. Buka file [`supabase/migrations/0001_milestone1.sql`](supabase/migrations/0001_milestone1.sql) di GitHub, tekan tombol **Copy raw file**.
2. Buka Supabase → project **sewain** → menu **SQL Editor** → **New query**.
3. Tempel, lalu tekan **Run**. Hasilnya harus **Success**.

SQL ini sudah membuat semua tabel, aturan keamanan, data kota & kategori, dan 2 bucket Storage (`item-photos` publik, `ktp` privat). Tidak perlu membuat bucket manual.

### 2. Ambil URL & key Supabase

Supabase → **Project Settings** → **API Keys** (atau tombol **Connect** di atas):

- **Project URL** → contoh `https://abcd1234.supabase.co`
- **Publishable key** (`sb_publishable_...`) atau **anon public** key

### 3. Deploy di Vercel

1. Vercel → **Add New → Project** → pilih repo `sewain` → **Import**.
2. **Application Preset**: pilih **Next.js** (kalau masih "Other", ganti manual).
3. Buka **Environment Variables**, tambahkan:
   - `NEXT_PUBLIC_SUPABASE_URL` = Project URL
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = Publishable / anon key
4. Tekan **Deploy**. Setelah selesai, catat alamatnya, misal `https://sewain.vercel.app`.

### 4. Sambungkan alamat Vercel ke Supabase Auth

Supabase → **Authentication** → **URL Configuration**:

- **Site URL**: `https://sewain.vercel.app` (alamat Vercel kamu)
- **Redirect URLs** → **Add URL**: `https://sewain.vercel.app/**`

Tips untuk testing: email konfirmasi bawaan Supabase dibatasi jumlahnya. Kalau email tidak datang, matikan sementara **Authentication → Sign In / Providers → Email → Confirm email**.

### 5. Jadikan akunmu admin

1. Buka website, **Daftar** dengan emailmu, lalu masuk.
2. Supabase → **SQL Editor** → **New query**, jalankan (ganti emailnya):

```sql
insert into public.admins (user_id)
select id from auth.users where email = 'emailkamu@gmail.com'
on conflict do nothing;
```

3. Muat ulang website. Menu **Admin** muncul di menu akun.
4. Coba alurnya: **Akun saya** → upload KTP → **Admin** → **Setujui** → **Barang saya** → **Tambah barang**.

### 6. (Opsional) Login dengan Google

Login email sudah cukup untuk mulai. Untuk Google:

1. [Google Cloud Console](https://console.cloud.google.com/) → **APIs & Services → Credentials → Create credentials → OAuth client ID** → tipe **Web application**.
2. Di **Authorized redirect URIs**, tempel *Callback URL* dari Supabase (**Authentication → Sign In / Providers → Google**), bentuknya `https://abcd1234.supabase.co/auth/v1/callback`.
3. Salin **Client ID** dan **Client Secret** ke halaman Google di Supabase, aktifkan, **Save**.
4. Di Vercel tambahkan Environment Variable `NEXT_PUBLIC_ENABLE_GOOGLE` = `true`, lalu **Redeploy**. Tombol "Lanjut dengan Google" baru muncul setelah ini.

---

## Menjalankan di komputer (untuk developer)

```bash
cp .env.example .env.local   # isi URL & key
npm install
npm run dev
```
