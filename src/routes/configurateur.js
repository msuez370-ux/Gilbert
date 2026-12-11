const router = require('express').Router();
const db = require('../config/db');
const ctrl = require('../controllers/configurateurController');
const { requireAdmin } = require('../middleware/auth');
const { uploadLogo } = require('../middleware/upload');
const rateLimit = require('express-rate-limit');

// 30 envois de fichiers par heure et par visiteur : empêche de remplir la base
const limiteFichiers = rateLimit({ windowMs: 60 * 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false,
  message: { error: 'Trop d envois. Reessayez plus tard.' } });

// Type réel du fichier, lu dans ses premiers octets (le navigateur peut mentir)
function typeReel(buf) {
  if (!buf || buf.length < 4) return null;
  if (buf.slice(0, 4).toString() === '%PDF') return 'application/pdf';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf[0] === 0x89 && buf.slice(1, 4).toString() === 'PNG') return 'image/png';
  return null;
}

// Enregistre un fichier en base (persiste aux redeploiements)
async function enregistrer(nom, mime, buffer) {
  await db.query(
    'INSERT INTO fichiers (nom, type_mime, taille, contenu) VALUES (?,?,?,?)',
    [nom, mime, buffer.length, buffer]
  );
  return '/uploads/' + nom;
}

// Upload du logo client
router.post('/upload-logo', limiteFichiers, uploadLogo, async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Aucun fichier recu' });
  try {
    const fs = require('fs');
    const buffer = req.file.buffer || fs.readFileSync(req.file.path);
    const type = typeReel(buffer);
    if (!type) {
      if (req.file.path && fs.existsSync(req.file.path)) { try { fs.unlinkSync(req.file.path); } catch (e) {} }
      return res.status(400).json({ error: 'Fichier non reconnu (PDF, JPG ou PNG)' });
    }
    const chemin = await enregistrer(req.file.filename, type, buffer);
    // Nettoie le fichier temporaire du disque
    if (req.file.path && fs.existsSync(req.file.path)) {
      try { fs.unlinkSync(req.file.path); } catch (e) {}
    }
    res.json({ success: true, path: chemin });
  } catch (e) {
    res.status(500).json({ error: 'Enregistrement impossible' });
  }
});

// Apercu du cachet genere par le configurateur
router.post('/apercu', limiteFichiers, async (req, res) => {
  const { image } = req.body;
  if (!image || !image.startsWith('data:image/png;base64,')) {
    return res.status(400).json({ error: 'Image invalide' });
  }
  try {
    const buf = Buffer.from(image.replace(/^data:image\/png;base64,/, ''), 'base64');
    if (buf.length > 3 * 1024 * 1024) return res.status(400).json({ error: 'Image trop lourde' });
    if (typeReel(buf) !== 'image/png') return res.status(400).json({ error: 'Image invalide' });
    const nom = 'apercu-' + Date.now() + '-' + Math.round(Math.random() * 1e6) + '.png';
    const chemin = await enregistrer(nom, 'image/png', buf);
    res.json({ success: true, path: chemin });
  } catch (e) {
    res.status(500).json({ error: 'Enregistrement impossible' });
  }
});

// L'ancienne route publique POST /order est supprimée : les cachets passent uniquement par une commande payée (/api/orders)
router.get('/orders', requireAdmin, ctrl.getAll);
router.patch('/orders/:id/bat', requireAdmin, ctrl.updateBat);

module.exports = router;
