/**
 * DIVE CENTER RESTO — Aplikasi Akuntansi Resto
 * Nusa Penida · Google Apps Script + Google Sheet
 *
 * Cara pasang singkat:
 * 1. Buat Google Sheet baru → Ekstensi → Apps Script.
 * 2. Tempel file Code.gs, Index.html, Css.html, Js.html.
 * 3. Jalankan fungsi setup() sekali (izinkan akses).
 * 4. Jalankan pasangTriggerTutupKasir() sekali (draf rekap otomatis tengah malam, tetap perlu konfirmasi).
 * 5. Deploy → Deployment baru → Aplikasi web (Jalankan sebagai: Saya, Akses: Siapa saja).
 * Login awal: kode ADM, PIN 123456 → segera ganti PIN.
 */

// ===================== KONFIGURASI =====================
var TZ = 'Asia/Makassar'; // WITA (Bali / Nusa Penida)

// MODE PENGEMBANGAN: true = aplikasi langsung terbuka tanpa login (masuk sebagai ADMIN,
// peran bisa diganti dari menu akun untuk mencoba tampilan tiap peran).
// Ubah ke false saat aplikasi siap dipakai, lalu terbitkan ulang (Kelola deployment → Versi baru).
var TANPA_LOGIN = false;

var SH = {
  AKUN: ['Kode', 'Nama', 'SaldoNormal', 'Pos', 'Golongan', 'Kelompok', 'Aktif'],
  MENU: ['ID', 'Nama', 'Kategori', 'Harga', 'Kelompok', 'Aktif'],
  MENU_FOTO: ['ID', 'Foto'],
  POS_TRANSAKSI: ['No', 'Tanggal', 'Jam', 'OPR', 'Meja', 'KodePelanggan', 'SubHalal', 'SubAlkohol', 'Diskon',
    'NetHalal', 'NetAlkohol', 'PajakHalal', 'PajakAlkohol', 'ServHalal', 'ServAlkohol', 'Total', 'Metode',
    'Dibayar', 'Kembali', 'Status', 'TanggalRekap', 'Catatan', 'NamaPelanggan', 'NoHP', 'ChargeHalal', 'ChargeAlkohol', 'ChargePersen'],
  POS_DETAIL: ['No', 'IDMenu', 'Nama', 'Kelompok', 'Qty', 'Harga', 'Subtotal', 'Catatan'],
  // Satu baris = satu transaksi (seperti NPDC): akun debit, akun kredit, jumlah.
  JURNAL: ['ID', 'Tanggal', 'OPR', 'Keterangan', 'AkunDebit', 'NamaDebit', 'KontakDebit', 'AkunKredit', 'NamaKredit',
    'KontakKredit', 'Jumlah', 'Kelompok', 'Sumber', 'Ref', 'DibuatPada'],
  KONTAK: ['Kode', 'Nama', 'Jenis', 'Alamat', 'Bank', 'NoRek', 'AtasNama', 'Aktif'],
  // Database pelanggan POS (kunci = nomor HP format 62…). Jumlah kunjungan & belanja dihitung dari POS_TRANSAKSI.
  PELANGGAN: ['NoHP', 'Nama', 'Pertama', 'Terakhir'],
  STOK_OPNAME: ['Tanggal', 'NamaBarang', 'Satuan', 'Qty', 'Harga', 'Total', 'Kelompok'],
  SALDO_AWAL: ['Kode', 'Kontak', 'Saldo'],
  PENGGUNA: ['Kode', 'Nama', 'Peran', 'PinHash', 'Aktif'],
  PENGATURAN: ['Kunci', 'Nilai'],
  LOG: ['Waktu', 'User', 'Aksi', 'Detail'],
  // Rekap Tutup Kasir yang menunggu konfirmasi sebelum masuk Jurnal Umum
  REKAP_KASIR: ['ID', 'Tanggal', 'Status', 'Struk', 'DataSistem', 'DataFinal', 'Jurnal', 'DibuatOleh', 'DibuatPada',
    'DikonfirmasiOleh', 'DikonfirmasiPada', 'Catatan']
};

// Kolom yang harus disimpan sebagai teks (supaya tanggal tidak diubah otomatis oleh Sheet)
var TEKS = {
  AKUN: ['Kode'], MENU: ['ID'], MENU_FOTO: ['ID'], POS_TRANSAKSI: ['No', 'Tanggal', 'Jam', 'TanggalRekap', 'KodePelanggan', 'NoHP'],
  PELANGGAN: ['NoHP', 'Pertama', 'Terakhir'],
  POS_DETAIL: ['No', 'IDMenu'], JURNAL: ['ID', 'Tanggal', 'AkunDebit', 'KontakDebit', 'AkunKredit', 'KontakKredit', 'Ref', 'DibuatPada'],
  KONTAK: ['Kode', 'NoRek'], STOK_OPNAME: ['Tanggal'], SALDO_AWAL: ['Kode', 'Kontak'],
  PENGGUNA: ['Kode'], PENGATURAN: ['Kunci', 'Nilai'], LOG: ['Waktu'],
  REKAP_KASIR: ['ID', 'Tanggal', 'Struk', 'Jurnal', 'DibuatPada', 'DikonfirmasiPada']
};

var PERAN = ['KASIR', 'OPERATOR', 'SPV', 'ADMIN', 'PEMILIK'];

var IZIN = {
  bootstrap: PERAN,
  gantiPin: PERAN,
  posSimpan: ['KASIR', 'SPV', 'ADMIN'],
  posVoid: ['SPV', 'ADMIN'],
  posTutupKasir: ['KASIR', 'SPV', 'ADMIN'],
  posKonfirmasiDaftar: ['OPERATOR', 'SPV', 'ADMIN', 'PEMILIK'],
  posKonfirmasi: ['OPERATOR', 'SPV', 'ADMIN'],
  posBatalRekap: ['SPV', 'ADMIN'],
  posDaftar: ['KASIR', 'SPV', 'ADMIN', 'PEMILIK'],
  posStruk: ['KASIR', 'SPV', 'ADMIN', 'PEMILIK'],
  posLaporan: ['KASIR', 'OPERATOR', 'SPV', 'ADMIN', 'PEMILIK'],
  posHapus: ['ADMIN'],
  pelangganDaftar: ['KASIR', 'SPV', 'ADMIN', 'PEMILIK'],
  jurnalSimpan: ['OPERATOR', 'SPV', 'ADMIN'],
  jurnalHapus: ['OPERATOR', 'SPV', 'ADMIN'],
  jurnalDaftar: ['OPERATOR', 'SPV', 'ADMIN', 'PEMILIK'],
  jurnalAmbil: ['OPERATOR', 'SPV', 'ADMIN', 'PEMILIK'],
  jurnalPola: ['OPERATOR', 'SPV', 'ADMIN'],
  sinkronSekarang: ['OPERATOR', 'SPV', 'ADMIN'],
  sinkronStatus: ['OPERATOR', 'SPV', 'ADMIN', 'PEMILIK'],
  penjualanHarian: ['OPERATOR', 'SPV', 'ADMIN'],
  pembelianAlkohol: ['OPERATOR', 'SPV', 'ADMIN'],
  bukuBesar: ['OPERATOR', 'SPV', 'ADMIN', 'PEMILIK'],
  bukuPembantu: ['OPERATOR', 'SPV', 'ADMIN', 'PEMILIK'],
  kartuKontak: ['OPERATOR', 'SPV', 'ADMIN', 'PEMILIK'],
  laporan: ['SPV', 'ADMIN', 'PEMILIK'],
  stokDaftar: ['OPERATOR', 'SPV', 'ADMIN', 'PEMILIK'],
  stokSimpan: ['OPERATOR', 'SPV', 'ADMIN'],
  akunSimpan: ['ADMIN'],
  menuSimpan: ['ADMIN'],
  menuHapus: ['ADMIN'],
  menuImpor: ['ADMIN'],
  menuFoto: PERAN,
  kontakSimpan: ['ADMIN'],
  saldoAwalDaftar: ['ADMIN', 'PEMILIK'],
  saldoAwalSimpan: ['ADMIN'],
  pengaturanSimpan: ['ADMIN'],
  penggunaDaftar: ['ADMIN', 'PEMILIK'],
  penggunaSimpan: ['ADMIN', 'PEMILIK'],
  logDaftar: ['ADMIN', 'PEMILIK']
};

// Bagan akun awal (dari sheet KODE Excel DC_RESTO_AGU_2026 + akun baru 152, 220, 221, 305)
// [Kode, Nama, SaldoNormal, Golongan, Kelompok]
var COA = [
  ['112', 'KAS KECIL', 'DEBIT', 'ASET_LANCAR', 'UMUM'],
  ['113', 'KAS BANK', 'DEBIT', 'ASET_LANCAR', 'UMUM'],
  ['130', 'PIUTANG DAGANG', 'DEBIT', 'ASET_LANCAR', 'UMUM'],
  ['135', 'CAD KERUGIAN PIUTANG', 'KREDIT', 'ASET_LANCAR', 'HALAL'],
  ['138', 'PIUTANG KARYAWAN', 'DEBIT', 'ASET_LANCAR', 'HALAL'],
  ['139', 'PIUTANG DC', 'DEBIT', 'ASET_LANCAR', 'HALAL'],
  ['140', 'PERSEDIAAN', 'DEBIT', 'PERSEDIAAN', 'HALAL'],
  ['141', 'PEMBELIAN TUNAI', 'DEBIT', 'PEMBELIAN', 'HALAL'],
  ['142', 'PEMBELIAN KREDIT', 'DEBIT', 'PEMBELIAN', 'HALAL'],
  ['151', 'PEMBELIAN ALKOHOL', 'DEBIT', 'PEMBELIAN', 'ALKOHOL'],
  ['152', 'PERSEDIAAN ALKOHOL', 'DEBIT', 'PERSEDIAAN', 'ALKOHOL'],
  ['165', 'SEWA DIBAYAR DIMUKA', 'DEBIT', 'ASET_LANCAR', 'HALAL'],
  ['172', 'GEDUNG', 'DEBIT', 'ASET_TETAP', 'HALAL'],
  ['173', 'KENDARAAN', 'DEBIT', 'ASET_TETAP', 'HALAL'],
  ['174', 'PERALATAN DAPUR', 'DEBIT', 'ASET_TETAP', 'HALAL'],
  ['175', 'PERALATAN UMUM', 'DEBIT', 'ASET_TETAP', 'HALAL'],
  ['176', 'AKTIVA LAINNYA', 'DEBIT', 'ASET_TETAP', 'HALAL'],
  ['182', 'AP GEDUNG', 'KREDIT', 'AKUM_PENY', 'HALAL'],
  ['183', 'AP KENDARAAN', 'KREDIT', 'AKUM_PENY', 'HALAL'],
  ['184', 'AP PERALATAN DAPUR', 'KREDIT', 'AKUM_PENY', 'HALAL'],
  ['185', 'AP PERALATAN UMUM', 'KREDIT', 'AKUM_PENY', 'HALAL'],
  ['186', 'AP AKTIVA LAINNYA', 'KREDIT', 'AKUM_PENY', 'HALAL'],
  ['210', 'HUTANG MODAL', 'KREDIT', 'HUTANG', 'HALAL'],
  ['211', 'HUTANG USAHA', 'KREDIT', 'HUTANG', 'UMUM'],
  ['212', 'HUTANG PAK RAKA', 'KREDIT', 'HUTANG', 'HALAL'],
  ['219', 'PENDAPATAN DITERIMA DIMUKA', 'KREDIT', 'HUTANG', 'HALAL'],
  ['220', 'HUTANG PAJAK RESTORAN (PB1)', 'KREDIT', 'HUTANG', 'UMUM'],
  ['221', 'HUTANG SERVICE', 'KREDIT', 'HUTANG', 'UMUM'],
  ['300', 'MODAL SAHAM', 'KREDIT', 'MODAL', 'HALAL'],
  ['301', 'AGIO SAHAM', 'KREDIT', 'MODAL', 'HALAL'],
  ['302', 'MODAL PENGEMBANGAN', 'KREDIT', 'MODAL', 'HALAL'],
  ['303', 'LABA DITAHAN', 'KREDIT', 'MODAL', 'HALAL'],
  ['304', 'LABA BERJALAN', 'KREDIT', 'MODAL', 'HALAL'],
  ['305', 'DANA HASIL ALKOHOL', 'KREDIT', 'DANA_ALKOHOL', 'ALKOHOL'],
  ['401', 'PENJUALAN TUNAI', 'KREDIT', 'PENDAPATAN', 'HALAL'],
  ['402', 'PENJUALAN KREDIT', 'KREDIT', 'PENDAPATAN', 'HALAL'],
  ['403', 'PENDAPATAN LAINNYA', 'KREDIT', 'PENDAPATAN', 'HALAL'],
  ['410', 'PENJUALAN ALKOHOL', 'KREDIT', 'PENDAPATAN', 'ALKOHOL'],
  ['601', 'BEBAN GAJI KARYAWAN', 'DEBIT', 'BEBAN', 'HALAL'],
  ['602', 'BEBAN BTK', 'DEBIT', 'BEBAN', 'HALAL'],
  ['611', 'BEBAN RETRIBUSI', 'DEBIT', 'BEBAN', 'HALAL'],
  ['613', 'BEBAN TRANSPORTASI', 'DEBIT', 'BEBAN', 'HALAL'],
  ['614', 'BEBAN PENGIRIMAN', 'DEBIT', 'BEBAN', 'HALAL'],
  ['616', 'BEBAN PAJAK', 'DEBIT', 'BEBAN', 'HALAL'],
  ['617', 'BEBAN SEWA', 'DEBIT', 'BEBAN', 'HALAL'],
  ['652', 'BEBAN LATI', 'DEBIT', 'BEBAN', 'HALAL'],
  ['653', 'BEBAN PERLENGKAPAN', 'DEBIT', 'BEBAN', 'HALAL'],
  ['654', 'BEBAN PENY GEDUNG', 'DEBIT', 'BEBAN', 'HALAL'],
  ['655', 'BEBAN PENY KENDARAAN', 'DEBIT', 'BEBAN', 'HALAL'],
  ['656', 'BEBAN PENY PERALATAN KANTOR', 'DEBIT', 'BEBAN', 'HALAL'],
  ['657', 'BEBAN PERBAIKAN', 'DEBIT', 'BEBAN', 'HALAL'],
  ['658', 'BEBAN PENY PERALATAN UMUM', 'DEBIT', 'BEBAN', 'HALAL'],
  ['661', 'BEBAN ENTERTAINT', 'DEBIT', 'BEBAN', 'HALAL'],
  ['662', 'BEBAN CICILAN', 'DEBIT', 'BEBAN', 'HALAL'],
  ['690', 'BEBAN ADMINISTRASI', 'DEBIT', 'BEBAN', 'HALAL'],
  ['691', 'BEBAN LAINNYA', 'DEBIT', 'BEBAN', 'HALAL'],
  ['700', 'ZAKAT MAL', 'DEBIT', 'ZAKAT', 'HALAL']
];

var GOL_NERACA = ['ASET_LANCAR', 'PERSEDIAAN', 'ASET_TETAP', 'AKUM_PENY', 'HUTANG', 'MODAL', 'DANA_ALKOHOL'];
var GOL_AKTIVA = ['ASET_LANCAR', 'PERSEDIAAN', 'ASET_TETAP', 'AKUM_PENY'];

// Buku pembantu: jenis kontak → akun induk
var PEMBANTU = {
  CS: { nama: 'Piutang Pelanggan', akun: ['130'] },
  KR: { nama: 'Piutang Karyawan', akun: ['138'] },
  SP: { nama: 'Hutang Supplier', akun: ['211'] },
  SH: { nama: 'Saham / Modal Pemegang Saham', akun: ['300', '302'] }
};

var PENGATURAN_AWAL = {
  NAMA_RESTO: 'Dive Center Resto',
  ALAMAT: 'Nusa Penida',
  TAGLINE: 'Coffee · Sea · Kitchen',
  MULAI_BUKU: '',
  TARIF_PB1: '0',
  TARIF_SERVICE: '0',
  CATATAN_STRUK: 'Thank you · Terima kasih',
  NO_JU: '0', NO_AL: '0', NO_POS: '0', SALT: ''
};

