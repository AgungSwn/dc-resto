// Uji transaksi POS langsung masuk Jurnal Umum dan bisa diedit (server tersimulasi, tanpa browser)
const path = require('path');
const { createGas } = require('./gasmock');

const gas = createGas(path.join(__dirname, '..', 'src', 'Code.gs'));
gas.call('setup');
let gagal = 0;
const cek = (nama, cond, info) => { console.log((cond ? 'OK   ' : 'GAGAL') + ' ' + nama + (info !== undefined ? ' → ' + JSON.stringify(info) : '')); if (!cond) gagal++; };

const token = (peran) => gas.call('masukTanpaLogin', [peran]).data.token;
const ADM = token('ADMIN'), OPR = token('OPERATOR'), KSR = token('KASIR');
const api = (tok, action, data) => gas.call('api', [{ token: tok, action, data: data || {} }]);
const ok = (tok, action, data) => { const r = api(tok, action, data); if (!r.ok) throw new Error(action + ': ' + r.error); return r.data; };

const hari = gas.run('hariIni_()');
ok(ADM, 'pengaturanSimpan', { MULAI_BUKU: '2026-01-01' });
ok(ADM, 'menuSimpan', { nama: 'Nasi Goreng', kategori: 'Makanan', harga: 50000, kelompok: 'HALAL', aktif: 'YA' });
ok(ADM, 'menuSimpan', { nama: 'Bintang', kategori: 'Minuman', harga: 40000, kelompok: 'ALKOHOL', aktif: 'YA' });
const menu = ok(ADM, 'bootstrap').menu;
const id = (n) => menu.filter(m => m.nama === n)[0].id;

ok(KSR, 'posSimpan', { items: [{ id: id('Nasi Goreng'), qty: 2 }], metode: 'TUNAI', dibayar: 100000 });   // halal tunai 100.000
ok(KSR, 'posSimpan', { items: [{ id: id('Nasi Goreng'), qty: 1 }], metode: 'QRIS' });                     // halal non-tunai 50.000
ok(KSR, 'posSimpan', { items: [{ id: id('Bintang'), qty: 1 }], metode: 'TUNAI', dibayar: 40000 });        // alkohol tunai 40.000
const s4 = ok(KSR, 'posSimpan', { items: [{ id: id('Nasi Goreng'), qty: 1 }], metode: 'TUNAI', dibayar: 50000 });

const jp = () => ok(ADM, 'jurnalDaftar', { dari: '2026-01-01' }).jurnal.filter(j => /^POS/.test(j.sumber));
const tot = (kode) => jp().reduce((s, j) => s + j.baris.filter(b => b.kode === kode).reduce((t, b) => t + b.debit - b.kredit, 0), 0);
const dari = (no) => jp().filter(j => j.ref === no && j.sumber === 'POS');
cek('4 struk → 4 jurnal, tanpa konfirmasi', jp().length === 4 && jp().filter(j => /^AL-/.test(j.id)).length === 1, jp().map(j => [j.id, j.keterangan]));
cek('Kas 112 = 190.000, bank 113 = 50.000', tot('112') === 190000 && tot('113') === 50000);
cek('Ref = nomor struk, satu pasangan debit-kredit', dari(s4.no).length === 1 && dari(s4.no)[0].baris.length === 2 && dari(s4.no)[0].opr === 'DEV');
cek('Struk POS berjumlah sama tidak ditandai dobel', jp().every(j => !j.mirip.length));
cek('Riwayat POS: semua sudah dijurnal', ok(KSR, 'posDaftar', { tanggal: hari }).daftar.every(t => t.dijurnal));
cek('Laporan kasir: 4 dijurnal', ok(KSR, 'posLaporan', { mode: 'harian' }).ringkas.dijurnal === 4);

// Edit jurnal POS kapan saja, oleh Operator / SPV / Admin
const e1 = dari(s4.no)[0];
const ubah = (tok, x) => api(tok, 'jurnalSimpan', Object.assign({ id: e1.id, tanggal: hari, keterangan: 'omset diedit', akunDebit: '112', akunKredit: '401', nominal: 48000, kodeTx: 'LAIN' }, x));
cek('Kasir tidak bisa mengedit jurnal', !ubah(KSR).ok);
cek('Operator bisa mengedit jurnal POS', ubah(OPR).ok && dari(s4.no)[0].total === 48000 && dari(s4.no)[0].id === e1.id);
cek('Bisa diubah menjadi sama dengan jurnal struk lain', ubah(ADM, { nominal: 100000 }).ok);
cek('Tanggal juga bisa diubah', ubah(ADM, { tanggal: '2026-01-02' }).ok && dari(s4.no)[0].tanggal === '2026-01-02');
const pindah = ubah(ADM, { akunKredit: '410', nominal: 48000 });
cek('Pindah ke alkohol → nomor AL baru, Ref struk tetap', pindah.ok && /^AL-/.test(pindah.data) && dari(s4.no).length === 1 && dari(s4.no)[0].id === pindah.data, pindah);
cek('Jurnal POS tidak bisa dihapus langsung', /void/.test(api(ADM, 'jurnalHapus', { id: pindah.data }).error));

// Void mengikuti jurnal terakhir
const v = ok(ADM, 'posVoid', { no: s4.no, alasan: 'salah input' });
cek('Void setelah diedit: koreksi 48.000 dari 410', v.jurnalKoreksi.length === 1 && tot('112') === 140000 && tot('410') === -40000, [v, tot('112'), tot('410')]);
cek('Void dua kali ditolak', !api(ADM, 'posVoid', { no: s4.no, alasan: 'x' }).ok);
cek('Laporan berjalan', !!ok(ADM, 'laporan', { dari: hari, sampai: hari }));

