// Uji sheet JURNAL satu baris per transaksi + migrasi dari format lama (satu baris per akun)
const path = require('path');
const { createGas } = require('./gasmock');
const KODE = path.join(__dirname, '..', 'src', 'Code.gs');
let gagal = 0;
const cek = (nama, cond, info) => { console.log((cond ? 'OK   ' : 'GAGAL') + ' ' + nama + (info !== undefined ? ' → ' + JSON.stringify(info) : '')); if (!cond) gagal++; };

// ---------- 1. Penyimpanan baru ----------
let gas = createGas(KODE);
gas.call('setup');
const tok = gas.call('masukTanpaLogin', ['ADMIN']).data.token;
const ok = (action, data) => { const r = gas.call('api', [{ token: tok, action, data: data || {} }]); if (!r.ok) throw new Error(action + ': ' + r.error); return r.data; };
ok('pengaturanSimpan', { MULAI_BUKU: '2026-01-01' });
const sh = () => gas.ss.getSheetByName('JURNAL').data;
const head = sh()[0];
cek('Judul kolom JURNAL: Akun Debit, Akun Kredit, Jumlah', head.join(',') === 'ID,Tanggal,OPR,Keterangan,AkunDebit,NamaDebit,KontakDebit,AkunKredit,NamaKredit,KontakKredit,Jumlah,Kelompok,Sumber,Ref,DibuatPada', head);

const id1 = ok('jurnalSimpan', { tanggal: '2026-06-01', keterangan: 'belanja pasar', akunDebit: '141', akunKredit: '112', nominal: 250000 });
cek('Satu transaksi = satu baris di sheet', sh().length === 2, sh().length - 1);
const r = sh()[1], H = (k) => r[head.indexOf(k)];
cek('Isi baris: 141 → 112, 250.000', H('ID') === id1 && H('AkunDebit') === '141' && H('AkunKredit') === '112' && H('Jumlah') === 250000, r);
cek('Jurnal bisa dibuka lagi untuk edit (2 sisi)', ok('jurnalAmbil', { id: id1 }).baris.length === 2);

ok('jurnalSimpan', { id: id1, tanggal: '2026-06-01', keterangan: 'belanja pasar', akunDebit: '141', akunKredit: '112', nominal: 300000 });
cek('Edit tetap satu baris', sh().length === 2 && sh()[1][head.indexOf('Jumlah')] === 300000, sh().length - 1);

// jurnal banyak akun (mis. impor lama / tulisJurnal_ langsung) dipecah jadi pasangan
gas.run(`tulisJurnal_({ tanggal: '2026-06-02', keterangan: 'GAJI', kelompok: 'HALAL', sumber: 'MANUAL',
  baris: [{ kode: '141', debit: 100000 }, { kode: '140', debit: 50000 }, { kode: '112', kredit: 150000 }] }, { kode: 'ADM' })`);
cek('Jurnal 2 debit + 1 kredit → 2 baris pasangan', sh().length === 4, sh().slice(2).map(x => x[4] + '→' + x[7] + ' ' + x[10]));
const daftar = ok('jurnalDaftar', {});
const gaji = daftar.jurnal.find(x => x.keterangan === 'GAJI');
cek('Daftar Jurnal: tetap satu transaksi, kredit 112 digabung 150.000', gaji && gaji.baris.length === 3 && gaji.baris.find(b => b.kode === '112').kredit === 150000, gaji && gaji.baris);
let lap = ok('laporan', { dari: '2026-01-01', sampai: '2026-12-31' });
cek('Neraca seimbang', lap.neraca.selisih === 0, lap.neraca.selisih);

ok('jurnalHapus', { id: gaji.id });
cek('Hapus jurnal menghapus semua barisnya', sh().length === 2, sh().length - 1);

// ---------- 2. Migrasi format lama ----------
gas = createGas(KODE);
gas.call('setup');
const LAMA = ['ID', 'Tanggal', 'OPR', 'Keterangan', 'Kode', 'NamaAkun', 'Debit', 'Kredit', 'Kontak', 'Kelompok', 'Sumber', 'Ref', 'DibuatPada'];
const j = gas.ss.getSheetByName('JURNAL');
j.data.length = 0;
j.data.push(LAMA.slice());
const L = (id, kode, nama, d, k, kontak) => [id, '2026-05-01', 'AGS', 'UANG TUKANG', kode, nama, d, k, kontak || '', 'HALAL', 'MANUAL', '', 'x'];
j.data.push(L('JU-00001', '172', 'GEDUNG', 2002500, 0), L('JU-00001', '210', 'HUTANG MODAL', 0, 2002500));
j.data.push(L('JU-00002', '113', 'BANK', 72000, 0), L('JU-00002', '401', 'PENDAPATAN', 0, 70000), L('JU-00002', '220', 'PB1', 0, 2000));
j.data.push(L('JU-00003', '130', 'PIUTANG', 60000, 0, 'CS001'), L('JU-00003', '402', 'PENDAPATAN', 0, 60000));
gas.run(`PropertiesService.getScriptProperties().setProperty('JURNAL_SATU_BARIS', '')`);
const pesan = gas.call('migrasiJurnalSatuBaris');
console.log('  ' + pesan);
const hb = j.data[0];
cek('Migrasi: judul kolom baru', hb[4] === 'AkunDebit' && hb[10] === 'Jumlah', hb);
cek('Migrasi: 7 baris lama → 4 baris', j.data.length === 5, j.data.slice(1).map(x => x[0] + ' ' + x[4] + '→' + x[7] + ' ' + x[10]));
cek('Migrasi: kontak ikut pindah (130 CS001)', j.data.some(x => x[4] === '130' && x[6] === 'CS001'));
const cad = gas.ss.getSheets().find(s => /^JURNAL_LAMA_/.test(s.name));
cek('Migrasi: cadangan data lama dibuat', cad && cad.data.length === 8, cad && cad.data.length);
cek('Migrasi kedua tidak mengubah apa-apa', /sudah satu baris/.test(gas.call('migrasiJurnalSatuBaris')) && j.data.length === 5);
const tok2 = gas.call('masukTanpaLogin', ['ADMIN']).data.token;
gas.call('api', [{ token: tok2, action: 'pengaturanSimpan', data: { MULAI_BUKU: '2026-01-01' } }]);
const lap2 = gas.call('api', [{ token: tok2, action: 'laporan', data: { dari: '2026-05-01', sampai: '2026-05-31' } }]).data;
cek('Laporan setelah migrasi: neraca seimbang', lap2.neraca.selisih === 0, lap2.neraca.selisih);

console.log(gagal ? '\n' + gagal + ' UJI SATU BARIS GAGAL' : '\nSEMUA UJI SATU BARIS LULUS');
process.exit(gagal ? 1 : 0);