// ===================== WEB APP =====================
function doGet(e) {
  // Tombol "Kirim ke aplikasi" di Google Sheet admin DC RESTO 2026 memanggil ?aksi=sinkron
  if (e && e.parameter && e.parameter.aksi === 'sinkron') return sinkronLewatWeb_();
  ensureSetup_();
  return HtmlService.createTemplateFromFile('Index').evaluate()
    .setTitle('Dive Center Resto')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function include(nama) {
  return HtmlService.createHtmlOutputFromFile(nama).getContent();
}

// ===================== SETUP =====================
function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(SH).forEach(function (nama) {
    var sh = ss.getSheetByName(nama) || ss.insertSheet(nama);
    var head = SH[nama];
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold')
        .setBackground('#3B4A22').setFontColor('#FFFFFF');
      sh.setFrozenRows(1);
    }
    (TEKS[nama] || []).forEach(function (kol) {
      var c = head.indexOf(kol) + 1;
      if (c > 0) sh.getRange(1, c, sh.getMaxRows(), 1).setNumberFormat('@');
    });
  });
  var akun = ss.getSheetByName('AKUN');
  if (akun.getLastRow() < 2) {
    akun.getRange(2, 1, COA.length, 7).setValues(COA.map(function (r) {
      return [r[0], r[1], r[2], posDari_(r[3]), r[3], r[4], 'YA'];
    }));
  }
  var set = ss.getSheetByName('PENGATURAN');
  var ada = {};
  if (set.getLastRow() > 1) set.getRange(2, 1, set.getLastRow() - 1, 1).getValues().forEach(function (r) { ada[r[0]] = 1; });
  var baru = [];
  Object.keys(PENGATURAN_AWAL).forEach(function (k) {
    if (!ada[k]) {
      var v = PENGATURAN_AWAL[k];
      if (k === 'SALT') v = Utilities.getUuid();
      if (k === 'MULAI_BUKU') v = hariIni_();
      baru.push([k, v]);
    }
  });
  if (baru.length) set.getRange(set.getLastRow() + 1, 1, baru.length, 2).setValues(baru);
  var user = ss.getSheetByName('PENGGUNA');
  if (user.getLastRow() < 2) {
    user.appendRow(['ADM', 'Administrator', 'ADMIN', hashPin_('123456', getSet_('SALT')), 'YA']);
  }
  var def = ss.getSheetByName('Sheet1') || ss.getSheetByName('Lembar1');
  if (def && def.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(def);
  PropertiesService.getScriptProperties().setProperty('SETUP_OK', '1');
  return 'Setup selesai. Login awal: ADM / 123456';
}

function ensureSetup_() {
  if (PropertiesService.getScriptProperties().getProperty('SETUP_OK') !== '1' || !sheet_('MENU_FOTO') || !sheet_('REKAP_KASIR') || !sheet_('PELANGGAN')) setup();
  if (PropertiesService.getScriptProperties().getProperty('JURNAL_SATU_BARIS') !== '1') migrasiJurnalSatuBaris();
  if (PropertiesService.getScriptProperties().getProperty('SKEMA_POS') !== '5') lengkapiJudulKolom_('POS_TRANSAKSI');
}

/** Sheet lama: tambahkan judul kolom baru (mis. NamaPelanggan) di ujung kanan baris judul. */
function lengkapiJudulKolom_(nama) {
  var sh = sheet_(nama), head = SH[nama];
  if (sh && sh.getLastRow() > 0) {
    var ada = sh.getRange(1, 1, 1, head.length).getValues()[0];
    head.forEach(function (h, i) { if (!ada[i]) sh.getRange(1, i + 1).setValues([[h]]); });
  }
  if (nama === 'POS_TRANSAKSI') PropertiesService.getScriptProperties().setProperty('SKEMA_POS', '5');
}

function pasangTriggerTutupKasir() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'tutupKasirOtomatis') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('tutupKasirOtomatis').timeBased().everyDays(1).atHour(0).nearMinute(15).inTimezone(TZ).create();
  return 'Trigger rekap otomatis tengah malam terpasang.';
}

function posDari_(gol) {
  return GOL_NERACA.indexOf(gol) >= 0 ? 'NERACA' : 'LABA RUGI';
}

// ===================== UTIL SHEET =====================
var _cache = {};
function sheet_(nama) { return SpreadsheetApp.getActiveSpreadsheet().getSheetByName(nama); }

function rows_(nama) {
  if (_cache[nama]) return _cache[nama];
  var out = bacaSheet_(nama, SH[nama]);
  // JURNAL disimpan satu baris per transaksi; kode lain membaca per sisi (debit / kredit).
  if (nama === 'JURNAL') out = pecahJurnal_(out);
  _cache[nama] = out;
  return out;
}

function bacaSheet_(nama, head) {
  var sh = sheet_(nama);
  var n = sh.getLastRow() - 1;
  var out = [];
  if (n > 0) {
    var vals = sh.getRange(2, 1, n, head.length).getValues();
    for (var i = 0; i < vals.length; i++) {
      var o = { _row: i + 2 };
      for (var j = 0; j < head.length; j++) {
        var v = vals[i][j];
        if (v instanceof Date) v = Utilities.formatDate(v, TZ, head[j] === 'Jam' ? 'HH:mm' : 'yyyy-MM-dd');
        o[head[j]] = v;
      }
      out.push(o);
    }
  }
  return out;
}

function append_(nama, objs) {
  if (nama === 'JURNAL') objs = pasangJurnal_(objs);
  if (!objs.length) return;
  var sh = sheet_(nama), head = SH[nama];
  var vals = objs.map(function (o) { return head.map(function (h) { return o[h] === undefined || o[h] === null ? '' : o[h]; }); });
  var start = sh.getLastRow() + 1;
  (TEKS[nama] || []).forEach(function (kol) {
    var c = head.indexOf(kol) + 1;
    if (c > 0) sh.getRange(start, c, vals.length, 1).setNumberFormat('@');
  });
  sh.getRange(start, 1, vals.length, head.length).setValues(vals);
  delete _cache[nama];
}

function updateRow_(nama, rowNum, obj) {
  var sh = sheet_(nama), head = SH[nama];
  sh.getRange(rowNum, 1, 1, head.length).setValues([head.map(function (h) { return obj[h] === undefined ? '' : obj[h]; })]);
  delete _cache[nama];
}

function deleteRows_(nama, rowNums) {
  var sh = sheet_(nama);
  rowNums = rowNums.filter(function (r, i) { return rowNums.indexOf(r) === i; }); // satu baris JURNAL = dua sisi
  rowNums.sort(function (a, b) { return b - a; });
  rowNums.forEach(function (r) { sh.deleteRow(r); });
  delete _cache[nama];
}

// ===================== JURNAL SATU BARIS =====================
/**
 * Sheet JURNAL: satu baris = satu transaksi (AkunDebit, AkunKredit, Jumlah).
 * Di dalam kode, jurnal tetap dibaca per sisi: {ID, Tanggal, OPR, Keterangan, Kode, NamaAkun, Debit, Kredit, Kontak, ...}.
 * pecahJurnal_: baris sheet → dua sisi. pasangJurnal_: sisi-sisi → baris sheet.
 */
var JURNAL_LAMA = ['ID', 'Tanggal', 'OPR', 'Keterangan', 'Kode', 'NamaAkun', 'Debit', 'Kredit', 'Kontak', 'Kelompok', 'Sumber', 'Ref', 'DibuatPada'];

function pecahJurnal_(rows) {
  var out = [];
  rows.forEach(function (r) {
    var n = Number(r.Jumlah) || 0;
    var dasar = function (kode, nama, kontak, d, k) {
      return { _row: r._row, ID: r.ID, Tanggal: r.Tanggal, OPR: r.OPR, Keterangan: r.Keterangan, Kode: String(kode), NamaAkun: nama,
        Debit: d, Kredit: k, Kontak: kontak, Kelompok: r.Kelompok, Sumber: r.Sumber, Ref: r.Ref, DibuatPada: r.DibuatPada };
    };
    if (String(r.AkunDebit) !== '') out.push(dasar(r.AkunDebit, r.NamaDebit, r.KontakDebit, n, 0));
    if (String(r.AkunKredit) !== '') out.push(dasar(r.AkunKredit, r.NamaKredit, r.KontakKredit, 0, n));
  });
  return out;
}

/** Sisi-sisi jurnal (dikelompokkan per ID) → baris sheet. Jurnal dengan banyak akun dipecah jadi beberapa pasangan. */
function pasangJurnal_(sisi) {
  var grup = {}, urut = [];
  sisi.forEach(function (s) {
    var id = String(s.ID);
    if (!grup[id]) { grup[id] = []; urut.push(id); }
    grup[id].push(s);
  });
  var out = [];
  urut.forEach(function (id) {
    var g = grup[id], h = g[0];
    var ambil = function (fld) {
      return g.filter(function (s) { return rp_(s[fld]) > 0; }).map(function (s) { return { s: s, sisa: rp_(s[fld]) }; });
    };
    var D = ambil('Debit'), K = ambil('Kredit'), i = 0, j = 0;
    var baris = function (d, k, n) {
      return { ID: h.ID, Tanggal: h.Tanggal, OPR: h.OPR, Keterangan: h.Keterangan,
        AkunDebit: d ? String(d.Kode) : '', NamaDebit: d ? d.NamaAkun : '', KontakDebit: d ? (d.Kontak || '') : '',
        AkunKredit: k ? String(k.Kode) : '', NamaKredit: k ? k.NamaAkun : '', KontakKredit: k ? (k.Kontak || '') : '',
        Jumlah: n, Kelompok: h.Kelompok, Sumber: h.Sumber, Ref: h.Ref, DibuatPada: h.DibuatPada };
    };
    while (i < D.length && j < K.length) {
      var n = Math.min(D[i].sisa, K[j].sisa);
      out.push(baris(D[i].s, K[j].s, n));
      D[i].sisa -= n; K[j].sisa -= n;
      if (!D[i].sisa) i++;
      if (!K[j].sisa) j++;
    }
    // jurnal tidak seimbang (seharusnya tidak terjadi): sisa tetap disimpan, tanpa lawan
    for (; i < D.length; i++) out.push(baris(D[i].s, null, D[i].sisa));
    for (; j < K.length; j++) out.push(baris(null, K[j].s, K[j].sisa));
  });
  return out;
}

/**
 * Ubah sheet JURNAL format lama (satu baris per akun) menjadi satu baris per transaksi.
 * Data lama disalin dulu ke sheet JURNAL_LAMA_<tanggal>. Aman dijalankan berulang.
 */
function migrasiJurnalSatuBaris() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = sheet_('JURNAL');
  var props = PropertiesService.getScriptProperties();
  if (!sh) return 'Sheet JURNAL belum ada.';
  var lastCol = Math.max(sh.getLastRow() ? JURNAL_LAMA.length : 0, 1);
  var head1 = sh.getLastRow() ? sh.getRange(1, 1, 1, lastCol).getValues()[0] : [];
  if (String(head1[4]) !== 'Kode') { props.setProperty('JURNAL_SATU_BARIS', '1'); return 'Sheet JURNAL sudah satu baris per transaksi.'; }
  var lama = bacaSheet_('JURNAL', JURNAL_LAMA);
  var n = lama.length;
  // cadangan
  var cad = ss.insertSheet('JURNAL_LAMA_' + Utilities.formatDate(new Date(), TZ, 'yyyyMMdd_HHmm'));
  var semua = sh.getRange(1, 1, n + 1, JURNAL_LAMA.length).getValues();
  cad.getRange(1, 1, semua.length, JURNAL_LAMA.length).setNumberFormat('@');
  cad.getRange(1, 1, semua.length, JURNAL_LAMA.length).setValues(semua);
  // tulis ulang
  var head = SH.JURNAL;
  var baru = pasangJurnal_(lama).map(function (o) { return head.map(function (h) { return o[h] === undefined || o[h] === null ? '' : o[h]; }); });
  sh.getRange(1, 1, n + 1, Math.max(head.length, JURNAL_LAMA.length)).clearContent();
  sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#3B4A22').setFontColor('#FFFFFF');
  if (baru.length) {
    (TEKS.JURNAL || []).forEach(function (kol) { var c = head.indexOf(kol) + 1; if (c > 0) sh.getRange(2, c, baru.length, 1).setNumberFormat('@'); });
    sh.getRange(2, 1, baru.length, head.length).setValues(baru);
  }
  delete _cache.JURNAL;
  props.setProperty('JURNAL_SATU_BARIS', '1');
  var pesan = 'Migrasi JURNAL: ' + n + ' baris lama → ' + baru.length + ' baris (satu per transaksi). Cadangan: ' + cad.getName() + '.';
  try { log_({ kode: 'SYSTEM' }, 'MIGRASI_JURNAL', { lama: n, baru: baru.length, cadangan: cad.getName() }); } catch (e) { }
  return pesan;
}

function getSet_(k) {
  var r = rows_('PENGATURAN').filter(function (x) { return x.Kunci === k; })[0];
  return r ? String(r.Nilai) : (PENGATURAN_AWAL[k] || '');
}

function setSet_(k, v) {
  var r = rows_('PENGATURAN').filter(function (x) { return x.Kunci === k; })[0];
  if (r) updateRow_('PENGATURAN', r._row, { Kunci: k, Nilai: String(v) });
  else append_('PENGATURAN', [{ Kunci: k, Nilai: String(v) }]);
}

function nomor_(kunci, prefix, panjang) {
  var n = Number(getSet_(kunci) || 0) + 1;
  setSet_(kunci, n);
  var s = String(n);
  while (s.length < panjang) s = '0' + s;
  return prefix + s;
}

function hariIni_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'); }
function sekarang_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss'); }
function rp_(n) { return Math.round(Number(n) || 0); }

function hashPin_(pin, salt) {
  var raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + '|' + pin, Utilities.Charset.UTF_8);
  return raw.map(function (b) { var h = (b & 0xff).toString(16); return h.length === 1 ? '0' + h : h; }).join('');
}

function log_(user, aksi, detail) {
  try {
    append_('LOG', [{ Waktu: sekarang_(), User: user ? user.kode : '-', Aksi: aksi, Detail: JSON.stringify(detail || {}).slice(0, 45000) }]);
  } catch (e) { /* log tidak boleh menggagalkan transaksi */ }
}

// ===================== API =====================
function login(kode, pin) {
  ensureSetup_();
  kode = String(kode || '').trim().toUpperCase();
  var u = rows_('PENGGUNA').filter(function (r) { return String(r.Kode).toUpperCase() === kode && r.Aktif === 'YA'; })[0];
  if (!u || u.PinHash !== hashPin_(String(pin || ''), getSet_('SALT'))) {
    return { ok: false, error: 'Kode atau PIN salah.' };
  }
  var user = { kode: String(u.Kode), nama: u.Nama, peran: u.Peran };
  var token = Utilities.getUuid();
  CacheService.getScriptCache().put('S_' + token, JSON.stringify(user), 21600);
  log_(user, 'LOGIN', {});
  return { ok: true, data: { token: token, user: user } };
}

function masukTanpaLogin(peran) {
  if (!TANPA_LOGIN) return { ok: false, error: 'Mode tanpa login tidak aktif.' };
  ensureSetup_();
  peran = PERAN.indexOf(peran) >= 0 ? peran : 'ADMIN';
  var user = { kode: 'DEV', nama: 'Mode Pengembangan', peran: peran, dev: true };
  var token = Utilities.getUuid();
  CacheService.getScriptCache().put('S_' + token, JSON.stringify(user), 21600);
  return { ok: true, data: { token: token, user: user } };
}

function logout(token) {
  CacheService.getScriptCache().remove('S_' + token);
  return { ok: true };
}

function api(req) {
  try {
    req = req || {};
    var raw = CacheService.getScriptCache().get('S_' + req.token);
    if (!raw) return { ok: false, error: 'Sesi berakhir, silakan login lagi.', relogin: true };
    var user = JSON.parse(raw);
    var izin = IZIN[req.action];
    if (!izin || !AKSI[req.action]) return { ok: false, error: 'Aksi tidak dikenal.' };
    if (izin.indexOf(user.peran) < 0) return { ok: false, error: 'Peran ' + user.peran + ' tidak punya akses untuk aksi ini.' };
    var lock = null;
    if (/Simpan|Hapus|Void|Tutup|Harian|Alkohol|Impor|gantiPin|posKonfirmasi$|BatalRekap/.test(req.action)) {
      lock = LockService.getScriptLock();
      lock.waitLock(20000);
    }
    try {
      return { ok: true, data: AKSI[req.action](req.data || {}, user) };
    } finally {
      if (lock) lock.releaseLock();
    }
  } catch (e) {
    return { ok: false, error: String(e.message || e) };
  }
}

var AKSI = {};

AKSI.bootstrap = function (d, user) {
  var set = {};
  rows_('PENGATURAN').forEach(function (r) { if (r.Kunci !== 'SALT' && !/^NO_/.test(r.Kunci)) set[r.Kunci] = String(r.Nilai); });
  return {
    user: user,
    pengaturan: set,
    akun: daftarAkun_(),
    kontak: rows_('KONTAK').map(function (r) {
      return { kode: String(r.Kode), nama: r.Nama, jenis: r.Jenis, alamat: r.Alamat, bank: r.Bank, norek: String(r.NoRek), atasNama: r.AtasNama, aktif: r.Aktif };
    }),
    menu: rows_('MENU').map(function (r) {
      return { id: String(r.ID), nama: r.Nama, kategori: r.Kategori, harga: Number(r.Harga) || 0, kelompok: r.Kelompok, aktif: r.Aktif };
    }),
    izin: Object.keys(IZIN).filter(function (k) { return IZIN[k].indexOf(user.peran) >= 0; }),
    rekapMenunggu: rows_('REKAP_KASIR').filter(function (r) { return r.Status === 'MENUNGGU'; }).length,
    pelanggan: rows_('PELANGGAN').map(function (r) { return { hp: String(r.NoHP), nama: String(r.Nama || '') }; }),
    hariIni: hariIni_()
  };
};

