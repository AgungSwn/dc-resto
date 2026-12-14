/**
 * Pindahkan data dari Google Sheet lama (sekali saja). Dipanggil oleh tools/PindahKeVercel.gs.
 * POST {kunci, lembar, mulai, baris:[{Judul: nilai}]}  → isi satu sheet (mulai=true mengosongkan tabel dulu)
 * POST {kunci, selesai: true}                          → tandai selesai, kembalikan jumlah baris per tabel
 */
const db = require('../lib/db');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ ok: false, pesan: 'Gunakan POST.' });
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  try {
    if (!(await db.cekKunci('KUNCI_IMPOR', body && body.kunci))) return res.status(401).json({ ok: false, pesan: 'Kunci impor salah.' });
    if (body.selesai) return res.status(200).json({ ok: true, jumlah: await db.imporSelesai() });
    const n = await db.imporPotongan(String(body.lembar || ''), body.baris || [], !!body.mulai);
    res.status(200).json({ ok: true, lembar: body.lembar, baris: n });
  } catch (e) {
    console.error(e);
    res.status(200).json({ ok: false, pesan: String(e.message || e) });
  }
};
