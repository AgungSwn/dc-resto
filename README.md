# Dive Center Resto — Aplikasi Akuntansi

Aplikasi pencatatan akuntansi untuk **Dive Center Resto, Nusa Penida**.
Dibangun dengan **Google Apps Script** dan **Google Sheet** sebagai database.
Bisa dibuka di HP (portrait & landscape) dan laptop.

**Buka aplikasi:** [https://agungswn.github.io/dc-resto/](https://agungswn.github.io/dc-resto/)  
Alamat langsung (Apps Script): [script.google.com/…/exec](https://script.google.com/macros/s/AKfycbxLvv4j-rXGofcjWnm8OhlTLZMAra1ghMC1Wx4FDNiriUm01LyTqynmkm0cYIOjuLtB/exec)

**Versi Vercel + Neon:** kode yang sama juga bisa berjalan di Vercel dengan database Neon Postgres, tanpa Google Sheet.
Lihat [docs/PANDUAN_VERCEL.md](docs/PANDUAN_VERCEL.md).

Di HP, buka alamat GitHub di atas lalu pilih **Tambahkan ke layar utama**: aplikasi muncul dengan ikon logo resto.

![POS di laptop](docs/screenshots/04_pos_laptop.png)

## Fitur

| Tab | Isi |
|---|---|
| **POS** | Grid menu, keranjang, diskon, bayar Tunai/EDC/QRIS/Transfer/Bon, struk (thermal 58 mm, WhatsApp, PDF), void, Tutup Kasir harian. Aktif setelah daftar menu diisi. |
| **Jurnal Umum** | Daftar jurnal (satu baris per transaksi: Tanggal · OPR · Keterangan · Debit · Kredit · Jumlah; cari keterangan/nominal, urutan, halaman), **Konfirmasi Omset** POS, **Input jurnal** (1 akun debit + 1 akun kredit + jumlah, seperti NPDC), Penjualan Harian (sementara sebelum POS aktif), jurnal manual, Pembelian Alkohol, Stok Opname. |
| **Buku Besar** | Mutasi per akun dengan saldo berjalan, plus **Buku Pembantu**: piutang pelanggan, piutang karyawan, hutang supplier, saham per pemegang saham. |
| **Laba Rugi** | Bagian 1 usaha halal (Pendapatan, HPP dari stok opname, Beban, Zakat Mal, Laba Bersih). Bagian 2 Perhitungan Hasil Alkohol, terpisah. |
| **Neraca** | Aktiva vs passiva dengan penanda seimbang; Dana Hasil Alkohol (305) ditampilkan terpisah. |
| **Pengaturan** | Profil resto, bagan akun, menu dengan foto (unggah/kamera, otomatis diperkecil; impor dari Excel), kontak, saldo awal, pengguna & PIN, log aktivitas. |

### Sinkron Google Sheet admin (masa uji paralel)

Selama masa uji paralel, admin tetap menginput jurnal di Google Sheet **DC RESTO 2026** (tab JURNAL, format lama).
Fungsi `sinkronGS` menyalinnya ke Jurnal Umum aplikasi sebagai pasangan debit–kredit (sumber **SINKRON GS**):

- Jalankan `pasangTriggerSinkronGS` sekali dari editor Apps Script → sinkron otomatis tiap 15 menit. `hentikanSinkronGS` untuk berhenti.
- Google Sheet admin adalah sumber utama: baris yang diubah/dihapus di sana ikut berubah/terhapus di aplikasi; jurnal SINKRON GS tidak bisa diedit dari aplikasi.
- Jurnal yang dibuat di aplikasi (POS, input jurnal, penjualan harian) tidak tersentuh.
- Baris yang tidak seimbang atau akunnya tidak dikenal dilewati dan ditampilkan di Daftar jurnal; tombol **Sinkron sekarang** tersedia di sana.
- Menu **Dive Center Resto** muncul di toolbar sheet RESTO DC (sinkron sekarang, status, pasang/hentikan sinkron otomatis).
- Di sheet admin DC RESTO 2026: pasang `tools/MenuSheetAdmin.gs` (Ekstensi → Apps Script) untuk menu **Kirim ke aplikasi sekarang**. Tombol ini memanggil aplikasi web `?aksi=sinkron`, yang hanya menjalankan sinkron (tidak menerima data dari luar).

### Aturan penting

- **Satu transaksi = satu akun debit + satu akun kredit** (model NPDC). Jurnal halal (JU) atau alkohol (AL) ditentukan otomatis dari akun yang dipilih. Omset POS juga dicatat per pasangan: omset, service, dan PB1 terpisah.

- **Omset POS dikonfirmasi dulu sebelum masuk Jurnal Umum**: Tutup Kasir (atau otomatis tengah malam) hanya membuat *rekap* berstatus **Menunggu konfirmasi**, dipisah tunai (112) / non-tunai (113) / bon (130). Operator, SPV, atau Admin membuka **Jurnal Umum › Konfirmasi Omset**, menyesuaikan bila perlu, lalu menekan **Konfirmasi**; baru saat itu jurnal JU/AL tertulis.
  - *Selisih uang fisik*: isi uang yang benar-benar ada di laci → kekurangan otomatis ke 691 Beban Lainnya, kelebihan ke 403 Pendapatan Lainnya (jurnal alkohol: ke 410).
  - *Potongan EDC/QRIS*: isi dana yang masuk bank → potongan otomatis ke 690 Beban Administrasi (jurnal alkohol: 410).
  - *Edit bebas*: akun, kontak, nominal, dan baris jurnal bisa diubah; jurnal harus seimbang.
  - Void struk yang rekapnya masih menunggu cukup mengeluarkan struk dari rekap; setelah dikonfirmasi, void membuat jurnal koreksi. SPV/Admin bisa **membatalkan rekap** agar struk bisa ditutup kasir ulang.
- **Alkohol dipisah** (pertimbangan halal–haram): jurnal halal `JU-xxxxx`, jurnal alkohol `AL-xxxxx`; akun alkohol tidak bisa dipakai di jurnal halal. Hasil alkohol terkumpul di akun **305 Dana Hasil Alkohol**, tidak masuk Laba Bersih maupun dasar zakat. Kas tetap satu, tiap mutasi bertanda kelompok.
- **Tab JURNAL satu baris per transaksi** (seperti NPDC): ID, Tanggal, OPR, Keterangan, Akun Debit, Akun Kredit, Jumlah, dst. Jurnal dengan banyak akun disimpan sebagai beberapa baris pasangan dengan ID yang sama. Sheet format lama diubah otomatis saat aplikasi pertama dibuka (cadangan disimpan di tab `JURNAL_LAMA_<tanggal>`), atau jalankan `migrasiJurnalSatuBaris` dari editor.
- **5 peran**: Kasir, Operator, Spv, Admin, Pemilik. Login dengan PIN; hak akses dicek di server.
- **Pajak PB1 & service** sudah disiapkan (akun 220, 221), tarif awal 0%.
- **Extra Charge** (kartu bank) (Pengaturan → Profil resto): otomatis ditambahkan setelah pajak untuk cara bayar EDC / Kartu. Dijurnal terpisah ke 403 Pendapatan Lainnya (bagian alkohol ke 410).
- Bagan akun awal: 53 akun dari Excel `DC_RESTO_AGU_2026` + 152 Persediaan Alkohol, 220, 221, 305.
- Tampilan: hijau lumut & silver, font Poppins, logo Emblem Pantai.

## Struktur repositori

```
src/            kode Apps Script (yang dipasang ke Google)
  Code.gs         server: setup, login, jurnal, POS, laporan
  Index.html      kerangka halaman
  Css.html        tampilan (responsif 3 ukuran layar)
  Js.html         logika tampilan
  appsscript.json manifest (zona waktu WITA, aplikasi web)
test/           pengujian
  test.js         uji logika akuntansi (neraca seimbang, HPP, pemisahan alkohol, rekap POS)
  gasmock.js      simulasi lingkungan Google Apps Script
  e2e.js          uji ujung-ke-ujung di browser (Playwright)
docs/           panduan pasang dan cuplikan layar
index.html      pembungkus GitHub Pages (memuat aplikasi Apps Script layar penuh)
manifest.webmanifest, icon*  ikon & data untuk "Tambahkan ke layar utama"
```

## Pasang

### Cara A — salin-tempel (tanpa alat tambahan)

Ikuti [docs/PANDUAN_PASANG.md](docs/PANDUAN_PASANG.md). Ringkasnya:

1. Buat Google Sheet baru → **Ekstensi → Apps Script**.
2. Tempel `src/Code.gs`, lalu buat file HTML `Index`, `Css`, `Js` dari folder `src/`.
3. Jalankan fungsi `setup` sekali, lalu `pasangTriggerTutupKasir`.
4. **Terapkan → Deployment baru → Aplikasi web** (Jalankan sebagai: Saya, Akses: Siapa saja).
5. Login aktif (`TANPA_LOGIN = false` di `src/Code.gs`). Login awal: kode **ADM**, PIN **123456**; segera ganti PIN dari menu akun. Untuk mode pengembangan tanpa login, ubah ke `true`.

### Cara B — dengan clasp (langsung dari repositori)

```bash
npm install
npx clasp login
# buat Google Sheet, buka Ekstensi → Apps Script, salin Script ID dari Setelan Proyek
cp .clasp.json.example .clasp.json   # isi scriptId
npx clasp push
```

Lalu jalankan `setup` dan `pasangTriggerTutupKasir` dari editor Apps Script, dan buat deployment aplikasi web.
Untuk pembaruan berikutnya: `npm run push`, lalu **Kelola deployment → Versi baru**.

## Pengujian

```bash
npm test            # uji logika akuntansi (tanpa Google)
npx playwright install chromium
npm run test:e2e    # uji tampilan + server tersimulasi di laptop, HP portrait, HP landscape, tablet
```

## Cuplikan

| Neraca | HP portrait | HP landscape |
|---|---|---|
| ![Neraca](docs/screenshots/07_neraca_laptop.png) | ![Keranjang HP](docs/screenshots/11_hp_portrait_keranjang.png) | ![POS landscape](docs/screenshots/10_hp_landscape_pos.png) |
