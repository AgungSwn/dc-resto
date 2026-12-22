// Uji charge kartu bank: persentase dari Pengaturan, dihitung setelah pajak, hanya untuk EDC / Kartu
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
cek('Sheet lama mendapat kolom charge', pos.data[0][24] === 'ChargeHalal' && pos.data[0][25] === 'ChargeAlkohol');

ok(ADM, 'menuSimpan', { nama: 'Nasi Goreng', harga: 100000, kelompok: 'HALAL' });
ok(ADM, 'menuSimpan', { nama: 'Bintang', harga: 50000, kelompok: 'ALKOHOL' });
const menu = ok(ADM, 'bootstrap').menu, id = (n) => menu.find(m => m.nama === n).id;
const N = { id: id('Nasi Goreng'), qty: 1 }, B = { id: id('Bintang'), qty: 1 };

ok(ADM, 'pengaturanSimpan', { MULAI_BUKU: '2026-01-01', TARIF_PB1: 10, TARIF_SERVICE: 5 });
const s0 = ok(KSR, 'posSimpan', { items: [N], metode: 'EDC' });
cek('Tarif belum diisi: tanpa charge', s0.charge === 0 && s0.total === 115500, s0);
ok(ADM, 'posVoid', { no: s0.no, alasan: 'uji' });

cek('Persentase dengan koma diterima', ok(ADM, 'pengaturanSimpan', { TARIF_KARTU: '2,5' }).TARIF_KARTU === '2.5');
cek('Persentase tidak wajar ditolak', !api(ADM, 'pengaturanSimpan', { TARIF_KARTU: '50' }).ok && !api(ADM, 'pengaturanSimpan', { TARIF_KARTU: 'abc' }).ok);
cek('Kasir tidak bisa mengubah persentase', !api(KSR, 'pengaturanSimpan', { TARIF_KARTU: '1' }).ok);

const s1 = ok(KSR, 'posSimpan', { items: [N], metode: 'EDC' });
cek('Kartu: 2,5% dari total setelah service & pajak (115.500 → 2.888)', s1.pajak === 10500 && s1.charge === 2888 && s1.total === 118388 && s1.dibayar === 118388, s1);
cek('Struk dibuka ulang memuat charge', ok(KSR, 'posStruk', { no: s1.no }).charge === 2888);
['TUNAI', 'QRIS', 'TRANSFER'].forEach(m => {
  const s = ok(KSR, 'posSimpan', { items: [N], metode: m, dibayar: 115500 });
  cek(m + ': tanpa charge', s.charge === 0 && s.total === 115500);
});
const s2 = ok(KSR, 'posSimpan', { items: [N, B], metode: 'EDC', diskon: 15000 });
cek('Campuran + diskon: charge 2,5% dari 155.925', s2.charge === 3898 && s2.total === 159823, s2);

const R = ok(KSR, 'posLaporan', { mode: 'harian' }).ringkas;
cek('Laporan: charge terpisah dan total cocok', R.charge === 6786 && R.total === R.netto + R.service + R.pajak + R.charge, R);

const tk = ok(KSR, 'posTutupKasir', {});
const rk = ok(ADM, 'posKonfirmasiDaftar').menunggu.find(r => r.id === tk.rekap);
const ch = rk.sistem.filter(p => /^CHARGE KARTU/.test(p.keterangan));
cek('Rekap: charge ke 403, bagian alkohol ke 410, dari bank 113', ch.length === 2 && ch.every(p => p.akunDebit === '113')
  && ch.find(p => p.kelompok === 'HALAL').akunKredit === '403' && ch.find(p => p.kelompok === 'ALKOHOL').akunKredit === '410'
  && ch.reduce((s, p) => s + p.nominal, 0) === 6786, ch);
cek('Jumlah rekap = total struk', rk.sistem.reduce((s, p) => s + p.nominal, 0) === R.total);
ok(ADM, 'posKonfirmasi', { id: rk.id, jurnal: rk.sistem });
const v = ok(ADM, 'posVoid', { no: s1.no, alasan: 'salah' });
cek('Void setelah dijurnal ikut membalik charge', v.jurnalKoreksi.length === 4, v);

console.log(gagal ? '\n' + gagal + ' UJI CHARGE GAGAL' : '\nSEMUA UJI CHARGE LULUS');
process.exit(gagal ? 1 : 0);
