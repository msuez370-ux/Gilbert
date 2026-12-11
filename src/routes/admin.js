const router = require('express').Router();
const { login, logout } = require('../controllers/authController');

router.post('/login', login);
router.post('/logout', logout);

const db = require("../config/db");
const { requireAdmin } = require("../middleware/auth");

router.get("/journal", requireAdmin, async (req, res) => {
  try {
    const [rows] = await db.query(
      "SELECT type, message, email, ip, reference, created_at FROM journal ORDER BY id DESC LIMIT 200"
    );
    res.json(rows);
  } catch (e) {
    res.status(500).json({ error: "Journal indisponible" });
  }
});

// Commandes administratives (devis / bon de commande Chorus Pro)
router.get("/demandes", requireAdmin, async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT d.id, d.reference, d.type_demande, d.organisme, d.siret, d.code_service, d.num_engagement,
              d.contact_nom, d.telephone, d.email, d.adresse_livraison, d.details, d.statut, d.created_at,
              (SELECT JSON_ARRAYAGG(JSON_OBJECT('id', p.id, 'nom', p.nom)) FROM demandes_admin_pieces p WHERE p.demande_id = d.id) AS pieces
       FROM demandes_admin d ORDER BY d.id DESC LIMIT 200`
    );
    res.json(rows);
  } catch (e) {
    res.status(500).json({ error: "Demandes indisponibles" });
  }
});

router.patch("/demandes/:id", requireAdmin, async (req, res) => {
  const statuts = ["nouvelle", "devis envoye", "commande", "livree", "facturee", "annulee"];
  if (!statuts.includes(req.body.statut)) return res.status(400).json({ error: "Statut inconnu" });
  try {
    await db.query("UPDATE demandes_admin SET statut = ? WHERE id = ?", [req.body.statut, Number(req.params.id)]);
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: "Mise a jour impossible" });
  }
});

router.get("/demandes/pieces/:id", requireAdmin, async (req, res) => {
  try {
    const [rows] = await db.query("SELECT nom, type_mime, contenu FROM demandes_admin_pieces WHERE id = ?", [Number(req.params.id)]);
    if (!rows.length) return res.status(404).send("Introuvable");
    res.set("Content-Type", rows[0].type_mime);
    res.set("Content-Disposition", "attachment; filename*=UTF-8''" + encodeURIComponent(rows[0].nom));
    res.set("Cache-Control", "no-store");
    res.send(rows[0].contenu);
  } catch (e) {
    res.status(500).send("Erreur");
  }
});

const { genererFacture, genererBonLivraison } = require("../services/documentService");

router.get("/commandes/:id/facture", requireAdmin, async (req, res) => {
  try {
    const { buffer, numero } = await genererFacture(req.params.id);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", "inline; filename=\"" + numero + ".pdf\"");
    res.send(buffer);
  } catch (e) {
    res.status(500).json({ error: "Document indisponible" });
  }
});

router.get("/commandes/:id/bon-livraison", requireAdmin, async (req, res) => {
  try {
    const { buffer, numero } = await genererBonLivraison(req.params.id);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", "inline; filename=\"" + numero + ".pdf\"");
    res.send(buffer);
  } catch (e) {
    res.status(500).json({ error: "Document indisponible" });
  }
});

module.exports = router;
