// Uji hapus transaksi POS (khusus Admin) dari laporan kasir
const path = require('path');
const { createGas } = require('./gasmock');
let gagal = 0;
const cek = (nama, cond, info) => { console.log((cond ? 'OK   ' : 'GAGAL') + ' ' + nama + (info !== undefined ? ' → ' + JSON.stringify(info) : '')); if (!cond) gagal++; };
const gas = createGas(path.join(__dirname, '..', 'src', 'Code.gs'));
gas.call('setup');
const tok = (p) => gas.call('masukTanpaLogin', [p]).data.token;
const ADM = tok('ADMIN'), KSR = tok('KASIR'), SPV = tok('SPV');
const api = (t, action, data) => gas.call('api', [{ token: t, action, data: data || {} }]);
const ok = (t, a, d) => { const r = api(t, a, d); if (!r.ok) throw new Error(a + ': ' + r.error); return r.data; };
ok(ADM, 'pengaturanSimpan', { MULAI_BUKU: '2026-01-01', TARIF_PB1: 0, TARIF_SERVICE: 0 });
ok(ADM, 'menuSimpan', { nama: 'Nasi Goreng', harga: 50000, kelompok: 'HALAL' });
const id = ok(ADM, 'bootstrap').menu[0].id;
const hari = gas.run('hariIni_()');
const jual = (m) => ok(KSR, 'posSimpan', { items: [{ id, qty: 1 }], metode: m || 'TUNAI', dibayar: 50000 });
const nTrx = () => gas.ss.getSheetByName('POS_TRANSAKSI').data.length - 1;
const nDet = () => gas.ss.getSheetByName('POS_DETAIL').data.length - 1;
const jurnal = () => ok(ADM, 'jurnalDaftar', { dari: '2026-01-01', sampai: '2099-12-31' });

// 1) struk belum tutup kasir
const a = jual(), b = jual();
cek('Kasir tidak boleh menghapus', !api(KSR, 'posHapus', { nos: [a.no] }).ok);
cek('SPV tidak boleh menghapus', !api(SPV, 'posHapus', { nos: [a.no] }).ok);
let h = ok(ADM, 'posHapus', { nos: [a.no] });
cek('Admin hapus satu struk', h.jumlah === 1 && nTrx() === 1 && nDet() === 1 && h.jurnalKoreksi.length === 0, h);
cek('Struk tidak ditemukan → error', !api(ADM, 'posHapus', { nos: ['POS-999999'] }).ok);

// 2) struk di rekap MENUNGGU
const c = jual('QRIS');
const tk = ok(KSR, 'posTutupKasir', {});
h = ok(ADM, 'posHapus', { nos: [c.no] });
const rk = ok(ADM, 'posKonfirmasiDaftar', {}).menunggu.find(r => r.id === tk.rekap);
cek('Rekap menunggu dihitung ulang tanpa struk terhapus', h.rekap[0] === tk.rekap && rk.struk.length === 1 && rk.struk[0] === b.no && !rk.sistem.some(p => p.akunDebit === '113'), rk);

// 3) struk yang sudah dijurnal → jurnal koreksi
ok(ADM, 'posKonfirmasi', { id: rk.id, jurnal: rk.sistem });
const sebelum = jurnal().jumlah;
h = ok(ADM, 'posHapus', { nos: [b.no] });
const sesudah = jurnal();
cek('Hapus struk yang sudah dijurnal membuat jurnal koreksi', h.jurnalKoreksi.length === 1 && sesudah.jumlah === sebelum + 1 && sesudah.total.debit === sesudah.total.kredit, h);
const bb = ok(ADM, 'bukuBesar', { kode: '112', dari: '2026-01-01', sampai: '2099-12-31' });
cek('Saldo kas kembali 0 setelah koreksi', bb.saldoAkhir === 0, bb.saldoAkhir);

// 4) hapus semua sesuai filter periode
jual(); jual(); const v = jual(); ok(ADM, 'posVoid', { no: v.no, alasan: 'x' });
const pos = gas.ss.getSheetByName('POS_TRANSAKSI');
jual(); pos.data[pos.data.length - 1][1] = '2025-01-15'; // bulan lain
cek('Hapus semua tanpa ketik HAPUS ditolak', !api(ADM, 'posHapus', { semua: true, mode: 'harian', tanggal: hari, konfirmasi: 'ya' }).ok);
h = ok(ADM, 'posHapus', { semua: true, mode: 'harian', tanggal: hari, konfirmasi: 'hapus' });
cek('Hapus semua (hari ini) termasuk void', h.jumlah === 3 && nTrx() === 1, h);
cek('Transaksi bulan lain tetap ada', pos.data[1][1] === '2025-01-15');
cek('Hapus semua saat kosong → error', !api(ADM, 'posHapus', { semua: true, mode: 'harian', tanggal: hari, konfirmasi: 'HAPUS' }).ok);
const log = gas.ss.getSheetByName('LOG').data.filter(r => r[2] === 'POS_HAPUS');
cek('Data struk terhapus tersimpan di log', log.length === 4 && JSON.parse(log[0][3]).struk[0].No === a.no);

console.log(gagal ? '\n' + gagal + ' UJI HAPUS GAGAL' : '\nSEMUA UJI HAPUS LULUS');
process.exit(gagal ? 1 : 0);
