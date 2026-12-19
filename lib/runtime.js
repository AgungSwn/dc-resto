/**
 * Menjalankan src/Code.gs (kode Apps Script yang sama persis) di server Vercel.
 *
 * Code.gs tetap menganggap dirinya memakai Google Sheet. Di sini "sheet" disimulasikan di memori:
 * isi tabel Postgres (Neon) dimuat dulu, Code.gs dijalankan, lalu perubahan baris (tambah/ubah/hapus)
 * ditulis balik ke Postgres dalam satu transaksi. Jadi logika akuntansi, POS, jurnal, laporan, dll.
 * tidak ditulis ulang — cukup satu sumber kebenaran: src/Code.gs.
 */
const fs = require('fs'), vm = require('vm'), crypto = require('crypto'), path = require('path');

const CODE_PATH = path.join(__dirname, '..', 'src', 'Code.gs');
const script = new vm.Script(fs.readFileSync(CODE_PATH, 'utf8'), { filename: 'Code.gs' });

// Ambil SH (judul kolom tiap sheet) dari Code.gs
const SKEMA = (function () {
  const ctx = vm.createContext({});
  try { script.runInContext(ctx); } catch (e) { /* hanya butuh deklarasi var */ }
  return { SH: JSON.parse(JSON.stringify(ctx.SH)), TEKS: JSON.parse(JSON.stringify(ctx.TEKS || {})), TZ: ctx.TZ || 'Asia/Makassar' };
})();

// Kolom angka (disimpan sebagai numeric di Postgres). Kolom lain disimpan sebagai teks.
const ANGKA = {
  MENU: ['Harga'],
  POS_TRANSAKSI: ['SubHalal', 'SubAlkohol', 'Diskon', 'NetHalal', 'NetAlkohol', 'PajakHalal', 'PajakAlkohol', 'ServHalal',
    'ServAlkohol', 'Total', 'Dibayar', 'Kembali'],
  POS_DETAIL: ['Qty', 'Harga', 'Subtotal'],
  JURNAL: ['Jumlah'],
  STOK_OPNAME: ['Qty', 'Harga', 'Total'],
  SALDO_AWAL: ['Saldo']
};

// Sheet yang besar: tidak dimuat kecuali dibutuhkan
const LOG_SHEET = 'LOG';
const TAMBAH_SAJA = ['LOG', 'STRUK_GAMBAR']; // boleh ditambah tanpa dimuat dulu
const MALAS = ['LOG', 'MENU_FOTO', 'STRUK_GAMBAR'];

class PerluTabel extends Error {
  constructor(nama) { super('PERLU_TABEL ' + nama); this.nama = nama; }
}

const kosong = (v) => v === '' || v === null || v === undefined;

/** Sheet di memori. data[0] = judul kolom; ids[i] = _id baris di Postgres (null = baris baru). */
function buatSheet(nama, head, muatan, perlu, opsi) {
  opsi = opsi || {};
  const data = [head.slice()], ids = ['H'];
  let maxRows = 1000;
  if (muatan) muatan.rows.forEach((r, i) => { data.push(r.slice()); ids.push(muatan.ids[i]); });
  const malas = !muatan && !opsi.tambahSaja && !opsi.sementara;
  const jaga = () => { if (malas) { perlu.add(nama); throw new PerluTabel(nama); } };
  const sh = {
    _nama: nama, _data: data, _ids: ids, _head: head, _dimuat: !!muatan, _sementara: !!opsi.sementara,
    getName: () => nama,
    getLastRow: () => { jaga(); return data.length; },
    getMaxRows: () => { jaga(); return Math.max(maxRows, data.length); },
    getLastColumn: () => head.length,
    setFrozenRows: () => sh,
    appendRow: (r) => { jaga(); data.push(r.slice()); ids.push(null); return sh; },
    deleteRow: (r) => { jaga(); if (r > 1) { data.splice(r - 1, 1); ids.splice(r - 1, 1); } },
    insertRowsAfter: (r, n) => { maxRows += n; return sh; },
    getRange: (r, c, nr, nc) => {
      jaga();
      nr = nr || 1; nc = nc || 1;
      const rg = {
        getValues: () => {
          if (opsi.tambahSaja && r + nr - 1 > 1) { perlu.add(nama); throw new PerluTabel(nama); }
          const out = [];
          for (let i = 0; i < nr; i++) {
            const row = data[r - 1 + i] || [], o = [];
            for (let j = 0; j < nc; j++) o.push(row[c - 1 + j] === undefined || row[c - 1 + j] === null ? '' : row[c - 1 + j]);
            out.push(o);
          }
          return out;
        },
        setValues: (v) => {
          for (let i = 0; i < nr; i++) {
            if (r + i === 1) continue; // judul kolom tetap
            while (data.length < r + i) { data.push([]); ids.push(null); }
            const row = data[r - 1 + i];
            for (let j = 0; j < nc; j++) row[c - 1 + j] = v[i][j];
          }
          return rg;
        },
        clearContent: () => {
          for (let i = 0; i < nr; i++) {
            if (r + i === 1) continue;
            const row = data[r - 1 + i];
            if (row) for (let j = 0; j < nc; j++) row[c - 1 + j] = '';
          }
          while (data.length > 1 && data[data.length - 1].every(kosong)) { data.pop(); ids.pop(); }
          return rg;
        },
        setNumberFormat: () => rg, setFontWeight: () => rg, setBackground: () => rg, setFontColor: () => rg
      };
      return rg;
    }
  };
  return sh;
}

