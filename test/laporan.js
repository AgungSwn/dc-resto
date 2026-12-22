// Uji laporan kasir harian & bulanan
const path = require('path');
const { createGas } = require('./gasmock');
let gagal = 0;
const cek = (nama, cond, info) => { console.log((cond ? 'OK   ' : 'GAGAL') + ' ' + nama + (info !== undefined ? ' → ' + JSON.stringify(info) : '')); if (!cond) gagal++; };
const gas = createGas(path.join(__dirname, '..', 'src', 'Code.gs'));
gas.call('setup');
const tok = (p) => gas.call('masukTanpaLogin', [p]).data.token;
const ADM = tok('ADMIN'), KSR = tok('KASIR');
const api = (t, action, data) => gas.call('api', [{ token: t, action, data: data || {} }]);
const ok = (t, a, d) => { const r = api(t, a, d); if (!r.ok) throw new Error(a + ': ' + r.error); return r.data; };

ok(ADM, 'pengaturanSimpan', { MULAI_BUKU: '2026-01-01', TARIF_PB1: 10, TARIF_SERVICE: 0 });
ok(ADM, 'menuSimpan', { nama: 'Nasi Goreng', harga: 50000, kelompok: 'HALAL' });
ok(ADM, 'menuSimpan', { nama: 'Bintang', harga: 40000, kelompok: 'ALKOHOL' });
ok(ADM, 'kontakSimpan', { nama: 'NPDC', jenis: 'CS' });
const boot = ok(ADM, 'bootstrap');
const id = (n) => boot.menu.find(m => m.nama === n).id;
const cs = boot.kontak.find(k => k.jenis === 'CS').kode;
const hari = gas.run('hariIni_()');

const s1 = ok(KSR, 'posSimpan', { items: [{ id: id('Nasi Goreng'), qty: 2 }], metode: 'TUNAI', dibayar: 120000 }); // 110.000, kembali 10.000
ok(KSR, 'posSimpan', { items: [{ id: id('Bintang'), qty: 1 }], metode: 'QRIS' });                                // 44.000
ok(ADM, 'posSimpan', { items: [{ id: id('Nasi Goreng'), qty: 1 }], metode: 'TRANSFER', diskon: 10000 });           // 44.000
ok(ADM, 'posSimpan', { items: [{ id: id('Nasi Goreng'), qty: 1 }], metode: 'BON', kodePelanggan: cs });            // 55.000
const sv = ok(KSR, 'posSimpan', { items: [{ id: id('Bintang'), qty: 1 }], metode: 'TUNAI', dibayar: 44000 });
ok(ADM, 'posVoid', { no: sv.no, alasan: 'salah' });
// transaksi bulan lain tidak ikut
const pos = gas.ss.getSheetByName('POS_TRANSAKSI');
ok(KSR, 'posSimpan', { items: [{ id: id('Nasi Goreng'), qty: 1 }], metode: 'TUNAI', dibayar: 55000 });
pos.data[pos.data.length - 1][1] = '2025-01-15';
// masuk tanpa login selalu memakai kode DEV; struk ke-3 & ke-4 dibuat seolah oleh kasir ADM
const kolOPR = pos.data[0].indexOf('OPR');
pos.data[3][kolOPR] = 'ADM'; pos.data[4][kolOPR] = 'ADM';

const h = ok(KSR, 'posLaporan', { mode: 'harian', tanggal: hari });
const R = h.ringkas;
cek('Harian: 4 struk laku, 1 void', R.jumlah === 4 && R.void === 1 && R.totalVoid === 44000, R);
cek('Harian: total 253.000, diskon 10.000, PB1 23.000', R.total === 253000 && R.diskon === 10000 && R.pajak === 23000, R);
cek('Harian: halal 190.000, alkohol 40.000', R.halal === 190000 && R.alkohol === 40000);
cek('Harian: uang tunai 120.000, kembalian 10.000', R.uangDiterima === 120000 && R.kembalian === 10000);
const met = Object.fromEntries(h.metode.map(m => [m.metode, m.total]));
cek('Per cara bayar', met.TUNAI === 110000 && met.QRIS === 44000 && met.TRANSFER === 44000 && met.BON === 55000 && met.EDC === 0, met);
cek('Per kasir', h.perKasir.length === 2 && h.perKasir.find(k => k.kasir === 'ADM').total === 99000, h.perKasir);
cek('Menu terjual (void tidak ikut)', h.menu[0].nama === 'Nasi Goreng' && h.menu[0].qty === 4 && h.menu.find(m => m.nama === 'Bintang').qty === 1 && R.item === 5, h.menu);
cek('Daftar struk memuat void', h.struk.length === 5 && h.struk.some(t => t.status === 'VOID'));
cek('Semua struk sudah dijurnal', R.dijurnal === 4 && R.belumJurnal === 0);

const hk = ok(KSR, 'posLaporan', { mode: 'harian', tanggal: hari, kasir: 'ADM' });
cek('Filter kasir', hk.ringkas.jumlah === 2 && hk.ringkas.total === 99000, hk.ringkas);

const b = ok(KSR, 'posLaporan', { mode: 'bulanan', bulan: hari.slice(0, 7) });
cek('Bulanan: hanya bulan ini', b.ringkas.jumlah === 4 && b.perHari.length === 1 && b.perHari[0].total === 253000, b.perHari);
cek('Bulanan: tanpa daftar struk', b.struk.length === 0);
const lama = ok(KSR, 'posLaporan', { mode: 'bulanan', bulan: '2025-01' });
cek('Bulan lain terpisah', lama.ringkas.jumlah === 1 && lama.ringkas.total === 55000, lama.ringkas);
cek('Periode salah ditolak', !api(KSR, 'posLaporan', { mode: 'harian', tanggal: 'kemarin' }).ok);

console.log(gagal ? '\n' + gagal + ' UJI LAPORAN GAGAL' : '\nSEMUA UJI LAPORAN LULUS');
process.exit(gagal ? 1 : 0);
