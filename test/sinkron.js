// Uji sinkron Google Sheet admin (DC RESTO 2026, tab JURNAL) → Jurnal Umum aplikasi
const path = require('path');
const { createGas, makeSheet } = require('./gasmock');

const gas = createGas(path.join(__dirname, '..', 'src', 'Code.gs'));
gas.call('setup');
let gagal = 0;
const cek = (nama, cond, info) => { console.log((cond ? 'OK   ' : 'GAGAL') + ' ' + nama + (info !== undefined ? ' → ' + JSON.stringify(info) : '')); if (!cond) gagal++; };

// Google Sheet admin tiruan: baris 1–3 judul, data mulai baris 4, kolom B..M (data contoh dari Excel DC_RESTO_2026)
const contoh = require('./data_gs_contoh.json').map(r => r.map(v => (v && v.$date) ? new Date(v.$date + 'T00:00:00+08:00') : (v === null ? '' : v)));
const admin = makeSheet('JURNAL');
const isi = (rows) => { admin.data.length = 0; admin.data.push([], [], []); rows.forEach(r => admin.data.push([''].concat(r))); };
isi(contoh);
gas.ctx.SpreadsheetApp.openById = () => ({ getSheetByName: (n) => (n === 'JURNAL' ? admin : null) });

const token = gas.call('masukTanpaLogin', ['ADMIN']).data.token;
const api = (action, data) => gas.call('api', [{ token, action, data: data || {} }]);
const ok = (action, data) => { const r = api(action, data); if (!r.ok) throw new Error(action + ': ' + r.error); return r.data; };

ok('pengaturanSimpan', { MULAI_BUKU: '2026-05-01' });
ok('saldoAwalSimpan', { saldo: [{ kode: '112', saldo: 16000000 }, { kode: '300', saldo: 16000000 }] });
// jurnal aplikasi sendiri (tidak boleh tersentuh sinkron)
const manual = ok('jurnalSimpan', { tanggal: '2026-12-12', keterangan: 'jurnal aplikasi', akunDebit: '141', akunKredit: '112', nominal: 12345 });

// hasil impor awal (Ref "EXCEL NO") dianggap milik sinkron dan tidak diduplikasi
gas.run(`append_('JURNAL', [
  { ID: 'JU-09999', Tanggal: '2026-05-01', OPR: 'AGS', Keterangan: 'UANG TUKANG', Kode: '172', NamaAkun: 'GEDUNG', Debit: 2002500, Kredit: 0, Kontak: '', Kelompok: 'HALAL', Sumber: 'MANUAL', Ref: 'EXCEL NO 1-2', DibuatPada: 'x' },
  { ID: 'JU-09999', Tanggal: '2026-05-01', OPR: 'AGS', Keterangan: 'UANG TUKANG', Kode: '210', NamaAkun: 'HUTANG MODAL', Debit: 0, Kredit: 2002500, Kontak: '', Kelompok: 'HALAL', Sumber: 'MANUAL', Ref: 'EXCEL NO 1-2', DibuatPada: 'x' }])`);

let h = gas.run('sinkronGS()');
const jml = () => ok('jurnalDaftar', {}).jumlah;
cek('Sinkron pertama: 633 jurnal dari Google Sheet', h.baru + h.ubah === 633 && h.galat.length === 0, h.pesan);
cek('Hasil impor awal dipakai ulang (ID tetap, tidak dobel)', ok('jurnalAmbil', { id: 'JU-09999' }).baris.length === 2 && jml() === 634, jml());
cek('Jurnal aplikasi tetap ada', ok('jurnalAmbil', { id: manual }).baris.length === 2);
const lap = ok('laporan', { dari: '2026-05-01', sampai: '2026-12-11' });
cek('Neraca seimbang setelah sinkron', lap.neraca.selisih === 0, lap.neraca.totalAktiva);
cek('Total aktiva sama dengan hasil impor (601.102.927)', lap.neraca.totalAktiva === 601102927, lap.neraca.totalAktiva);

h = gas.run('sinkronGS()');
cek('Sinkron kedua tanpa perubahan', h.baru === 0 && h.ubah === 0 && h.hapus === 0 && h.tetap === 633, h.pesan);

// admin mengubah nominal, menghapus satu transaksi, menambah transaksi baru, dan salah ketik satu baris
const ubah = contoh.map(r => r.slice());
ubah[0][6] = 2100000; ubah[1][7] = 2100000;            // NO 1-2: nominal berubah
ubah.splice(2, 2);                                     // NO 3-4 dihapus
const tgl = new Date('2026-12-12T00:00:00+08:00');
ubah.splice(1264, 0,
  [9001, tgl, 'AGS', 'OMSET TUNAI', 112, 'KAS KECIL', 500000, '', 401, 'PENJUALAN TUNAI', '', ''],
  [9002, tgl, 'AGS', 'OMSET TUNAI', 401, 'PENJUALAN TUNAI', '', 500000, 112, 'KAS KECIL', '', ''],
  [9003, tgl, 'AGS', 'SALAH KETIK', 141, 'PEMBELIAN TUNAI', 10000, '', 112, 'KAS KECIL', '', ''],
  [9004, tgl, 'AGS', 'SALAH KETIK', 112, 'KAS KECIL', '', 9000, 141, 'PEMBELIAN TUNAI', '', '']);
isi(ubah);
h = gas.run('sinkronGS()');
cek('Perubahan di Google Sheet ikut: 1 berubah, 1 dihapus, 1 baru, 1 dilewati', h.ubah === 1 && h.hapus === 1 && h.baru === 1 && h.galat.length === 1, h.pesan);
cek('Nominal NO 1-2 berubah dengan ID tetap', ok('jurnalAmbil', { id: 'JU-09999' }).baris[0].debit === 2100000);
cek('Baris salah ketik dilaporkan', /tidak seimbang/.test(h.galat[0]), h.galat);
const st = ok('sinkronStatus');
cek('Status sinkron tersimpan', !!st.terakhir && st.status === 'AKTIF' && st.galat.length === 1, st);
cek('Jurnal sinkron tidak bisa diubah/dihapus dari aplikasi', /Google Sheet admin/.test(api('jurnalHapus', { id: 'JU-09999' }).error));
cek('Jurnal aplikasi masih utuh', ok('jurnalAmbil', { id: manual }).baris[0].debit === 12345);
const s2 = ok('sinkronSekarang');
cek('Tombol Sinkron sekarang', /Sinkron/.test(s2.pesan), s2.pesan);

console.log(gagal ? '\n' + gagal + ' UJI GAGAL' : '\nSEMUA UJI SINKRON LULUS');
process.exit(gagal ? 1 : 0);
