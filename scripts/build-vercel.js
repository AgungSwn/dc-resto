// Menyusun halaman untuk Vercel dari file Apps Script yang sama (src/Index.html + Css + Js) → dist/
const fs = require('fs'), path = require('path');
const akar = path.join(__dirname, '..'), src = path.join(akar, 'src'), dist = path.join(akar, 'dist');

function susunHalaman() {
  let html = fs.readFileSync(path.join(src, 'Index.html'), 'utf8');
  html = html.replace(/<\?!=\s*include\('(\w+)'\);?\s*\?>/g, (m, n) => fs.readFileSync(path.join(src, n + '.html'), 'utf8'));
  if (/<\?/.test(html)) throw new Error('Masih ada tag template Apps Script yang belum diganti.');
  // Pengganti google.script.run → POST /api/gas
  const shim = `
  <title>Dive Center Resto</title>
  <meta name="theme-color" content="#3B4A22">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-title" content="DC Resto">
  <link rel="icon" type="image/svg+xml" href="/icon.svg">
  <link rel="apple-touch-icon" href="/icon-180.png">
  <link rel="manifest" href="/manifest.webmanifest">
  <script>
  (function () {
    function jalan(ok, gagal) {
      return new Proxy({}, { get: function (t, fn) {
        if (fn === 'withSuccessHandler') return function (f) { return jalan(f, gagal); };
        if (fn === 'withFailureHandler') return function (f) { return jalan(ok, f); };
        if (fn === 'withUserObject') return function () { return jalan(ok, gagal); };
        return function () {
          var args = Array.prototype.slice.call(arguments);
          fetch('/api/gas', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fn: fn, args: args }) })
            .then(function (r) { return r.json(); })
            .then(function (j) { if (j.ok) { if (ok) ok(j.hasil); } else if (gagal) gagal(new Error(j.error)); })
            .catch(function (e) { if (gagal) gagal(new Error('Gagal menghubungi server: ' + (e.message || e))); });
        };
      } });
    }
    window.google = { script: { run: jalan(null, null) } };
  })();
  </script>`;
  return html.replace('<head>', '<head>' + shim);
}

function bangun() {
  fs.rmSync(dist, { recursive: true, force: true });
  fs.mkdirSync(dist, { recursive: true });
  fs.writeFileSync(path.join(dist, 'index.html'), susunHalaman());
  ['icon.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'manifest.webmanifest'].forEach((f) => fs.copyFileSync(path.join(akar, f), path.join(dist, f)));
  console.log('dist/ siap');
}

if (require.main === module) bangun();
module.exports = { susunHalaman, bangun };
