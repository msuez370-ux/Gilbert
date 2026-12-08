require('dotenv').config();
const express = require('express');
const cookieParser = require('cookie-parser');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const path = require('path');

const app = express();

// Sécurité
// Railway place l app derriere un proxy : indispensable pour les cookies secure
app.set("trust proxy", 1);

// Ancien domaine : redirection permanente (301) en conservant le chemin
app.use((req, res, next) => {
  const hote = (req.headers.host || "").toLowerCase();
  if (hote === "societejouve.fr" || hote === "www.societejouve.fr") {
    return res.redirect(301, "https://www.stejouve.fr" + req.originalUrl);
  }
  next();
});
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'", "https://js.stripe.com"],
      scriptSrcAttr: ["'unsafe-inline'"],
      frameSrc: ["https://js.stripe.com", "https://hooks.stripe.com"],
      connectSrc: ["'self'", "https://api.stripe.com"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", "data:", "https:"],
      fontSrc: ["'self'", "data:"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"]
    }
  },
  crossOriginEmbedderPolicy: false
}));
// Origines autorisees : configurables sans toucher au code
const originsAutorisees = (process.env.CORS_ORIGINS || "https://gilbert-production-a768.up.railway.app")
  .split(",").map(o => o.trim()).filter(Boolean);
app.use(cors({
  origin: process.env.NODE_ENV === "production" ? originsAutorisees : true,
  credentials: true
}));
// Protection contre la force brute sur la connexion admin (actif en dev ET en prod)
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Trop de tentatives. Reessayez dans 15 minutes." }
});
app.use("/api/admin/login", loginLimiter);

if (process.env.NODE_ENV === "production") {
  app.use(rateLimit({ windowMs: 15 * 60 * 1000, max: 500 }));
}

// Parsing
// Le webhook Stripe a besoin du corps brut : on l exclut du parsing JSON
app.use((req, res, next) => {
  if (req.originalUrl === "/webhook/stripe") return next();
  express.json()(req, res, next);
});
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Fichiers statiques
// Sitemap genere dynamiquement depuis la base
// Flux produits pour Google Merchant Center
app.get("/google-feed.xml", async (req, res) => {
  try {
    const db = require("./src/config/db");
    const base = "https://www.stejouve.fr";
    const [produits] = await db.query("SELECT slug, nom, description, prix, stock, image FROM products WHERE is_active = 1 AND prix > 0");
    const esc = s => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const texte = s => String(s == null ? "" : s).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 4900);
    // Exclus de Shopping : briquets et gaz (classes "tabac" par Google),
    // le pack qui en contient, et les sceaux Marianne (symbole officiel)
    const exclus = /briquet|chalumeau|gaz|marianne|pack-scelles-flash-complet/i;
    let xml = '<?xml version="1.0" encoding="UTF-8"?>';
    xml += '<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel>';
    xml += "<title>Les Scellés Jouve</title><link>" + base + "</link><description>Catalogue</description>";
    produits.forEach(p => {
      if (exclus.test(p.slug) || !p.image) return;
      const img = p.image.startsWith("http") ? p.image : base + p.image;
      xml += "<item>" +
        "<g:id>" + esc(p.slug) + "</g:id>" +
        "<g:title>" + esc(p.nom) + "</g:title>" +
        "<g:description>" + esc(texte(p.description) || p.nom) + "</g:description>" +
        "<g:link>" + esc(base + "/produit.html?slug=" + p.slug) + "</g:link>" +
        "<g:image_link>" + esc(img) + "</g:image_link>" +
        "<g:price>" + Number(p.prix).toFixed(2) + " EUR</g:price>" +
        "<g:availability>" + (p.stock > 0 ? "in_stock" : "out_of_stock") + "</g:availability>" +
        "<g:condition>new</g:condition>" +
        "<g:brand>Les Scellés Jouve</g:brand>" +
        "<g:identifier_exists>no</g:identifier_exists>" +
        "<g:shipping><g:country>FR</g:country><g:price>15.00 EUR</g:price></g:shipping>" +
        "</item>";
    });
    xml += "</channel></rss>";
    res.set("Content-Type", "application/xml; charset=utf-8").send(xml);
  } catch (e) {
    res.status(500).send("Erreur flux");
  }
});

