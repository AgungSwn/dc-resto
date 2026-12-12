/**
 * MENU UNTUK GOOGLE SHEET ADMIN "DC RESTO 2026"
 *
 * Pasang di sheet DC RESTO 2026 (bukan di RESTO DC):
 * 1. Buka DC RESTO 2026 → Ekstensi → Apps Script.
 * 2. Hapus isi Kode.gs, tempel file ini, simpan (Ctrl + S).
 * 3. Isi URL_APLIKASI di bawah dengan alamat aplikasi web dc-resto
 *    (di project dc-resto: Terapkan → Kelola deployment → salin URL yang berakhiran /exec).
 * 4. Refresh sheet DC RESTO 2026 → muncul menu "Dive Center Resto".
 *    Saat pertama dipakai, Google minta izin → Izinkan.
 *
 * Tanpa menekan tombol pun, aplikasi tetap mengambil data dari sheet ini otomatis tiap 15 menit.
 */
var URL_APLIKASI = 'https://script.google.com/macros/s/AKfycbxLvv4j-rXGofcjWnm8OhlTLZMAra1ghMC1Wx4FDNiriUm01LyTqynmkm0cYIOjuLtB/exec';

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Dive Center Resto')
    .addItem('Kirim ke aplikasi sekarang', 'kirimKeAplikasi')
    .addItem('Buka aplikasi', 'bukaAplikasi')
    .addToUi();
}

function kirimKeAplikasi() {
  var ui = SpreadsheetApp.getUi();
  SpreadsheetApp.getActive().toast('Mengirim jurnal ke aplikasi…', 'Dive Center Resto', 10);
  try {
    var res = UrlFetchApp.fetch(URL_APLIKASI + '?aksi=sinkron', { muteHttpExceptions: true, followRedirects: true });
    var teks = res.getContentText();
    var h;
    try { h = JSON.parse(teks); } catch (e) {
      throw new Error('Jawaban aplikasi tidak dikenali. Periksa URL_APLIKASI (harus alamat /exec aplikasi dc-resto versi terbaru).');
    }
    if (!h.ok) throw new Error(h.pesan);
    ui.alert('Terkirim ke aplikasi', h.pesan + (h.galat && h.galat.length ? '\n\nBaris yang dilewati (periksa debit/kredit atau kode akunnya):\n' + h.galat.join('\n') : ''), ui.ButtonSet.OK);
  } catch (e) {
    ui.alert('Gagal mengirim', String(e.message || e), ui.ButtonSet.OK);
  }
}

function bukaAplikasi() {
  var html = HtmlService.createHtmlOutput('<p style="font-family:sans-serif"><a href="https://agungswn.github.io/dc-resto/" target="_blank">Buka aplikasi Dive Center Resto</a></p>').setWidth(320).setHeight(90);
  SpreadsheetApp.getUi().showModalDialog(html, 'Aplikasi');
}
