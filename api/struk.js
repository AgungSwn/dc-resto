// Link publik struk untuk WhatsApp: /s/<kunci> → halaman dengan pratinjau gambar (og:image), ?f=jpg → gambar JPEG.
const db = require('../lib/db');

const esc = (s) => String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

module.exports = async (req, res) => {
  const q = req.query || {};
  const kunci = String(q.k || '');
  let s = null;
  try { s = await db.strukGambar(kunci); } catch (e) { console.error('struk', e); }
  if (!s) {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.end('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><p style="font-family:sans-serif;padding:24px">Struk tidak ditemukan.</p>');
  }
  const jpg = Buffer.from(String(s.gambar).replace(/^data:image\/jpeg;base64,/, ''), 'base64');
  if (q.f === 'jpg') {
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Content-Length', jpg.length);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Content-Disposition', 'inline; filename="struk-' + String(s.no).replace(/[^\w-]/g, '') + '.jpg"');
    return res.end(jpg);
  }
  const h = req.headers || {};
  const asal = (h['x-forwarded-proto'] || 'https').split(',')[0] + '://' + (h['x-forwarded-host'] || h.host);
  const img = asal + '/s/' + kunci + '.jpg';
  const judul = 'Struk ' + s.no + (s.resto ? ' · ' + s.resto : '');
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.end('<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>' + esc(judul) + '</title><meta name="robots" content="noindex">' +
    '<meta property="og:title" content="' + esc(judul) + '"><meta property="og:description" content="Struk belanja Anda. Terima kasih!">' +
    '<meta property="og:type" content="website"><meta property="og:url" content="' + esc(asal + '/s/' + kunci) + '">' +
    '<meta property="og:image" content="' + esc(img) + '"><meta property="og:image:secure_url" content="' + esc(img) + '"><meta property="og:image:type" content="image/jpeg">' +
    '<meta name="twitter:card" content="summary_large_image">' +
    '<style>body{margin:0;background:#EEF0EA;font-family:Roboto,Arial,sans-serif;text-align:center}img{display:block;max-width:100%;width:460px;margin:0 auto}' +
    'a{display:inline-block;margin:14px 0 28px;padding:12px 22px;border-radius:12px;background:#3B4A22;color:#fff;text-decoration:none;font-weight:600}</style></head>' +
    '<body><img src="/s/' + kunci + '.jpg" alt="' + esc(judul) + '"><a href="/s/' + kunci + '.jpg" download="struk-' + esc(s.no) + '.jpg">Simpan gambar struk</a></body></html>');
};
