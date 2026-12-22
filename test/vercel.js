process.env.TANPA_LOGIN_UJI = '1'; // uji memakai masukTanpaLogin
/**
 * Uji versi Vercel + Postgres: skenario yang sama dijalankan di
 *   (a) simulasi Google Sheet (gasmock) dan (b) Postgres lewat lib/db.js,
 * lalu hasil tiap langkah dibandingkan. Harus sama persis (kecuali token & jam).
 *
 * Butuh Postgres lokal: DATABASE_URL=postgres://... node test/vercel.js
 */
const path = require('path');
if (!process.env.DATABASE_URL) { console.log('LEWATI uji Vercel: DATABASE_URL tidak diisi.'); process.exit(0); }
const { Client } = require('pg');
const { createGas } = require('./gasmock');

let gagal = 0;
const cek = (nama, cond, info) => { console.log((cond ? 'OK   ' : 'GAGAL') + ' ' + nama + (info !== undefined && !cond ? ' → ' + info : '')); if (!cond) gagal++; };

function samarkan(x, token) {
  return JSON.parse(JSON.stringify(x === undefined ? null : x), (k, v) => {
    if (typeof v !== 'string') return v;
    if (token && token.has(v)) return '<token>';
    if (k === 'token') return '<token>';
    return v.replace(/\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/g, '<waktu>').replace(/^\d{2}:\d{2}$/, '<jam>')
      .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, '<uuid>');
  });
}

const sumberGS = [
  // B..M: NO, TGL, OPR, KET, KODE, NAMA, DEBIT, KREDIT, (I), (J), KONTAK, (L)
  [1, '2026-05-01', 'AGS', 'UANG TUKANG', 172, 'GEDUNG', 2002500, '', '', '', '', ''],
  [2, '2026-05-01', 'AGS', 'UANG TUKANG', 210, 'HUTANG MODAL', '', 2002500, '', '', '', ''],
  [3, '2026-05-02', 'AGS', 'BELI BIR', 151, '', '1.500.000', '', '', '', '', ''],
  [4, '2026-05-02', 'AGS', 'BELI BIR', 211, '', '', '1.500.000', '', '', 'SP001', ''],
  [5, '2026-05-03', 'AGS', 'RUSAK', 112, '', 100, '', '', '', '', '']
];