const pad = (n) => String(n).padStart(2, '0');
function formatDate(d, tz, fmt) {
  const x = new Date(new Date(d).getTime() + 8 * 3600 * 1000); // WITA = UTC+8, tanpa musim panas
  return fmt.replace('yyyy', x.getUTCFullYear()).replace('MM', pad(x.getUTCMonth() + 1)).replace('dd', pad(x.getUTCDate()))
    .replace('HH', pad(x.getUTCHours())).replace('mm', pad(x.getUTCMinutes())).replace('ss', pad(x.getUTCSeconds()));
}

/**
 * Satu kali jalan Code.gs.
 * dunia = { tabel: {NAMA: {ids, rows}}, properti: {}, sesi: {}, sumberGS: {baris} | null }
 */
function jalankanSekali(dunia, fn, args) {
  const perlu = new Set();
  const sheets = {};
  Object.keys(SKEMA.SH).forEach((nama) => {
    const m = dunia.tabel[nama];
    sheets[nama] = buatSheet(nama, SKEMA.SH[nama], m ? { ids: m.ids.slice(), rows: m.rows.map((r) => r.slice()) } : null, perlu,
      { tambahSaja: !m && TAMBAH_SAJA.indexOf(nama) >= 0 });
  });
  const lain = {};
  const ss = {
    getSheetByName: (n) => sheets[n] || lain[n] || null,
    insertSheet: (n) => (lain[n] = buatSheet(n, [], null, perlu, { sementara: true })),
    getSheets: () => Object.values(sheets).concat(Object.values(lain)),
    deleteSheet: () => { },
    getName: () => 'DC RESTO (Neon)'
  };
  const props = Object.assign({}, dunia.properti), propUbah = {};
  const sesi = Object.assign({}, dunia.sesi), sesiUbah = {};

  const sumberGS = {
    openById: () => ({
      getSheetByName: (n) => {
        if (!dunia.sumberGS) throw new Error('Belum ada data dari Google Sheet admin DC RESTO 2026. Tekan menu "Kirim ke aplikasi sekarang" di sheet admin.');
        const baris = dunia.sumberGS.baris || [];
        const awal = 4; // data mulai baris 4, kolom B..M
        return {
          getLastRow: () => awal - 1 + baris.length,
          getRange: (r, c, nr, nc) => ({
            getValues: () => baris.slice(r - awal, r - awal + nr).map((x) => { const o = []; for (let j = 0; j < nc; j++) o.push(x[c - 2 + j] === undefined || x[c - 2 + j] === null ? '' : x[c - 2 + j]); return o; })
          })
        };
      }
    })
  };

  const ctx = {
    console,
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, openById: sumberGS.openById, getUi: () => { throw new Error('Tidak tersedia di versi web.'); } },
    Utilities: {
      formatDate,
      getUuid: () => crypto.randomUUID(),
      computeDigest: (alg, s) => Array.from(crypto.createHash('sha256').update(s, 'utf8').digest()).map((b) => (b > 127 ? b - 256 : b)),
      DigestAlgorithm: { SHA_256: 'SHA_256' }, Charset: { UTF_8: 'UTF_8' }
    },
    CacheService: {
      getScriptCache: () => ({
        put: (k, v) => { sesi[k] = String(v); sesiUbah[k] = String(v); },
        get: (k) => (k in sesi && sesi[k] !== null ? sesi[k] : null),
        remove: (k) => { sesi[k] = null; sesiUbah[k] = null; }
      })
    },
    LockService: { getScriptLock: () => ({ waitLock: () => { }, releaseLock: () => { } }) }, // diganti kunci Postgres
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (k in props ? props[k] : null),
        setProperty: (k, v) => { props[k] = String(v); propUbah[k] = String(v); }
      })
    },
    ScriptApp: {
      getProjectTriggers: () => [], deleteTrigger: () => { }, getService: () => ({ getUrl: () => '' }),
      newTrigger: () => { const t = { timeBased: () => t, everyDays: () => t, everyMinutes: () => t, atHour: () => t, nearMinute: () => t, inTimezone: () => t, create: () => t }; return t; }
    },
    ContentService: {
      createTextOutput: (s) => { const o = { _isi: s, setMimeType: () => o, getContent: () => s }; return o; },
      MimeType: { JSON: 'JSON' }
    },
    HtmlService: {}
  };
  vm.createContext(ctx);
  script.runInContext(ctx);
  // Hanya untuk pengujian otomatis: buka mode tanpa login. Jangan pasang variabel ini di Vercel.
  if (process.env.TANPA_LOGIN_UJI === '1') vm.runInContext('TANPA_LOGIN = true', ctx);
  if (typeof ctx[fn] !== 'function') throw new Error('Fungsi tidak dikenal: ' + fn);

  let hasil, galat = null;
  try {
    hasil = ctx[fn].apply(null, JSON.parse(JSON.stringify(args || [])));
    if (hasil && typeof hasil.getContent === 'function') hasil = JSON.parse(hasil.getContent());
    hasil = hasil === undefined ? null : JSON.parse(JSON.stringify(hasil));
  } catch (e) {
    if (e instanceof PerluTabel || (e && /^PERLU_TABEL /.test(e.message))) perlu.add(e.nama || e.message.slice(12));
    galat = e;
  }
  return { hasil, galat, perlu, sheets, propUbah, sesiUbah };
}

