// Uji Extra Charge: persen diisi kasir per transaksi, dihitung dari total setelah pajak
const path = require('path');
const { createGas } = require('./gasmock');
let gagal = 0;
const cek = (nama, cond, info) => { console.log((cond ? 'OK   ' : 'GAGAL') + ' ' + nama + (info !== undefined ? ' → ' + JSON.stringify(info) : '')); if (!cond) gagal++; };
const gas = createGas(path.join(__dirname, '..', 'src', 'Code.gs'));
gas.call('setup');
// sheet lama: belum punya kolom charge
const pos = gas.ss.getSheetByName('POS_TRANSAKSI');
pos.data[0] = pos.data[0].slice(0, 24);
gas.run("PropertiesService.getScriptProperties().setProperty('SKEMA_POS', '3')");
const tok = (p) => gas.call('masukTanpaLogin', [p]).data.token;
const ADM = tok('ADMIN'), KSR = tok('KASIR');
const api = (t, action, data) => gas.call('api', [{ token: t, action, data: data || {} }]);
const ok = (t, a, d) => { const r = api(t, a, d); if (!r.ok) throw new Error(a + ': ' + r.error); return r.data; };
cek('Sheet lama mendapat kolom charge', pos.data[0][24] === 'ChargeHalal' && pos.data[0][25] === 'ChargeAlkohol' && pos.data[0][26] === 'ChargePersen');

ok(ADM, 'menuSimpan', { nama: 'Nasi Goreng', harga: 100000, kelompok: 'HALAL' });
ok(ADM, 'menuSimpan', { nama: 'Bintang', harga: 50000, kelompok: 'ALKOHOL' });
const menu = ok(ADM, 'bootstrap').menu, id = (n) => menu.find(m => m.nama === n).id;
const N = { id: id('Nasi Goreng'), qty: 1 }, B = { id: id('Bintang'), qty: 1 };

ok(ADM, 'pengaturanSimpan', { MULAI_BUKU: '2026-01-01', TARIF_PB1: 10, TARIF_SERVICE: 5 });
const jual = (d) => ok(KSR, 'posSimpan', Object.assign({ items: [N], metode: 'EDC' }, d));
const s0 = jual({});
cek('Kosong: tanpa charge', s0.charge === 0 && s0.total === 115500, s0);
ok(ADM, 'posVoid', { no: s0.no, alasan: 'uji' });
['31', '-1', 'abc'].forEach(x => cek('Isian ' + x + ' ditolak', !api(KSR, 'posSimpan', { items: [N], metode: 'EDC', extraCharge: x }).ok));

const s1 = jual({ extraCharge: '3' });
cek('Isi 3 = 3% dari total setelah service & pajak (115.500 → 3.465)', s1.pajak === 10500 && s1.charge === 3465 && s1.total === 118965 && s1.dibayar === 118965, s1);
const u1 = ok(KSR, 'posStruk', { no: s1.no });
cek('Struk dibuka ulang memuat charge & persen', u1.charge === 3465 && u1.chargePersen === 3);
const s3 = jual({ metode: 'TUNAI', dibayar: 120000, extraCharge: '2,5' });
cek('Berlaku untuk semua cara bayar, koma diterima; kembalian ikut', s3.charge === 2888 && s3.chargePersen === 2.5 && s3.kembali === 120000 - 118388, s3);
const s2 = jual({ items: [N, B], diskon: 15000, extraCharge: '2.5' });
cek('Campuran + diskon: charge 2,5% dari 155.925', s2.charge === 3898 && s2.total === 159823, s2);

const R = ok(KSR, 'posLaporan', { mode: 'harian' }).ringkas;
cek('Laporan: charge terpisah dan total cocok', R.charge === 10251 && R.total === R.netto + R.service + R.pajak + R.charge, R);

const jr = ok(ADM, 'jurnalDaftar', {}).jurnal.filter(j => j.sumber === 'POS' && j.ref !== s0.no);
const ch = jr.filter(j => /^EXTRA CHARGE/.test(j.keterangan));
const akun = (j, sisi) => j.baris.find(b => b[sisi] > 0).kode;
cek('Jurnal: charge ke 403, bagian alkohol ke 410, dari kas/bank sesuai cara bayar', ch.length === 4
  && ch.every(j => akun(j, 'kredit') === (j.kelompok === 'ALKOHOL' ? '410' : '403') && akun(j, 'debit') === (/ TUNAI/.test(j.keterangan) ? '112' : '113'))
  && ch.reduce((s, j) => s + j.total, 0) === 10251, ch.map(j => [j.keterangan, j.total]));
cek('Jumlah jurnal = total struk', jr.reduce((s, j) => s + j.total, 0) === R.total);
const v = ok(ADM, 'posVoid', { no: s1.no, alasan: 'salah' });
cek('Void setelah dijurnal ikut membalik charge', v.jurnalKoreksi.length === 4, v);

console.log(gagal ? '\n' + gagal + ' UJI CHARGE GAGAL' : '\nSEMUA UJI CHARGE LULUS');
process.exit(gagal ? 1 : 0);
