// Uji hapus menu
const path = require('path');
const { createGas } = require('./gasmock');
const gas = createGas(path.join(__dirname, '..', 'src', 'Code.gs'));
gas.call('setup');
let gagal = 0;
const cek = (nama, cond, info) => { console.log((cond ? 'OK   ' : 'GAGAL') + ' ' + nama + (info !== undefined ? ' → ' + JSON.stringify(info) : '')); if (!cond) gagal++; };
const tok = (p) => gas.call('masukTanpaLogin', [p]).data.token;
const ADM = tok('ADMIN'), KSR = tok('KASIR');
const api = (t, action, data) => gas.call('api', [{ token: t, action, data: data || {} }]);
const ok = (t, a, d) => { const r = api(t, a, d); if (!r.ok) throw new Error(a + ': ' + r.error); return r.data; };

ok(ADM, 'menuSimpan', { nama: 'Nasi Goreng', harga: 50000, kelompok: 'HALAL' });
let list = ok(ADM, 'menuSimpan', { nama: 'Es Teh', harga: 10000, kelompok: 'HALAL', foto: 'data:image/jpeg;base64,AAAA' });
const es = list.find(m => m.nama === 'Es Teh');
cek('Kasir tidak boleh menghapus menu', !api(KSR, 'menuHapus', { id: es.id }).ok);
list = ok(ADM, 'menuHapus', { id: es.id });
cek('Menu terhapus dari daftar', list.length === 1 && !list.some(m => m.id === es.id), list.map(m => m.id));
cek('Foto menu ikut terhapus', !(es.id in ok(ADM, 'menuFoto')));
cek('Menu yang tidak ada → galat', !api(ADM, 'menuHapus', { id: 'M9999' }).ok);
list = ok(ADM, 'menuSimpan', { nama: 'Kopi', harga: 15000, kelompok: 'HALAL' });
const kopi = list.find(m => m.nama === 'Kopi');
cek('ID menu yang dihapus tidak dipakai ulang', kopi.id !== es.id, [es.id, kopi.id]);

console.log(gagal ? '\n' + gagal + ' UJI MENU GAGAL' : '\nSEMUA UJI MENU LULUS');
process.exit(gagal ? 1 : 0);