AKSI.gantiPin = function (d, user) {
  if (!/^\d{4,8}$/.test(String(d.pinBaru || ''))) throw new Error('PIN baru harus 4–8 angka.');
  var u = rows_('PENGGUNA').filter(function (r) { return String(r.Kode) === user.kode; })[0];
  var salt = getSet_('SALT');
  if (!u || u.PinHash !== hashPin_(String(d.pinLama || ''), salt)) throw new Error('PIN lama salah.');
  u.PinHash = hashPin_(String(d.pinBaru), salt);
  updateRow_('PENGGUNA', u._row, u);
  log_(user, 'GANTI_PIN', {});
  return 'PIN berhasil diganti.';
};

// ---------- AKUN ----------
function daftarAkun_() {
  return rows_('AKUN').map(function (r) {
    return { kode: String(r.Kode), nama: r.Nama, normal: r.SaldoNormal, pos: r.Pos, golongan: r.Golongan, kelompok: r.Kelompok, aktif: r.Aktif };
  }).sort(function (a, b) { return a.kode < b.kode ? -1 : 1; });
}

function petaAkun_() {
  var m = {};
  daftarAkun_().forEach(function (a) { m[a.kode] = a; });
  return m;
}

AKSI.akunSimpan = function (d, user) {
  var kode = String(d.kode || '').trim();
  if (!/^\d{3,6}$/.test(kode)) throw new Error('Kode akun harus 3–6 angka.');
  if (!d.nama) throw new Error('Nama akun wajib diisi.');
  if (['DEBIT', 'KREDIT'].indexOf(d.normal) < 0) throw new Error('Saldo normal harus DEBIT atau KREDIT.');
  var gol = ['ASET_LANCAR', 'PERSEDIAAN', 'ASET_TETAP', 'AKUM_PENY', 'HUTANG', 'MODAL', 'DANA_ALKOHOL', 'PENDAPATAN', 'PEMBELIAN', 'BEBAN', 'ZAKAT'];
  if (gol.indexOf(d.golongan) < 0) throw new Error('Golongan tidak valid.');
  if (['HALAL', 'ALKOHOL', 'UMUM'].indexOf(d.kelompok) < 0) throw new Error('Kelompok tidak valid.');
  var obj = { Kode: kode, Nama: String(d.nama).toUpperCase(), SaldoNormal: d.normal, Pos: posDari_(d.golongan), Golongan: d.golongan, Kelompok: d.kelompok, Aktif: d.aktif === 'TIDAK' ? 'TIDAK' : 'YA' };
  var ada = rows_('AKUN').filter(function (r) { return String(r.Kode) === kode; })[0];
  if (ada) updateRow_('AKUN', ada._row, obj); else append_('AKUN', [obj]);
  log_(user, 'AKUN_SIMPAN', obj);
  return daftarAkun_();
};

// ---------- KONTAK ----------
AKSI.kontakSimpan = function (d, user) {
  var jenis = String(d.jenis || '').toUpperCase();
  if (!PEMBANTU[jenis]) throw new Error('Jenis kontak harus CS, KR, SP atau SH.');
  if (!d.nama) throw new Error('Nama wajib diisi.');
  var kode = String(d.kode || '').trim().toUpperCase();
  var semua = rows_('KONTAK');
  if (!kode) {
    var maks = 0;
    semua.forEach(function (r) { var k = String(r.Kode); if (k.indexOf(jenis) === 0) maks = Math.max(maks, Number(k.slice(2)) || 0); });
    var s = String(maks + 1); while (s.length < 3) s = '0' + s;
    kode = jenis + s;
  }
  var obj = { Kode: kode, Nama: d.nama, Jenis: jenis, Alamat: d.alamat || '', Bank: d.bank || '', NoRek: d.norek || '', AtasNama: d.atasNama || '', Aktif: d.aktif === 'TIDAK' ? 'TIDAK' : 'YA' };
  var ada = semua.filter(function (r) { return String(r.Kode) === kode; })[0];
  if (ada) updateRow_('KONTAK', ada._row, obj); else append_('KONTAK', [obj]);
  log_(user, 'KONTAK_SIMPAN', obj);
  return AKSI.bootstrap({}, user).kontak;
};

// ---------- MENU ----------
AKSI.menuSimpan = function (d, user) {
  if (!d.nama) throw new Error('Nama menu wajib diisi.');
  if (!(Number(d.harga) > 0)) throw new Error('Harga harus lebih dari 0.');
  var kel = d.kelompok === 'ALKOHOL' ? 'ALKOHOL' : 'HALAL';
  var semua = rows_('MENU');
  var id = String(d.id || '').trim();
  if (!id) {
    var maks = Number(getSet_('MENU_ID_TERAKHIR')) || 0; // ID menu yang sudah dihapus tidak dipakai ulang
    semua.forEach(function (r) { maks = Math.max(maks, Number(String(r.ID).replace(/\D/g, '')) || 0); });
    var s = String(maks + 1); while (s.length < 4) s = '0' + s;
    id = 'M' + s;
  }
  var obj = { ID: id, Nama: d.nama, Kategori: d.kategori || (kel === 'ALKOHOL' ? 'Alkohol' : 'Makanan'), Harga: rp_(d.harga), Kelompok: kel, Aktif: d.aktif === 'TIDAK' ? 'TIDAK' : 'YA' };
  var ada = semua.filter(function (r) { return String(r.ID) === id; })[0];
  if (ada) updateRow_('MENU', ada._row, obj); else append_('MENU', [obj]);
  if (d.foto !== undefined && d.foto !== null) simpanFotoMenu_(id, String(d.foto));
  log_(user, 'MENU_SIMPAN', obj);
  return AKSI.bootstrap({}, user).menu;
};

/** Hapus menu (beserta fotonya). Struk lama tetap utuh karena nama & kelompok menu tersimpan di POS_DETAIL. */
AKSI.menuHapus = function (d, user) {
  var id = String(d.id || '').trim();
  var ada = rows_('MENU').filter(function (r) { return String(r.ID) === id; });
  if (!id || !ada.length) throw new Error('Menu tidak ditemukan.');
  var no = Number(id.replace(/\D/g, '')) || 0;
  if (no > (Number(getSet_('MENU_ID_TERAKHIR')) || 0)) setSet_('MENU_ID_TERAKHIR', no);
  deleteRows_('MENU', ada.map(function (r) { return r._row; }));
  simpanFotoMenu_(id, '');
  log_(user, 'MENU_HAPUS', { id: id, nama: ada[0].Nama, harga: ada[0].Harga });
  return AKSI.bootstrap({}, user).menu;
};

/** Foto menu disimpan sebagai gambar kecil (JPEG, ±25 KB) di sheet MENU_FOTO. Kosong = hapus foto. */
function simpanFotoMenu_(id, foto) {
  if (foto && !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/.test(foto)) throw new Error('Format foto tidak dikenal.');
  if (foto.length > 49000) throw new Error('Foto terlalu besar, coba foto lain.');
  var ada = rows_('MENU_FOTO').filter(function (r) { return String(r.ID) === id; });
  if (ada.length) deleteRows_('MENU_FOTO', ada.map(function (r) { return r._row; }));
  if (foto) append_('MENU_FOTO', [{ ID: id, Foto: foto }]);
}

AKSI.menuFoto = function () {
  var m = {};
  rows_('MENU_FOTO').forEach(function (r) { if (r.Foto) m[String(r.ID)] = String(r.Foto); });
  return m;
};

AKSI.menuImpor = function (d, user) {
  // d.baris: [{nama, kategori, harga, kelompok}]
  var baris = d.baris || [];
  if (!baris.length) throw new Error('Tidak ada baris untuk diimpor.');
  var n = 0;
  baris.forEach(function (b) {
    if (b.nama && Number(b.harga) > 0) { AKSI.menuSimpan({ nama: b.nama, kategori: b.kategori, harga: b.harga, kelompok: String(b.kelompok || '').toUpperCase() }, user); n++; }
  });
  return { jumlah: n, menu: AKSI.bootstrap({}, user).menu };
};

// ---------- PENGATURAN ----------
AKSI.pengaturanSimpan = function (d, user) {
  var boleh = ['NAMA_RESTO', 'ALAMAT', 'TAGLINE', 'MULAI_BUKU', 'TARIF_PB1', 'TARIF_SERVICE', 'CATATAN_STRUK'];
  Object.keys(d).forEach(function (k) {
    if (boleh.indexOf(k) < 0) return;
    var v = String(d[k]);
    if (/^TARIF_/.test(k)) v = v.trim().replace(',', '.') || '0'; // "2,5" → 2.5
    if (/^TARIF_/.test(k) && !(Number(v) >= 0 && Number(v) <= 30)) throw new Error('Tarif harus 0–30%.');
    if (k === 'MULAI_BUKU' && !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error('Tanggal mulai buku tidak valid.');
    setSet_(k, v);
  });
  log_(user, 'PENGATURAN_SIMPAN', d);
  return AKSI.bootstrap({}, user).pengaturan;
};

// ---------- PENGGUNA ----------
AKSI.penggunaDaftar = function () {
  return rows_('PENGGUNA').map(function (r) { return { kode: String(r.Kode), nama: r.Nama, peran: r.Peran, aktif: r.Aktif }; });
};

AKSI.penggunaSimpan = function (d, user) {
  var kode = String(d.kode || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{2,6}$/.test(kode)) throw new Error('Kode pengguna 2–6 huruf/angka, mis. AGS.');
  if (PERAN.indexOf(d.peran) < 0) throw new Error('Peran tidak valid.');
  var semua = rows_('PENGGUNA');
  var ada = semua.filter(function (r) { return String(r.Kode).toUpperCase() === kode; })[0];
  var salt = getSet_('SALT');
  var obj = { Kode: kode, Nama: d.nama || kode, Peran: d.peran, PinHash: ada ? ada.PinHash : '', Aktif: d.aktif === 'TIDAK' ? 'TIDAK' : 'YA' };
  if (d.pin) {
    if (!/^\d{4,8}$/.test(String(d.pin))) throw new Error('PIN harus 4–8 angka.');
    obj.PinHash = hashPin_(String(d.pin), salt);
  }
  if (!obj.PinHash) throw new Error('PIN wajib diisi untuk pengguna baru.');
  // jangan sampai tidak ada ADMIN aktif
  var adminAktif = semua.filter(function (r) {
    var k = String(r.Kode).toUpperCase();
    var peran = k === kode ? obj.Peran : r.Peran, aktif = k === kode ? obj.Aktif : r.Aktif;
    return peran === 'ADMIN' && aktif === 'YA';
  }).length + (!ada && obj.Peran === 'ADMIN' && obj.Aktif === 'YA' ? 1 : 0);
  if (adminAktif < 1) throw new Error('Harus ada minimal satu ADMIN aktif.');
  if (ada) updateRow_('PENGGUNA', ada._row, obj); else append_('PENGGUNA', [obj]);
  log_(user, 'PENGGUNA_SIMPAN', { kode: kode, peran: obj.Peran, aktif: obj.Aktif, pinDiubah: !!d.pin });
  return AKSI.penggunaDaftar();
};

AKSI.logDaftar = function (d) {
  var r = rows_('LOG');
  return r.slice(Math.max(0, r.length - 300)).reverse().map(function (x) { return { waktu: x.Waktu, user: x.User, aksi: x.Aksi, detail: x.Detail }; });
};

// ===================== JURNAL =====================
/**
 * Menulis satu jurnal (beberapa baris) ke sheet JURNAL.
 * j = {id?, tanggal, keterangan, kelompok: HALAL|ALKOHOL, sumber, ref, baris:[{kode, debit, kredit, kontak}]}
 */
function tulisJurnal_(j, user) {
  var peta = petaAkun_();
  validasiJurnal_(j, peta);
  var id = j.id || (j.kelompok === 'ALKOHOL' ? nomor_('NO_AL', 'AL-', 5) : nomor_('NO_JU', 'JU-', 5));
  var waktu = sekarang_();
  var objs = j.baris.map(function (b) {
    return {
      ID: id, Tanggal: j.tanggal, OPR: user.kode, Keterangan: j.keterangan, Kode: String(b.kode),
      NamaAkun: peta[String(b.kode)].nama, Debit: rp_(b.debit), Kredit: rp_(b.kredit), Kontak: b.kontak || '',
      Kelompok: j.kelompok, Sumber: j.sumber || 'MANUAL', Ref: j.ref || '', DibuatPada: waktu
    };
  });
  append_('JURNAL', objs);
  return id;
}

function validasiJurnal_(j, peta) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(j.tanggal || ''))) throw new Error('Tanggal jurnal tidak valid.');
  var mulai = getSet_('MULAI_BUKU');
  if (mulai && j.tanggal < mulai) throw new Error('Tanggal jurnal sebelum tanggal mulai buku (' + mulai + ').');
  if (!j.keterangan) throw new Error('Keterangan wajib diisi.');
  if (['HALAL', 'ALKOHOL'].indexOf(j.kelompok) < 0) throw new Error('Kelompok jurnal harus HALAL atau ALKOHOL.');
  if (!j.baris || j.baris.length < 2) throw new Error('Jurnal minimal 2 baris.');
  var td = 0, tk = 0;
  j.baris.forEach(function (b, i) {
    var a = peta[String(b.kode)];
    if (!a) throw new Error('Baris ' + (i + 1) + ': akun ' + b.kode + ' tidak ada.');
    if (a.aktif !== 'YA') throw new Error('Baris ' + (i + 1) + ': akun ' + b.kode + ' tidak aktif.');
    if (j.kelompok === 'HALAL' && a.kelompok === 'ALKOHOL') throw new Error('Akun ' + a.kode + ' ' + a.nama + ' khusus alkohol, tidak boleh di jurnal halal.');
    if (j.kelompok === 'ALKOHOL' && a.kelompok === 'HALAL') throw new Error('Akun ' + a.kode + ' ' + a.nama + ' tidak boleh di jurnal alkohol.');
    var d = rp_(b.debit), k = rp_(b.kredit);
    if (d < 0 || k < 0) throw new Error('Baris ' + (i + 1) + ': nilai tidak boleh minus.');
    if ((d > 0) === (k > 0)) throw new Error('Baris ' + (i + 1) + ': isi debit ATAU kredit.');
    td += d; tk += k;
  });
  if (td !== tk) throw new Error('Jurnal tidak seimbang: debit ' + td + ' ≠ kredit ' + tk + '.');
  if (td === 0) throw new Error('Nilai jurnal 0.');
}

function barisJurnal_(id) {
  return rows_('JURNAL').filter(function (r) { return String(r.ID) === id; });
}

function cekBolehUbah_(baris, user) {
  if (!baris.length) throw new Error('Jurnal tidak ditemukan.');
  var b = baris[0];
  if (b.Sumber === 'POS' || b.Sumber === 'POS_VOID') throw new Error('Jurnal dari POS tidak bisa diubah. Gunakan void struk.');
  if (b.Sumber === 'SINKRON_GS') throw new Error('Jurnal ini berasal dari Google Sheet admin (DC RESTO 2026). Ubah atau hapus di sheet tersebut; aplikasi ikut berubah saat sinkron berikutnya.');
  if (user.peran === 'OPERATOR') {
    if (String(b.OPR) !== user.kode) throw new Error('Operator hanya boleh mengubah jurnal miliknya sendiri.');
    if (String(b.DibuatPada).slice(0, 10) !== hariIni_()) throw new Error('Operator hanya boleh mengubah jurnal di hari yang sama.');
  }
}

/**
 * Model jurnal (seperti NPDC): satu transaksi = satu akun debit + satu akun kredit + jumlah.
 * Kelompok (JU halal / AL alkohol) ditentukan otomatis dari akun yang dipakai.
 * p = {akunDebit, akunKredit, nominal, kontakDebit?, kontakKredit?}
 */
function kelompokDari_(kodeD, kodeK, peta) {
  var kel = function (k) { var a = peta[String(k)]; return a ? a.kelompok : ''; };
  return (kel(kodeD) === 'ALKOHOL' || kel(kodeK) === 'ALKOHOL') ? 'ALKOHOL' : 'HALAL';
}

function jurnalDariPasangan_(p, peta) {
  var d = String(p.akunDebit || ''), k = String(p.akunKredit || ''), n = rp_(p.nominal);
  if (!d || !k) throw new Error('Pilih akun debit dan akun kredit.');
  if (d === k) throw new Error('Akun debit dan kredit tidak boleh sama.');
  if (!(n > 0)) throw new Error('Jumlah harus lebih dari 0.');
  return {
    kelompok: kelompokDari_(d, k, peta),
    baris: [{ kode: d, debit: n, kredit: 0, kontak: p.kontakDebit || '' }, { kode: k, debit: 0, kredit: n, kontak: p.kontakKredit || '' }]
  };
}

/**
 * Penanda transaksi dobel: tanggal + akun (debit/kredit) + jumlah sama.
 * Keterangan dan kontak tidak dibandingkan, supaya input yang sama dengan tulisan beda tetap ketahuan.
 */
