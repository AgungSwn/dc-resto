/**
 * Sinkron jurnal dari Google Sheet admin "DC RESTO 2026".
 * POST {kunci, baris} — dikirim oleh menu "Kirim ke aplikasi sekarang" di sheet admin (tools/MenuSheetAdminVercel.gs).
 *   baris = nilai kolom B..M mulai baris 4 (tanggal sudah berupa teks yyyy-MM-dd).
 * GET ?aksi=sinkron — jalankan ulang sinkron dari data terakhir yang dikirim.
 */
const db = require('../lib/db');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'POST') {
      let body = req.body;
      if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
      if (!(await db.cekKunci('KUNCI_SINKRON', body && body.kunci))) return res.status(401).json({ ok: false, pesan: 'Kunci sinkron salah.' });
      if (!Array.isArray(body.baris)) return res.status(400).json({ ok: false, pesan: 'Data baris tidak ada.' });
      await db.simpanSumberGS(body.baris);
    }
    const out = await db.jalankan('sinkronLewatWeb_', []);
    res.status(200).json(out);
  } catch (e) {
    console.error(e);
    res.status(200).json({ ok: false, pesan: String(e.message || e) });
  }
};