(async () => {
  // --- siapkan database kosong ---
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  await c.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await c.end();
  const db = require('../lib/db');

  // --- dua backend ---
  const gas = createGas(path.join(__dirname, '..', 'src', 'Code.gs'));
  gas.ctx.SpreadsheetApp.openById = () => ({ getSheetByName: () => {
    const data = [[], [], []].concat(sumberGS.map((r) => [''].concat(r)));
    return { getLastRow: () => data.length, getRange: (r, c2, nr, nc) => ({ getValues: () => data.slice(r - 1, r - 1 + nr).map((x) => x.slice(c2 - 1, c2 - 1 + nc)) }) };
  } });
  await db.siapkan();
  await db.simpanSumberGS(sumberGS);

  const tok = { A: {}, B: {} }, semuaToken = new Set();
  const jalanA = (fn, args) => gas.call(fn, args);
  const jalanB = (fn, args) => db.jalankan(fn, args);
  const ganti = (sisi, args) => JSON.parse(JSON.stringify(args), (k, v) => (typeof v === 'string' && /^@/.test(v) ? tok[sisi][v.slice(1)] : v));

  let langkah = 0;
  async function sama(nama, fn, args, simpan) {
    langkah++;
    const a = jalanA(fn, ganti('A', args || []));
    const b = await jalanB(fn, ganti('B', args || []));
    if (simpan) { tok.A[simpan] = a.data.token; tok.B[simpan] = b.data.token; semuaToken.add(a.data.token); semuaToken.add(b.data.token); }
    const sa = JSON.stringify(samarkan(a, semuaToken)), sb = JSON.stringify(samarkan(b, semuaToken));
    cek(langkah + '. ' + nama, sa === sb, '\n  sheet:   ' + sa.slice(0, 600) + '\n  postgres: ' + sb.slice(0, 600));
    return [a, b];
  }
  const api = (nama, t, action, data) => sama(nama, 'api', [{ token: '@' + t, action, data: data || {} }]);

  await sama('Masuk tanpa login (setup awal)', 'masukTanpaLogin', ['ADMIN'], 'ADM');
  await sama('Login PIN salah', 'login', ['ADM', '0000']);
  await sama('Login ADM/123456', 'login', ['ADM', '123456'], 'L');
  await api('Bootstrap', 'L', 'bootstrap');
  await sama('Masuk sebagai kasir', 'masukTanpaLogin', ['KASIR'], 'KSR');
  await api('Pengaturan', 'ADM', 'pengaturanSimpan', { MULAI_BUKU: '2026-01-01', TARIF_PB1: '10', TARIF_SERVICE: '5', NAMA_RESTO: 'DC Resto Uji' });
  await api('Kontak pelanggan', 'ADM', 'kontakSimpan', { jenis: 'CS', nama: 'NPDC' });
  await api('Kontak supplier', 'ADM', 'kontakSimpan', { jenis: 'SP', nama: 'Toko Bir' });
  await api('Menu 1', 'ADM', 'menuSimpan', { nama: 'Nasi Goreng', harga: 50000, kelompok: 'HALAL', foto: 'data:image/jpeg;base64,AAAA' });
  await api('Menu 2', 'ADM', 'menuSimpan', { nama: 'Bintang', harga: 45000, kelompok: 'ALKOHOL' });
  await api('Menu 3', 'ADM', 'menuSimpan', { nama: 'Es Teh', harga: 10000, kelompok: 'HALAL', foto: 'data:image/jpeg;base64,BBBB' });
  await api('Kasir tidak boleh hapus menu', 'KSR', 'menuHapus', { id: 'M0003' });
  await api('Hapus menu', 'ADM', 'menuHapus', { id: 'M0003' });
  await api('Foto menu', 'ADM', 'menuFoto');
  await api('Menu baru tidak pakai ID terhapus', 'ADM', 'menuSimpan', { nama: 'Kopi', harga: 15000, kelompok: 'HALAL' });
  await api('Impor menu', 'ADM', 'menuImpor', { baris: [{ nama: 'Jus', harga: 20000, kelompok: 'halal' }] });
  await api('POS tunai', 'KSR', 'posSimpan', { items: [{ id: 'M0001', qty: 2 }, { id: 'M0002', qty: 1 }], metode: 'TUNAI', dibayar: 200000, meja: '3' });
  await api('POS QRIS', 'KSR', 'posSimpan', { items: [{ id: 'M0001', qty: 1 }], metode: 'QRIS', diskon: 5000 });
  await api('POS bon', 'KSR', 'posSimpan', { items: [{ id: 'M0002', qty: 2 }], metode: 'BON', kodePelanggan: 'CS001' });
  await api('POS + Extra Charge', 'KSR', 'posSimpan', { items: [{ id: 'M0001', qty: 1 }, { id: 'M0002', qty: 1 }], metode: 'EDC', extraCharge: '2,5' });
  await api('POS keranjang kosong', 'KSR', 'posSimpan', { items: [], metode: 'TUNAI' });
  await api('Void struk', 'ADM', 'posVoid', { no: 'POS-000002', alasan: 'salah input' });
  await api('Daftar POS', 'KSR', 'posDaftar');
  await api('Struk', 'KSR', 'posStruk', { no: 'POS-000001' });
  const [jp] = await api('Jurnal POS', 'ADM', 'jurnalDaftar', { cari: 'POS-000001' });
  await api('Edit jurnal POS', 'ADM', 'jurnalSimpan', { id: jp.data.jurnal[0].id, tanggal: jp.data.jurnal[0].tanggal, keterangan: 'omset diubah', akunDebit: '113', akunKredit: '410', nominal: 1234 });
  await api('Jurnalkan yang tertinggal', 'ADM', 'posJurnalkan');
  await api('Void setelah dijurnal', 'ADM', 'posVoid', { no: 'POS-000001', alasan: 'komplain' });
  const [jm] = await api('Jurnal manual', 'ADM', 'jurnalSimpan', { tanggal: '2026-05-02', keterangan: 'belanja pasar', akunDebit: '141', akunKredit: '112', nominal: 300000 });
  await api('Jurnal alkohol', 'ADM', 'jurnalSimpan', { tanggal: '2026-05-03', keterangan: 'beli bir', akunDebit: '151', akunKredit: '113', nominal: 900000 });
  await api('Edit jurnal', 'ADM', 'jurnalSimpan', { id: jm.data, tanggal: '2026-05-02', keterangan: 'belanja pasar 2', akunDebit: '141', akunKredit: '112', nominal: 350000 });
  await api('Ambil jurnal', 'ADM', 'jurnalAmbil', { id: jm.data });
  await api('Penjualan harian', 'ADM', 'penjualanHarian', { tanggal: '2026-05-04', tunaiHalal: 800000, nontunaiAlkohol: 150000, bon: [{ kontak: 'CS001', jumlah: 50000 }] });
  await api('Pembelian alkohol', 'ADM', 'pembelianAlkohol', { tanggal: '2026-05-05', jumlah: 400000, bayar: '211', kontak: 'SP001' });
  await api('Hapus jurnal', 'ADM', 'jurnalHapus', { id: 'JU-00002' });
  await api('Sinkron Google Sheet admin', 'ADM', 'sinkronSekarang');
  await api('Status sinkron', 'ADM', 'sinkronStatus');
  await api('Daftar jurnal', 'ADM', 'jurnalDaftar', { dari: '2026-01-01', sampai: '2099-12-31' });
  await api('Pola jurnal', 'ADM', 'jurnalPola');
  await api('Stok opname', 'ADM', 'stokSimpan', { tanggal: '2026-05-31', kelompok: 'HALAL', baris: [{ nama: 'beras', satuan: 'kg', qty: 10, harga: 15000 }] });
  await api('Daftar stok', 'ADM', 'stokDaftar', { tanggal: '2026-06-30', kelompok: 'HALAL' });
  await api('Saldo awal', 'ADM', 'saldoAwalSimpan', { saldo: [{ kode: '113', saldo: 5000000 }, { kode: '300', saldo: 5000000 }] });
  await api('Laba rugi', 'ADM', 'laporan', { jenis: 'labarugi', dari: '2026-01-01', sampai: '2026-12-31' });
  await api('Neraca', 'ADM', 'laporan', { jenis: 'neraca', sampai: '2026-12-31' });
  await api('Buku besar', 'ADM', 'bukuBesar', { kode: '112', dari: '2026-01-01', sampai: '2026-12-31' });
  await api('Buku pembantu', 'ADM', 'bukuPembantu', { jenis: 'CS', dari: '2026-01-01', sampai: '2026-12-31' });
  await api('Kartu kontak', 'ADM', 'kartuKontak', { kode: 'CS001', dari: '2026-01-01', sampai: '2026-12-31' });
  await api('Akun baru', 'ADM', 'akunSimpan', { kode: '692', nama: 'beban lain 2', normal: 'DEBIT', golongan: 'BEBAN', kelompok: 'HALAL' });
  await api('Pengguna baru', 'ADM', 'penggunaSimpan', { kode: 'AGS', nama: 'Agung', peran: 'OPERATOR', pin: '1234' });
  await api('Daftar pengguna', 'ADM', 'penggunaDaftar');
  await sama('Login pengguna baru', 'login', ['AGS', '1234'], 'AGS');
  await api('Ganti PIN', 'AGS', 'gantiPin', { pinLama: '1234', pinBaru: '5678' });
  await api('Operator tidak boleh lihat laporan', 'AGS', 'laporan', { jenis: 'labarugi' });
  await sama('Login PIN baru', 'login', ['AGS', '5678']);
  await api('Log', 'ADM', 'logDaftar');
  await sama('Keluar', 'logout', ['@AGS']);
  await api('Sesi sudah berakhir', 'AGS', 'bootstrap');
  await api('Bootstrap akhir', 'ADM', 'bootstrap');

  // tidak ada perubahan saat aksi baca saja
  const c2 = new Client({ connectionString: process.env.DATABASE_URL });
  await c2.connect();
  const n1 = (await c2.query('SELECT count(*) FROM jurnal')).rows[0].count;
  await db.jalankan('api', [{ token: tok.B.ADM, action: 'jurnalDaftar', data: {} }]);
  const n2 = (await c2.query('SELECT count(*) FROM jurnal')).rows[0].count;
  cek('Aksi baca tidak mengubah database', n1 === n2);
  const satu = (await c2.query("SELECT akundebit, akunkredit, jumlah FROM jurnal WHERE id = $1", [jm.data])).rows;
  cek('Tabel jurnal satu baris per transaksi (akun debit, akun kredit, jumlah)', satu.length === 1 && satu[0].akundebit === '141' && Number(satu[0].jumlah) === 350000, JSON.stringify(satu));
  await c2.end();

  // impor dari Google Sheet lama
  const c3 = new Client({ connectionString: process.env.DATABASE_URL });
  await c3.connect();
  await c3.query("INSERT INTO properti (kunci, nilai) VALUES ('KUNCI_IMPOR', 'rahasia') ON CONFLICT (kunci) DO UPDATE SET nilai = 'rahasia'");
  await c3.end();
  cek('Kunci impor salah ditolak', !(await db.cekKunci('KUNCI_IMPOR', 'salah')));
  cek('Kunci impor benar diterima', await db.cekKunci('KUNCI_IMPOR', 'rahasia'));
  const dump = {};
  Object.keys(gas.ctx.SH).forEach((n) => { dump[n] = gas.run(`bacaSheet_('${n}', SH['${n}'])`).map((o) => { delete o._row; return o; }); });
  for (const n of Object.keys(dump)) {
    await db.imporPotongan(n, dump[n].slice(0, 3), true);
    if (dump[n].length > 3) await db.imporPotongan(n, dump[n].slice(3), false);
  }
  const jml = await db.imporSelesai();
  cek('Impor: jumlah baris sama dengan sheet', Object.keys(dump).every((n) => jml[n] === dump[n].length), JSON.stringify(jml));
  const login2 = await db.jalankan('login', ['ADM', '123456']);
  cek('Setelah impor, PIN lama tetap berlaku', login2.ok);
  const lapA = gas.call('api', [{ token: tok.A.ADM, action: 'laporan', data: { jenis: 'neraca', sampai: '2026-12-31' } }]);
  const lapB = await db.jalankan('api', [{ token: login2.data.token, action: 'laporan', data: { jenis: 'neraca', sampai: '2026-12-31' } }]);
  cek('Setelah impor, neraca sama dengan sheet', JSON.stringify(samarkan(lapA)) === JSON.stringify(samarkan(lapB)));

  await db.tutup();
  console.log(gagal ? '\n' + gagal + ' UJI VERCEL GAGAL' : '\nSEMUA UJI VERCEL LULUS');
  process.exit(gagal ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
