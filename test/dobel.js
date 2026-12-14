// Uji peringatan transaksi dobel (tanggal + akun + jumlah sama)
const path = require('path');
const { makeSheet, createGas } = require('./gasmock');
const gas = createGas(path.join(__dirname, '..', 'src', 'Code.gs'));
gas.call('setup');
let gagal = 0;
const cek = (nama, cond, info) => { console.log((cond ? 'OK   ' : 'GAGAL') + ' ' + nama + (info !== undefined ? ' → ' + JSON.stringify(info) : '')); if (!cond) gagal++; };
const tok = gas.call('masukTanpaLogin', ['ADMIN']).data.token;
const api = (action, data) => gas.call('api', [{ token: tok, action, data: data || {} }]);
const ok = (a, d) => { const r = api(a, d); if (!r.ok) throw new Error(a + ': ' + r.error); return r.data; };
ok('pengaturanSimpan', { MULAI_BUKU: '2026-01-01' });

const tx = { tanggal: '2026-12-10', keterangan: 'belanja pasar', akunDebit: '141', akunKredit: '112', nominal: 300000 };
const id1 = ok('jurnalSimpan', tx);
let r = api('jurnalSimpan', Object.assign({}, tx, { keterangan: 'BELANJA PASAR PAGI' }));
cek('Simpan transaksi sama (keterangan beda) → peringatan', !r.ok && /^JURNAL_MIRIP /.test(r.error) && r.error.indexOf(id1) > 0, r.error);
cek('Jumlah beda → tidak ada peringatan', api('jurnalSimpan', Object.assign({}, tx, { nominal: 300001 })).ok);
cek('Tanggal beda → tidak ada peringatan', api('jurnalSimpan', Object.assign({}, tx, { tanggal: '2026-12-11' })).ok);
const id2 = ok('jurnalSimpan', Object.assign({}, tx, { abaikanMirip: true }));
cek('Tetap simpan → tersimpan', /^JU-/.test(id2), id2);
cek('Edit jurnal sendiri tidak dianggap dobel terhadap dirinya', api('jurnalSimpan', Object.assign({}, tx, { id: id1, keterangan: 'belanja pasar edit', abaikanMirip: false, nominal: 310000 })).ok);
ok('jurnalSimpan', Object.assign({}, tx, { id: id1, abaikanMirip: true }));
const d = ok('jurnalDaftar', { dari: '2026-12-10', sampai: '2026-12-10' });
const a = d.jurnal.find(j => j.id === id1), b = d.jurnal.find(j => j.id === id2);
cek('Daftar jurnal: keduanya ditandai kemungkinan dobel', a.mirip.indexOf(id2) >= 0 && b.mirip.indexOf(id1) >= 0, [a.mirip, b.mirip]);
const lain = d.jurnal.filter(j => j.id !== id1 && j.id !== id2);
cek('Jurnal lain tidak ditandai', lain.every(j => !j.mirip.length), lain.map(j => j.mirip));

// sinkron GS: transaksi yang sama di GS dan aplikasi
const admin = makeSheet('JURNAL');
gas.ctx.SpreadsheetApp.openById = () => ({ getSheetByName: (n) => (n === 'JURNAL' ? admin : null) });
const t = new Date('2026-12-09T12:00:00+08:00');
for (let i = 0; i < 3; i++) admin.appendRow([]);
admin.appendRow(['', 1, t, 'AGS', 'BELI ES', '140', 'PERSEDIAAN', 50000, '', '112', 'KAS', '', '']);
admin.appendRow(['', 2, t, 'AGS', 'BELI ES', '112', 'KAS', '', 50000, '140', 'PERSEDIAAN', '', '']);
const idApp = ok('jurnalSimpan', { tanggal: '2026-12-09', keterangan: 'beli es batu', akunDebit: '140', akunKredit: '112', nominal: 50000 });
const h = gas.run('sinkronGS()');
cek('Sinkron melaporkan kemungkinan dobel', /1 kemungkinan dobel/.test(h.pesan), h.pesan);
const st = ok('sinkronStatus');
cek('Status sinkron menyebut jurnal aplikasi yang dobel', st.dobel.indexOf(idApp) >= 0, st.dobel);

console.log(gagal ? '\n' + gagal + ' UJI DOBEL GAGAL' : '\nSEMUA UJI DOBEL LULUS');
process.exit(gagal ? 1 : 0);