function kunciTransaksi_(tanggal, baris) {
  var sisi = {};
  baris.forEach(function (b) {
    var d = rp_(b.debit), k = rp_(b.kredit);
    if (d) sisi['D' + b.kode] = (sisi['D' + b.kode] || 0) + d;
    if (k) sisi['K' + b.kode] = (sisi['K' + b.kode] || 0) + k;
  });
  return String(tanggal) + '|' + Object.keys(sisi).sort().map(function (x) { return x + ':' + sisi[x]; }).join('|');
}

/** kunci → [{id, keterangan, sumber, tanggal}] untuk semua jurnal. */
function petaKunciJurnal_() {
  var grup = {}, urut = [];
  rows_('JURNAL').forEach(function (r) {
    var id = String(r.ID);
    if (!grup[id]) { grup[id] = { id: id, tanggal: r.Tanggal, keterangan: String(r.Keterangan || ''), sumber: String(r.Sumber || ''), baris: [] }; urut.push(id); }
    grup[id].baris.push({ kode: String(r.Kode), debit: r.Debit, kredit: r.Kredit });
  });
  var peta = {};
  urut.forEach(function (id) {
    var g = grup[id], k = kunciTransaksi_(g.tanggal, g.baris);
    (peta[k] = peta[k] || []).push({ id: id, keterangan: g.keterangan, sumber: g.sumber, tanggal: g.tanggal });
  });
  return peta;
}

AKSI.jurnalSimpan = function (d, user) {
  var peta = petaAkun_();
  var pas = jurnalDariPasangan_(d, peta);
  var j = {
    tanggal: d.tanggal, keterangan: String(d.keterangan || '').trim().toUpperCase(), kelompok: pas.kelompok,
    sumber: 'MANUAL', ref: String(d.kodeTx || '').trim(), baris: pas.baris
  };
  if (!d.abaikanMirip) {
    var mirip = (petaKunciJurnal_()[kunciTransaksi_(j.tanggal, j.baris)] || []).filter(function (x) { return x.id !== String(d.id || ''); });
    // dibaca aplikasi untuk menampilkan peringatan + tombol "Tetap simpan"
    if (mirip.length) throw new Error('JURNAL_MIRIP ' + JSON.stringify(mirip.slice(0, 5)));
  }
  if (d.id) {
    var lama = barisJurnal_(d.id);
    cekBolehUbah_(lama, user);
    if (lama[0].Sumber !== 'MANUAL' && lama[0].Sumber !== 'PEMBELIAN_ALKOHOL' && lama[0].Sumber !== 'PENJUALAN_HARIAN') throw new Error('Jurnal ini hanya bisa dihapus, tidak bisa diedit.');
    if (lama.length !== 2) throw new Error('Jurnal ' + d.id + ' terdiri dari ' + lama.length + ' baris, tidak bisa diedit sebagai satu pasangan debit-kredit. Hapus lalu input ulang.');
    if (lama[0].Kelompok !== j.kelompok) throw new Error('Jurnal ' + d.id + ' adalah jurnal ' + (lama[0].Kelompok === 'ALKOHOL' ? 'alkohol (AL)' : 'halal (JU)') + '; akun yang dipilih membuatnya menjadi ' + (j.kelompok === 'ALKOHOL' ? 'alkohol' : 'halal') + '. Hapus lalu input ulang.');
    validasiJurnal_(j, peta);
    j.id = d.id;
    j.sumber = lama[0].Sumber;
    deleteRows_('JURNAL', lama.map(function (r) { return r._row; }));
    tulisJurnal_(j, user);
    log_(user, 'JURNAL_EDIT', { id: d.id, sebelum: lama.map(ringkasBaris_), sesudah: j.baris });
    return d.id;
  }
  var id = tulisJurnal_(j, user);
  log_(user, 'JURNAL_BARU', { id: id });
  return id;
};

/** Pasangan akun yang paling sering dipakai (untuk tombol cepat di form input). */
AKSI.jurnalPola = function () {
  var grup = {}, hit = {};
  rows_('JURNAL').forEach(function (r) { (grup[r.ID] = grup[r.ID] || []).push(r); });
  Object.keys(grup).forEach(function (id) {
    var b = grup[id];
    if (b.length !== 2) return;
    var d = b.filter(function (x) { return Number(x.Debit) > 0; })[0], k = b.filter(function (x) { return Number(x.Kredit) > 0; })[0];
    if (!d || !k) return;
    var kunci = String(d.Kode) + '|' + String(k.Kode);
    hit[kunci] = (hit[kunci] || 0) + 1;
  });
  var peta = petaAkun_();
  return Object.keys(hit).sort(function (a, b) { return hit[b] - hit[a]; }).slice(0, 8).map(function (x) {
    var p = x.split('|');
    return { debit: p[0], kredit: p[1], debitNama: peta[p[0]] ? peta[p[0]].nama : p[0], kreditNama: peta[p[1]] ? peta[p[1]].nama : p[1], jumlah: hit[x] };
  });
};

function ringkasBaris_(r) { return [r.Tanggal, r.Kode, r.Debit, r.Kredit, r.Kontak, r.Keterangan].join('|'); }

AKSI.jurnalHapus = function (d, user) {
  var lama = barisJurnal_(String(d.id || ''));
  cekBolehUbah_(lama, user);
  deleteRows_('JURNAL', lama.map(function (r) { return r._row; }));
  log_(user, 'JURNAL_HAPUS', { id: d.id, baris: lama.map(ringkasBaris_) });
  return 'Jurnal ' + d.id + ' dihapus.';
};

AKSI.jurnalAmbil = function (d) {
  var b = barisJurnal_(String(d.id || ''));
  if (!b.length) throw new Error('Jurnal tidak ditemukan.');
  return {
    id: d.id, tanggal: b[0].Tanggal, keterangan: b[0].Keterangan, kelompok: b[0].Kelompok, sumber: b[0].Sumber, ref: String(b[0].Ref || ''),
    baris: b.map(function (r) { return { kode: String(r.Kode), debit: Number(r.Debit) || 0, kredit: Number(r.Kredit) || 0, kontak: String(r.Kontak || '') }; })
  };
};

AKSI.jurnalDaftar = function (d) {
  var dari = d.dari || '0000-00-00', sampai = d.sampai || '9999-99-99';
  var cari = String(d.cari || '').toLowerCase();
  var rows = rows_('JURNAL').filter(function (r) {
    if (r.Tanggal < dari || r.Tanggal > sampai) return false;
    if (d.kelompok && r.Kelompok !== d.kelompok) return false;
    if (d.opr && String(r.OPR) !== d.opr) return false;
    if (d.sumber && r.Sumber !== d.sumber) return false;
    return true;
  });
  // kelompokkan per ID
  var grup = {}, urut = [];
  rows.forEach(function (r) {
    var id = String(r.ID);
    if (!grup[id]) { grup[id] = { id: id, tanggal: r.Tanggal, opr: String(r.OPR), keterangan: r.Keterangan, kelompok: r.Kelompok, sumber: r.Sumber, ref: r.Ref, dibuat: r.DibuatPada, baris: [] }; urut.push(id); }
    var b = { kode: String(r.Kode), nama: r.NamaAkun, debit: Number(r.Debit) || 0, kredit: Number(r.Kredit) || 0, kontak: String(r.Kontak || '') };
    // jurnal yang tersimpan sebagai beberapa pasangan: akun yang sama di sisi yang sama digabung untuk tampilan
    var sama = grup[id].baris.filter(function (x) { return x.kode === b.kode && x.kontak === b.kontak && (x.debit > 0) === (b.debit > 0); })[0];
    if (sama) { sama.debit += b.debit; sama.kredit += b.kredit; } else grup[id].baris.push(b);
  });
  var kunci = petaKunciJurnal_();
  urut.forEach(function (id) {
    var g = grup[id];
    var sama = kunci[kunciTransaksi_(g.tanggal, g.baris)] || [];
    g.mirip = sama.filter(function (x) { return x.id !== id; }).map(function (x) { return x.id; });
  });
  var angka = cari.replace(/[^\d]/g, '');
  var hasil = urut.map(function (id) { return grup[id]; }).filter(function (g) {
    if (d.akun && !g.baris.some(function (b) { return b.kode === d.akun; })) return false;
    if (cari) {
      var teks = (g.keterangan + ' ' + g.id + ' ' + (g.ref || '')).toLowerCase().indexOf(cari) >= 0;
      var nominal = angka && angka === cari.replace(/[.,\s]/g, '') && g.baris.some(function (b) { return String(b.debit || b.kredit) === angka; });
      if (!teks && !nominal) return false;
    }
    return true;
  });
  var lama = d.urut === 'lama';
  hasil.sort(function (a, b) {
    var x = a.tanggal === b.tanggal ? (a.id < b.id ? -1 : 1) : (a.tanggal < b.tanggal ? -1 : 1);
    return lama ? x : -x;
  });
  var total = { debit: 0, kredit: 0 };
  hasil.forEach(function (g) {
    g.total = 0;
    g.baris.forEach(function (b) { total.debit += b.debit; total.kredit += b.kredit; g.total += b.debit; });
  });
  var ukuran = Number(d.ukuran) || Number(d.batas) || 500;
  var halamanAll = Math.max(1, Math.ceil(hasil.length / ukuran));
  var halaman = Math.min(Math.max(1, Number(d.halaman) || 1), halamanAll);
  return { jurnal: hasil.slice((halaman - 1) * ukuran, halaman * ukuran), jumlah: hasil.length, total: total, halaman: halaman, halamanAll: halamanAll };
};

// ---------- Penjualan Harian (sementara, sebelum POS aktif) ----------
AKSI.penjualanHarian = function (d, user) {
  var tgl = d.tanggal, id = [];
  var tglTeks = tglIndo_(tgl);
  var pasang = [
    ['tunaiHalal', 'HALAL', '112', '401', 'OMSET TUNAI ' + tglTeks],
    ['nontunaiHalal', 'HALAL', '113', '401', 'OMSET EDC/QRIS/TRANSFER ' + tglTeks],
    ['tunaiAlkohol', 'ALKOHOL', '112', '410', 'OMSET ALKOHOL TUNAI ' + tglTeks],
    ['nontunaiAlkohol', 'ALKOHOL', '113', '410', 'OMSET ALKOHOL EDC/QRIS/TRANSFER ' + tglTeks]
  ];
  var jurnal = [];
  pasang.forEach(function (p) {
    var n = rp_(d[p[0]]);
    if (n < 0) throw new Error('Nilai omset tidak boleh minus.');
    if (n > 0) jurnal.push({ tanggal: tgl, keterangan: p[4], kelompok: p[1], sumber: 'PENJUALAN_HARIAN', baris: [{ kode: p[2], debit: n }, { kode: p[3], kredit: n }] });
  });
  (d.bon || []).forEach(function (b) {
    var n = rp_(b.jumlah);
    if (!n) return;
    if (!b.kontak) throw new Error('Pilih pelanggan untuk setiap bon.');
    var alk = b.kelompok === 'ALKOHOL';
    jurnal.push({ tanggal: tgl, keterangan: (alk ? 'BON ALKOHOL ' : 'BON ') + b.kontak + ' ' + tglTeks, kelompok: alk ? 'ALKOHOL' : 'HALAL', sumber: 'PENJUALAN_HARIAN',
      baris: [{ kode: '130', debit: n, kontak: b.kontak }, { kode: alk ? '410' : '402', kredit: n }] });
  });
  if (!jurnal.length) throw new Error('Belum ada nilai penjualan yang diisi.');
  var peta = petaAkun_();
  jurnal.forEach(function (j) { validasiJurnal_(j, peta); });
  jurnal.forEach(function (j) { id.push(tulisJurnal_(j, user)); });
  log_(user, 'PENJUALAN_HARIAN', { tanggal: tgl, jurnal: id });
  return id;
};

AKSI.pembelianAlkohol = function (d, user) {
  var n = rp_(d.jumlah);
  if (!(n > 0)) throw new Error('Jumlah pembelian harus lebih dari 0.');
  var bayar = String(d.bayar || '');
  if (['112', '113', '211'].indexOf(bayar) < 0) throw new Error('Pilih cara bayar.');
  if (bayar === '211' && !d.kontak) throw new Error('Pembelian kredit wajib memilih supplier.');
  var j = { tanggal: d.tanggal, keterangan: String(d.keterangan || 'PEMBELIAN ALKOHOL').toUpperCase(), kelompok: 'ALKOHOL', sumber: 'PEMBELIAN_ALKOHOL',
    baris: [{ kode: '151', debit: n }, { kode: bayar, kredit: n, kontak: bayar === '211' ? d.kontak : '' }] };
  var id = tulisJurnal_(j, user);
  log_(user, 'PEMBELIAN_ALKOHOL', { id: id });
  return id;
};

function tglIndo_(t) {
  var p = String(t).split('-');
  return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : t;
}

// ===================== POS =====================
/** Nomor HP → format internasional tanpa '+' (0812… / +62 812… / 812… → 62812…). Kosong → ''. */
function normHP_(v) {
  var s = String(v || '').replace(/[^0-9]/g, '');
  if (!s) return '';
  if (s.indexOf('0') === 0) s = '62' + s.slice(1);
  else if (s.indexOf('8') === 0) s = '62' + s;
  if (s.length < 9 || s.length > 15) throw new Error('Nomor HP tidak valid: ' + v);
  return s;
}

/** Database pelanggan: nomor HP, nama, jumlah kunjungan & total belanja (struk VOID tidak dihitung). */
AKSI.pelangganDaftar = function () {
  var st = {};
  rows_('POS_TRANSAKSI').forEach(function (t) {
    var hp = String(t.NoHP || '');
    if (!hp || t.Status === 'VOID') return;
    var x = st[hp] || (st[hp] = { kunjungan: 0, total: 0 });
    x.kunjungan++; x.total += Number(t.Total) || 0;
  });
  return rows_('PELANGGAN').map(function (r) {
    var x = st[String(r.NoHP)] || { kunjungan: 0, total: 0 };
    return { hp: String(r.NoHP), nama: String(r.Nama || ''), pertama: String(r.Pertama || ''), terakhir: String(r.Terakhir || ''), kunjungan: x.kunjungan, total: x.total };
  }).sort(function (a, b) { return a.terakhir < b.terakhir ? 1 : a.terakhir > b.terakhir ? -1 : 0; });
};

AKSI.posSimpan = function (d, user) {
  var menu = {};
  rows_('MENU').forEach(function (m) { menu[String(m.ID)] = m; });
  var items = (d.items || []).filter(function (i) { return Number(i.qty) > 0; });
  if (!items.length) throw new Error('Keranjang kosong.');
  var subH = 0, subA = 0, detail = [];
  items.forEach(function (i) {
    var m = menu[String(i.id)];
    if (!m || m.Aktif !== 'YA') throw new Error('Menu ' + i.id + ' tidak tersedia.');
    var qty = Number(i.qty), harga = Number(m.Harga) || 0, sub = rp_(qty * harga);
    if (m.Kelompok === 'ALKOHOL') subA += sub; else subH += sub;
    detail.push({ IDMenu: String(m.ID), Nama: m.Nama, Kelompok: m.Kelompok, Qty: qty, Harga: harga, Subtotal: sub, Catatan: i.catatan || '' });
  });
  var metode = String(d.metode || '');
  // Extra Charge (%) diisi kasir per transaksi; kosong = tanpa charge
  var persen = Number(String(d.extraCharge || '').trim().replace(',', '.') || 0);
  if (!(persen >= 0 && persen <= 30)) throw new Error('Extra Charge harus 0–30%.');
  var hitung = hitungStruk_(subH, subA, rp_(d.diskon), Number(getSet_('TARIF_PB1')) || 0, Number(getSet_('TARIF_SERVICE')) || 0, persen);
  if (['TUNAI', 'EDC', 'QRIS', 'TRANSFER', 'BON'].indexOf(metode) < 0) throw new Error('Pilih metode bayar.');
  if (metode === 'BON' && !d.kodePelanggan) throw new Error('Bon wajib memilih pelanggan.');
  var namaPlg = String(d.namaPelanggan || '').trim().slice(0, 60);
  if (metode === 'BON' && !namaPlg) {
    var k = rows_('KONTAK').filter(function (x) { return String(x.Kode) === String(d.kodePelanggan); })[0];
    if (k) namaPlg = String(k.Nama);
  }
  var noHP = normHP_(d.noHP);
  var plg = noHP ? rows_('PELANGGAN').filter(function (x) { return String(x.NoHP) === noHP; })[0] : null;
  if (noHP && !namaPlg && plg) namaPlg = String(plg.Nama || '');
  var dibayar = metode === 'TUNAI' ? rp_(d.dibayar) : hitung.total;
  if (metode === 'TUNAI' && dibayar < hitung.total) throw new Error('Uang diterima kurang dari total.');
  if (metode === 'BON') dibayar = 0;
  var no = nomor_('NO_POS', 'POS-', 6);
  var now = new Date();
  var trx = {
    No: no, Tanggal: Utilities.formatDate(now, TZ, 'yyyy-MM-dd'), Jam: Utilities.formatDate(now, TZ, 'HH:mm'), OPR: user.kode,
    Meja: String(d.meja || '').trim().slice(0, 20), KodePelanggan: d.kodePelanggan || '', SubHalal: subH, SubAlkohol: subA, Diskon: hitung.diskon,
    NetHalal: hitung.netH, NetAlkohol: hitung.netA, PajakHalal: hitung.pajakH, PajakAlkohol: hitung.pajakA,
    ServHalal: hitung.servH, ServAlkohol: hitung.servA, Total: hitung.total, Metode: metode, Dibayar: dibayar,
    Kembali: metode === 'TUNAI' ? dibayar - hitung.total : 0, Status: metode === 'BON' ? 'BON' : 'LUNAS', TanggalRekap: '', Catatan: d.catatan || '',
    NamaPelanggan: namaPlg, NoHP: noHP, ChargeHalal: hitung.chargeH, ChargeAlkohol: hitung.chargeA, ChargePersen: persen
  };
  append_('POS_TRANSAKSI', [trx]);
  if (noHP) {
    if (plg) updateRow_('PELANGGAN', plg._row, { NoHP: noHP, Nama: namaPlg || String(plg.Nama || ''), Pertama: String(plg.Pertama || trx.Tanggal), Terakhir: trx.Tanggal });
    else append_('PELANGGAN', [{ NoHP: noHP, Nama: namaPlg, Pertama: trx.Tanggal, Terakhir: trx.Tanggal }]);
  }
  append_('POS_DETAIL', detail.map(function (x) { x.No = no; return x; }));
  log_(user, 'POS_SIMPAN', { no: no, total: hitung.total });
  return strukDari_(trx, detail);
};

