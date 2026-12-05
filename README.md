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

## Isi Milestone 2

| Fitur | Halaman |
| --- | --- |
| Kalender ketersediaan + pilih tanggal & jam ambil | `/barang/[id]` |
| Bayar lewat Midtrans Snap (sandbox: GoPay, QRIS, VA, kartu) | `/pesanan/[id]` |
| Webhook Midtrans: pesanan otomatis jadi "Dibayar" | `/api/midtrans/notify` |
| Dana ditahan SewaIn, komisi 10%, pendapatan pemilik | `/pesanan/[id]`, `/admin?tab=keuangan` |
| Pembatalan: gratis ≥24 jam sebelum ambil, setelah itu 50% sewa kembali, deposit selalu penuh | `/pesanan/[id]` |
| Refund otomatis lewat Midtrans, kalau tidak bisa masuk daftar refund manual admin | `/admin?tab=keuangan` |
| Pemilik konfirmasi barang kembali → deposit kembali, pendapatan dicatat | `/pesanan/[id]` |
| Chat real-time penyewa ↔ pemilik (nomor HP disembunyikan sebelum bayar) | `/chat`, `/chat/[id]` |
| Nomor HP / WhatsApp pemilik muncul setelah bayar | `/pesanan/[id]` |

Panduan setup Milestone 2 (SQL, Midtrans sandbox, env Vercel): lihat bagian **Milestone 2: setup pembayaran** di bawah.

Belum termasuk: denda terlambat (add-on), ulasan, notifikasi email/WhatsApp.

## Keamanan singkat

- Semua tabel memakai Row Level Security (RLS).
- Foto KTP ada di bucket `ktp` yang **privat**: hanya pemiliknya dan admin yang bisa melihat, lewat link sementara 5 menit.
- Pengguna tidak bisa menyetujui KTP sendiri atau menjadikan diri admin. Admin hanya bisa ditambah lewat SQL Editor.
- Hanya pengguna dengan KTP disetujui yang bisa menyewakan barang.
- Nomor HP tidak pernah ditampilkan ke publik.
- Browser hanya memakai *publishable / anon key*. *Secret key* Supabase dan *Server Key* Midtrans hanya disimpan di Environment Variables Vercel (tanpa awalan `NEXT_PUBLIC_`), dipakai di server untuk webhook pembayaran. **Jangan pernah** menaruhnya di kode, di chat, atau di variabel `NEXT_PUBLIC_...`.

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

## Milestone 2: setup pembayaran

1. **SQL**: buka [`supabase/migrations/0002_milestone2.sql`](supabase/migrations/0002_milestone2.sql) → Copy raw file → Supabase **SQL Editor** → **New query** → tempel → **Run** (harus *Success*). Lalu ulangi dengan [`0003_booking_guards.sql`](supabase/migrations/0003_booking_guards.sql) [`0004_return_flow.sql`](supabase/migrations/0004_return_flow.sql), [`0005_late_fee.sql`](supabase/migrations/0005_late_fee.sql), dan [`0006_email.sql`](supabase/migrations/0006_email.sql).
2. **Midtrans Sandbox**: daftar gratis di [dashboard.midtrans.com](https://dashboard.midtrans.com), pastikan mode **Sandbox** (pojok kiri atas) → **Settings → Access Keys** → salin **Server Key** (`SB-Mid-server-...`).
3. **Supabase secret key**: **Project Settings → API Keys** → bagian **Secret keys** → salin (`sb_secret_...`). Kalau belum ada, tekan **Add new secret key**.
4. **Vercel → Settings → Environment Variables**, tambahkan:
   - `MIDTRANS_SERVER_KEY` = Server Key Midtrans
   - `SUPABASE_SECRET_KEY` = secret key Supabase
   - `MIDTRANS_IS_PRODUCTION` = `false`
   - `NEXT_PUBLIC_MIDTRANS_CLIENT_KEY` = Client Key Midtrans (`SB-Mid-client-...`, boleh publik). Membuat pembayaran tampil sebagai popup di dalam SewaIn; kalau kosong, penyewa diarahkan ke halaman Midtrans.

   Lalu **Deployments → ⋯ → Redeploy**.
5. **Webhook**: Midtrans (Sandbox) → **Settings → Payment** (Notification URL) → isi `https://ALAMAT-VERCEL/api/midtrans/notify` → **Save**.
6. Cek: buka `https://ALAMAT-VERCEL/api/midtrans/notify` di browser → harus muncul `"ready":true`.

Cara uji GoPay di sandbox: pilih GoPay di halaman bayar. Di HP akan dibuka simulator GoPay; di laptop muncul QR, salin alamat gambar QR lalu tempel di [simulator QRIS](https://simulator.sandbox.midtrans.com/v2/qris/index) dan tekan bayar.

---

## Menjalankan di komputer (untuk developer)

```bash
cp .env.example .env.local   # isi URL & key
npm install
npm run dev
```

## Catatan desain (disetujui klien)

- Nomor HP dan tombol WhatsApp pemilik/penyewa hanya muncul **setelah pesanan dibayar**. Sebelum itu, nomor HP di chat disamarkan.
- Batal < 24 jam sebelum ambil: penyewa dapat 50% sewa + deposit penuh; 50% sisanya ke pemilik dikurangi komisi 10%.
- Jeda cek barang setelah jadwal kembali (default 2 jam, pemilik bisa ubah per barang: 0–48 jam).
- Pengembalian: penyewa menekan "Saya sudah mengembalikan" (waktu tercatat otomatis). 48 jam setelah itu, tanpa laporan masalah, pesanan selesai otomatis. Tanpa tanda kembali tidak ada refund otomatis; pesanan terlambat muncul di Admin. "Laporkan masalah" menghentikan otomatis dan admin yang memutuskan.
- Denda telat (add-on): 1,5× harga harian per hari telat (dibulatkan ke atas), diambil dari deposit, untuk pemilik dikurangi komisi 10%. Waktu kembali = tanda penyewa, atau konfirmasi pemilik kalau penyewa tidak menandai. Denda ditahan 48 jam; penyewa/pemilik bisa sengketa dan admin bisa koreksi jam kembali. Denda > deposit = utang; penyewa diblokir memesan sampai admin tandai lunas. Klaim kerusakan lengkap = Phase 2.

## Notifikasi email (Resend)

- Domain pengirim: `updates.sewain.id` (diverifikasi di Resend, akun atas nama klien).
- Env Vercel: `RESEND_API_KEY` (rahasia, tanpa NEXT_PUBLIC_). Opsional: `EMAIL_FROM` (default `SewaIn <onboarding@resend.dev>`, yang hanya bisa mengirim ke email pemilik akun Resend; setelah domain asli diverifikasi isi misalnya `SewaIn <notifikasi@updates.sewain.id>`), `CRON_SECRET`.
- Email: pesanan dibayar (pemilik + penyewa), penyewa menandai kembali (pemilik), 24 jam sebelum selesai otomatis (pemilik), terlambat (penyewa + pemilik), laporan masalah (admin).
- Bahasa mengikuti tombol ID/EN terakhir yang dipakai pengguna (disimpan di `profiles.lang`, default Bahasa Indonesia).
- Pengingat dicek saat halaman pesanan/admin dibuka dan oleh Vercel Cron sekali sehari (08.00 WIB). Batas Resend gratis: 100 email/hari.
