// Uji alur Tutup Kasir → Konfirmasi Omset (server tersimulasi, tanpa browser)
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

const tk = ok(KSR, 'posTutupKasir', { tanggal: hari });
cek('Tutup kasir membuat rekap, bukan jurnal', tk.struk === 4 && /^RK-/.test(tk.rekap) && tk.jurnal.length === 0, tk);
cek('Jurnal Umum masih kosong', gas.ss.getSheetByName('JURNAL').data.length === 1);
cek('Kasir tidak bisa konfirmasi', !api(KSR, 'posKonfirmasi', { id: tk.rekap }).ok);
cek('Bootstrap menghitung rekap menunggu', ok(ADM, 'bootstrap').rekapMenunggu === 1);
const daftar = ok(KSR, 'posDaftar', { tanggal: hari });
cek('Riwayat POS: status menunggu konfirmasi', daftar.daftar.every(t => t.rekap === 'MENUNGGU') && daftar.ringkas.menunggu === 4);

// Void struk yang masih menunggu → rekap dihitung ulang, tanpa jurnal koreksi
const v = ok(ADM, 'posVoid', { no: s4.no, alasan: 'salah input' });
cek('Void saat menunggu: tanpa jurnal koreksi', v.jurnalKoreksi.length === 0 && v.rekap === tk.rekap, v);
let rk = ok(OPR, 'posKonfirmasiDaftar').menunggu[0];
const halalTunai = rk.sistem.filter(j => j.kelompok === 'HALAL' && j.baris.some(b => b.kode === '112'))[0];
cek('Rekap dihitung ulang tanpa struk void (tunai halal 100.000)', rk.struk.length === 3 && halalTunai.baris[0].debit === 100000, halalTunai);

// Penyesuaian: kas fisik kurang 2.000 → 691; QRIS dana masuk 49.650 → potongan 350 ke 690
const jurnal = rk.sistem.map(j => JSON.parse(JSON.stringify(j)));
const jt = jurnal.filter(j => j.kelompok === 'HALAL' && j.baris.some(b => b.kode === '112'))[0];
jt.baris.filter(b => b.kode === '112')[0].debit = 98000; jt.baris.push({ kode: '691', debit: 2000 });
const jn = jurnal.filter(j => j.kelompok === 'HALAL' && j.baris.some(b => b.kode === '113'))[0];
jn.baris.filter(b => b.kode === '113')[0].debit = 49650; jn.baris.push({ kode: '690', debit: 350 });

const salah = JSON.parse(JSON.stringify(jurnal)); salah[0].baris[0].debit += 1;
cek('Konfirmasi tidak seimbang ditolak', /tidak seimbang/.test(api(OPR, 'posKonfirmasi', { id: rk.id, jurnal: salah }).error));
const alk = JSON.parse(JSON.stringify(jurnal)); alk.filter(j => j.kelompok === 'ALKOHOL')[0].baris.push({ kode: '691', debit: 1 }, { kode: '112', kredit: 1 });
cek('Akun halal di jurnal alkohol ditolak', /tidak boleh di jurnal alkohol/.test(api(OPR, 'posKonfirmasi', { id: rk.id, jurnal: alk }).error));
cek('Penolakan tidak menulis jurnal', gas.ss.getSheetByName('JURNAL').data.length === 1);

const h = ok(OPR, 'posKonfirmasi', { id: rk.id, jurnal, catatan: 'kas kurang 2.000' });
cek('Konfirmasi menulis 3 jurnal (2 JU + 1 AL) dengan penyesuaian', h.jurnal.length === 3 && h.disesuaikan && h.jurnal.some(x => /^AL-/.test(x)), h);
const lr = ok(ADM, 'laporan', { dari: hari, sampai: hari });
const nr = JSON.stringify(lr);
cek('Konfirmasi kedua ditolak', /sudah dikonfirmasi/.test(api(OPR, 'posKonfirmasi', { id: rk.id, jurnal }).error));
const jd = ok(ADM, 'jurnalDaftar', { dari: hari, sampai: hari });
const tot = (kode) => jd.jurnal.reduce((s, j) => s + j.baris.filter(b => b.kode === kode).reduce((t, b) => t + b.debit - b.kredit, 0), 0);
cek('Pendapatan 401 tetap 150.000 (angka sistem)', tot('401') === -150000, tot('401'));
cek('Kas 112 = 98.000 + 40.000, bank 113 = 49.650', tot('112') === 138000 && tot('113') === 49650, [tot('112'), tot('113')]);
cek('Selisih kas 2.000 di 691, potongan 350 di 690', tot('691') === 2000 && tot('690') === 350);
cek('Jurnal bersumber POS dengan ref rekap', jd.jurnal.every(j => j.sumber === 'POS' && j.ref === rk.id));
cek('Status struk menjadi dijurnal', ok(KSR, 'posDaftar', { tanggal: hari }).daftar.filter(t => t.status !== 'VOID').every(t => t.rekap === 'DIKONFIRMASI'));
cek('Laporan berjalan', !!lr && nr.length > 10);

// Void setelah dikonfirmasi → jurnal koreksi
const v2 = ok(ADM, 'posVoid', { no: ok(KSR, 'posDaftar', { tanggal: hari }).daftar.filter(t => t.metode === 'QRIS')[0].no, alasan: 'retur' });
cek('Void setelah konfirmasi → jurnal koreksi', v2.jurnalKoreksi.length === 1, v2);

// Batalkan rekap
ok(KSR, 'posSimpan', { items: [{ id: id('Nasi Goreng'), qty: 1 }], metode: 'TUNAI', dibayar: 50000 });
const tk2 = ok(KSR, 'posTutupKasir', { tanggal: hari });
cek('Rekap kedua di hari yang sama diberi akhiran', /-2$/.test(tk2.rekap), tk2.rekap);
cek('Operator tidak bisa batalkan rekap', !api(OPR, 'posBatalRekap', { id: tk2.rekap, alasan: 'x' }).ok);
ok(ADM, 'posBatalRekap', { id: tk2.rekap, alasan: 'ada struk tertinggal' });
cek('Batal rekap: struk kembali belum tutup kasir', ok(KSR, 'posDaftar', { tanggal: hari }).ringkas.belumRekap === 1);
const tk3 = ok(KSR, 'posTutupKasir', { tanggal: hari });
cek('Bisa tutup kasir ulang', tk3.struk === 1, tk3);

// Tutup kasir otomatis tengah malam hanya membuat draf
gas.run("rows_('POS_TRANSAKSI'); (function(){ var sh=sheet_('POS_TRANSAKSI'); var d=sh.data; d.push(d[d.length-1].slice()); var r=d[d.length-1]; r[0]='POS-999999'; r[1]='2026-01-05'; r[20]=''; r[19]='LUNAS'; _cache={}; })()");
const jurnalSebelum = gas.ss.getSheetByName('JURNAL').data.length;
gas.run('_cache = {}; tutupKasirOtomatis()');
const menunggu = ok(ADM, 'posKonfirmasiDaftar').menunggu.map(r => r.id);
cek('Tutup kasir otomatis → draf, tanpa jurnal', gas.ss.getSheetByName('JURNAL').data.length === jurnalSebelum && menunggu.indexOf('RK-20260105') >= 0, menunggu);

console.log(gagal ? '\n' + gagal + ' UJI GAGAL' : '\nSEMUA UJI REKAP LULUS');
process.exit(gagal ? 1 : 0);