/** Diskon dibagi proporsional ke halal/alkohol; pajak & service dihitung per kelompok. Extra Charge dihitung paling akhir, dari total setelah pajak. */
function hitungStruk_(subH, subA, diskon, tarifPb1, tarifServ, persenCharge) {
  var sub = subH + subA;
  diskon = Math.min(Math.max(0, diskon || 0), sub);
  var diskA = sub ? Math.round(diskon * subA / sub) : 0;
  var diskH = diskon - diskA;
  var netH = subH - diskH, netA = subA - diskA;
  var servH = Math.round(netH * tarifServ / 100), servA = Math.round(netA * tarifServ / 100);
  var pajakH = Math.round((netH + servH) * tarifPb1 / 100), pajakA = Math.round((netA + servA) * tarifPb1 / 100);
  var totalH = netH + servH + pajakH, totalA = netA + servA + pajakA;
  var charge = Math.round((totalH + totalA) * (persenCharge || 0) / 100);
  var chargeA = totalH + totalA ? Math.round(charge * totalA / (totalH + totalA)) : 0;
  return { diskon: diskon, netH: netH, netA: netA, servH: servH, servA: servA, pajakH: pajakH, pajakA: pajakA,
    chargeH: charge - chargeA, chargeA: chargeA, total: totalH + totalA + charge };
}

function strukDari_(t, detail) {
  return {
    no: t.No, tanggal: t.Tanggal, jam: t.Jam, opr: String(t.OPR), meja: t.Meja, pelanggan: String(t.KodePelanggan || ''),
    namaPelanggan: String(t.NamaPelanggan || ''), noHP: String(t.NoHP || ''),
    items: detail.map(function (x) { return { nama: x.Nama, qty: Number(x.Qty), harga: Number(x.Harga), subtotal: Number(x.Subtotal), kelompok: x.Kelompok }; }),
    subtotal: Number(t.SubHalal) + Number(t.SubAlkohol), diskon: Number(t.Diskon),
    service: Number(t.ServHalal) + Number(t.ServAlkohol), pajak: Number(t.PajakHalal) + Number(t.PajakAlkohol),
    charge: (Number(t.ChargeHalal) || 0) + (Number(t.ChargeAlkohol) || 0), chargePersen: Number(t.ChargePersen) || 0,
    total: Number(t.Total), metode: t.Metode, dibayar: Number(t.Dibayar), kembali: Number(t.Kembali), status: t.Status,
    tanggalRekap: t.TanggalRekap
  };
}

AKSI.posDaftar = function (d) {
  var tgl = d.tanggal || hariIni_();
  var trx = rows_('POS_TRANSAKSI').filter(function (t) { return t.Tanggal === tgl; });
  var statusRekap = {};
  rows_('REKAP_KASIR').forEach(function (r) {
    if (r.Status === 'DIBATALKAN') return;
    String(r.Struk).split(',').forEach(function (no) { statusRekap[no] = r.Status; });
  });
  var ringkas = { jumlah: 0, total: 0, tunai: 0, nontunai: 0, bon: 0, halal: 0, alkohol: 0, belumRekap: 0, menunggu: 0 };
  var daftar = trx.map(function (t) {
    if (t.Status !== 'VOID') {
      ringkas.jumlah++; ringkas.total += Number(t.Total);
      if (t.Metode === 'TUNAI') ringkas.tunai += Number(t.Total); else if (t.Metode === 'BON') ringkas.bon += Number(t.Total); else ringkas.nontunai += Number(t.Total);
      ringkas.halal += Number(t.NetHalal); ringkas.alkohol += Number(t.NetAlkohol);
      if (!t.TanggalRekap) ringkas.belumRekap++;
      else if (statusRekap[String(t.No)] === 'MENUNGGU') ringkas.menunggu++;
    }
    // rekap: '' (belum tutup kasir) · MENUNGGU (menunggu konfirmasi) · DIKONFIRMASI (sudah dijurnal)
    var rekap = !t.TanggalRekap ? '' : (statusRekap[String(t.No)] || 'DIKONFIRMASI');
    return { no: String(t.No), jam: t.Jam, meja: t.Meja, pelanggan: String(t.KodePelanggan || ''), namaPelanggan: String(t.NamaPelanggan || ''), noHP: String(t.NoHP || ''), total: Number(t.Total), metode: t.Metode, status: t.Status, opr: String(t.OPR), rekap: rekap };
  }).reverse();
  return { tanggal: tgl, daftar: daftar, ringkas: ringkas };
};

AKSI.posStruk = function (d) {
  var t = rows_('POS_TRANSAKSI').filter(function (x) { return String(x.No) === d.no; })[0];
  if (!t) throw new Error('Struk tidak ditemukan.');
  var det = rows_('POS_DETAIL').filter(function (x) { return String(x.No) === d.no; });
  return strukDari_(t, det);
};

AKSI.posVoid = function (d, user) {
  var t = rows_('POS_TRANSAKSI').filter(function (x) { return String(x.No) === d.no; })[0];
  if (!t) throw new Error('Struk tidak ditemukan.');
  if (t.Status === 'VOID') throw new Error('Struk sudah di-void.');
  if (!d.alasan) throw new Error('Alasan void wajib diisi.');
  var jurnalKoreksi = [], rekapDiubah = '';
  var rk = t.TanggalRekap ? rekapDariStruk_(String(t.No)) : null;
  t.Status = 'VOID';
  t.Catatan = (t.Catatan ? t.Catatan + ' | ' : '') + 'VOID oleh ' + user.kode + ': ' + d.alasan;
  if (rk && rk.Status === 'MENUNGGU') {
    // rekap belum dikonfirmasi → struk cukup dikeluarkan dari rekap, belum ada jurnal yang perlu dikoreksi
    updateRow_('POS_TRANSAKSI', t._row, t);
    susunUlangRekap_(rk, user, 'Struk ' + t.No + ' di-void');
    rekapDiubah = String(rk.ID);
  } else {
    if (t.TanggalRekap) {
      // omset sudah dikonfirmasi & dijurnal → buat jurnal koreksi (kebalikan)
      jurnalRekapStruk_([t], true).forEach(function (j) {
        j.tanggal = hariIni_();
        j.keterangan = 'VOID ' + t.No + ' (' + d.alasan + ')';
        j.sumber = 'POS_VOID';
        j.ref = String(t.No);
        jurnalKoreksi.push(tulisJurnal_(j, user));
      });
    }
    updateRow_('POS_TRANSAKSI', t._row, t);
  }
  log_(user, 'POS_VOID', { no: t.No, alasan: d.alasan, jurnal: jurnalKoreksi, rekap: rekapDiubah });
  return { no: t.No, jurnalKoreksi: jurnalKoreksi, rekap: rekapDiubah };
};

/**
 * Menyusun jurnal rekap dari sekumpulan struk.
 * Dipisah: kelompok (HALAL/ALKOHOL) × cara bayar (TUNAI→112, EDC/QRIS/TRANSFER→113, BON→130 per pelanggan).
 * balik = true → jurnal kebalikan (untuk void).
 */
function jurnalRekapStruk_(trx, balik) {
  var grup = {};
  trx.forEach(function (t) {
    ['HALAL', 'ALKOHOL'].forEach(function (kel) {
      var h = kel === 'HALAL';
      var net = Number(h ? t.NetHalal : t.NetAlkohol) || 0;
      var pajak = Number(h ? t.PajakHalal : t.PajakAlkohol) || 0;
      var serv = Number(h ? t.ServHalal : t.ServAlkohol) || 0;
      var charge = Number(h ? t.ChargeHalal : t.ChargeAlkohol) || 0;
      if (!(net + pajak + serv + charge)) return;
      var cara = t.Metode === 'TUNAI' ? 'TUNAI' : (t.Metode === 'BON' ? 'BON' : 'NONTUNAI');
      var kunci = kel + '|' + cara + '|' + (cara === 'BON' ? t.KodePelanggan : '');
      if (!grup[kunci]) grup[kunci] = { kel: kel, cara: cara, kontak: cara === 'BON' ? String(t.KodePelanggan) : '', net: 0, pajak: 0, serv: 0, charge: 0, no: [] };
      var g = grup[kunci];
      g.net += net; g.pajak += pajak; g.serv += serv; g.charge += charge; g.no.push(String(t.No));
    });
  });
  var nama = { TUNAI: 'TUNAI', NONTUNAI: 'EDC/QRIS/TRANSFER', BON: 'BON' };
  var hasil = [];
  // satu transaksi = satu pasangan debit-kredit: omset, service, PB1, dan Extra Charge dicatat terpisah
  Object.keys(grup).sort().forEach(function (k) {
    var g = grup[k], alk = g.kel === 'ALKOHOL';
    var kas = g.cara === 'TUNAI' ? '112' : (g.cara === 'NONTUNAI' ? '113' : '130');
    var akhir = nama[g.cara] + (g.kontak ? ' ' + g.kontak : '');
    [[alk ? '410' : (g.cara === 'BON' ? '402' : '401'), g.net, 'OMSET ' + (alk ? 'ALKOHOL ' : '') + akhir],
      ['221', g.serv, 'SERVICE ' + (alk ? 'ALKOHOL ' : '') + akhir],
      ['220', g.pajak, 'PB1 ' + (alk ? 'ALKOHOL ' : '') + akhir],
      [alk ? '410' : '403', g.charge, 'EXTRA CHARGE ' + (alk ? 'ALKOHOL ' : '') + akhir]].forEach(function (x) {
      if (!x[1]) return;
      var b = [{ kode: kas, debit: x[1], kredit: 0, kontak: g.kontak }, { kode: x[0], debit: 0, kredit: x[1], kontak: '' }];
      if (balik) b.forEach(function (y) { var t = y.debit; y.debit = y.kredit; y.kredit = t; });
      hasil.push({ kelompok: g.kel, sumber: 'POS', ref: g.no.join(','), keterangan: x[2], baris: b });
    });
  });
  return hasil;
}

/**
 * Tutup Kasir: struk yang belum direkap dijumlahkan menjadi DRAF jurnal (status MENUNGGU).
 * Omset belum masuk Jurnal Umum sampai dikonfirmasi (posKonfirmasi) oleh Operator/SPV/Admin,
 * karena bisa ada penyesuaian (selisih kas fisik, potongan EDC/QRIS, dll).
 */
function tutupKasir_(tanggal, user) {
  var trx = rows_('POS_TRANSAKSI').filter(function (t) {
    return t.Tanggal === tanggal && (t.Status === 'LUNAS' || t.Status === 'BON') && !t.TanggalRekap;
  });
  if (!trx.length) return { tanggal: tanggal, rekap: '', jurnal: [], struk: 0 };
  var draf = drafRekap_(trx, tanggal);
  var peta = petaAkun_();
  draf.forEach(function (p) { var j = jurnalDariPasangan_(p, peta); j.tanggal = tanggal; j.keterangan = p.keterangan; validasiJurnal_(j, peta); });
  var ada = rows_('REKAP_KASIR').filter(function (r) { return r.Tanggal === tanggal; }).length;
  var id = 'RK-' + tanggal.replace(/-/g, '') + (ada ? '-' + (ada + 1) : '');
  var stamp = sekarang_();
  append_('REKAP_KASIR', [{
    ID: id, Tanggal: tanggal, Status: 'MENUNGGU', Struk: trx.map(function (t) { return String(t.No); }).join(','),
    DataSistem: JSON.stringify(draf), DataFinal: '', Jurnal: '', DibuatOleh: user.kode, DibuatPada: stamp,
    DikonfirmasiOleh: '', DikonfirmasiPada: '', Catatan: ''
  }]);
  trx.forEach(function (t) { t.TanggalRekap = stamp; updateRow_('POS_TRANSAKSI', t._row, t); });
  log_(user, 'TUTUP_KASIR', { tanggal: tanggal, rekap: id, struk: trx.length });
  return { tanggal: tanggal, rekap: id, jurnal: [], struk: trx.length };
}

/** Draf jurnal rekap untuk satu tanggal (belum ditulis ke JURNAL). */
function drafRekap_(trx, tanggal) {
  return jurnalRekapStruk_(trx, false).map(function (j) {
    var d = j.baris[0], k = j.baris[1];
    return { kelompok: j.kelompok, keterangan: j.keterangan + ' ' + tglIndo_(tanggal), akunDebit: d.kode, akunKredit: k.kode,
      nominal: d.debit, kontakDebit: d.kontak || '', kontakKredit: k.kontak || '' };
  });
}

function rekapDariStruk_(no) {
  return rows_('REKAP_KASIR').filter(function (r) {
    return r.Status !== 'DIBATALKAN' && String(r.Struk).split(',').indexOf(no) >= 0;
  })[0] || null;
}

/** Hitung ulang draf rekap dari struk yang masih berlaku (dipakai setelah ada struk di-void). */
function susunUlangRekap_(rk, user, alasan) {
  var nos = String(rk.Struk).split(',');
  var trx = rows_('POS_TRANSAKSI').filter(function (t) { return nos.indexOf(String(t.No)) >= 0 && t.Status !== 'VOID'; });
  rk.Catatan = (rk.Catatan ? rk.Catatan + ' | ' : '') + alasan;
  if (!trx.length) {
    rk.Status = 'DIBATALKAN';
    rk.Catatan += ' (tidak ada struk tersisa)';
  } else {
    rk.Struk = trx.map(function (t) { return String(t.No); }).join(',');
    rk.DataSistem = JSON.stringify(drafRekap_(trx, rk.Tanggal));
  }
  updateRow_('REKAP_KASIR', rk._row, rk);
}

function rekapKeKlien_(r) {
  var parse = function (x) { try { return x ? JSON.parse(x) : []; } catch (e) { return []; } };
  return {
    id: String(r.ID), tanggal: r.Tanggal, status: r.Status, struk: String(r.Struk || '').split(',').filter(String),
    sistem: parse(r.DataSistem), final: parse(r.DataFinal), jurnal: String(r.Jurnal || '').split(',').filter(String),
    dibuatOleh: String(r.DibuatOleh), dibuatPada: String(r.DibuatPada), dikonfirmasiOleh: String(r.DikonfirmasiOleh || ''),
    dikonfirmasiPada: String(r.DikonfirmasiPada || ''), catatan: r.Catatan || ''
  };
}

AKSI.posTutupKasir = function (d, user) {
  return tutupKasir_(d.tanggal || hariIni_(), user);
};

AKSI.posKonfirmasiDaftar = function (d) {
  var semua = rows_('REKAP_KASIR');
  var menunggu = semua.filter(function (r) { return r.Status === 'MENUNGGU'; })
    .sort(function (a, b) { return a.Tanggal < b.Tanggal ? -1 : 1; }).map(rekapKeKlien_);
  var riwayat = semua.filter(function (r) { return r.Status !== 'MENUNGGU'; })
    .sort(function (a, b) { return String(b.DibuatPada) < String(a.DibuatPada) ? -1 : 1; })
    .slice(0, Number(d.batas) || 30).map(rekapKeKlien_);
  return { menunggu: menunggu, riwayat: riwayat };
};

/**
 * Konfirmasi rekap: pasangan final (boleh sudah disesuaikan) ditulis ke Jurnal Umum.
 * d = { id, catatan, jurnal: [{keterangan, akunDebit, akunKredit, nominal, kontakDebit, kontakKredit}] }
 */
