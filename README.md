# CetakKilat – Sistem Informasi Jasa Fotokopi Berbasis Web

Panel kerja untuk **karyawan dan pemilik** usaha fotokopi: mencatat pesanan, menghitung harga otomatis,
mengelola antrean, memantau stok bahan, mengatur harga, dan melihat laporan penjualan.

- **Tampilan:** HTML, CSS, dan JavaScript murni (tanpa framework) di folder `public/`.
- **Server:** JavaScript (Node.js) di `server.js`; untuk deployment Vercel, API memakai Turso sebagai database persisten.
- **Database:** SQLite lokal (`database/cetakkilat.db`) atau Turso untuk deployment Vercel.

---

## 1. Yang perlu disiapkan

Install **Node.js versi 22.13 atau lebih baru** (disarankan versi LTS terbaru) dari <https://nodejs.org>.
Modul SQLite sudah ada di dalam Node.js, jadi tidak perlu memasang MySQL, XAMPP, atau paket lain.

Cek versinya di Command Prompt / Terminal:

```
node --version
```

## 2. Menjalankan

1. Ekstrak folder `cetakkilat`.
2. Buka Command Prompt / Terminal di dalam folder tersebut, lalu jalankan:

   ```
   node server.js
   ```

   Di Windows juga bisa klik dua kali file **`jalankan.bat`**.
3. Buka browser ke **http://localhost:3000**
4. Halaman masuk akan tampil. Tekan **Masuk ke CetakKilat** untuk membuka Beranda tanpa username atau password; secara default masuk sebagai pemilik.
   Untuk berganti orang atau peran, pilih nama di **Masuk sebagai** pada menu samping:

| Nama            | Peran    |
|-----------------|----------|
| Pak Hendra      | Pemilik  |
| Rina Wulandari  | Karyawan |
| Dimas Pratama   | Karyawan |

Pesanan tercatat atas nama yang sedang dipilih. Pilihan terakhir diingat oleh browser.

Saat pertama kali dijalankan, file database dibuat otomatis dan diisi data contoh (pesanan 7 hari terakhir,
daftar harga, dan stok bahan).

> **Catatan keamanan:** karena tidak ada password, siapa pun yang bisa membuka alamat website ini
> bisa masuk sebagai pemilik. Jalankan hanya di komputer toko (localhost) atau jaringan toko sendiri.

Untuk menghentikan server, tekan `Ctrl + C` di jendela Command Prompt.

## 3. Deployment ke Vercel

SQLite lokal tidak dapat dipakai untuk menyimpan perubahan di Vercel karena filesystem function bersifat sementara.
Deployment menggunakan database Turso:

1. Buat database Turso dan token akses melalui dashboard Turso atau CLI.
2. Di **Vercel → Project Settings → Environment Variables**, tambahkan:
   - `TURSO_DATABASE_URL` — URL database Turso.
   - `TURSO_AUTH_TOKEN` — token akses database (jangan masukkan ke Git).
3. Redeploy project. Jika database Turso masih kosong, aplikasi membuat tabel dan data contoh saat pertama dijalankan.

Jika perlu membawa data dari SQLite lokal, impor salinan `database/cetakkilat.db` ke database Turso sebelum deployment
dan pastikan database tersebut memiliki skema aplikasi. Jangan gunakan database kosong bila data lama harus dipertahankan.
Tanpa kedua environment variable tersebut, API Vercel menampilkan error konfigurasi secara eksplisit; server lokal tetap memakai SQLite.

> **Keamanan:** login aplikasi tidak memakai password. Jika URL Vercel dapat diakses publik, siapa pun dapat masuk sebagai pemilik
> dan mengubah data. Aktifkan Vercel Deployment Protection atau batasi akses sebelum memakai data usaha sungguhan.

## 4. Fitur dan hak akses

| Menu              | Karyawan          | Pemilik |
|-------------------|-------------------|---------|
| Beranda           | ✓                 | ✓       |
| Input Pesanan     | ✓                 | ✓       |
| Antrean Pesanan   | ✓                 | ✓       |
| Stok Bahan        | ✓ (tambah/pakai)  | ✓ (juga tambah, edit, hapus bahan) |
| Daftar Harga      | lihat saja        | ✓ (tambah, ubah, hapus) |
| Kategori Layanan  | –                 | ✓       |
| Laporan Penjualan | –                 | ✓       |
| Bantuan           | ✓                 | ✓       |
| Pengguna          | –                 | ✓       |

