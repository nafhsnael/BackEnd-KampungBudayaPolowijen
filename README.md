# Backend Auth Service (Clean / Layered Architecture)

Service Backend Node.js & TypeScript yang dibangun dengan arsitektur modular **Clean / Layered Architecture** (Controller -> Service -> Repository) khusus untuk fitur **Authentication (Login)**.

---

## 📁 Struktur Folder Project

```text
UTS_KampungPolowijen/Backend/
├── src/
│   ├── config/
│   │   └── env.config.ts         # Pengaturan & Validasi Variabel Lingkungan (Zod)
│   ├── controllers/
│   │   └── auth.controller.ts    # Handler Request & Response HTTP
│   ├── dtos/
│   │   └── auth.dto.ts           # Data Transfer Objects (Email & Password, Google OAuth)
│   ├── errors/
│   │   └── app.error.ts          # Class Error Kustom (AppError, Unauthorized, Bad Request)
│   ├── middlewares/
│   │   ├── error.middleware.ts   # Global Centralized Error Handling Middleware
│   │   ├── rate-limit.middleware.ts # Rate limit API dan autentikasi
│   │   ├── request-context.middleware.ts # Request ID dan request logger
│   │   └── validate.middleware.ts# Middleware Validasi Schema Input Body (Zod)
│   ├── models/
│   │   └── user.model.ts         # User Interface / Entity
│   ├── repositories/
│   │   ├── user.repository.interface.ts # Contract Interface Repository User
│   │   └── user.repository.ts    # Implementation Repository User (Database)
│   ├── routes/
│   │   ├── auth.routes.ts        # Endpoint Router /api/auth (Login & Google Login)
│   │   └── index.ts              # Root Router API
│   ├── services/
│   │   └── auth.service.ts       # Business Logic Authentication & Penerbitan JWT Token
│   ├── utils/
│   │   ├── jwt.util.ts           # Helper Sign & Verify Token JWT
│   │   ├── password.util.ts      # Helper Hashing & Verifikasi Password (bcryptjs)
│   │   └── response.util.ts     # Helper Standardized JSON Response
│   ├── app.ts                    # Setup Konfigurasi App Express
│   ├── logger.ts                 # Structured request/error logging
│   └── server.ts                 # Bootstrap & Server Entry Point
├── .env                          # Konfigurasi Environment Lokal
├── .env.example                  # Template File Environment
├── package.json
├── README.md                     # Dokumentasi & Panduan
└── tsconfig.json
```

---

## 🚀 Cara Menjalankan Project

### 1. Install Dependencies
```bash
cd Backend
npm install
```

### 2. Jalankan Mode Development
```bash
npm run dev
```
Server akan berjalan secara otomatis di `http://localhost:5000`.

### 3. Pengecekan Type-Checking TypeScript
```bash
npm run type-check
```

### 4. Build untuk Production
```bash
npm run build
npm start
```

### Konfigurasi keamanan HTTP

`src/app.ts` mengurutkan middleware request ID/logging, Helmet, CORS, parser
request, pembatasan laju API, route, 404, lalu error handler. Di `.env`:

- `CORS_ORIGINS`: origin frontend yang diizinkan, dipisahkan koma. Wajib diisi
  pada production; gunakan origin tepat tanpa path.
- `TRUST_PROXY_HOPS`: default `0`. Ubah hanya ke jumlah proxy tepercaya yang
  benar-benar berada di depan backend agar IP klien dan rate limit akurat.
- `API_RATE_LIMIT_*`: default 100 request per 15 menit per IP.
- `AUTH_RATE_LIMIT_*`: default 10 request per 15 menit per IP untuk register,
  login, dan autentikasi Google.

Rate limiter memakai memory store bawaan, sehingga batasnya berlaku per proses.
Jika backend dijalankan dalam beberapa instance, konfigurasikan store bersama
(misalnya Redis) sebelum mengandalkan batas rate limit lintas instance. Header
dan body request, termasuk password, token, dan cookie, tidak dicatat oleh
request logger. Setiap respons membawa `X-Request-ID` untuk korelasi log.

Endpoint unggah `/api/upload` sekarang memerlukan autentikasi dan role `admin`.