app.get("/sitemap.xml", async (req, res) => {
  try {
    const db = require("./src/config/db");
    const base = process.env.SITE_URL || (req.protocol + "://" + req.get("host"));
    const [produits] = await db.query("SELECT slug FROM products WHERE is_active = 1");
    const statiques = ["", "configurateur.html", "guide-cachet-scelles.html", "livraison-retours.html", "contact.html", "cgv.html", "mentions-legales.html"];
    let xml = '<?xml version="1.0" encoding="UTF-8"?>';
    xml += '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">';
    statiques.forEach(p => {
      xml += "<url><loc>" + base + "/" + p + "</loc><changefreq>monthly</changefreq><priority>" + (p === "" ? "1.0" : "0.7") + "</priority></url>";
    });
    produits.forEach(p => {
      xml += "<url><loc>" + base + "/produit.html?slug=" + p.slug + "</loc><changefreq>weekly</changefreq><priority>0.8</priority></url>";
    });
    xml += "</urlset>";
    res.set("Content-Type", "application/xml").send(xml);
  } catch (e) {
    res.status(500).send("Erreur sitemap");
  }
});

// Sert les fichiers stockes en base (persistants aux redeploiements)
app.get("/uploads/:nom", async (req, res, next) => {
  try {
    const db = require("./src/config/db");
    const [rows] = await db.query("SELECT contenu, type_mime FROM fichiers WHERE nom = ?", [req.params.nom]);
    if (!rows.length) return next();
    res.set("Content-Type", rows[0].type_mime);
    res.set("Cache-Control", "public, max-age=31536000");
    return res.send(rows[0].contenu);
  } catch (e) {
    return next();
  }
});

// Photos produits : lisibles depuis d'autres sites (Google Business, Merchant), elles sont déjà publiques
app.use("/img/produits", (req, res, next) => { res.set("Access-Control-Allow-Origin", "*"); next(); });
app.use(express.static(path.join(__dirname, "public")));
app.use('/uploads', express.static(path.join(__dirname, 'public/uploads')));

// API Routes
app.use('/api/admin', require('./src/routes/admin'));
app.use('/api/products', require('./src/routes/products'));
app.use('/api/orders', require('./src/routes/orders'));
app.use('/api/payment', require('./src/routes/payment'));
app.use('/api/contact', require('./src/routes/contact'));
app.use('/api/configurateur', require('./src/routes/configurateur'));

// Webhook Stripe (raw body)
app.post('/webhook/stripe', express.raw({ type: 'application/json' }), (req, res) => {
  const { constructWebhookEvent } = require('./src/services/stripeService');
  const sig = req.headers['stripe-signature'];
  try {
    const event = constructWebhookEvent(req.body, sig);
    if (event.type === 'payment_intent.succeeded') {
      const pi = event.data.object;
      const { tracer } = require("./src/services/journalService");
      tracer({
        type: "paiement_confirme",
        message: (pi.amount / 100).toFixed(2) + " EUR confirme par Stripe",
        email: pi.receipt_email || null,
        reference: pi.id
      });
    }
    res.json({ received: true });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// SPA fallback — toutes les routes vers index.html
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Démarrage
const PORT = process.env.PORT || 3000;
// Cree les tables techniques si elles n existent pas encore
async function initialiserTables() {
  try {
    const db = require("./src/config/db");
    await db.query(`CREATE TABLE IF NOT EXISTS journal (
      id INT AUTO_INCREMENT PRIMARY KEY,
      type VARCHAR(50) NOT NULL,
      message VARCHAR(500),
      email VARCHAR(255),
      ip VARCHAR(45),
      reference VARCHAR(50),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_type (type),
      INDEX idx_date (created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    await db.query(`CREATE TABLE IF NOT EXISTS fichiers (
      id INT AUTO_INCREMENT PRIMARY KEY,
      nom VARCHAR(255) NOT NULL UNIQUE,
      type_mime VARCHAR(100) NOT NULL,
      taille INT NOT NULL,
      contenu LONGBLOB NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_nom (nom)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    await db.query(`CREATE TABLE IF NOT EXISTS documents (
      id INT AUTO_INCREMENT PRIMARY KEY,
      order_id INT NOT NULL,
      type VARCHAR(20) NOT NULL,
      numero VARCHAR(30) NOT NULL UNIQUE,
      annee INT NOT NULL,
      rang INT NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_doc (order_id, type),
      INDEX idx_serie (type, annee, rang)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    console.log("Tables techniques verifiees");
  } catch (e) {
    console.log("Init tables :", e.message);
  }
}
initialiserTables();

app.listen(PORT, () => {
  console.log(`Serveur Les Scellés Jouve démarré sur http://localhost:${PORT}`);
});
