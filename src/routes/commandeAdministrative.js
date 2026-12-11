// Commande administrative : devis ou bon de commande sans paiement par carte (Chorus Pro)
const router = require("express").Router();
const multer = require("multer");
const path = require("path");
const crypto = require("crypto");
const rateLimit = require("express-rate-limit");
const db = require("../config/db");
const { envoyerCommandeAdministrative } = require("../services/emailService");
const { tracer } = require("../services/journalService");

// Les fichiers restent en mémoire puis vont en base : jamais dans un dossier public
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 3 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const okExt = [".pdf", ".jpg", ".jpeg", ".png"].includes(ext);
    const okType = ["application/pdf", "image/jpeg", "image/png"].includes(file.mimetype);
    okExt && okType ? cb(null, true) : cb(new Error("FORMAT"));
  }
}).array("pieces", 3);

// 5 demandes par heure et par adresse IP, contre les robots
const limite = rateLimit({ windowMs: 60 * 60 * 1000, max: 5, skipFailedRequests: true, standardHeaders: true, legacyHeaders: false,
  message: { error: "Trop de demandes. Réessayez dans une heure ou appelez le 06 77 76 06 69." } });

// Vérifie que le fichier commence bien comme un PDF, un JPEG ou un PNG
function contenuValide(buf) {
  if (!buf || buf.length < 4) return false;
  if (buf.slice(0, 4).toString() === "%PDF") return true;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true;
  if (buf[0] === 0x89 && buf.slice(1, 4).toString() === "PNG") return true;
  return false;
}

const texte = (v, max) => String(v == null ? "" : v).trim().slice(0, max);

router.post("/", limite, (req, res) => {
  upload(req, res, async (err) => {
    if (err) {
      const msg = err.code === "LIMIT_FILE_SIZE" ? "Chaque fichier doit faire moins de 5 Mo."
        : err.code === "LIMIT_FILE_COUNT" || err.code === "LIMIT_UNEXPECTED_FILE" ? "3 fichiers maximum."
        : "Formats acceptés : PDF, JPG ou PNG.";
      return res.status(400).json({ error: msg });
    }

    // Champ caché : un humain le laisse vide, un robot le remplit
    if (req.body.site_web) return res.json({ success: true, reference: "OK" });

    const d = {
      type_demande: req.body.type_demande === "bon_commande" ? "Bon de commande" : "Demande de devis",
      organisme: texte(req.body.organisme, 200),
      siret: texte(req.body.siret, 20).replace(/\s/g, ""),
      code_service: texte(req.body.code_service, 100),
      num_engagement: texte(req.body.num_engagement, 100),
      contact_nom: texte(req.body.contact_nom, 150),
      telephone: texte(req.body.telephone, 30),
      email: texte(req.body.email, 200),
      adresse_livraison: texte(req.body.adresse_livraison, 500),
      details: texte(req.body.details, 4000)
    };

    if (!d.organisme || !d.contact_nom || !d.telephone || !d.email || !d.details || !d.adresse_livraison) {
      return res.status(400).json({ error: "Merci de remplir tous les champs marqués d'une étoile." });
    }
    if (!/^\d{14}$/.test(d.siret)) {
      return res.status(400).json({ error: "Le SIRET doit comporter 14 chiffres." });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) {
      return res.status(400).json({ error: "Adresse e-mail invalide." });
    }
    const fichiers = req.files || [];
    if (fichiers.some(f => !contenuValide(f.buffer))) {
      return res.status(400).json({ error: "Un fichier n'est pas un vrai PDF, JPG ou PNG." });
    }

    d.reference = "ADM-" + new Date().toISOString().slice(2, 10).replace(/-/g, "") + "-" + crypto.randomBytes(2).toString("hex").toUpperCase();

    try {
      const [r] = await db.query(
        `INSERT INTO demandes_admin (reference, type_demande, organisme, siret, code_service, num_engagement,
          contact_nom, telephone, email, adresse_livraison, details) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
        [d.reference, d.type_demande, d.organisme, d.siret, d.code_service, d.num_engagement,
         d.contact_nom, d.telephone, d.email, d.adresse_livraison, d.details]
      );
      const pieces = fichiers.map(f => ({
        nom: f.originalname.replace(/[^\w.\- ()À-ÿ]/g, "_").slice(0, 120),
        type: f.mimetype,
        buffer: f.buffer
      }));
      for (const p of pieces) {
        await db.query("INSERT INTO demandes_admin_pieces (demande_id, nom, type_mime, taille, contenu) VALUES (?,?,?,?,?)",
          [r.insertId, p.nom, p.type, p.buffer.length, p.buffer]);
      }

      tracer({ type: "commande_admin", message: d.type_demande + " — " + d.organisme, email: d.email, reference: d.reference });

      try {
        await envoyerCommandeAdministrative(d, pieces);
      } catch (e) {
        // La demande est enregistrée même si l'e-mail échoue : elle reste visible dans l'admin
        console.log("E-mail commande administrative :", e.message);
        tracer({ type: "erreur_email", message: "Commande admin " + d.reference + " : " + e.message, reference: d.reference });
      }

      res.json({ success: true, reference: d.reference });
    } catch (e) {
      console.log("Commande administrative :", e.message);
      res.status(500).json({ error: "Enregistrement impossible. Appelez-nous au 06 77 76 06 69." });
    }
  });
});

module.exports = router;
