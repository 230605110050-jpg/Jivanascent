# JS Parfume BMS — V2

Versi penyempurnaan dari aplikasi yang diberikan. Stack tetap HTML, CSS, JavaScript, Supabase JS v2, dan PWA agar tidak perlu migrasi framework.

## Koneksi Supabase

Project URL dan Supabase Publishable Key project yang sebelumnya diberikan sudah dipasang sebagai konfigurasi awal di `js/backend.js`. Keduanya boleh digunakan pada aplikasi browser. **Jangan pernah memasukkan Secret Key atau service_role key ke frontend.**

Aplikasi membaca tabel yang sudah ada:
- `aroma`
- `bahan`
- `botol`
- `pemakaian`
- `pembelian`
- `settings`
- `transaksi`

Tidak ada migration yang dijalankan dan tidak ada auto-seed. Data lama tidak dihapus atau ditimpa ketika aplikasi pertama kali terhubung. Tabel `aroma` sekarang menjadi master daftar aroma; perhitungan stok bibit tetap mengakumulasi pembelian pada kategori `Bibit` berdasarkan nama aroma.

## Toko online

Landing page publik menjadi halaman awal. Pembeli membuka halaman detail produk untuk memilih paket, request racikan 2–5 aroma, bibit saja, atau botol saja. Pilihan masuk ke keranjang atau langsung ke checkout; checkout menyimpan pesanan, pilihan pembayaran/pengantaran, lalu menyiapkan template konfirmasi ke WhatsApp admin. Pesanan juga dapat dilacak lewat tautan rahasia. Halaman POS dan area pengelolaan toko memerlukan login penjual.

Pembeli dapat membuka `/#toko`; penjual membuka `/#dashboardonline` atau `/#katalogonline` dan masuk dengan akun penjual. Area penjual menyediakan ringkasan toko, katalog yang dapat dicari/filter dan diedit per produk, serta manajemen pesanan. Gunakan tautan **Toko** untuk kembali ke etalase.

Jika koleksi aroma menampilkan “Failed to fetch”, layanan API toko belum dapat dijangkau. Pastikan migrasi Supabase dan environment variables di bawah sudah disiapkan, lalu deploy Netlify Function toko. Menjalankan `npm run start` saja tidak cukup karena hanya menyajikan berkas statis.

Sebelum mengaktifkan toko:

1. Tinjau dan jalankan migrasi Supabase sesuai urutan nama file. `20261124010000_storefront_orders.sql` menyiapkan tabel toko, kebijakan akses, fungsi checkout atomik, dan trigger. Setelah itu jalankan `20261124071000_store_product_images.sql` untuk membuat bucket foto publik dengan hak upload hanya untuk pengguna yang login. Buat cadangan dan pastikan project yang dipilih benar.
2. Atur rahasia berikut di Netlify Site configuration → Environment variables:
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY` — rahasia server saja; jangan taruh di browser atau repository.
   - `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, dan opsional `VAPID_SUBJECT` untuk push notification.
   - Opsional `ALLOWED_ORIGINS` untuk origin tambahan yang memang dipercaya.
   - Buat pasangan VAPID secara lokal dengan `npx web-push generate-vapid-keys`; simpan private key hanya sebagai environment variable Netlify.
3. Deploy situs dan fungsi `netlify/functions/store-api.js`. Masuk menggunakan akun penjual yang sudah dibuat di Supabase Authentication; pendaftaran tetap tidak disediakan aplikasi.
4. Di `#katalogonline`, ubah deskripsi, foto, publikasi, ukuran, dan harga lalu pilih **Simpan semua perubahan**. Foto menerima JPG, PNG, atau WebP hingga 5 MB. Di `#pesananonline`, proses status pesanan, pembayaran, ongkir, dan pengiriman. Pilihan request dan bibit memakai harga per ml yang sudah dikonfigurasi untuk bibit serta bahan di aplikasi POS.
5. Untuk notifikasi, buka `#katalogonline` atau `#pesananonline` dari perangkat penjual, lalu aktifkan notifikasi. Jika log menampilkan `no_subscriptions`, aktifkan notifikasi pada perangkat penjual; jika `not_configured`, periksa pasangan VAPID di environment Production Netlify. iOS/iPadOS memerlukan versi 16.4+ dan aplikasi web ditambahkan ke Layar Utama.

Gunakan `npx netlify-cli dev` untuk menjalankan frontend beserta Netlify Functions secara lokal. `npm run start` hanya menjalankan berkas statis, sehingga API toko tidak tersedia di mode itu.

Saat penjual mengonfirmasi pesanan, reservasi bahan/botol tetap mengurangi stok dan pesanan muncul sebagai baris online hanya-baca di laporan POS. Pesanan yang dibatalkan tidak masuk penjualan; pembayaran dan status pengiriman tetap dapat dikelola terpisah. Checkout dibatasi sampai 8 permintaan per alamat jaringan dalam 10 menit.

## Jalankan lokal

```bash
npm install
npm run start
```

Lalu buka `http://localhost:8080`.

## Akses database / RLS

Aplikasi menggunakan Publishable Key. Supabase RLS harus mengizinkan operasi `SELECT`, `INSERT`, `UPDATE`, dan `DELETE` sesuai kebijakan akses yang memang diinginkan pemilik project. Jika RLS menolak akses, aplikasi menampilkan pesan error dan tidak berpura-pura menyimpan data.

Sebelum deploy, jalankan `schema.sql` di Supabase SQL Editor, buat akun admin di Authentication, lalu nonaktifkan pendaftaran publik (Supabase Authentication settings). Script memberi akses tabel hanya kepada role `authenticated`; role `anon` tidak mendapat izin baca/tulis. Aplikasi hanya menyediakan login email/password dan tidak menyediakan pendaftaran akun.

## Perubahan utama V2

- Menggunakan tabel `aroma` sebagai master aroma.
- CRUD menunggu respons Supabase, menampilkan error, lalu memuat ulang data server setelah mutasi berhasil.
- Tidak ada optimistic update yang membuat UI seolah berhasil sebelum server mengonfirmasi.
- Auto-seed dan import SEED otomatis dinonaktifkan untuk melindungi database yang sudah berisi data.
- Hapus data memeriksa respons server; jika tidak ada baris terhapus, aplikasi memberi pesan.
- Cache browser hanya dipakai di mode lokal, bukan sebagai pengganti data Supabase saat cloud aktif.
- Perbaikan touch target, safe-area, bottom navigation, bottom-sheet modal, fokus keyboard, dan tampilan mobile.

## Catatan verifikasi

Kode telah diperiksa dengan `node --check`. Integrasi live perlu diuji dari browser pada project Supabase pemilik karena keberhasilan CRUD bergantung pada kebijakan RLS dan data aktual. Tidak ada perubahan database yang dilakukan oleh paket ini.
