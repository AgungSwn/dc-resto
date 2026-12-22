// Dijalankan Vercel Cron tiap hari ±00:15 WITA: struk POS yang belum masuk jurnal (mis. akun kas sempat nonaktif) dijurnal.
const db = require('../lib/db');

module.exports = async (req, res) => {
  const rahasia = process.env.CRON_SECRET;
  if (rahasia && req.headers.authorization !== 'Bearer ' + rahasia) return res.status(401).json({ ok: false });
  try {
    await db.jalankan('tutupKasirOtomatis', []);
    res.status(200).json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, error: String(e.message || e) });
  }
};
