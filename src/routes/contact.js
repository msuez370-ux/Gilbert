const router = require('express').Router();
const { envoyerContact } = require('../services/emailService');
const rateLimit = require('express-rate-limit');

// 5 messages par heure et par visiteur (les erreurs de saisie ne comptent pas)
const limite = rateLimit({ windowMs: 60 * 60 * 1000, max: 5, skipFailedRequests: true, standardHeaders: true, legacyHeaders: false,
  message: { error: 'Trop de messages. Appelez-nous au 06 77 76 06 69.' } });



router.post('/', limite, async (req, res) => {
  const { nom, email, telephone, organisme, sujet, message } = req.body;
  const champs = { nom, email, telephone, organisme, sujet, message };
  const maxi = { nom: 150, email: 200, telephone: 30, organisme: 200, sujet: 100, message: 5000 };
  for (const [k, v] of Object.entries(champs)) {
    if (v != null && (typeof v !== 'string' || v.length > maxi[k])) return res.status(400).json({ error: 'Champ invalide : ' + k });
  }

  if (!nom || !email || !message) {
    return res.status(400).json({ error: 'Nom, email et message sont obligatoires' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Adresse email invalide' });
  }

  try {
    await envoyerContact({ nom, email, telephone, organisme, sujet, message });
    res.json({ success: true });
  } catch (e) {
    console.log('Erreur envoi contact :', e.message);
    res.status(500).json({ error: 'Impossible d envoyer le message. Reessayez ou contactez-nous directement.' });
  }
});

module.exports = router;