AKSI.posKonfirmasi = function (d, user) {
  var rk = rows_('REKAP_KASIR').filter(function (r) { return String(r.ID) === String(d.id || ''); })[0];
  if (!rk) throw new Error('Rekap tidak ditemukan.');
  if (rk.Status !== 'MENUNGGU') throw new Error('Rekap ' + rk.ID + ' sudah ' + String(rk.Status).toLowerCase() + '.');
  var peta = petaAkun_();
  var pasangan = (d.jurnal || []).filter(function (p) { return p.akunDebit || p.akunKredit || rp_(p.nominal); });
  if (!pasangan.length) throw new Error('Tidak ada jurnal untuk dikonfirmasi.');
  var jurnal = pasangan.map(function (p, i) {
    var ket = String(p.keterangan || '').trim().toUpperCase();
    try {
      var j = jurnalDariPasangan_(p, peta);
      j.tanggal = rk.Tanggal; j.keterangan = ket; j.sumber = 'POS'; j.ref = String(rk.ID);
      validasiJurnal_(j, peta);
      return j;
    } catch (e) { throw new Error('Baris ' + (i + 1) + ' (' + (ket || 'tanpa keterangan') + '): ' + e.message); }
  });
  var ids = jurnal.map(function (j) { return tulisJurnal_(j, user); });
  var sistem = JSON.parse(rk.DataSistem || '[]');
  var sama = JSON.stringify(sistem.map(ringkasDraf_).sort()) === JSON.stringify(pasangan.map(ringkasDraf_).sort());
  rk.Status = 'DIKONFIRMASI';
  rk.DataFinal = JSON.stringify(pasangan.map(function (p) {
    return { keterangan: String(p.keterangan || '').trim().toUpperCase(), akunDebit: String(p.akunDebit), akunKredit: String(p.akunKredit),
      nominal: rp_(p.nominal), kontakDebit: p.kontakDebit || '', kontakKredit: p.kontakKredit || '' };
  }));
  rk.Jurnal = ids.join(',');
  rk.DikonfirmasiOleh = user.kode;
  rk.DikonfirmasiPada = sekarang_();
  var cat = String(d.catatan || '').trim();
  rk.Catatan = [rk.Catatan, sama ? '' : 'Ada penyesuaian', cat].filter(String).join(' | ');
  updateRow_('REKAP_KASIR', rk._row, rk);
  log_(user, 'KONFIRMASI_OMSET', { rekap: rk.ID, jurnal: ids, disesuaikan: !sama, catatan: cat });
  return { id: String(rk.ID), jurnal: ids, disesuaikan: !sama };
};

function ringkasDraf_(p) {
  return [String(p.akunDebit), String(p.akunKredit), rp_(p.nominal), p.kontakDebit || '', p.kontakKredit || ''].join(':');
}

/**
 * Laporan kasir harian / bulanan dari struk POS.
 * d = { mode: 'harian'|'bulanan', tanggal: 'yyyy-MM-dd', bulan: 'yyyy-MM', kasir: '' (semua) }
 */
AKSI.posLaporan = function (d) {
  var bulanan = d.mode === 'bulanan';
  var kunci = bulanan ? String(d.bulan || hariIni_().slice(0, 7)).slice(0, 7) : String(d.tanggal || hariIni_()).slice(0, 10);
  if (!(bulanan ? /^\d{4}-\d{2}$/ : /^\d{4}-\d{2}-\d{2}$/).test(kunci)) throw new Error('Periode tidak valid.');
  var kasir = String(d.kasir || '');
  var semua = rows_('POS_TRANSAKSI').filter(function (t) {
    return String(t.Tanggal).slice(0, kunci.length) === kunci && (!kasir || String(t.OPR) === kasir);
  });
  var nama = {};
  rows_('PENGGUNA').forEach(function (u) { nama[String(u.Kode)] = String(u.Nama); });
  var statusRekap = {};
  rows_('REKAP_KASIR').forEach(function (r) {
    if (r.Status === 'DIBATALKAN') return;
    String(r.Struk).split(',').forEach(function (no) { statusRekap[no] = r.Status; });
  });
  var METODE = ['TUNAI', 'QRIS', 'TRANSFER', 'EDC', 'BON'];
  var R = { jumlah: 0, subtotal: 0, diskon: 0, netto: 0, service: 0, pajak: 0, charge: 0, total: 0, halal: 0, alkohol: 0, item: 0,
    uangDiterima: 0, kembalian: 0, void: 0, totalVoid: 0, belumTutup: 0, menunggu: 0, dijurnal: 0 };
  var metode = {}, perKasir = {}, perHari = {}, perJam = {}, menu = {}, daftar = [];
  METODE.forEach(function (m) { metode[m] = { metode: m, jumlah: 0, total: 0 }; });
  var noLaku = {};
  semua.forEach(function (t) {
    var no = String(t.No), total = Number(t.Total) || 0;
    daftar.push({ no: no, tanggal: t.Tanggal, jam: t.Jam, meja: t.Meja, pelanggan: String(t.NamaPelanggan || t.KodePelanggan || ''),
      kasir: String(t.OPR), metode: t.Metode, total: total, status: t.Status });
    if (t.Status === 'VOID') { R.void++; R.totalVoid += total; return; }
    noLaku[no] = true;
    R.jumlah++;
    R.subtotal += (Number(t.SubHalal) || 0) + (Number(t.SubAlkohol) || 0);
    R.diskon += Number(t.Diskon) || 0;
    R.halal += Number(t.NetHalal) || 0; R.alkohol += Number(t.NetAlkohol) || 0;
    R.service += (Number(t.ServHalal) || 0) + (Number(t.ServAlkohol) || 0);
    R.pajak += (Number(t.PajakHalal) || 0) + (Number(t.PajakAlkohol) || 0);
    R.charge += (Number(t.ChargeHalal) || 0) + (Number(t.ChargeAlkohol) || 0);
    R.total += total;
    var m = metode[t.Metode] || (metode[t.Metode] = { metode: t.Metode, jumlah: 0, total: 0 });
    m.jumlah++; m.total += total;
    if (t.Metode === 'TUNAI') { R.uangDiterima += Number(t.Dibayar) || 0; R.kembalian += Number(t.Kembali) || 0; }
    var k = String(t.OPR);
    if (!perKasir[k]) perKasir[k] = { kasir: k, nama: nama[k] || k, jumlah: 0, total: 0, tunai: 0, nontunai: 0, bon: 0 };
    var pk = perKasir[k];
    pk.jumlah++; pk.total += total;
    if (t.Metode === 'TUNAI') pk.tunai += total; else if (t.Metode === 'BON') pk.bon += total; else pk.nontunai += total;
    if (bulanan) {
      var h = perHari[t.Tanggal] || (perHari[t.Tanggal] = { tanggal: t.Tanggal, jumlah: 0, total: 0, metode: {} });
      h.jumlah++; h.total += total; h.metode[t.Metode] = (h.metode[t.Metode] || 0) + total;
    } else {
      var jam = String(t.Jam).slice(0, 2) || '--';
      var j = perJam[jam] || (perJam[jam] = { jam: jam, jumlah: 0, total: 0 });
      j.jumlah++; j.total += total;
    }
    var rk = !t.TanggalRekap ? '' : (statusRekap[no] || 'DIKONFIRMASI');
    if (!rk) R.belumTutup++; else if (rk === 'MENUNGGU') R.menunggu++; else R.dijurnal++;
  });
  R.netto = R.halal + R.alkohol;
  R.rataRata = R.jumlah ? Math.round(R.total / R.jumlah) : 0;
  rows_('POS_DETAIL').forEach(function (x) {
    if (!noLaku[String(x.No)]) return;
    var id = String(x.IDMenu || x.Nama);
    var it = menu[id] || (menu[id] = { id: id, nama: x.Nama, kelompok: x.Kelompok, qty: 0, total: 0 });
    it.qty += Number(x.Qty) || 0; it.total += Number(x.Subtotal) || 0;
    R.item += Number(x.Qty) || 0;
  });
  var urut = function (o, f) { return Object.keys(o).map(function (k) { return o[k]; }).sort(f); };
  return {
    mode: bulanan ? 'bulanan' : 'harian', periode: kunci, kasir: kasir, ringkas: R,
    metode: urut(metode, function (a, b) { var i = METODE.indexOf(a.metode), j = METODE.indexOf(b.metode); return (i < 0 ? 99 : i) - (j < 0 ? 99 : j); }),
    perKasir: urut(perKasir, function (a, b) { return b.total - a.total; }),
    perHari: urut(perHari, function (a, b) { return a.tanggal < b.tanggal ? -1 : 1; }),
    perJam: urut(perJam, function (a, b) { return a.jam < b.jam ? -1 : 1; }),
    menu: urut(menu, function (a, b) { return b.qty - a.qty || b.total - a.total; }),
    struk: bulanan ? [] : daftar,
    kasirList: rows_('PENGGUNA').map(function (u) { return { kode: String(u.Kode), nama: String(u.Nama) }; })
  };
};

/**
 * Hapus transaksi POS (khusus Admin). Struk dan detailnya dihapus permanen; data lengkap disimpan di LOG.
 * d = { nos: ['POS-000001', ...] }  atau  { semua: true, mode, tanggal | bulan, kasir, konfirmasi: 'HAPUS' }
 * - struk VOID / belum tutup kasir: langsung dihapus
 * - struk di rekap yang MENUNGGU konfirmasi: dikeluarkan dari rekap (rekap dihitung ulang)
 * - struk yang omsetnya sudah DIJURNAL: dibuatkan jurnal koreksi (kebalikan), seperti void
 */
AKSI.posHapus = function (d, user) {
  var trx;
  if (d.semua) {
    if (String(d.konfirmasi || '').trim().toUpperCase() !== 'HAPUS') throw new Error('Ketik HAPUS untuk menghapus semua transaksi.');
    var bulanan = d.mode === 'bulanan';
    var kunci = bulanan ? String(d.bulan || '').slice(0, 7) : String(d.tanggal || '').slice(0, 10);
    if (!(bulanan ? /^\d{4}-\d{2}$/ : /^\d{4}-\d{2}-\d{2}$/).test(kunci)) throw new Error('Periode tidak valid.');
    var kasir = String(d.kasir || '');
    trx = rows_('POS_TRANSAKSI').filter(function (t) {
      return String(t.Tanggal).slice(0, kunci.length) === kunci && (!kasir || String(t.OPR) === kasir);
    });
  } else {
    var nos = (d.nos || []).map(String);
    if (!nos.length) throw new Error('Pilih struk yang akan dihapus.');
    trx = rows_('POS_TRANSAKSI').filter(function (t) { return nos.indexOf(String(t.No)) >= 0; });
    if (trx.length !== nos.length) throw new Error('Struk tidak ditemukan.');
  }
  if (!trx.length) throw new Error('Tidak ada transaksi untuk dihapus.');
  var noSet = {};
  trx.forEach(function (t) { noSet[String(t.No)] = true; });
  var detail = rows_('POS_DETAIL').filter(function (x) { return noSet[String(x.No)]; });
  var jurnalKoreksi = [], rekapUbah = {}, dijurnal = [];
  trx.forEach(function (t) {
    if (t.Status === 'VOID' || !t.TanggalRekap) return;
    var rk = rekapDariStruk_(String(t.No));
    if (rk && rk.Status === 'MENUNGGU') rekapUbah[String(rk.ID)] = true;
    else dijurnal.push(t);
  });
  // jurnal koreksi untuk omset yang sudah masuk Jurnal Umum
  dijurnal.forEach(function (t) {
    jurnalRekapStruk_([t], true).forEach(function (j) {
      j.tanggal = hariIni_();
      j.keterangan = 'HAPUS ' + t.No + ' (dihapus admin)';
      j.sumber = 'POS_VOID';
      j.ref = String(t.No);
      jurnalKoreksi.push(tulisJurnal_(j, user));
    });
  });
  log_(user, 'POS_HAPUS', { jumlah: trx.length, struk: trx.map(function (t) { var o = {}; SH.POS_TRANSAKSI.forEach(function (h) { o[h] = t[h]; }); return o; }),
    detail: detail.map(function (x) { return [x.No, x.IDMenu, x.Nama, x.Qty, x.Harga, x.Subtotal]; }), jurnalKoreksi: jurnalKoreksi });
  deleteRows_('POS_DETAIL', detail.map(function (x) { return x._row; }));
  deleteRows_('POS_TRANSAKSI', trx.map(function (t) { return t._row; }));
  // rekap yang belum dikonfirmasi dihitung ulang tanpa struk yang dihapus
  Object.keys(rekapUbah).forEach(function (id) {
    var rk = rows_('REKAP_KASIR').filter(function (r) { return String(r.ID) === id; })[0];
    if (rk) susunUlangRekap_(rk, user, 'Struk dihapus admin');
  });
  return { jumlah: trx.length, jurnalKoreksi: jurnalKoreksi, rekap: Object.keys(rekapUbah) };
};

/** Batalkan rekap yang belum dikonfirmasi: struk kembali "belum tutup kasir" dan bisa ditutup ulang. */
AKSI.posBatalRekap = function (d, user) {
  var rk = rows_('REKAP_KASIR').filter(function (r) { return String(r.ID) === String(d.id || ''); })[0];
  if (!rk) throw new Error('Rekap tidak ditemukan.');
  if (rk.Status !== 'MENUNGGU') throw new Error('Hanya rekap yang menunggu konfirmasi yang bisa dibatalkan.');
  if (!d.alasan) throw new Error('Alasan pembatalan wajib diisi.');
  var nos = String(rk.Struk).split(',');
  rows_('POS_TRANSAKSI').filter(function (t) { return nos.indexOf(String(t.No)) >= 0; }).forEach(function (t) {
    t.TanggalRekap = ''; updateRow_('POS_TRANSAKSI', t._row, t);
  });
  rk.Status = 'DIBATALKAN';
  rk.Catatan = (rk.Catatan ? rk.Catatan + ' | ' : '') + 'Dibatalkan ' + user.kode + ': ' + d.alasan;
  updateRow_('REKAP_KASIR', rk._row, rk);
  log_(user, 'BATAL_REKAP', { rekap: rk.ID, alasan: d.alasan });
  return 'Rekap ' + rk.ID + ' dibatalkan. Struk bisa ditutup kasir ulang.';
};

/** Dipanggil trigger harian: buat draf rekap untuk semua tanggal sebelum hari ini yang belum direkap (tetap perlu konfirmasi). */
function tutupKasirOtomatis() {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var hari = hariIni_(), tgl = {};
    rows_('POS_TRANSAKSI').forEach(function (t) {
      if (t.Tanggal < hari && !t.TanggalRekap && (t.Status === 'LUNAS' || t.Status === 'BON')) tgl[t.Tanggal] = 1;
    });
    Object.keys(tgl).sort().forEach(function (x) { tutupKasir_(x, { kode: 'SYSTEM', nama: 'Otomatis', peran: 'ADMIN' }); });
  } finally { lock.releaseLock(); }
}

// ===================== STOK OPNAME =====================
AKSI.stokDaftar = function (d) {
  var semua = rows_('STOK_OPNAME');
  var tanggalList = {};
  semua.forEach(function (r) { tanggalList[r.Tanggal + '|' + r.Kelompok] = 1; });
  var tgl = d.tanggal;
  var kel = d.kelompok === 'ALKOHOL' ? 'ALKOHOL' : 'HALAL';
  var isi = semua.filter(function (r) { return r.Tanggal === tgl && r.Kelompok === kel; });
  var contoh = [];
  if (!isi.length) {
    // pakai daftar barang dari opname terakhir kelompok ini sebagai template (qty dikosongkan)
    var terakhir = semua.filter(function (r) { return r.Kelompok === kel; }).map(function (r) { return r.Tanggal; }).sort().pop();
    if (terakhir) contoh = semua.filter(function (r) { return r.Tanggal === terakhir && r.Kelompok === kel; })
      .map(function (r) { return { nama: r.NamaBarang, satuan: r.Satuan, qty: '', harga: Number(r.Harga) || 0 }; });
  }
  return {
    riwayat: Object.keys(tanggalList).sort().reverse().map(function (k) { var p = k.split('|'); return { tanggal: p[0], kelompok: p[1] }; }),
    baris: isi.map(function (r) { return { nama: r.NamaBarang, satuan: r.Satuan, qty: Number(r.Qty) || 0, harga: Number(r.Harga) || 0 }; }),
    template: contoh
  };
};

AKSI.stokSimpan = function (d, user) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d.tanggal || ''))) throw new Error('Tanggal opname tidak valid.');
  var kel = d.kelompok === 'ALKOHOL' ? 'ALKOHOL' : 'HALAL';
  var lama = rows_('STOK_OPNAME').filter(function (r) { return r.Tanggal === d.tanggal && r.Kelompok === kel; });
  deleteRows_('STOK_OPNAME', lama.map(function (r) { return r._row; }));
  var baru = (d.baris || []).filter(function (b) { return b.nama && Number(b.qty) > 0; }).map(function (b) {
    var qty = Number(b.qty), harga = Number(b.harga) || 0;
    return { Tanggal: d.tanggal, NamaBarang: String(b.nama).toUpperCase(), Satuan: b.satuan || '', Qty: qty, Harga: harga, Total: rp_(qty * harga), Kelompok: kel };
  });
  append_('STOK_OPNAME', baru);
  var total = baru.reduce(function (s, b) { return s + b.Total; }, 0);
  log_(user, 'STOK_SIMPAN', { tanggal: d.tanggal, kelompok: kel, baris: baru.length, total: total });
  return { baris: baru.length, total: total };
};

