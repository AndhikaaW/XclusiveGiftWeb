# Planning CMS Admin Xclusive Gift

## 1. Tujuan

Membangun CMS admin di `https://xclusivegift.online/admin` untuk mengelola operasional toko, katalog produk, etalase landing page, pesanan, stok, transaksi, rekap, serta struktur florist.

CMS menjadi sumber data tunggal untuk landing page. Data publik tetap hanya menampilkan konten aktif.

## 2. Batasan dan sumber kebutuhan

### Sumber aktual

- Landing page: React, Vite, TypeScript, Tailwind CSS.
- Database: Firebase Firestore.
- Koleksi landing yang sudah digunakan:
  - `showcase_items`
  - `categories`
  - `app_settings/social_links`
- Fitur admin yang harus dipertahankan sesuai referensi aplikasi kasir:
  - Dashboard
  - Florist
  - Kategori
  - Produk
  - Stok
  - Draft Pesanan
  - Transaksi
  - Etalase
  - Rekap
  - Rekap Draft
  - Struktur Toko

Project sumber yang benar: `D:\project_pacwell\xclusive_gift_full_system\xclusive_gift`.

Project ini adalah aplikasi Flutter POS dengan RBAC, inventory, draft order, reporting, Excel export, route guards, repository, service, dan test. Planning mengikuti implementasi aktual project tersebut.

## 3. Prinsip UX

- Mobile-first, karena referensi admin berbentuk aplikasi kasir mobile.
- Navigasi utama tetap ringkas: `Utama`, `Pesanan`, `Produk`.
- Modul sekunder tersedia dari dashboard, tanpa menambah menu yang belum dibutuhkan.
- Semua data memiliki state loading, kosong, error, dan sukses.
- Aksi destruktif memakai konfirmasi.
- Status pesanan, stok, dan transaksi memakai label teks, bukan warna saja.
- Input wajib memiliki label terlihat dan validasi.
- Layout desktop memakai sidebar; layout mobile memakai bottom navigation.
- Satu sumber warna: teal sebagai primary, cream sebagai surface, gold sebagai accent.

## 4. Struktur navigasi

### Public

- `/`
  - Hero
  - Tautan pemesanan
  - Koleksi produk
  - Filter kategori
  - Footer

### Admin

- `/admin/login`
- `/admin`
  - Dashboard
- `/admin/florist`
- `/admin/categories`
- `/admin/products`
- `/admin/stock`
- `/admin/orders/drafts`
- `/admin/orders/transactions`
- `/admin/showcase`
- `/admin/reports`
- `/admin/reports/drafts`
- `/admin/store-structure`
- `/admin/settings/social-links`

URL final boleh disederhanakan, tetapi setiap menu harus memiliki halaman nyata dan dapat diakses keyboard.

## 5. Modul dan kebutuhan fitur

### 5.1 Login

- Login admin dengan Firebase Authentication.
- Logout.
- Proteksi seluruh route `/admin/*`.
- Session persistence.
- Pesan error login yang aman dan mudah dipahami.
- Role minimal: `owner`, `admin`, `florist`.

### 5.2 Dashboard / Utama

Menyesuaikan referensi:

- Kartu `Pendapatan Hari Ini`.
- Kartu `Produk Terjual`.
- Shortcut modul:
  - Florist
  - Kategori
  - Produk
  - Stok
  - Draft Pesanan
  - Transaksi
  - Etalase
  - Rekap
  - Rekap Draft
- Bagian `Struktur Toko` berisi florist aktif.
- Logout.
- Ringkasan kosong ketika belum ada transaksi.

### 5.3 Florist

- Daftar florist.
- Tambah florist.
- Edit nama dan status aktif.
- Nonaktifkan florist tanpa menghapus histori transaksi.
- Assign florist ke pesanan bila aturan operasional membutuhkannya.
- Validasi nama unik.

### 5.4 Kategori

- Daftar kategori.
- Tambah, edit, hapus/nonaktifkan kategori.
- Urutan kategori.
- Mencegah penghapusan kategori yang masih dipakai tanpa keputusan eksplisit.
- Kategori dipakai oleh katalog dan etalase.

Koleksi kompatibel landing: `categories`, field minimal `nama`.

### 5.5 Produk

- Daftar produk dengan pencarian dan filter kategori.
- Tambah produk.
- Edit produk.
- Status aktif/nonaktif.
- Harga jual.
- Satuan.
- Kategori.
- Foto produk.
- SKU opsional, menunggu konfirmasi.
- Stok minimum, menunggu konfirmasi.
- Hapus hanya jika aman; prefer nonaktifkan.

