process.env.TANPA_LOGIN_UJI = '1'; // uji memakai masukTanpaLogin
// Uji tampilan versi Vercel di browser: halaman dist/ + api/*.js + Postgres lokal.
// DATABASE_URL=postgres://... node test/e2e-vercel.js   (CHROME=/path/ke/chrome bila perlu)
if (!process.env.DATABASE_URL) { console.log('LEWATI: DATABASE_URL tidak diisi.'); process.exit(0); }
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const { Client } = require('pg');
const OUT = path.join(__dirname, 'shots'); fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect(); await c.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;'); await c.end();
  const db = require('../lib/db');
  const { mulai } = require('../scripts/dev-server');
  const server = await mulai(3123);
  const t = (await db.jalankan('masukTanpaLogin', ['ADMIN'])).data.token;
  for (const m of [{ nama: 'Nasi Goreng', harga: 50000 }, { nama: 'Mie Goreng', harga: 45000 }, { nama: 'Es Teh', harga: 10000 }, { nama: 'Bintang', harga: 45000, kelompok: 'ALKOHOL' }]) {
    await db.jalankan('api', [{ token: t, action: 'menuSimpan', data: m }]);
  }

  let gagal = 0; const errors = [];
  const ok = (n, cond, info) => { console.log((cond ? 'OK   ' : 'GAGAL') + ' ' + n + (info ? ' → ' + info : '')); if (!cond) gagal++; };
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
  const p = await browser.newPage({ viewport: { width: 1366, height: 820 } });
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  p.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
  const idle = () => p.waitForFunction(() => document.getElementById('loading').hidden, null, { timeout: 15000 }).then(() => p.waitForTimeout(200));

  await p.goto('http://localhost:3123/');
  await p.waitForSelector('#app:not([hidden])', { timeout: 15000 }); await idle();
  ok('Aplikasi terbuka tanpa login (mode pengembangan)', await p.isVisible('#nav'));
  await p.screenshot({ path: OUT + '/v01_pos.png' });

  // POS: 2 menu → bayar tunai
  await p.click('.mi:has-text("Nasi Goreng")'); await p.click('.mi:has-text("Es Teh")');
  await p.click('#btnBayar'); await p.click('#modalBody .btn-primary:has-text("Simpan")'); await idle();
  ok('Transaksi POS tersimpan & struk tampil', (await p.textContent('#modalBody')).includes('POS-000001'));
  await p.screenshot({ path: OUT + '/v02_struk.png' });
  await p.click('#modalBody button:has-text("Selesai")');

  // Extra Charge: kasir mengisi persen setelah pajak, nominal keluar otomatis
  await db.jalankan('api', [{ token: t, action: 'pengaturanSimpan', data: { TARIF_PB1: '10' } }]);
  await p.reload(); await p.waitForSelector('#app:not([hidden])', { timeout: 15000 }); await idle();
  await p.evaluate(() => App.go('pos')); await idle();
  await p.evaluate(() => { document.getElementById('toast').style.visibility = 'hidden'; POS.tambah('M0001'); POS.tambah('M0003'); });
  const total = () => p.textContent('#cartGrand');
  ok('Tanpa isian: total tidak berubah', (await total()).includes('66.000'));
  await p.click('#posCharge'); await p.keyboard.type('3');
  ok('Isi 3 → nominal 1.980 dan total 67.980', (await p.textContent('#posChargeRp')) === '1.980' && (await total()).includes('67.980'), await total());
  await p.keyboard.type(',5');
  ok('Kursor tetap di isian, 3,5% → 2.310', (await p.inputValue('#posCharge')) === '3,5' && (await p.textContent('#posChargeRp')) === '2.310');
  await p.fill('#posCharge', '35');
  ok('Lebih dari 30% → tidak bisa bayar', await p.isDisabled('#btnBayar'));
  await p.click('button:has-text("Kosongkan")');
  ok('Kosongkan ikut menghapus Extra Charge', (await p.inputValue('#posCharge')) === '' && (await p.textContent('#posChargeRp')) === '0');
  await p.evaluate(() => { POS.tambah('M0001'); POS.tambah('M0003'); });
  await p.fill('#posCharge', '3');
  await p.screenshot({ path: OUT + '/v05_charge_laptop.png' });
  await p.setViewportSize({ width: 390, height: 844 }); await p.click('#posBar'); await p.waitForTimeout(400);
  await p.screenshot({ path: OUT + '/v06_charge_kasir.png' });
  await p.click('#btnBayar');
  ok('Layar bayar memakai total + Extra Charge', (await p.textContent('#modalTitle')).includes('67.980'));
  await p.click('#payGrid button[data-m="EDC"]');
  await p.click('#modalBody .btn-primary:has-text("Simpan")'); await idle();
  ok('Struk memuat Extra Charge setelah PB1', /PB1\s*6\.000\s*Extra Charge 3%\s*1\.980\s*TOTAL\s*67\.980/.test(await p.textContent('#modalBody')));
  await p.screenshot({ path: OUT + '/v07_charge_struk.png' });
  await p.click('#modalBody button:has-text("Selesai")');
  ok('Transaksi berikutnya: isian kosong lagi', (await p.inputValue('#posCharge')) === '');
  await p.setViewportSize({ width: 1366, height: 820 });
  await p.evaluate(() => { document.getElementById('toast').style.visibility = ''; });

  // Panel Pesanan memuat minimal 5 baris di layar laptop 1366x768 (area halaman ±607px), semua baris biaya tampil
  for (const [id, h] of [['TARIF_PB1', '10'], ['TARIF_SERVICE', '5']]) await db.jalankan('api', [{ token: t, action: 'pengaturanSimpan', data: { [id]: h } }]);
  for (const nama of ['Nasi Goreng Hongkong', 'Kopi Latte', 'Aqua Mineral Water']) await db.jalankan('api', [{ token: t, action: 'menuSimpan', data: { nama, harga: 25000 } }]);
  await p.setViewportSize({ width: 1366, height: 607 });
  await p.reload(); await p.waitForSelector('#app:not([hidden])', { timeout: 15000 }); await idle();
  await p.evaluate(() => { App.go('pos'); S.boot.menu.forEach((m) => POS.tambah(m.id)); }); await idle();
  await p.fill('#posDiskon', '5000'); await p.fill('#posCharge', '3');
  const muat = await p.evaluate(() => {
    const k = document.getElementById('cartItems').getBoundingClientRect(), b = document.getElementById('btnBayar').getBoundingClientRect();
    const utuh = [...document.querySelectorAll('#cartItems .ci')].filter((x) => { const r = x.getBoundingClientRect(); return r.top >= k.top - 1 && r.bottom <= k.bottom + 1; }).length;
    return { utuh, bayar: b.bottom <= innerHeight, cart: document.getElementById('cart').scrollHeight - document.getElementById('cart').clientHeight, baris: document.getElementById('cartTot').children.length };
  });
  ok('Pesanan: minimal 5 baris terlihat dan tombol Bayar tampil di laptop', muat.utuh >= 5 && muat.bayar && muat.cart <= 1, JSON.stringify(muat));
  await p.screenshot({ path: OUT + '/v08_pos_ringkas.png' });
  await p.evaluate(() => { S.cart = []; S.pos.diskon = 0; S.pos.charge = ''; });
  await p.setViewportSize({ width: 1366, height: 820 });

  // Hapus menu
  await p.evaluate(() => { S.sub.set = 'menu'; App.go('set'); }); await idle();
  await p.click('tr.click:has-text("Mie Goreng")');
  ok('Tombol Hapus menu ada', await p.isVisible('#modalBody button:has-text("Hapus menu")'));
  await p.screenshot({ path: OUT + '/v03_form_menu.png' });
  await p.click('#modalBody button:has-text("Hapus menu")');
  await p.click('#modalBody .btn-primary:has-text("Hapus menu")'); await idle();
  ok('Menu terhapus dari daftar', !(await p.textContent('#setBody')).includes('Mie Goreng'));
  const r = await db.jalankan('api', [{ token: t, action: 'bootstrap', data: {} }]);
  ok('Menu terhapus di database', !r.data.menu.some((m) => m.nama === 'Mie Goreng'));

  // Transaksi POS langsung masuk jurnal, bisa diedit
  const dj = async () => (await db.jalankan('api', [{ token: t, action: 'jurnalDaftar', data: {} }])).data.jurnal.filter((j) => j.sumber === 'POS');
  const jp = (await dj())[0];
  ok('Transaksi POS langsung ada di jurnal', !!jp);
  await p.evaluate(() => App.go('pos')); await idle();
  ok('Tombol Tutup Kasir sudah tidak ada', !(await p.isVisible('button:has-text("Tutup Kasir")')));
  await p.evaluate(() => App.go('jurnal')); await idle();
  ok('Tab Konfirmasi Omset sudah tidak ada', !(await p.textContent('#view')).includes('Konfirmasi Omset'));
  await p.screenshot({ path: OUT + '/v09_daftar_jurnal.png' });
  await p.click('tr:has-text("' + jp.id + '") button:has-text("Edit")'); await idle();
  ok('Form edit menyebut struk POS', (await p.textContent('#jManual')).includes('dari struk ' + jp.ref));
  await p.fill('#mfN', '12345'); await p.dispatchEvent('#mfN', 'input');
  await p.screenshot({ path: OUT + '/v10_edit_jurnal_pos.png' });
  await p.click('#jManual button:has-text("Simpan perubahan")'); await idle();
  const je = (await dj()).find((j) => j.id === jp.id);
  ok('Jurnal POS berubah, nomor struk tetap', je.total === 12345 && je.ref === jp.ref);
  await p.evaluate(() => { S.sub.jurnal = 'daftar'; });
  for (const tab of ['jurnal', 'lr', 'neraca']) {
    const ada = await p.evaluate((x) => !!VIEWS[x], tab);
    if (!ada) continue;
    await p.evaluate((x) => App.go(x), tab); await idle();
    await p.screenshot({ path: OUT + '/v04_' + tab + '.png' });
  }
  ok('Tidak ada error di konsol', errors.length === 0, errors.join(' | '));
  await browser.close(); server.close(); await db.tutup();
  console.log(gagal ? '\n' + gagal + ' UJI E2E VERCEL GAGAL' : '\nSEMUA UJI E2E VERCEL LULUS');
  process.exit(gagal ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