### Koneksi TLS Supabase

`DATABASE_SSL_CA` menerima sertifikat root PEM dari **Supabase Dashboard >
Database Settings > SSL Configuration > Download Certificate**. Atur nilainya
di environment Vercel untuk backend production. Koneksi remote selalu
memverifikasi sertifikat server; jangan gunakan `sslmode=no-verify` atau
menonaktifkan validasi TLS. Sertifikat CA diberikan melalui opsi TLS `ca` agar
parameter SSL pada `DATABASE_URL` tidak menimpa konfigurasi verifikasi.

Jalankan pemeriksaan build dan tes HTTP dengan:

```bash
npm test
```

---

## 📡 Endpoint API

Semua respons API menggunakan format `{ "success": true, "message": "...", "data": ... }`.
Header akses admin dan logout: `Authorization: Bearer <accessToken>`.

### Authentication

| Method | Endpoint | Kegunaan |
|---|---|---|
| `POST` | `/api/auth/register` | Daftar pengguna dan langsung menerima sesi |
| `POST` | `/api/auth/login` | Login pengguna |
| `POST` | `/api/auth/admin/login` | Login khas admin; pengguna bukan admin ditolak |
| `POST` | `/api/auth/logout` | Batalkan token semasa |
| `POST` | `/api/auth/google` | Belum tersedia; endpoint mengembalikan HTTP 501 |

Kedua-dua endpoint login menerima JSON `{ "email": "...", "password": "..." }`.
Respons login mengandungi `data.user` (termasuk `role`) dan `data.accessToken`.
Endpoint register menerima `{ "name": "...", "email": "...", "password": "..." }`
dan mengembalikan bentuk `data` yang sama dengan login. Email yang sudah terdaftar
menghasilkan HTTP 409.
Logout memerlukan token akses dan token yang dibatalkan tidak boleh digunakan semula.
Jadual `revoked_tokens` diwujudkan oleh `database/schema.sql`; jalankan skrip itu pada
database sedia ada sebelum menggunakan fungsi logout.

### Health check

`GET /api/health` menjalankan `SELECT 1` pada database dan mengembalikan
`{ "ok": true }`; jika database tidak dapat diakses, respons HTTP 503 hanya
menyertakan pesan aman dan rincian dicatat pada log server.

### Profil avatar dan ulasan pengunjung

Endpoint berikut memakai envelope respons API standar dan dipasang di bawah
base path `/api`. Endpoint profil dan perubahan avatar memerlukan
`Authorization: Bearer <accessToken>`.

| Method | Endpoint | Kegunaan |
|---|---|---|
| `GET` | `/api/users/me` | Profil pengguna aktif, termasuk `avatarUrl` |
| `POST` | `/api/users/me/avatar` | Unggah `multipart/form-data` dengan field `avatar` (JPEG, PNG, atau WEBP; maksimum 2 MB) |
| `DELETE` | `/api/users/me/avatar` | Hapus avatar pengguna aktif |
| `GET` | `/api/reviews/summary` | Rata-rata rating dan jumlah ulasan |
| `GET` | `/api/reviews?page=1&per_page=10` | Daftar ulasan publik dengan metadata pagination |
| `GET` | `/api/reviews/me` | Ulasan milik pengguna aktif, jika ada |
| `POST` | `/api/reviews` | Buat ulasan `{ "rating": 1, "comment": "..." }` |
| `PUT` | `/api/reviews/:id` | Perbarui ulasan milik pengguna aktif |
| `DELETE` | `/api/reviews/:id` | Hapus ulasan milik pengguna aktif |

Respons avatar mengembalikan objek profil di `data` dengan URL pada `avatarUrl`;
`avatar_public_id` hanya disimpan server-side. Ulasan menerima rating 1–5 dan
komentar 1–2000 karakter. Satu pengguna hanya dapat memiliki satu ulasan.
Profil/avatar dan ulasan pengguna memerlukan login; ringkasan serta daftar
ulasan dapat dibaca publik.