Catatan: produk operasional berbeda dari item etalase. Jangan menggabungkan keduanya sebelum aturan sinkronisasi disepakati.

### 5.6 Stok

- Stok saat ini per produk.
- Penambahan stok.
- Pengurangan stok.
- Penyesuaian stok dengan alasan wajib.
- Riwayat mutasi stok.
- Peringatan stok rendah.
- Tolak stok negatif kecuali owner mengizinkan aturan berbeda.

### 5.7 Draft Pesanan

- Buat draft pesanan.
- Tambah produk dan jumlah.
- Data pelanggan: nama, kontak, alamat/catatan bila diperlukan.
- Pilih florist.
- Catatan pesanan.
- Simpan draft.
- Edit draft.
- Hapus draft dengan konfirmasi.
- Ubah draft menjadi transaksi.
- Draft tidak mengurangi stok sampai aturan bisnis menetapkan reservasi stok.

Koreksi berdasarkan implementasi sumber: pembuatan draft melakukan reservasi stok, konfirmasi mengurangi stok, penolakan melepas reservasi.

Validasi aktual: nama minimal 3 karakter, WhatsApp format `08xx` atau `62xx`, budget minimal Rp10.000, quantity 1 sampai 100, delivery `Ambil`/`Antar`/`COD`, tanggal mendatang, jam 08:00 sampai 18:00.

### 5.8 Transaksi

- Daftar transaksi.
- Detail transaksi.
- Status pembayaran.
- Status pemenuhan/pengiriman, menunggu daftar status final.
- Total transaksi.
- Florist yang menangani.
- Waktu transaksi.
- Filter tanggal dan status.
- Cetak atau ekspor, keputusan ditunda sampai kebutuhan operasional dikonfirmasi.
- Transaksi yang selesai mengurangi stok sesuai aturan yang disepakati.

### 5.9 Etalase

Modul ini mengelola data yang tampil di landing page.

- Daftar item etalase.
- Tambah item.
- Edit judul, deskripsi, kategori, gambar, urutan.
- Aktif/nonaktif.
- Drag-sort atau input urutan, pilih satu.
- Preview sebelum publikasi.
- Hapus/nonaktifkan item.

Koleksi kompatibel saat ini: `showcase_items`.

Field yang sudah dipakai landing:

```json
{
  "title": "Buket Mawar Merah",
  "description": "Buket bunga mawar merah 20 tangkai",
  "imageBase64": "<base64 jpg string>",
  "category": "Buket Bunga",
  "order": 1,
  "isActive": true,
  "createdAt": "2024-01-01T00:00:00.000Z"
}
```

### 5.10 Rekap

- Ringkasan pendapatan berdasarkan rentang tanggal.
- Jumlah transaksi.
- Produk terjual.
- Produk terlaris, bila data produk cukup.
- Filter rentang tanggal.
- State kosong bila belum ada transaksi.
- Angka harus berasal dari transaksi nyata, tanpa angka contoh di production.

Reporting aktual juga menyediakan statistik harian, bulanan, tahunan, tipe buket teratas, metode delivery, repeat customer, tren average order value, dan export Excel.

### 5.11 Rekap Draft

- Jumlah draft.
- Draft berdasarkan status.
- Draft kedaluwarsa, jika expiry diterapkan.
- Daftar draft yang belum dikonversi.
- Filter tanggal.

Rekap draft aktual mendukung navigasi bulan dan export Excel.

### 5.12 Struktur Toko

- Daftar florist aktif.
- Status florist.
- Pengelolaan nama dan relasi florist.
- Riwayat transaksi tetap menyimpan snapshot nama atau ID florist.

### 5.13 Pengaturan tautan sosial

Mengelola tautan yang tampil pada landing:

- Shopee.
- Side Part.
- Admin 1 WhatsApp.
- Admin 2 WhatsApp.

Koleksi kompatibel saat ini: `app_settings/social_links`.

```json
{
  "shopee": "https://shopee.co.id/...",
  "sidePart": "https://...",
  "admin1": "https://wa.me/628...",
  "admin2": "https://wa.me/628..."
}
```

Validasi URL wajib. Tautan kosong disembunyikan dari landing, bukan diarahkan ke URL palsu.

## 6. Model data awal

Koleksi aktual:

- `users`
- `florists`
- `products`
- `stock_movements`
- `draft_orders`
- `orders`
- `products`
- `inventory`
- `categories`
- `florists`
- `showcase_items`
- `app_settings/social_links`

Koleksi tambahan yang disarankan:
- `audit_logs`

Aturan umum:

- Setiap dokumen menyimpan `createdAt`, `updatedAt`, `createdBy`, `updatedBy` bila autentikasi sudah aktif.
- Histori transaksi tidak boleh berubah ketika master produk atau florist diedit.
- Soft delete untuk data yang memiliki histori.
- Tipe nominal menggunakan integer rupiah, bukan floating point.
- Timestamp memakai Firestore `Timestamp` secara konsisten.

## 7. Keamanan dan aturan akses

- Firestore Rules wajib menolak akses write anonim.
- Landing hanya membaca data publik yang diperlukan.
- Admin hanya membaca/menulis sesuai role.
- Upload gambar dibatasi tipe dan ukuran.
- Validasi tetap dilakukan di server rules, bukan hanya UI.
- Jangan menyimpan password di Firestore.
- Audit log untuk perubahan produk, stok, transaksi, dan etalase.
- API key Firebase frontend bukan secret; Firestore Rules tetap wajib ketat.

## 8. Rencana implementasi

### Fase 0, konfirmasi bisnis

- Konfirmasi aturan status pesanan.
- Konfirmasi kapan stok berkurang.
- Konfirmasi field produk dan transaksi.
- Konfirmasi format laporan/export.
- Konfirmasi role admin.

### Fase 1, fondasi admin

- Route `/admin`.
- Login dan guard.
- Shell responsive.
- Sidebar desktop dan bottom navigation mobile.
- Design tokens.
- Loading, empty, error, success states.

### Fase 2, master data

- Florist.
- Kategori.
- Produk.
- Validasi dan Firestore Rules.

### Fase 3, operasional

- Stok.
- Draft Pesanan.
- Transaksi.
- Konversi draft ke transaksi.

### Fase 4, publikasi landing

- Etalase.
- Sinkronisasi kategori.
- Tautan sosial.
- Preview dan publish state.

### Fase 5, laporan

- Rekap transaksi.
- Rekap draft.
- Filter tanggal.
- Export hanya bila disetujui.

### Fase 6, hardening

- Firestore Rules test.
- Audit log.
- Responsive QA.
- Keyboard QA.
- Validasi akses role.
- Build production.

## 9. Acceptance criteria

- Admin anonim tidak dapat membuka data operasional.
- Login, logout, dan route guard berfungsi.
- Semua shortcut dashboard membuka halaman aktual.
- CRUD master data memiliki validasi dan feedback.
- Tidak ada stok negatif tanpa aturan eksplisit.
- Draft dapat disimpan dan dikonversi sesuai aturan bisnis.
- Rekap menghitung transaksi nyata.
- Perubahan etalase tampil di landing hanya ketika aktif.
- Tautan sosial valid dan dapat dibuka.
- Semua halaman usable pada mobile dan desktop.
- Semua kontrol dapat digunakan dengan keyboard.
- Tidak ada tombol mati, data palsu, statistik contoh, atau URL placeholder di production.

## 10. Keputusan yang masih diperlukan

1. Apakah CMS dibuat sebagai aplikasi terpisah atau bagian dari project landing?
2. Role final: hanya satu admin atau owner/admin/florist?
3. Status transaksi yang diperlukan.
4. Aturan stok aktual: reservasi saat draft, deduksi saat konfirmasi, release saat reject. Konfirmasi apakah dipertahankan pada CMS web.
5. Apakah harga tampil di landing dan transaksi?
6. Produk dan etalase pada aplikasi Flutter saat ini terpisah. Konfirmasi apakah CMS web mempertahankan pemisahan tersebut.
7. Apakah upload gambar dipindah dari Base64 ke Firebase Storage?
8. Export Excel sudah tersedia di aplikasi Flutter. Konfirmasi apakah CMS web memerlukan Excel, CSV, atau PDF.
9. Apakah `Side Part` tetap menjadi kanal aktif?
10. Apakah nama brand admin tetap `Kasir X.Clusive Gift`?

## 11. Arah visual

Reading this as: CMS kasir florist untuk owner dan staf toko, dalam visual teal-cream-gold yang hangat dan operasional, dial **ENERGY 2 / RHYTHM 2 / MOTION 1**.

- Teal: identitas dan aksi utama.
- Cream: surface admin yang tidak melelahkan mata.
- Gold: penanda brand dan highlight terbatas.
- Tipografi sans-serif: dipilih untuk pembacaan cepat pada tabel dan input.
- Kartu dashboard: dipakai untuk ringkasan cepat, bukan semua konten.
- Shadow ringan: hanya untuk memisahkan panel dari background.
- Motion minimal: menjaga fokus saat kasir bekerja.
