/**
 * Penyimpanan Postgres (Neon) untuk Code.gs.
 * Satu tabel per sheet (nama tabel = nama sheet huruf kecil, kolom = judul kolom huruf kecil) + kolom _id.
 * Urutan baris = urutan _id, sama seperti urutan baris di Google Sheet.
 */
const { Pool } = require('pg');
const R = require('./runtime');

const URL_DB = process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.DATABASE_URL_UNPOOLED;
let pool = null;
function ambilPool() {
  if (!URL_DB) throw new Error('DATABASE_URL belum diisi di pengaturan Vercel (Environment Variables).');
  if (!pool) {
    const lokal = /@(localhost|127\.0\.0\.1)[:/]/.test(URL_DB);
    pool = new Pool({ connectionString: URL_DB, max: 3, ssl: lokal ? false : (/sslmode=/.test(URL_DB) ? undefined : true) });
  }
  return pool;
}

const KUNCI_KUNCI = 7212026; // pg_advisory_xact_lock: pengganti LockService

const tabelDari = (nama) => '"' + nama.toLowerCase() + '"';
const kolomDari = (h) => '"' + h.toLowerCase() + '"';
const jenisKolom = (nama, h) => ((R.ANGKA[nama] || []).indexOf(h) >= 0 ? 'numeric' : 'text');

function sqlSkema() {
  const out = [];
  Object.keys(R.SKEMA.SH).forEach((nama) => {
    const kol = R.SKEMA.SH[nama].map((h) => kolomDari(h) + ' ' + jenisKolom(nama, h));
    out.push('CREATE TABLE IF NOT EXISTS ' + tabelDari(nama) + ' (_id bigserial PRIMARY KEY, ' + kol.join(', ') + ')');
  });
  out.push('CREATE TABLE IF NOT EXISTS properti (kunci text PRIMARY KEY, nilai text)');
  out.push('CREATE TABLE IF NOT EXISTS sesi (kunci text PRIMARY KEY, nilai text, kedaluwarsa timestamptz NOT NULL)');
  out.push('CREATE TABLE IF NOT EXISTS sinkron_sumber (id int PRIMARY KEY DEFAULT 1, baris jsonb NOT NULL, diterima timestamptz NOT NULL DEFAULT now())');
  return out;
}

let skemaSiap = null;
function siapkan() {
  if (!skemaSiap) {
    skemaSiap = (async () => {
      const c = await ambilPool().connect();
      try {
        await c.query('BEGIN');
        await c.query('SELECT pg_advisory_xact_lock(' + (KUNCI_KUNCI + 1) + ')');
        for (const q of sqlSkema()) await c.query(q);
        // kolom baru di Code.gs → tambahkan otomatis
        for (const nama of Object.keys(R.SKEMA.SH)) {
          for (const h of R.SKEMA.SH[nama]) await c.query('ALTER TABLE ' + tabelDari(nama) + ' ADD COLUMN IF NOT EXISTS ' + kolomDari(h) + ' ' + jenisKolom(nama, h));
        }
        await c.query('COMMIT');
      } catch (e) {
        try { await c.query('ROLLBACK'); } catch (x) { }
        throw e;
      } finally { c.release(); }
    })().catch((e) => { skemaSiap = null; throw e; });
  }
  return skemaSiap;
}

async function muatTabel(c, nama) {
  const head = R.SKEMA.SH[nama], angka = R.ANGKA[nama] || [];
  const res = await c.query('SELECT t._id::text AS rid, ' + head.map((h) => 't.' + kolomDari(h)).join(', ') + ' FROM ' + tabelDari(nama) + ' t ORDER BY t._id');
  const ids = [], rows = [];
  res.rows.forEach((r) => {
    ids.push(r.rid);
    rows.push(head.map((h) => {
      const v = r[h.toLowerCase()];
      if (v === null || v === undefined) return '';
      return angka.indexOf(h) >= 0 ? Number(v) : v;
    }));
  });
  return { ids, rows };
}

function ekspresi(nama, h, idx) {
  return jenisKolom(nama, h) === 'numeric' ? '(e->>' + idx + ')::numeric' : '(e->>' + idx + ')';
}

