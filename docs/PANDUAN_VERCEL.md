# Dive Center Resto di Vercel + Neon

Versi ini menjalankan **kode yang sama persis** dengan versi Apps Script (`src/Code.gs`, `src/Index.html`, `src/Css.html`, `src/Js.html`).
Bedanya hanya tempat menyimpan data: Google Sheet diganti database **Neon Postgres**, dan halaman dibuka dari **Vercel**.
Setiap perubahan di `src/` otomatis berlaku di kedua versi.

## Cara kerja singkat

| Apps Script | Vercel + Neon |
|---|---|
| Sheet `AKUN`, `MENU`, `JURNAL`, … | Tabel `akun`, `menu`, `jurnal`, … (kolom sama, huruf kecil) |
| `google.script.run` | `POST /api/gas` (lihat `scripts/build-vercel.js`) |
| LockService | kunci Postgres (`pg_advisory_xact_lock`), satu transaksi per permintaan |
| CacheService (sesi login) | tabel `sesi` (berlaku 6 jam) |
| PropertiesService | tabel `properti` |
| Pengecekan struk yang belum dijurnal, tengah malam | Vercel Cron `/api/cron` (± 00:15 WITA) |
| Sinkron dari sheet admin DC RESTO 2026 | sheet admin **mengirim** ke `/api/sinkron` (`tools/MenuSheetAdminVercel.gs`) |

`lib/runtime.js` menjalankan `Code.gs` dengan "Google Sheet tiruan" di memori: isi tabel dimuat, kode dijalankan,
lalu baris yang ditambah/diubah/dihapus ditulis balik ke Postgres.

## Pasang (sekali)

1. **Vercel**: buka vercel.com → *Add New… → Project* → pilih repo `AgungSwn/dc-resto` → *Import*.
   Pengaturan build tidak perlu diubah (sudah diatur di `vercel.json`).
2. Di layar yang sama buka **Environment Variables**, tambahkan:
   - `DATABASE_URL` = alamat koneksi database Neon (proyek **dc-resto**).
3. Klik **Deploy**. Setelah selesai, aplikasi ada di alamat `https://<nama-proyek>.vercel.app`.

## Pindahkan data dari Google Sheet

1. Buka Google Sheet aplikasi → *Ekstensi → Apps Script*.
2. Tambah file skrip baru `PindahKeVercel`, tempel isi `tools/PindahKeVercel.gs`.
3. Isi `ALAMAT_VERCEL` dan `KUNCI_IMPOR`, simpan, pilih fungsi `pindahkanKeVercel`, klik **Jalankan**.
4. Log menampilkan jumlah baris tiap sheet dan "SELESAI".

Boleh dijalankan ulang kapan saja: data di Vercel selalu diganti dengan isi Google Sheet saat itu
(jadi data yang diinput di Vercel sebelum impor akan tertimpa). PIN pengguna tetap sama.

## Sinkron dari sheet admin DC RESTO 2026 (opsional)

Ganti isi skrip di sheet admin dengan `tools/MenuSheetAdminVercel.gs`, isi `ALAMAT_VERCEL` dan `KUNCI_SINKRON`.
Menu *Kirim ke aplikasi sekarang* mengirim tab JURNAL; *Pasang kirim otomatis* mengirim tiap 15 menit.

## Uji di komputer sendiri

```
DATABASE_URL=postgres://... npm run test:vercel   # bandingkan hasil Postgres vs Google Sheet tiruan, lalu uji browser
DATABASE_URL=postgres://... npm run dev           # buka http://localhost:3000
```