Avatar menggunakan konfigurasi Cloudinary yang sudah dipakai backend:
`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, dan `CLOUDINARY_API_SECRET`.
Unggahan disimpan ke folder `avatars` dan dipotong menjadi persegi 400×400.
Tidak ada variabel Cloudinary baru.

Sebelum mengaktifkan endpoint ini di production, tinjau lalu jalankan
`database/migration_user_avatar.sql`, `database/migration_reviews.sql`, dan
`database/migration_review_category.sql`
terhadap Supabase PostgreSQL yang dipakai backend. Migrasi tersebut ditulis
untuk PostgreSQL, bukan MySQL. Pastikan tabel `users` dan kolom `id`,
`full_name`, serta `avatar_url` cocok dengan skema production; migrasi ulasan
menyimpan `user_id` sebagai teks agar kompatibel dengan ID user yang digunakan
backend. Setelah migrasi, deploy ulang backend ke Vercel. Tanpa migrasi, route
avatar/ulasan akan gagal saat query kolom atau tabel yang belum tersedia.

### Admin dashboard dan pengurusan pengguna

Semua route `/api/admin/*` memerlukan token pengguna berperanan `admin`.

| Method | Endpoint | Kegunaan |
|---|---|---|
| `GET` | `/api/admin/dashboard/stats` | Statistik ringkas |
| `GET` | `/api/admin/users?search=budi&role=user&page=1&limit=10` | Carian, penapis dan pagination |
| `POST` | `/api/admin/users` | Cipta pengguna |
| `GET` | `/api/admin/users/:id` | Dapatkan butiran pengguna |
| `PUT` | `/api/admin/users/:id` | Kemaskini satu atau lebih medan |
| `DELETE` | `/api/admin/users/:id` | Padam pengguna |
| `GET` | `/api/admin/packages` | Senarai dan carian paket kunjungan |
| `POST` | `/api/admin/packages` | Cipta paket kunjungan |
| `PUT` | `/api/admin/packages/:id` | Kemaskini paket kunjungan |
| `DELETE` | `/api/admin/packages/:id` | Padam paket kunjungan |
| `GET` | `/api/admin/routine-schedules` | Senarai jadual rutin mingguan |
| `POST` | `/api/admin/routine-schedules` | Cipta jadual rutin |
| `PUT` | `/api/admin/routine-schedules/:id` | Kemaskini jadual rutin |
| `DELETE` | `/api/admin/routine-schedules/:id` | Padam jadual rutin |

Body cipta pengguna: `{ "email": "...", "fullName": "...", "password": "...", "role": "user" }`.
Kemaskini menerima `email`, `fullName`, `password`, `role`, dan/atau `avatarUrl`.
Senarai memulangkan `data.users`, `data.total` dan metadata `data.pagination`.
Statistik memulangkan `totalUsers`, `totalUmkm`, `totalEvents`, dan `activePackages`.
Jumlah UMKM/event/paket ialah `null` jika jadual modul tersebut belum wujud.
Jadual rutin menerima `name`, `day` (Senin hingga Minggu), `description`,
`capacity`, `price`, dan `imageUrl`.

Database schema dan migrasi tidak lagi memasukkan akun contoh. Untuk membuat
akun admin awal, jalankan `npm run admin:create` setelah mengatur
`ADMIN_EMAIL`, `ADMIN_NAME`, dan `ADMIN_PASSWORD` (minimal 12 karakter) di
environment shell. Perintah ini membuat akun baru dan tidak mengubah akun yang
sudah ada. Jangan memasukkan kredensial admin ke file sumber atau `.env` yang
dikomit.

File `database/migration_admin_content.sql`, `database/migration_routine_schedules.sql`,
dan `database/schema.sql` menggunakan sintaks MySQL dan **tidak dapat dijalankan pada
Supabase/PostgreSQL**. Verifikasi skema PostgreSQL yang sudah ada sebelum menyiapkan
migrasi yang sesuai; jangan menyalin skema MySQL ini ke production.

Untuk menyimpan nomor WhatsApp UMKM di Supabase/PostgreSQL, jalankan
`database/migration_umkm_whatsapp_number.sql` sebelum deploy backend yang membaca
kolom `whatsapp_number`.

Google OAuth belum dikonfigurasi. Endpoint `/api/auth/google` menolak
permintaan dengan HTTP 501 dan tidak membuat akun otomatis.

---

