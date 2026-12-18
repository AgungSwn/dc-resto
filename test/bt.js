// Uji format struk ESC/POS untuk printer thermal Bluetooth 58 mm (32 huruf per baris)
const fs = require('fs'), path = require('path');
let gagal = 0;
const cek = (nama, cond, info) => { console.log((cond ? 'OK   ' : 'GAGAL') + ' ' + nama + (info !== undefined ? ' → ' + JSON.stringify(info) : '')); if (!cond) gagal++; };
const js = fs.readFileSync(path.join(__dirname, '..', 'src', 'Js.html'), 'utf8');
const awal = js.indexOf('function strukEscPos'), akhir = js.indexOf('\nvar BT = {');
const strukEscPos = new Function(js.slice(awal, akhir) + '; return strukEscPos;')();

const L = [
  { l: 'Dive Center Resto', r: '', g: 'c b' }, { l: '', r: '', g: 'hr' },
  { l: 'Nasi Goreng Seafood Spesial Pedas Manis Ekstra', r: '' }, { l: '  2 x 45.000', r: '90.000' },
  { l: 'TOTAL', r: '1.234.567', g: 'b big' }, { l: 'Café · Pantai “Crystal Bay”', r: '', g: 'c' }
];
const b = strukEscPos(L, 32);
cek('Hasil berupa byte', b instanceof Uint8Array && b.length > 50);
cek('Dimulai reset printer (ESC @)', b[0] === 27 && b[1] === 64);
const mentah = String.fromCharCode.apply(null, b);
const teks = mentah.replace(/\x1b@|\x1ba[\s\S]|\x1bE[\s\S]|\x1d![\s\S]/g, '');
const baris = teks.split('\n');
cek('Tidak ada baris lebih dari 32 huruf', baris.every(x => x.length <= 32), baris.filter(x => x.length > 32));
cek('Angka rata kanan', baris.some(x => x.length === 32 && x.endsWith('90.000') && x.startsWith('  2 x 45.000')), baris);
cek('Nama menu panjang dibungkus', baris.filter(x => /Nasi|Pedas|Ekstra/.test(x)).length >= 2, baris);
cek('Hanya huruf ASCII (aksen/kutip diganti)', Array.from(b).every(x => x < 128) && teks.includes('Cafe - Pantai "Crystal Bay"'), teks);
cek('Garis pemisah 32 strip', baris.includes('-'.repeat(32)));
cek('TOTAL tebal + tinggi ganda (ESC E 1, GS ! 1)', /\x1bE\x01\x1d!\x01/.test(mentah));

console.log(gagal ? '\n' + gagal + ' UJI BLUETOOTH GAGAL' : '\nSEMUA UJI BLUETOOTH LULUS');
process.exit(gagal ? 1 : 0);