// ===================== SALDO AWAL =====================
AKSI.saldoAwalDaftar = function () {
  return { mulai: getSet_('MULAI_BUKU'), saldo: rows_('SALDO_AWAL').map(function (r) { return { kode: String(r.Kode), kontak: String(r.Kontak || ''), saldo: Number(r.Saldo) || 0 }; }) };
};

AKSI.saldoAwalSimpan = function (d, user) {
  var peta = petaAkun_();
  var baris = (d.saldo || []).filter(function (s) { return s.kode && rp_(s.saldo); });
  var td = 0, tk = 0;
  baris.forEach(function (s) {
    var a = peta[String(s.kode)];
    if (!a) throw new Error('Akun ' + s.kode + ' tidak ada.');
    if (a.pos !== 'NERACA') throw new Error('Saldo awal hanya untuk akun neraca (' + s.kode + ' adalah akun laba rugi).');
    var n = rp_(s.saldo);
    var sisiDebit = (a.normal === 'DEBIT') === (n >= 0);
    if (sisiDebit) td += Math.abs(n); else tk += Math.abs(n);
  });
  if (td !== tk && !d.paksa) throw new Error('Saldo awal tidak seimbang: debit ' + td + ' ≠ kredit ' + tk + '. Selisih ' + (td - tk) + '.');
  var lama = rows_('SALDO_AWAL');
  deleteRows_('SALDO_AWAL', lama.map(function (r) { return r._row; }));
  append_('SALDO_AWAL', baris.map(function (s) { return { Kode: String(s.kode), Kontak: s.kontak || '', Saldo: rp_(s.saldo) }; }));
  log_(user, 'SALDO_AWAL', { baris: baris.length, debit: td, kredit: tk });
  return AKSI.saldoAwalDaftar();
};

// ===================== MESIN LAPORAN =====================
function konteks_() {
  return {
    akun: daftarAkun_(),
    jurnal: rows_('JURNAL').map(function (r) {
      return { id: String(r.ID), tgl: r.Tanggal, kode: String(r.Kode), d: Number(r.Debit) || 0, k: Number(r.Kredit) || 0, kontak: String(r.Kontak || ''), ket: r.Keterangan, opr: String(r.OPR), kel: r.Kelompok, sumber: r.Sumber };
    }),
    saldoAwal: rows_('SALDO_AWAL').map(function (r) { return { kode: String(r.Kode), kontak: String(r.Kontak || ''), saldo: Number(r.Saldo) || 0 }; }),
    stok: rows_('STOK_OPNAME').map(function (r) { return { tgl: r.Tanggal, kel: r.Kelompok, total: Number(r.Total) || 0 }; }),
    mulai: getSet_('MULAI_BUKU') || '0000-01-01'
  };
}

/** Nilai D−K saldo awal sebuah akun (opsional per kontak). */
function awalDK_(ctx, kode, kontak) {
  var a = ctx.akun.filter(function (x) { return x.kode === kode; })[0];
  var s = 0;
  ctx.saldoAwal.forEach(function (r) {
    if (r.kode !== kode) return;
    if (kontak !== undefined && r.kontak !== kontak) return;
    s += r.saldo;
  });
  return a && a.normal === 'KREDIT' ? -s : s;
}

/** Jumlah D−K mutasi jurnal untuk akun dalam rentang tanggal (inklusif). */
function mutasiDK_(ctx, kode, dari, sampai, kontak) {
  var s = 0;
  ctx.jurnal.forEach(function (j) {
    if (j.kode !== kode || j.tgl < dari || j.tgl > sampai) return;
    if (kontak !== undefined && j.kontak !== kontak) return;
    s += j.d - j.k;
  });
  return s;
}

function hariSebelum_(t) {
  var p = t.split('-');
  var d = new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2])));
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/** Nilai stok opname terakhir (kelompok) dengan tanggal <= batas. null bila belum ada. */
function opname_(ctx, kel, batas) {
  var tgl = null;
  ctx.stok.forEach(function (s) { if (s.kel === kel && s.tgl <= batas && (!tgl || s.tgl > tgl)) tgl = s.tgl; });
  if (!tgl) return null;
  var total = 0;
  ctx.stok.forEach(function (s) { if (s.kel === kel && s.tgl === tgl) total += s.total; });
  return { tanggal: tgl, total: total };
}

/**
 * Nilai persediaan pada akhir tanggal `batas`:
 * - stok opname terakhir <= batas bila ada (dan tidak sebelum tanggal mulai buku),
 * - selain itu saldo buku akun persediaan.
 */
function nilaiPersediaan_(ctx, kel, akunKode, batas) {
  var op = opname_(ctx, kel === 'ALKOHOL' ? 'ALKOHOL' : 'HALAL', batas);
  if (op && op.tanggal >= ctx.mulai) return { nilai: op.total, sumber: 'Stok opname ' + op.tanggal, tanggal: op.tanggal };
  return { nilai: awalDK_(ctx, akunKode) + mutasiDK_(ctx, akunKode, '0000-01-01', batas), sumber: 'Saldo buku akun ' + akunKode, tanggal: null };
}

/**
 * Laba Rugi periode [dari, sampai].
 * Bagian 1 usaha halal (semua akun laba rugi selain kelompok ALKOHOL),
 * Bagian 2 perhitungan hasil alkohol (akun laba rugi kelompok ALKOHOL).
 */
function hitungLabaRugi_(ctx, dari, sampai) {
  var sebelum = hariSebelum_(dari);
  function bagian(alk) {
    var kelOk = function (a) { return alk ? a.kelompok === 'ALKOHOL' : a.kelompok !== 'ALKOHOL'; };
    var persKode = alk ? '152' : '140';
    var pend = [], beli = [], beban = [], zakat = [];
    ctx.akun.forEach(function (a) {
      if (!kelOk(a)) return;
      var m = mutasiDK_(ctx, a.kode, dari, sampai);
      if (a.golongan === 'PENDAPATAN') pend.push({ kode: a.kode, nama: a.nama, nilai: -m });
      else if (a.golongan === 'PEMBELIAN') beli.push({ kode: a.kode, nama: a.nama, nilai: m });
      else if (a.golongan === 'BEBAN') beban.push({ kode: a.kode, nama: a.nama, nilai: m });
      else if (a.golongan === 'ZAKAT') zakat.push({ kode: a.kode, nama: a.nama, nilai: m });
    });
    var tambahPers = mutasiDK_(ctx, persKode, dari, sampai); // jurnal langsung ke akun persediaan
    if (tambahPers) beli.push({ kode: persKode, nama: 'Penambahan langsung ke akun persediaan', nilai: tambahPers });
    var awal = nilaiPersediaan_(ctx, alk ? 'ALKOHOL' : 'HALAL', persKode, sebelum);
    var akhir = nilaiPersediaan_(ctx, alk ? 'ALKOHOL' : 'HALAL', persKode, sampai);
    var jml = function (arr) { return arr.reduce(function (s, x) { return s + x.nilai; }, 0); };
    var totPend = jml(pend), totBeli = jml(beli);
    var siapJual = awal.nilai + totBeli;
    var hpp = siapJual - akhir.nilai;
    var labaKotor = totPend - hpp;
    var totBeban = jml(beban);
    var sebelumZakat = labaKotor - totBeban;
    var totZakat = jml(zakat);
    return {
      pendapatan: pend, totalPendapatan: totPend,
      persediaanAwal: awal, pembelian: beli, totalPembelian: totBeli, barangSiapJual: siapJual,
      persediaanAkhir: akhir, hpp: hpp, labaKotor: labaKotor,
      beban: beban, totalBeban: totBeban, labaSebelumZakat: sebelumZakat,
      zakat: zakat, totalZakat: totZakat, labaBersih: sebelumZakat - totZakat
    };
  }
  var halal = bagian(false), alk = bagian(true);
  return {
    dari: dari, sampai: sampai,
    halal: halal,
    alkohol: {
      penjualan: alk.pendapatan, totalPenjualan: alk.totalPendapatan,
      persediaanAwal: alk.persediaanAwal, pembelian: alk.pembelian, totalPembelian: alk.totalPembelian,
      persediaanAkhir: alk.persediaanAkhir, hpp: alk.hpp, beban: alk.beban, totalBeban: alk.totalBeban,
      hasil: alk.labaBersih
    }
  };
}

/** Neraca pada tanggal `per`. Laba berjalan & hasil alkohol dihitung dari tanggal mulai buku. */
function hitungNeraca_(ctx, per) {
  var lr = hitungLabaRugi_(ctx, ctx.mulai, per);
  var aktiva = { ASET_LANCAR: [], PERSEDIAAN: [], ASET_TETAP: [], AKUM_PENY: [] };
  var hutang = [], modal = [];
  var danaBuku = 0;
  ctx.akun.forEach(function (a) {
    if (a.pos !== 'NERACA') return;
    var dk = awalDK_(ctx, a.kode) + mutasiDK_(ctx, a.kode, '0000-01-01', per);
    if (a.golongan === 'PERSEDIAAN') {
      var n = a.kode === '152' ? lr.alkohol.persediaanAkhir.nilai : (a.kode === '140' ? lr.halal.persediaanAkhir.nilai : dk);
      aktiva.PERSEDIAAN.push({ kode: a.kode, nama: a.nama, nilai: n, kelompok: a.kelompok });
    } else if (GOL_AKTIVA.indexOf(a.golongan) >= 0) {
      aktiva[a.golongan].push({ kode: a.kode, nama: a.nama, nilai: dk, kelompok: a.kelompok });
    } else if (a.golongan === 'HUTANG') {
      hutang.push({ kode: a.kode, nama: a.nama, nilai: -dk });
    } else if (a.golongan === 'MODAL') {
      modal.push({ kode: a.kode, nama: a.nama, nilai: -dk });
    } else if (a.golongan === 'DANA_ALKOHOL') {
      danaBuku += -dk;
    }
  });
  var jml = function (arr) { return arr.reduce(function (s, x) { return s + x.nilai; }, 0); };
  var totLancar = jml(aktiva.ASET_LANCAR) + jml(aktiva.PERSEDIAAN);
  var totTetap = jml(aktiva.ASET_TETAP) + jml(aktiva.AKUM_PENY);
  var totAktiva = totLancar + totTetap;
  var totHutang = jml(hutang), totModal = jml(modal);
  var labaBerjalan = lr.halal.labaBersih;
  var dana = { saldoBuku: danaBuku, hasilAkumulasi: lr.alkohol.hasil, total: danaBuku + lr.alkohol.hasil };
  var totPassiva = totHutang + totModal + labaBerjalan + dana.total;
  // porsi kas yang merupakan dana alkohol (kas tetap satu, ditandai kelompok)
  return {
    per: per, mulai: ctx.mulai,
    asetLancar: aktiva.ASET_LANCAR, persediaan: aktiva.PERSEDIAAN, totalAsetLancar: totLancar,
    asetTetap: aktiva.ASET_TETAP, akumPeny: aktiva.AKUM_PENY, totalAsetTetap: totTetap,
    totalAktiva: totAktiva,
    hutang: hutang, totalHutang: totHutang, modal: modal, totalModal: totModal,
    labaBerjalan: labaBerjalan, danaAlkohol: dana, totalPassiva: totPassiva,
    selisih: totAktiva - totPassiva
  };
}

AKSI.laporan = function (d) {
  var ctx = konteks_();
  var dari = d.dari || ctx.mulai, sampai = d.sampai || hariIni_();
  if (dari < ctx.mulai) dari = ctx.mulai;
  return { labaRugi: hitungLabaRugi_(ctx, dari, sampai), neraca: hitungNeraca_(ctx, sampai) };
};

function hitungBukuBesar_(ctx, kode, dari, sampai, kontak) {
  var a = ctx.akun.filter(function (x) { return x.kode === kode; })[0];
  if (!a) throw new Error('Akun tidak ditemukan.');
  var tanda = a.normal === 'KREDIT' ? -1 : 1;
  var awal = (awalDK_(ctx, kode, kontak) + mutasiDK_(ctx, kode, '0000-01-01', hariSebelum_(dari), kontak)) * tanda;
  var perId = {};
  ctx.jurnal.forEach(function (j) { (perId[j.id] = perId[j.id] || []).push(j); });
  var baris = ctx.jurnal.filter(function (j) {
    return j.kode === kode && j.tgl >= dari && j.tgl <= sampai && (kontak === undefined || j.kontak === kontak);
  }).sort(function (x, y) { return x.tgl === y.tgl ? (x.id < y.id ? -1 : 1) : (x.tgl < y.tgl ? -1 : 1); });
  var saldo = awal, td = 0, tk = 0;
  var out = baris.map(function (j) {
    saldo += (j.d - j.k) * tanda; td += j.d; tk += j.k;
    var lawan = perId[j.id].filter(function (x) { return x.kode !== kode; }).map(function (x) { return x.kode; });
    return { id: j.id, tanggal: j.tgl, opr: j.opr, keterangan: j.ket, lawan: lawan.filter(function (v, i) { return lawan.indexOf(v) === i; }).join(', '), kontak: j.kontak, kelompok: j.kel, debit: j.d, kredit: j.k, saldo: saldo };
  });
  return { akun: a, dari: dari, sampai: sampai, saldoAwal: awal, totalDebit: td, totalKredit: tk, saldoAkhir: saldo, baris: out };
}

AKSI.bukuBesar = function (d) {
  var ctx = konteks_();
  var hasil = hitungBukuBesar_(ctx, String(d.kode), d.dari || ctx.mulai, d.sampai || hariIni_());
  // porsi alkohol pada akun kas/bank (kas tetap satu)
  var porsi = { halal: 0, alkohol: 0 };
  hasil.baris.forEach(function (b) { var n = b.debit - b.kredit; if (b.kelompok === 'ALKOHOL') porsi.alkohol += n; else porsi.halal += n; });
  hasil.porsiMutasi = porsi;
  return hasil;
};

function hitungBukuPembantu_(ctx, jenis, dari, sampai) {
  var p = PEMBANTU[jenis];
  if (!p) throw new Error('Jenis buku pembantu tidak dikenal.');
  var kontak = {};
  ctx.jurnal.forEach(function (j) { if (p.akun.indexOf(j.kode) >= 0 && j.kontak && j.kontak.indexOf(jenis) === 0) kontak[j.kontak] = 1; });
  ctx.saldoAwal.forEach(function (s) { if (p.akun.indexOf(s.kode) >= 0 && s.kontak && s.kontak.indexOf(jenis) === 0) kontak[s.kontak] = 1; });
  (ctx.kontak || []).forEach(function (k) { if (k.kode.indexOf(jenis) === 0) kontak[k.kode] = 1; });
  var baris = Object.keys(kontak).sort().map(function (kd) {
    var r = { kontak: kd, saldoAwal: 0, debit: 0, kredit: 0, saldoAkhir: 0 };
    p.akun.forEach(function (ak) {
      var bb = hitungBukuBesar_(ctx, ak, dari, sampai, kd);
      r.saldoAwal += bb.saldoAwal; r.debit += bb.totalDebit; r.kredit += bb.totalKredit; r.saldoAkhir += bb.saldoAkhir;
    });
    return r;
  });
  var tot = { saldoAwal: 0, debit: 0, kredit: 0, saldoAkhir: 0 };
  baris.forEach(function (r) { tot.saldoAwal += r.saldoAwal; tot.debit += r.debit; tot.kredit += r.kredit; tot.saldoAkhir += r.saldoAkhir; });
  var induk = 0;
  p.akun.forEach(function (ak) { induk += hitungBukuBesar_(ctx, ak, dari, sampai).saldoAkhir; });
  return { jenis: jenis, nama: p.nama, akun: p.akun, baris: baris, total: tot, saldoAkunInduk: induk, selisih: induk - tot.saldoAkhir };
}

AKSI.bukuPembantu = function (d) {
  var ctx = konteks_();
  ctx.kontak = AKSI.bootstrap({}, { peran: 'ADMIN' }).kontak;
  return hitungBukuPembantu_(ctx, String(d.jenis || 'CS'), d.dari || ctx.mulai, d.sampai || hariIni_());
};

