/**
 * PINDAHKAN DATA KE VERSI VERCEL + NEON (dijalankan sekali)
 *
 * Pasang di project Apps Script aplikasi RESTO DC (yang berisi Code.gs):
 * 1. Buka Google Sheet aplikasi → Ekstensi → Apps Script.
 * 2. Klik + → Skrip, beri nama PindahKeVercel, tempel isi file ini.
 * 3. Isi ALAMAT_VERCEL dan KUNCI_IMPOR di bawah, simpan (Ctrl + S).
 * 4. Pilih fungsi pindahkanKeVercel di atas, klik Jalankan. Tunggu sampai log "SELESAI".
 *
 * Semua sheet (AKUN, MENU, POS, JURNAL, KONTAK, PENGGUNA, dll.) disalin ke database Neon.
 * Data di versi Vercel diganti dengan isi Google Sheet ini. Google Sheet tidak diubah.
 * Boleh dijalankan ulang (misalnya sesaat sebelum pindah total) — hasilnya selalu sama dengan isi Sheet.
 */
var ALAMAT_VERCEL = 'https://ISI-ALAMAT-VERCEL.vercel.app';
var KUNCI_IMPOR = 'ISI-KUNCI-IMPOR';

function pindahkanKeVercel() {
  ensureSetup_();
  var url = ALAMAT_VERCEL.replace(/\/+$/, '') + '/api/impor';
  var laporan = [];
  Object.keys(SH).forEach(function (nama) {
    _cache = {};
    var baris = bacaSheet_(nama, SH[nama]).map(function (o) { delete o._row; return o; });
    var ukuran = nama === 'MENU_FOTO' ? 40 : 1500;
    var i = 0;
    do {
      kirimImpor_(url, { kunci: KUNCI_IMPOR, lembar: nama, mulai: i === 0, baris: baris.slice(i, i + ukuran) });
      i += ukuran;
    } while (i < baris.length);
    laporan.push(nama + ': ' + baris.length + ' baris');
    Logger.log(nama + ': ' + baris.length + ' baris terkirim');
  });
  var h = kirimImpor_(url, { kunci: KUNCI_IMPOR, selesai: true });
  var beda = Object.keys(h.jumlah || {}).filter(function (n) {
    var sumber = laporan.filter(function (l) { return l.indexOf(n + ':') === 0; })[0];
    return sumber && Number(sumber.split(': ')[1].split(' ')[0]) !== h.jumlah[n];
  });
  Logger.log(beda.length ? 'PERIKSA, jumlah berbeda: ' + beda.join(', ') : 'SELESAI. Semua data sudah ada di Neon.');
  return laporan.join('\n');
}

function kirimImpor_(url, isi) {
  var res = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', payload: JSON.stringify(isi), muteHttpExceptions: true });
  var teks = res.getContentText(), h;
  try { h = JSON.parse(teks); } catch (e) { throw new Error('Jawaban Vercel tidak dikenali (periksa ALAMAT_VERCEL): ' + teks.slice(0, 200)); }
  if (!h.ok) throw new Error('Gagal di ' + (isi.lembar || 'akhir') + ': ' + h.pesan);
  return h;
}