/** Bandingkan isi sheet sebelum & sesudah → daftar perubahan baris per tabel. */
function perubahan(dunia, run) {
  const out = {};
  Object.keys(run.sheets).forEach((nama) => {
    const sh = run.sheets[nama];
    const head = SKEMA.SH[nama];
    const awal = dunia.tabel[nama];
    if (!awal && TAMBAH_SAJA.indexOf(nama) < 0) return; // tidak dimuat & tidak disentuh
    const asli = {};
    if (awal) awal.ids.forEach((id, i) => { asli[id] = awal.rows[i]; });
    const sisa = new Set(awal ? awal.ids : []);
    const tambah = [], ubah = [];
    for (let i = 1; i < sh._data.length; i++) {
      const row = head.map((h, j) => sh._data[i][j]);
      const id = sh._ids[i];
      const isiKosong = row.every(kosong);
      if (id === null || id === undefined) { if (!isiKosong) tambah.push(row); continue; }
      if (isiKosong) continue; // baris dikosongkan → dihapus
      sisa.delete(id);
      if (JSON.stringify(normalBaris(nama, row)) !== JSON.stringify(normalBaris(nama, asli[id]))) ubah.push({ id, row });
    }
    const hapus = Array.from(sisa);
    if (tambah.length || ubah.length || hapus.length) out[nama] = { tambah, ubah, hapus };
  });
  return out;
}

/** Nilai yang akan disimpan ke Postgres (angka → number/null, lainnya → teks/null). */
function normalBaris(nama, row) {
  const head = SKEMA.SH[nama], angka = ANGKA[nama] || [];
  return head.map((h, j) => {
    const v = row ? row[j] : '';
    if (kosong(v)) return null;
    if (angka.indexOf(h) >= 0) {
      const n = Number(v);
      if (!isFinite(n)) throw new Error('Kolom ' + nama + '.' + h + ' harus angka, bukan "' + v + '".');
      return n;
    }
    if (v instanceof Date) return formatDate(v, SKEMA.TZ, h === 'Jam' ? 'HH:mm' : 'yyyy-MM-dd');
    return String(v);
  });
}

function adaTulis(run, dunia) {
  return Object.keys(run.propUbah).length > 0 || Object.keys(run.sesiUbah).length > 0 || Object.keys(perubahan(dunia, run)).length > 0;
}

module.exports = { SKEMA, ANGKA, MALAS, LOG_SHEET, jalankanSekali, perubahan, normalBaris, adaTulis, formatDate, PerluTabel };