async function tulisTabel(c, nama, ch) {
  const head = R.SKEMA.SH[nama], t = tabelDari(nama);
  if (ch.hapus.length) await c.query('DELETE FROM ' + t + ' WHERE _id = ANY($1::bigint[])', [ch.hapus]);
  if (ch.ubah.length) {
    const isi = ch.ubah.map((u) => [u.id].concat(R.normalBaris(nama, u.row)));
    await c.query('UPDATE ' + t + ' SET ' + head.map((h, j) => kolomDari(h) + ' = ' + ekspresi(nama, h, j + 1)).join(', ') +
      ' FROM jsonb_array_elements($1::jsonb) AS e WHERE ' + t + '._id = (e->>0)::bigint', [JSON.stringify(isi)]);
  }
  if (ch.tambah.length) await sisipkan(c, nama, ch.tambah.map((r) => R.normalBaris(nama, r)));
}

async function sisipkan(c, nama, barisNormal) {
  const head = R.SKEMA.SH[nama];
  for (let i = 0; i < barisNormal.length; i += 2000) {
    await c.query('INSERT INTO ' + tabelDari(nama) + ' (' + head.map(kolomDari).join(', ') + ') SELECT ' +
      head.map((h, j) => ekspresi(nama, h, j)).join(', ') +
      ' FROM jsonb_array_elements($1::jsonb) WITH ORDINALITY AS x(e, n) ORDER BY n', [JSON.stringify(barisNormal.slice(i, i + 2000))]);
  }
}

/** Tabel yang dimuat di awal (sisanya dimuat bila Code.gs membutuhkannya). */
function tabelAwal(fn, args) {
  const aksi = fn === 'api' && args && args[0] ? String(args[0].action || '') : '';
  return Object.keys(R.SKEMA.SH).filter((n) => {
    if (n === 'LOG') return aksi === 'logDaftar';
    if (n === 'STRUK_GAMBAR') return false; // hanya ditambah (gambar besar)
    if (n === 'MENU_FOTO') return /^menu(Foto|Simpan|Hapus|Impor)$/.test(aksi);
    return true;
  });
}

/**
 * Jalankan satu fungsi Code.gs (login, api, logout, sinkronGS, ...) terhadap database.
 * Semua dalam satu transaksi + kunci, setara LockService di Apps Script.
 */
async function jalankan(fn, args) {
  await siapkan();
  const c = await ambilPool().connect();
  try {
    await c.query('BEGIN');
    await c.query('SELECT pg_advisory_xact_lock(' + KUNCI_KUNCI + ')');
    const dunia = { tabel: {}, properti: {}, sesi: {}, sumberGS: undefined };
    (await c.query('SELECT kunci, nilai FROM properti')).rows.forEach((r) => { dunia.properti[r.kunci] = r.nilai; });
    for (const n of tabelAwal(fn, args)) dunia.tabel[n] = await muatTabel(c, n);
    const token = fn === 'api' && args && args[0] ? args[0].token : (fn === 'logout' ? args && args[0] : null);
    if (token) {
      const s = await c.query('SELECT nilai FROM sesi WHERE kunci = $1 AND kedaluwarsa > now()', ['S_' + token]);
      if (s.rows[0]) dunia.sesi['S_' + token] = s.rows[0].nilai;
    }
    const aksi = fn === 'api' && args && args[0] ? args[0].action : '';
    if (/sinkron/i.test(fn) || aksi === 'sinkronSekarang') {
      const g = await c.query('SELECT baris FROM sinkron_sumber WHERE id = 1');
      dunia.sumberGS = g.rows[0] ? { baris: g.rows[0].baris } : null;
    }

    let run;
    for (let i = 0; i < 6; i++) {
      run = R.jalankanSekali(dunia, fn, args);
      if (!run.perlu.size) break;
      for (const n of run.perlu) if (R.SKEMA.SH[n]) dunia.tabel[n] = await muatTabel(c, n);
    }
    if (run.perlu.size) throw new Error('Gagal memuat tabel: ' + Array.from(run.perlu).join(', '));
    if (run.galat) throw run.galat;

    const ubah = R.perubahan(dunia, run);
    for (const nama of Object.keys(ubah)) await tulisTabel(c, nama, ubah[nama]);
    for (const k of Object.keys(run.propUbah)) {
      await c.query('INSERT INTO properti (kunci, nilai) VALUES ($1, $2) ON CONFLICT (kunci) DO UPDATE SET nilai = EXCLUDED.nilai', [k, run.propUbah[k]]);
    }
    const sesiKunci = Object.keys(run.sesiUbah);
    if (sesiKunci.length) {
      await c.query('DELETE FROM sesi WHERE kedaluwarsa < now()');
      for (const k of sesiKunci) {
        if (run.sesiUbah[k] === null) await c.query('DELETE FROM sesi WHERE kunci = $1', [k]);
        else await c.query("INSERT INTO sesi (kunci, nilai, kedaluwarsa) VALUES ($1, $2, now() + interval '6 hours') ON CONFLICT (kunci) DO UPDATE SET nilai = EXCLUDED.nilai, kedaluwarsa = EXCLUDED.kedaluwarsa", [k, run.sesiUbah[k]]);
      }
    }
    await c.query('COMMIT');
    return run.hasil;
  } catch (e) {
    try { await c.query('ROLLBACK'); } catch (x) { }
    throw e;
  } finally {
    c.release();
  }
}

