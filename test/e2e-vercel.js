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

  // Charge kartu bank: isi persentase di Pengaturan, lalu bayar pakai kartu
  await p.evaluate(() => { S.sub.set = 'profil'; App.go('set'); }); await idle();
  await p.fill('#st_TARIF_PB1', '10'); await p.fill('#st_TARIF_KARTU', '2,5');
  await p.screenshot({ path: OUT + '/v05_charge_pengaturan.png' });
  await p.click('#setBody button:has-text("Simpan")'); await idle();
  await p.evaluate(() => App.go('pos')); await idle();
  await p.setViewportSize({ width: 390, height: 844 });
  await p.evaluate(() => { document.getElementById('toast').style.visibility = 'hidden'; });
  await p.evaluate(() => { POS.tambah('M0001'); POS.tambah('M0003'); POS.bayar(); });
  ok('Tunai: tanpa charge', (await p.textContent('#modalTitle')).includes('66.000') && !(await p.isVisible('#payCharge')));
  await p.click('#payGrid button[data-m="EDC"]');
  const isi = await p.textContent('#payCharge');
  ok('Kartu: rincian charge 2,5% setelah pajak', /66\.000/.test(isi) && /2,5%/.test(isi) && /1\.650/.test(isi) && /67\.650/.test(isi), isi);
  await p.screenshot({ path: OUT + '/v06_charge_bayar.png' });
  await p.click('#payGrid button[data-m="QRIS"]');
  ok('Ganti ke QRIS: charge hilang', (await p.textContent('#modalTitle')).includes('66.000') && !(await p.isVisible('#payCharge')));
  await p.click('#payGrid button[data-m="EDC"]');
  await p.click('#modalBody .btn-primary:has-text("Simpan")'); await idle();
  ok('Struk memuat charge kartu setelah PB1', /PB1\s*6\.000\s*Charge kartu\s*1\.650\s*TOTAL\s*67\.650/.test(await p.textContent('#modalBody')));
  await p.screenshot({ path: OUT + '/v07_charge_struk.png' });
  await p.click('#modalBody button:has-text("Selesai")');
  await p.evaluate(() => { document.getElementById('toast').style.visibility = ''; });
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
