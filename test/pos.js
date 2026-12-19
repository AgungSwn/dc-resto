// Uji POS lengkap: nomor meja, nama pelanggan, metode bayar, uang diterima & kembalian
const path = require('path');
const { createGas } = require('./gasmock');
let gagal = 0;
const cek = (nama, cond, info) => { console.log((cond ? 'OK   ' : 'GAGAL') + ' ' + nama + (info !== undefined ? ' → ' + JSON.stringify(info) : '')); if (!cond) gagal++; };

const gas = createGas(path.join(__dirname, '..', 'src', 'Code.gs'));
gas.call('setup');
// sheet lama: judul kolom POS_TRANSAKSI belum punya NamaPelanggan
const pos = gas.ss.getSheetByName('POS_TRANSAKSI');
pos.data[0] = pos.data[0].slice(0, 22);
gas.run("PropertiesService.getScriptProperties().setProperty('SKEMA_POS', '1')");
const tok = (p) => gas.call('masukTanpaLogin', [p]).data.token;
const ADM = tok('ADMIN'), KSR = tok('KASIR');
const api = (t, action, data) => gas.call('api', [{ token: t, action, data: data || {} }]);
const ok = (t, a, d) => { const r = api(t, a, d); if (!r.ok) throw new Error(a + ': ' + r.error); return r.data; };
cek('Sheet lama mendapat judul kolom NamaPelanggan', pos.data[0][22] === 'NamaPelanggan', pos.data[0].slice(20));

ok(ADM, 'pengaturanSimpan', { MULAI_BUKU: '2026-01-01', TARIF_PB1: 0, TARIF_SERVICE: 0 });
ok(ADM, 'menuSimpan', { nama: 'Nasi Goreng', harga: 45000, kelompok: 'HALAL' });
const id = ok(ADM, 'bootstrap').menu[0].id;

const s1 = ok(KSR, 'posSimpan', { items: [{ id, qty: 1 }], metode: 'TUNAI', dibayar: 100000, meja: ' 7 ', namaPelanggan: 'Budi' });
cek('Struk tunai: meja, nama, dibayar, kembalian', s1.meja === '7' && s1.namaPelanggan === 'Budi' && s1.dibayar === 100000 && s1.kembali === 55000, s1);
cek('Uang kurang ditolak', !api(KSR, 'posSimpan', { items: [{ id, qty: 1 }], metode: 'TUNAI', dibayar: 40000 }).ok);
const s2 = ok(KSR, 'posSimpan', { items: [{ id, qty: 1 }], metode: 'QRIS', dibayar: 999999 });
cek('QRIS: dibayar pas, tanpa kembalian', s2.dibayar === 45000 && s2.kembali === 0, s2);
const s3 = ok(KSR, 'posSimpan', { items: [{ id, qty: 2 }], metode: 'TRANSFER', meja: 'VIP' });
cek('Transfer tersimpan', s3.metode === 'TRANSFER' && s3.total === 90000 && s3.meja === 'VIP');
cek('Struk dibuka ulang tetap memuat nama pelanggan', ok(KSR, 'posStruk', { no: s1.no }).namaPelanggan === 'Budi');
const daftar = ok(KSR, 'posDaftar', {}).daftar;
cek('Riwayat memuat nama pelanggan', daftar.some(t => t.no === s1.no && t.namaPelanggan === 'Budi'));

// Nomor HP pelanggan → database pelanggan + struk bisa dikirim via WA
cek('Sheet lama mendapat judul kolom NoHP', pos.data[0][23] === 'NoHP', pos.data[0].slice(20));
const h1 = ok(KSR, 'posSimpan', { items: [{ id, qty: 1 }], metode: 'QRIS', namaPelanggan: 'Sari', noHP: '0812-3456 7890' });
cek('Nomor HP dinormalkan ke 62…', h1.noHP === '6281234567890', h1);
const h2 = ok(KSR, 'posSimpan', { items: [{ id, qty: 2 }], metode: 'QRIS', noHP: '+62 812 3456 7890' });
cek('Pelanggan lama: nama terisi otomatis dari database', h2.namaPelanggan === 'Sari' && h2.noHP === '6281234567890', h2);
cek('Nomor HP tidak valid ditolak', !api(KSR, 'posSimpan', { items: [{ id, qty: 1 }], metode: 'QRIS', noHP: '12' }).ok);
ok(KSR, 'posSimpan', { items: [{ id, qty: 1 }], metode: 'TUNAI', dibayar: 45000, namaPelanggan: 'Wayan', noHP: '81999000111' });
const plg = ok(KSR, 'pelangganDaftar', {});
const sari = plg.find(p => p.hp === '6281234567890');
cek('Database pelanggan: 2 pelanggan, Sari 2 kunjungan 135.000', plg.length === 2 && sari && sari.nama === 'Sari' && sari.kunjungan === 2 && sari.total === 135000, plg);
cek('Bootstrap memuat daftar pelanggan', ok(KSR, 'bootstrap').pelanggan.some(p => p.hp === '6281999000111' && p.nama === 'Wayan'));
cek('Struk dibuka ulang memuat nomor HP', ok(KSR, 'posStruk', { no: h1.no }).noHP === '6281234567890');
cek('Riwayat memuat nomor HP', ok(KSR, 'posDaftar', {}).daftar.some(t => t.no === h2.no && t.noHP === '6281234567890'));
ok(ADM, 'posVoid', { no: h2.no, alasan: 'uji' });
cek('Struk VOID tidak dihitung di database pelanggan', ok(KSR, 'pelangganDaftar', {}).find(p => p.hp === '6281234567890').kunjungan === 1);

// Gambar struk untuk link WA
const jpg = 'data:image/jpeg;base64,' + Buffer.from('uji').toString('base64');
const g1 = ok(KSR, 'posGambar', { no: h1.no, gambar: jpg });
cek('Gambar struk tersimpan dengan kunci acak', /^[a-f0-9]{32}$/.test(g1.kunci) && gas.ss.getSheetByName('STRUK_GAMBAR').data.some(r => r[1] === g1.kunci && r[2] === jpg), g1);
cek('Gambar bukan JPEG ditolak', !api(KSR, 'posGambar', { no: h1.no, gambar: 'data:text/html;base64,AAAA' }).ok);
cek('Gambar untuk struk yang tidak ada ditolak', !api(KSR, 'posGambar', { no: 'POS-999999', gambar: jpg }).ok);

const tk = ok(KSR, 'posTutupKasir', {});
const rk = ok(ADM, 'posKonfirmasiDaftar', {}).menunggu.filter(r => r.id === tk.rekap)[0];
const kas = rk.sistem.find(p => p.akunDebit === '112'), bank = rk.sistem.find(p => p.akunDebit === '113');
cek('Tunai masuk Kas (112), QRIS + Transfer masuk Bank (113)', kas && kas.nominal === 90000 && bank && bank.nominal === 180000, rk.sistem);

console.log(gagal ? '\n' + gagal + ' UJI POS GAGAL' : '\nSEMUA UJI POS LULUS');
process.exit(gagal ? 1 : 0);