AKSI.kartuKontak = function (d) {
  var ctx = konteks_();
  var kd = String(d.kontak || '');
  var jenis = kd.slice(0, 2);
  var p = PEMBANTU[jenis];
  if (!p) throw new Error('Kontak tidak dikenal.');
  var dari = d.dari || ctx.mulai, sampai = d.sampai || hariIni_();
  var semua = { saldoAwal: 0, totalDebit: 0, totalKredit: 0, saldoAkhir: 0, baris: [] };
  p.akun.forEach(function (ak) {
    var bb = hitungBukuBesar_(ctx, ak, dari, sampai, kd);
    semua.saldoAwal += bb.saldoAwal; semua.totalDebit += bb.totalDebit; semua.totalKredit += bb.totalKredit; semua.saldoAkhir += bb.saldoAkhir;
    bb.baris.forEach(function (b) { b.akun = ak; semua.baris.push(b); });
  });
  semua.baris.sort(function (x, y) { return x.tanggal === y.tanggal ? (x.id < y.id ? -1 : 1) : (x.tanggal < y.tanggal ? -1 : 1); });
  var s = semua.saldoAwal;
  var tanda = petaAkunCtx_(ctx)[p.akun[0]].normal === 'KREDIT' ? -1 : 1;
  semua.baris.forEach(function (b) { s += (b.debit - b.kredit) * tanda; b.saldo = s; });
  semua.kontak = kd; semua.nama = p.nama; semua.dari = dari; semua.sampai = sampai;
  return semua;
};

function petaAkunCtx_(ctx) { var m = {}; ctx.akun.forEach(function (a) { m[a.kode] = a; }); return m; }

// ===================== SINKRON GOOGLE SHEET ADMIN (masa uji paralel) =====================
/*
 * Selama masa uji paralel, admin tetap menginput jurnal di Google Sheet "DC RESTO 2026" (tab JURNAL,
 * format lama: NO · TANGGAL · OPR · KETERANGAN · KODE · NAMA AKUN · DEBIT · KREDIT · AKUN LAWAN · … · KODE CST/SUP/UB).
 * sinkronGS() menyalin isinya ke Jurnal Umum aplikasi sebagai pasangan debit–kredit (Sumber SINKRON_GS).
 * Google Sheet admin adalah sumber utama: baris yang diubah/dihapus di sana ikut berubah/terhapus di aplikasi.
 * Jalankan pasangTriggerSinkronGS() sekali untuk sinkron otomatis tiap 15 menit.
 */
var SINKRON_SUMBER_AWAL = '1jby4qnIItPLLMcu__QjgV05oD3TdLEx5bXbu6wCMqwU';
var SINKRON_TAB = 'JURNAL';
var SINKRON_BARIS_AWAL = 4; // data mulai baris 4 (baris 2–3 judul kolom)

function pasangTriggerSinkronGS() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'sinkronGS') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('sinkronGS').timeBased().everyMinutes(15).create();
  var hasil = sinkronGS();
  return 'Sinkron otomatis tiap 15 menit terpasang. ' + hasil.pesan;
}

function hentikanSinkronGS() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'sinkronGS') ScriptApp.deleteTrigger(t);
  });
  setSet_('SINKRON_STATUS', 'BERHENTI');
  return 'Sinkron otomatis dihentikan.';
}

/** Baca tab JURNAL Google Sheet admin → daftar pasangan {ref, tanggal, opr, keterangan, baris[]} */
function bacaSumberGS_(id) {
  var sh = SpreadsheetApp.openById(id).getSheetByName(SINKRON_TAB);
  if (!sh) throw new Error('Tab ' + SINKRON_TAB + ' tidak ditemukan di Google Sheet admin.');
  var n = sh.getLastRow() - SINKRON_BARIS_AWAL + 1;
  if (n < 1) return [];
  var vals = sh.getRange(SINKRON_BARIS_AWAL, 2, n, 12).getValues(); // kolom B..M
  return vals.map(function (r, i) {
    return { baris: SINKRON_BARIS_AWAL + i, no: r[0], tgl: r[1], opr: r[2], ket: r[3], kode: r[4], debit: r[6], kredit: r[7], kontak: r[10] };
  });
}

function angkaGS_(v) {
  if (typeof v === 'number') return Math.round(v);
  var s = String(v || '').replace(/[^\d,-]/g, '').replace(',', '.');
  return Math.round(Number(s) || 0);
}

function tanggalGS_(v) {
  if (Object.prototype.toString.call(v) === '[object Date]') return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  var s = String(v || '').trim();
  var m = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m) return m[0];
  m = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  var bln = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MEI: 5, MAY: 5, JUN: 6, JUL: 7, AGU: 8, AGS: 8, AUG: 8, SEP: 9, OKT: 10, OCT: 10, NOV: 11, DES: 12, DEC: 12 };
  m = s.toUpperCase().match(/(\d{1,2})\s+([A-Z]{3})[A-Z]*\s+(\d{4})/);
  if (m && bln[m[2]]) return m[3] + '-' + ('0' + bln[m[2]]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  return '';
}

/**
 * Susun baris sumber menjadi jurnal seimbang: baris berurutan di tanggal yang sama
 * dikumpulkan sampai debit = kredit (umumnya 2 baris: debit + kredit).
 */
function susunJurnalGS_(baris, peta) {
  var hasil = [], galat = [], cur = [];
  var tutup = function (alasan) {
    if (!cur.length) return;
    galat.push('Baris ' + cur[0].baris + (cur.length > 1 ? '–' + cur[cur.length - 1].baris : '') + ': ' + alasan);
    cur = [];
  };
  baris.forEach(function (x) {
    var kode = String(x.kode === '' || x.kode === null ? '' : x.kode).replace(/\.0+$/, '').trim();
    var d = angkaGS_(x.debit), k = angkaGS_(x.kredit);
    if (!kode && !d && !k) return; // baris kosong / nomor saja
    var tgl = tanggalGS_(x.tgl);
    var b = { baris: x.baris, no: String(x.no), tgl: tgl, opr: String(x.opr || '').trim(), ket: String(x.ket || '').trim(), kode: kode, debit: d, kredit: k, kontak: String(x.kontak || '').trim() };
    if (cur.length && b.tgl !== cur[0].tgl) tutup('debit dan kredit tidak seimbang');
    cur.push(b);
    var td = 0, tk = 0; cur.forEach(function (y) { td += y.debit; tk += y.kredit; });
    if (td === tk && td > 0) {
      var j = { ref: 'GS NO ' + cur.map(function (y) { return y.no; }).join('-'), tanggal: cur[0].tgl, opr: cur[0].opr || 'GS', keterangan: (cur[0].ket || '-').toUpperCase(),
        baris: cur.map(function (y) { return { kode: y.kode, debit: y.debit, kredit: y.kredit, kontak: y.kontak }; }), awal: cur[0].baris };
      j.kelompok = j.baris.some(function (y) { return peta[y.kode] && peta[y.kode].kelompok === 'ALKOHOL'; }) ? 'ALKOHOL' : 'HALAL';
      try {
        if (!j.tanggal) throw new Error('tanggal tidak terbaca');
        validasiJurnal_(j, peta);
        hasil.push(j);
      } catch (e) { galat.push('Baris ' + cur[0].baris + ': ' + e.message); }
      cur = [];
    }
  });
  tutup('debit dan kredit tidak seimbang (baris terakhir)');
  return { jurnal: hasil, galat: galat };
}

function sidikJurnal_(j) {
  return [j.tanggal, j.opr, j.keterangan, j.kelompok].concat(j.baris.map(function (b) { return [b.kode, rp_(b.debit), rp_(b.kredit), b.kontak || ''].join(':'); })).join('|');
}

function sinkronGS() {
  var lock = LockService.getScriptLock();
  lock.waitLock(60000);
  try {
    ensureSetup_();
    _cache = {};
    var sumber = getSet_('SINKRON_SUMBER') || SINKRON_SUMBER_AWAL;
    var peta = petaAkun_();
    var susun = susunJurnalGS_(bacaSumberGS_(sumber), peta);

    // jurnal yang sudah ada dari Google Sheet (hasil impor awal "EXCEL NO" juga dianggap milik sinkron)
    var semua = rows_('JURNAL');
    var milikGS = function (r) { return r.Sumber === 'SINKRON_GS' || /^EXCEL NO /.test(String(r.Ref || '')); };
    var lama = {};
    semua.filter(milikGS).forEach(function (r) {
      var ref = String(r.Ref).replace(/^EXCEL NO /, 'GS NO ');
      var g = lama[ref] = lama[ref] || { id: String(r.ID), tanggal: r.Tanggal, opr: String(r.OPR), keterangan: r.Keterangan, kelompok: r.Kelompok, baris: [], sumber: r.Sumber, dibuat: r.DibuatPada };
      g.baris.push({ kode: String(r.Kode), debit: Number(r.Debit) || 0, kredit: Number(r.Kredit) || 0, kontak: String(r.Kontak || '') });
    });

    var waktu = sekarang_(), baru = 0, ubah = 0, tetap = 0, objs = [];
    susun.jurnal.forEach(function (j) {
      var l = lama[j.ref], id, dibuat = waktu;
      if (l && l.kelompok === j.kelompok) {
        id = l.id;
        if (sidikJurnal_(l) === sidikJurnal_(j) && l.sumber === 'SINKRON_GS') { tetap++; dibuat = l.dibuat; } else ubah++;
      } else {
        id = j.kelompok === 'ALKOHOL' ? nomor_('NO_AL', 'AL-', 5) : nomor_('NO_JU', 'JU-', 5);
        baru++;
      }
      if (l) delete lama[j.ref];
      j.baris.forEach(function (b) {
        objs.push({ ID: id, Tanggal: j.tanggal, OPR: j.opr, Keterangan: j.keterangan, Kode: b.kode, NamaAkun: peta[b.kode].nama,
          Debit: rp_(b.debit), Kredit: rp_(b.kredit), Kontak: b.kontak || '', Kelompok: j.kelompok, Sumber: 'SINKRON_GS', Ref: j.ref, DibuatPada: dibuat });
      });
    });
    var hapus = Object.keys(lama).length;

    if (baru || ubah || hapus) {
      // tulis ulang sheet JURNAL sekaligus: jurnal aplikasi (POS, manual, dll.) tetap, jurnal GS diganti versi terbaru
      var head = SH.JURNAL;
      var tulis = pasangJurnal_(semua.filter(function (r) { return !milikGS(r); }).concat(objs))
        .map(function (o) { return head.map(function (h) { return o[h] === undefined ? '' : o[h]; }); });
      var sh = sheet_('JURNAL'), lamaN = sh.getLastRow() - 1;
      if (sh.getMaxRows() < tulis.length + 1) sh.insertRowsAfter(sh.getMaxRows(), tulis.length + 1 - sh.getMaxRows());
      (TEKS.JURNAL || []).forEach(function (kol) { var c = head.indexOf(kol) + 1; if (c > 0) sh.getRange(2, c, tulis.length || 1, 1).setNumberFormat('@'); });
      if (tulis.length) sh.getRange(2, 1, tulis.length, head.length).setValues(tulis);
      if (lamaN > tulis.length) sh.getRange(tulis.length + 2, 1, lamaN - tulis.length, head.length).clearContent();
      delete _cache.JURNAL;
    }

    // jurnal GS yang kemungkinan juga diinput di aplikasi
    var dobel = [];
    var pk = petaKunciJurnal_();
    Object.keys(pk).forEach(function (k) {
      var gs = pk[k].filter(function (x) { return x.sumber === 'SINKRON_GS'; }), app = pk[k].filter(function (x) { return x.sumber !== 'SINKRON_GS'; });
      if (gs.length && app.length) dobel.push(app.map(function (x) { return x.id; }).join(', ') + ' (aplikasi) = ' + gs.map(function (x) { return x.id; }).join(', ') + ' (GS), ' + gs[0].tanggal);
    });
    setSet_('SINKRON_DOBEL', dobel.slice(0, 30).join('\n'));
    var pesan = 'Sinkron ' + waktu + ': ' + susun.jurnal.length + ' jurnal dari Google Sheet admin (' + baru + ' baru, ' + ubah + ' berubah, ' + hapus + ' dihapus, ' + tetap + ' tetap)' +
      (susun.galat.length ? '; ' + susun.galat.length + ' baris dilewati' : '') +
      (dobel.length ? '; ' + dobel.length + ' kemungkinan dobel dengan jurnal aplikasi' : '') + '.';
    setSet_('SINKRON_TERAKHIR', waktu);
    setSet_('SINKRON_HASIL', pesan);
    setSet_('SINKRON_GALAT', susun.galat.slice(0, 30).join('\n'));
    setSet_('SINKRON_STATUS', 'AKTIF');
    if (baru || ubah || hapus || susun.galat.length) log_({ kode: 'SYSTEM' }, 'SINKRON_GS', { baru: baru, ubah: ubah, hapus: hapus, galat: susun.galat.slice(0, 20) });
    return { pesan: pesan, baru: baru, ubah: ubah, hapus: hapus, tetap: tetap, galat: susun.galat };
  } finally {
    lock.releaseLock();
  }
}

/** Dipanggil dari sheet admin. Hanya menjalankan sinkron (membaca sheet admin), tidak menerima data dari luar. */
function sinkronLewatWeb_() {
  var out;
  try {
    var t = getSet_('SINKRON_TERAKHIR');
    var dt = t ? (new Date() - new Date(t.replace(' ', 'T') + '+08:00')) / 1000 : 9999;
    if (dt < 20) out = { ok: true, pesan: 'Baru saja disinkron (' + t + ' WITA). ' + getSet_('SINKRON_HASIL'), galat: [] };
    else { var h = sinkronGS(); out = { ok: true, pesan: h.pesan, galat: h.galat.slice(0, 15) }; }
  } catch (err) { out = { ok: false, pesan: String(err.message || err) }; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

AKSI.sinkronSekarang = function () {
  var h = sinkronGS();
  return { pesan: h.pesan, galat: h.galat.slice(0, 30) };
};

AKSI.sinkronStatus = function () {
  return { status: getSet_('SINKRON_STATUS'), terakhir: getSet_('SINKRON_TERAKHIR'), hasil: getSet_('SINKRON_HASIL'),
    galat: String(getSet_('SINKRON_GALAT') || '').split('\n').filter(String), dobel: String(getSet_('SINKRON_DOBEL') || ''), sumber: getSet_('SINKRON_SUMBER') || SINKRON_SUMBER_AWAL };
};

// ===================== MENU DI GOOGLE SHEETS =====================
/** Menu "Dive Center Resto" di toolbar Google Sheet RESTO DC (muncul otomatis saat sheet dibuka). */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('Dive Center Resto')
    .addItem('Sinkron sekarang dari DC RESTO 2026', 'menuSinkronSekarang')
    .addItem('Status sinkron terakhir', 'menuStatusSinkron')
    .addSeparator()
    .addItem('Pasang sinkron otomatis (tiap 15 menit)', 'menuPasangSinkron')
    .addItem('Hentikan sinkron otomatis', 'menuHentikanSinkron')
    .addSeparator()
    .addItem('Pasang rekap kasir otomatis (tengah malam)', 'menuPasangTutupKasir')
    .addItem('Buka aplikasi', 'menuBukaAplikasi')
    .addToUi();
}

function pesanMenu_(judul, isi) { SpreadsheetApp.getUi().alert(judul, isi, SpreadsheetApp.getUi().ButtonSet.OK); }

function menuSinkronSekarang() {
  var h = sinkronGS();
  pesanMenu_('Sinkron selesai', h.pesan + (h.galat.length ? '\n\nBaris yang dilewati:\n' + h.galat.slice(0, 15).join('\n') : ''));
}
function menuStatusSinkron() {
  var st = AKSI.sinkronStatus();
  var trigger = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'sinkronGS'; });
  pesanMenu_('Status sinkron', 'Sinkron otomatis: ' + (trigger ? 'AKTIF (tiap 15 menit)' : 'TIDAK AKTIF') +
    '\nTerakhir: ' + (st.terakhir || 'belum pernah') + ' WITA\n' + (st.hasil || '') +
    (st.galat.length ? '\n\nBaris yang dilewati:\n' + st.galat.slice(0, 15).join('\n') : ''));
}
function menuPasangSinkron() { pesanMenu_('Sinkron otomatis', pasangTriggerSinkronGS()); }
function menuHentikanSinkron() { pesanMenu_('Sinkron otomatis', hentikanSinkronGS()); }
function menuPasangTutupKasir() { pesanMenu_('Rekap kasir otomatis', pasangTriggerTutupKasir()); }
function menuBukaAplikasi() {
  var url = ScriptApp.getService().getUrl() || '';
  var html = HtmlService.createHtmlOutput('<p style="font-family:sans-serif">' + (url ? '<a href="' + url + '" target="_blank">Buka aplikasi Dive Center Resto</a>' : 'Aplikasi belum di-deploy sebagai aplikasi web.') + '</p>').setWidth(320).setHeight(90);
  SpreadsheetApp.getUi().showModalDialog(html, 'Aplikasi');
}

// ===== ekspor untuk pengujian di luar Apps Script (diabaikan oleh Google) =====
if (typeof module !== 'undefined') {
  module.exports = { hitungLabaRugi_: hitungLabaRugi_, hitungNeraca_: hitungNeraca_, hitungBukuBesar_: hitungBukuBesar_,
    hitungBukuPembantu_: hitungBukuPembantu_, jurnalRekapStruk_: jurnalRekapStruk_, hitungStruk_: hitungStruk_,
    validasiJurnal_: validasiJurnal_, jurnalDariPasangan_: jurnalDariPasangan_, COA: COA, posDari_: posDari_, setGetSet: function (f) { getSet_ = f; } };
}