// Input jurnal model NPDC
const jm = ok(OPR, 'jurnalSimpan', { tanggal: hari, keterangan: 'belanja pasar', akunDebit: '141', akunKredit: '112', nominal: 75000, kodeTx: 'TX9' });
const ja = ok(OPR, 'jurnalAmbil', { id: jm });
cek('Jurnal manual: 1 debit + 1 kredit, Kode TX di Ref', /^JU-/.test(jm) && ja.baris.length === 2 && ja.ref === 'TX9', ja);
const jl = ok(OPR, 'jurnalSimpan', { tanggal: hari, keterangan: 'beli bir', akunDebit: '151', akunKredit: '113', nominal: 50000 });
cek('Akun alkohol → otomatis jurnal AL', /^AL-/.test(jl), jl);
cek('Edit jurnal manual', ok(OPR, 'jurnalSimpan', { id: jm, tanggal: hari, keterangan: 'belanja pasar pagi', akunDebit: '141', akunKredit: '113', nominal: 80000 }) === jm);
cek('Pola pasangan akun tersedia', ok(OPR, 'jurnalPola').some(x => x.debit === '112' && x.kredit === '401'));
const hal = ok(ADM, 'jurnalDaftar', { ukuran: 2, halaman: 2, urut: 'lama' });
cek('Daftar jurnal berhalaman', hal.halaman === 2 && hal.jurnal.length === 2 && hal.halamanAll >= 3, [hal.halaman, hal.halamanAll]);
cek('Cari berdasarkan nominal', ok(ADM, 'jurnalDaftar', { cari: '80.000' }).jurnal.some(j => j.id === jm));

// Masalah akun tidak menghentikan kasir; struk dijurnal kemudian
const kas = ok(ADM, 'bootstrap').akun.find(a => a.kode === '112');
ok(ADM, 'akunSimpan', Object.assign({}, kas, { aktif: 'TIDAK' }));
const nJ = jp().length;
const s5 = ok(KSR, 'posSimpan', { items: [{ id: id('Nasi Goreng'), qty: 1 }], metode: 'TUNAI', dibayar: 50000 });
cek('Akun kas nonaktif: struk tersimpan, belum dijurnal', !!s5.no && jp().length === nJ && ok(ADM, 'bootstrap').belumJurnal === 1);
cek('Coba lagi selagi nonaktif → ada penjelasan', /112/.test(ok(ADM, 'posJurnalkan').galat[0]));
ok(ADM, 'akunSimpan', kas);
const jl2 = ok(ADM, 'posJurnalkan');
cek('Setelah akun aktif → masuk jurnal', jl2.struk === 1 && ok(ADM, 'bootstrap').belumJurnal === 0 && dari(s5.no).length === 1, jl2);
cek('Dijalankan ulang tidak membuat dobel', ok(ADM, 'posJurnalkan').struk === 0 && dari(s5.no).length === 1);

// Data versi lama: rekap menunggu konfirmasi, rekap sudah dikonfirmasi, struk belum tutup kasir
gas.run(`(function(){
  var t = rows_('POS_TRANSAKSI')[0], buat = function (no, rekap, status) { var o = {}; SH.POS_TRANSAKSI.forEach(function (h) { o[h] = t[h]; }); o.No = no; o.Tanggal = '2026-01-05'; o.TanggalRekap = rekap; o.Status = status || 'LUNAS'; return o; };
  append_('POS_TRANSAKSI', [buat('POS-900001', 'x'), buat('POS-900002', 'x'), buat('POS-900003', ''), buat('POS-900004', 'x'), buat('POS-900005', '', 'VOID')]);
  append_('REKAP_KASIR', [{ ID: 'RK-A', Tanggal: '2026-01-05', Status: 'MENUNGGU', Struk: 'POS-900001,POS-900002' }, { ID: 'RK-B', Tanggal: '2026-01-05', Status: 'DIKONFIRMASI', Struk: 'POS-900004' }]);
  PropertiesService.getScriptProperties().setProperty('POS_LANGSUNG_JURNAL', '');
})()`);
cek('Struk lama terhitung belum dijurnal', ok(ADM, 'bootstrap').belumJurnal === 3);
token('ADMIN'); // membuka aplikasi
cek('Buka aplikasi → 3 struk lama masuk jurnal di tanggal struk', ['POS-900001', 'POS-900002', 'POS-900003'].every(n => dari(n).length === 1 && dari(n)[0].tanggal === '2026-01-05' && dari(n)[0].total === 100000));
cek('Yang sudah dikonfirmasi & yang VOID tidak dijurnal lagi', !dari('POS-900004').length && !dari('POS-900005').length && ok(ADM, 'bootstrap').belumJurnal === 0);
cek('Rekap lama ditutup', gas.run("rows_('REKAP_KASIR').map(function(r){return r.Status;}).join()") === 'DIBATALKAN,DIKONFIRMASI');
const n3 = jp().length; gas.run('tutupKasirOtomatis()');
cek('Cek tengah malam tidak membuat dobel', jp().length === n3);
cek('Void struk dari rekap lama yang sudah dikonfirmasi → koreksi', ok(ADM, 'posVoid', { no: 'POS-900004', alasan: 'x' }).jurnalKoreksi.length === 1);

console.log(gagal ? '\n' + gagal + ' UJI GAGAL' : '\nSEMUA UJI JURNAL POS LULUS');
process.exit(gagal ? 1 : 0);
