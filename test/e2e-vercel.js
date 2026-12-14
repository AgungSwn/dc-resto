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
  await p.click('#modalBody .btn-primary:has-text("Selesai")');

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

  // Tutup kasir & konfirmasi, jurnal, laporan
  await p.evaluate(() => App.go('pos')); await idle();
  await p.click('button:has-text("Tutup Kasir")'); await p.waitForTimeout(300);
  if (await p.isVisible('#modalBody .btn-primary')) { await p.click('#modalBody .btn-primary'); await idle(); }
  const daftar = await db.jalankan('api', [{ token: t, action: 'posKonfirmasiDaftar', data: {} }]);
  ok('Tutup kasir membuat rekap menunggu konfirmasi', daftar.data.menunggu.length === 1);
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
