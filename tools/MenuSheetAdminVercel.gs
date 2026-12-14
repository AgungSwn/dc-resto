/**
 * MENU UNTUK GOOGLE SHEET ADMIN "DC RESTO 2026" — VERSI VERCEL + NEON
 *
 * Pengganti MenuSheetAdmin.gs setelah aplikasi pindah ke Vercel.
 * Pasang di sheet DC RESTO 2026: Ekstensi → Apps Script → ganti isi Kode.gs dengan file ini,
 * isi ALAMAT_VERCEL dan KUNCI_SINKRON, simpan, lalu refresh sheet → muncul menu "Dive Center Resto".
 *
 * Berbeda dengan versi Apps Script, di sini sheet admin yang MENGIRIM isinya ke aplikasi.
 * Agar terkirim otomatis tiap 15 menit, jalankan sekali menu "Pasang kirim otomatis".
 */
var ALAMAT_VERCEL = 'https://ISI-ALAMAT-VERCEL.vercel.app';
var KUNCI_SINKRON = 'ISI-KUNCI-SINKRON';
var TAB = 'JURNAL', BARIS_AWAL = 4; // data mulai baris 4, kolom B..M

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Dive Center Resto')
    .addItem('Kirim ke aplikasi sekarang', 'kirimKeAplikasi')
    .addItem('Pasang kirim otomatis (tiap 15 menit)', 'pasangKirimOtomatis')
    .addItem('Hentikan kirim otomatis', 'hentikanKirimOtomatis')
    .addItem('Buka aplikasi', 'bukaAplikasi')
    .addToUi();
}

function kirimData_() {
  var sh = SpreadsheetApp.getActive().getSheetByName(TAB);
  if (!sh) throw new Error('Tab ' + TAB + ' tidak ditemukan.');
  var n = sh.getLastRow() - BARIS_AWAL + 1;
  var baris = n < 1 ? [] : sh.getRange(BARIS_AWAL, 2, n, 12).getValues().map(function (r) {
    return r.map(function (v) { return Object.prototype.toString.call(v) === '[object Date]' ? Utilities.formatDate(v, 'Asia/Makassar', 'yyyy-MM-dd') : v; });
  });
  var res = UrlFetchApp.fetch(ALAMAT_VERCEL.replace(/\/+$/, '') + '/api/sinkron', {
    method: 'post', contentType: 'application/json', payload: JSON.stringify({ kunci: KUNCI_SINKRON, baris: baris }), muteHttpExceptions: true
  });
  var h;
  try { h = JSON.parse(res.getContentText()); } catch (e) { throw new Error('Jawaban aplikasi tidak dikenali. Periksa ALAMAT_VERCEL.'); }
  if (!h.ok) throw new Error(h.pesan);
  return h;
}

function kirimKeAplikasi() {
  var ui = SpreadsheetApp.getUi();
  SpreadsheetApp.getActive().toast('Mengirim jurnal ke aplikasi…', 'Dive Center Resto', 10);
  try {
    var h = kirimData_();
    ui.alert('Terkirim ke aplikasi', h.pesan + (h.galat && h.galat.length ? '\n\nBaris yang dilewati (periksa debit/kredit atau kode akunnya):\n' + h.galat.join('\n') : ''), ui.ButtonSet.OK);
  } catch (e) {
    ui.alert('Gagal mengirim', String(e.message || e), ui.ButtonSet.OK);
  }
}

/** Dipanggil trigger tiap 15 menit. */
function kirimOtomatis() { kirimData_(); }

function pasangKirimOtomatis() {
  hentikanKirimOtomatis_();
  ScriptApp.newTrigger('kirimOtomatis').timeBased().everyMinutes(15).create();
  SpreadsheetApp.getUi().alert('Kirim otomatis tiap 15 menit sudah aktif.');
}

function hentikanKirimOtomatis_() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'kirimOtomatis') ScriptApp.deleteTrigger(t); });
}

function hentikanKirimOtomatis() {
  hentikanKirimOtomatis_();
  SpreadsheetApp.getUi().alert('Kirim otomatis dihentikan.');
}

function bukaAplikasi() {
  var html = HtmlService.createHtmlOutput('<p style="font-family:sans-serif"><a href="' + ALAMAT_VERCEL + '" target="_blank">Buka aplikasi Dive Center Resto</a></p>').setWidth(320).setHeight(90);
  SpreadsheetApp.getUi().showModalDialog(html, 'Aplikasi');
}
