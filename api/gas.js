// Pengganti google.script.run: halaman memanggil fungsi Code.gs lewat POST /api/gas {fn, args}
const db = require('../lib/db');

const BOLEH = ['login', 'masukTanpaLogin', 'logout', 'api'];

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Gunakan POST.' });
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  const fn = body && body.fn;
  if (BOLEH.indexOf(fn) < 0) return res.status(400).json({ ok: false, error: 'Fungsi tidak dikenal.' });
  try {
    const hasil = await db.jalankan(fn, Array.isArray(body.args) ? body.args : []);
    res.status(200).json({ ok: true, hasil });
  } catch (e) {
    console.error(fn, e);
    res.status(200).json({ ok: false, error: String((e && e.message) || e) });
  }
};