Alur pesanan: **Diterima → Dicetak → Siap diambil → Selesai**. Pesanan yang belum lunas harus dibayar
(Tunai/QRIS) sebelum ditandai selesai. Pesanan berstatus Diterima dapat dibatalkan, dan bahannya kembali ke stok.

Menu **Bantuan** berisi kontak teknisi aplikasi, pemilik, dan teknisi mesin, serta langkah mengatasi masalah
yang sering terjadi. Nama dan nomor kontak masih contoh: ubah daftar `KONTAK` di `public/js/pages/bantuan.js`.

Rumus harga ada di `public/js/pricing.js` dan dipakai oleh tampilan **dan** server, sehingga total di layar
selalu sama dengan yang tersimpan di database:

- harga per halaman sesuai layanan dan warna (harga A4);
- kertas F4 ditambah biaya "Tambahan kertas F4"; kertas A3 dihitung 2 kali harga A4;
- biaya cetak = harga per halaman × jumlah halaman × rangkap;
- jilid dihitung per rangkap; layanan tambahan (misalnya laminating) = harga × jumlah.

Saat pesanan disimpan, stok kertas berkurang sesuai jumlah lembar (bolak-balik = setengah halaman),
serta mika atau ring spiral sesuai jumlah jilid.

## 5. Struktur folder

```
cetakkilat/
├── server.js              Server web dan API (Node.js)
├── db.js                  Koneksi SQLite dan data contoh
├── reset-db.js            Mengosongkan database dan mengisi ulang data contoh
├── jalankan.bat           Menjalankan server di Windows
├── database/
│   ├── schema.sql         Rancangan tabel database
│   └── cetakkilat.db      File database (dibuat otomatis)
└── public/                Tampilan (HTML, CSS, JavaScript)
    ├── index.html
    ├── css/style.css
    └── js/
        ├── app.js         Masuk tanpa password, menu, dan perpindahan halaman
        ├── api.js         Pemanggil API
        ├── ui.js          Modal, toast, format rupiah dan tanggal
        ├── pricing.js     Rumus harga (dipakai juga oleh server)
        └── pages/         Satu file per halaman
```

## 6. Tabel database

| Tabel             | Isi |
|-------------------|-----|
| `users`           | Akun karyawan dan pemilik (kolom password tidak dipakai lagi) |
| `sessions`        | Sesi akun yang sedang dipilih; diperbarui otomatis |
| `categories`      | Kategori layanan |
| `services`        | Daftar harga; layanan berkode dipakai rumus hitung otomatis |
| `orders`          | Pesanan |
| `order_extras`    | Layanan tambahan dalam pesanan |
| `order_logs`      | Riwayat: siapa mengubah status/pembayaran dan kapan |
| `materials`       | Stok bahan dan batas minimum |
| `stock_movements` | Riwayat keluar-masuk stok |

Untuk melihat isi database secara langsung, buka `database/cetakkilat.db` dengan
**DB Browser for SQLite** (<https://sqlitebrowser.org>) saat server tidak berjalan.

## 7. Perintah lain

- **Mengosongkan database dan mengisi ulang data contoh** (hentikan server dulu):
  ```
  node reset-db.js
  ```
- **Memakai port lain** jika 3000 sudah dipakai:
  - Windows (Command Prompt): `set PORT=3001 && node server.js`
  - macOS/Linux: `PORT=3001 node server.js`
- **Dibuka dari komputer lain di jaringan toko:** jalankan server di satu komputer, lalu buka
  `http://<alamat-IP-komputer-itu>:3000` dari komputer lain (izinkan Node.js di firewall bila diminta).
- **Cadangan data:** hentikan server, lalu salin file `database/cetakkilat.db`.

## 8. Jika ada masalah

| Pesan | Penyebab dan solusi |
|-------|---------------------|
| `No such built-in module: node:sqlite` | Versi Node.js terlalu lama. Pasang Node.js 22.13 atau lebih baru. |
| `EADDRINUSE` | Port 3000 sudah dipakai. Tutup server lain atau gunakan port lain (lihat bagian 6). |
| Halaman menampilkan "Tidak dapat terhubung ke server" | Jendela server tertutup. Jalankan lagi `node server.js`. |
| Muncul `ExperimentalWarning: SQLite` | Hanya peringatan dari Node.js, aplikasi tetap berjalan normal. |
