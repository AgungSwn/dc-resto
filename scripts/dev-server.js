// Server lokal yang meniru Vercel (dist/ + api/*.js). Pakai: DATABASE_URL=... node scripts/dev-server.js [port]
const http = require('http'), fs = require('fs'), path = require('path');
require('./build-vercel').bangun();
const akar = path.join(__dirname, '..');
const JENIS = { '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };

function mulai(port) {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    res.status = (c) => { res.statusCode = c; return res; };
    res.json = (o) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); return res; };
    const s = url.pathname.match(/^\/s\/([a-f0-9]+)(\.jpg)?$/); // sama dengan rewrites di vercel.json
    if (s) { url.pathname = '/api/struk'; url.searchParams.set('k', s[1]); if (s[2]) url.searchParams.set('f', 'jpg'); }
    const api = url.pathname.match(/^\/api\/(\w+)$/);
    if (api) {
      let isi = '';
      req.on('data', (d) => (isi += d));
      req.on('end', () => {
        try { req.body = isi ? JSON.parse(isi) : {}; } catch (e) { req.body = isi; }
        req.query = Object.fromEntries(url.searchParams);
        require(path.join(akar, 'api', api[1] + '.js'))(req, res);
      });
      return;
    }
    const f = path.join(akar, 'dist', url.pathname === '/' ? 'index.html' : url.pathname);
    if (!f.startsWith(path.join(akar, 'dist')) || !fs.existsSync(f)) { res.statusCode = 404; return res.end('404'); }
    res.setHeader('Content-Type', JENIS[path.extname(f)] || 'application/octet-stream');
    fs.createReadStream(f).pipe(res);
  });
  return new Promise((ok) => server.listen(port, () => ok(server)));
}

if (require.main === module) mulai(Number(process.argv[2]) || 3000).then(() => console.log('http://localhost:' + (Number(process.argv[2]) || 3000)));
module.exports = { mulai };