async function ambilProperti(c, k) {
  const r = await c.query('SELECT nilai FROM properti WHERE kunci = $1', [k]);
  return r.rows[0] ? r.rows[0].nilai : null;
}

/** Cocokkan kunci rahasia (disimpan di tabel properti, mis. KUNCI_IMPOR). */
async function cekKunci(nama, kunci) {
  await siapkan();
  const c = await ambilPool().connect();
  try {
    const benar = await ambilProperti(c, nama);
    return !!(benar && kunci && String(kunci) === benar);
  } finally { c.release(); }
}

/** Impor satu potongan sheet dari Google Sheet lama. baris = [{Judul: nilai}] */
async function imporPotongan(nama, baris, mulai) {
  if (!R.SKEMA.SH[nama]) throw new Error('Sheet tidak dikenal: ' + nama);
  await siapkan();
  const c = await ambilPool().connect();
  try {
    await c.query('BEGIN');
    await c.query('SELECT pg_advisory_xact_lock(' + KUNCI_KUNCI + ')');
    if (mulai) await c.query('DELETE FROM ' + tabelDari(nama));
    const head = R.SKEMA.SH[nama];
    const rows = (baris || []).map((o) => R.normalBaris(nama, head.map((h) => (o[h] === undefined ? '' : o[h]))));
    if (rows.length) await sisipkan(c, nama, rows);
    await c.query('COMMIT');
    return rows.length;
  } catch (e) {
    try { await c.query('ROLLBACK'); } catch (x) { }
    throw e;
  } finally { c.release(); }
}

async function imporSelesai() {
  const c = await ambilPool().connect();
  try {
    for (const k of ['SETUP_OK', 'JURNAL_SATU_BARIS']) {
      await c.query("INSERT INTO properti (kunci, nilai) VALUES ($1, '1') ON CONFLICT (kunci) DO UPDATE SET nilai = '1'", [k]);
    }
    await c.query('DELETE FROM sesi');
    const hasil = {};
    for (const nama of Object.keys(R.SKEMA.SH)) hasil[nama] = Number((await c.query('SELECT count(*) FROM ' + tabelDari(nama))).rows[0].count);
    return hasil;
  } finally { c.release(); }
}

async function simpanSumberGS(baris) {
  await siapkan();
  const c = await ambilPool().connect();
  try {
    await c.query('INSERT INTO sinkron_sumber (id, baris, diterima) VALUES (1, $1::jsonb, now()) ON CONFLICT (id) DO UPDATE SET baris = EXCLUDED.baris, diterima = now()', [JSON.stringify(baris || [])]);
  } finally { c.release(); }
}

/** Gambar struk untuk link publik /s/<kunci> (tanpa login; kunci acak 32 huruf). */
async function strukGambar(kunci) {
  if (!/^[a-f0-9]{32}$/.test(String(kunci || ''))) return null;
  await siapkan();
  const c = await ambilPool().connect();
  try {
    const r = await c.query('SELECT "no", "gambar" FROM "struk_gambar" WHERE "kunci" = $1 ORDER BY _id DESC LIMIT 1', [kunci]);
    if (!r.rows[0]) return null;
    const p = await c.query('SELECT "nilai" FROM "pengaturan" WHERE "kunci" = \'NAMA_RESTO\' ORDER BY _id DESC LIMIT 1');
    return { no: r.rows[0].no, gambar: r.rows[0].gambar, resto: p.rows[0] ? p.rows[0].nilai : '' };
  } finally { c.release(); }
}

async function tutup() { if (pool) { await pool.end(); pool = null; skemaSiap = null; } }

module.exports = { strukGambar, jalankan, siapkan, sqlSkema, cekKunci, imporPotongan, imporSelesai, simpanSumberGS, tutup, tabelAwal };
