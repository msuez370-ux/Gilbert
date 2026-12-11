const db = require('../config/db');
const { sendOrderConfirmation, sendNouvelleCommandeCachet } = require('../services/emailService');
const { tracer, adresseIp } = require('../services/journalService');

function generateRef() {
  return 'JV-' + Date.now().toString(36).toUpperCase();
}

exports.create = async (req, res) => {
  const { client, items, payment_method, payment_id, frais_port } = req.body;

  // Contrôles de forme : on refuse tout ce qui n'a pas la structure attendue
  const chaine = (v, max) => typeof v === "string" && v.trim().length > 0 && v.length <= max;
  if (!client || !chaine(client.nom, 150) || !chaine(client.email, 200) || !chaine(client.adresse, 500)
      || (client.tel != null && typeof client.tel !== "string")
      || !Array.isArray(items) || items.length === 0 || items.length > 50
      || typeof payment_id !== "string" || !/^pi_[A-Za-z0-9]{10,}$/.test(payment_id)) {
    return res.status(400).json({ error: "Commande invalide" });
  }

  // Le paiement doit exister chez Stripe et avoir abouti : on ne croit jamais le navigateur
  let paiement;
  try {
    paiement = await require("../services/stripeService").recupererPaiement(payment_id);
  } catch (e) {
    await tracer({ type: "alerte_securite", message: "[SECURITY ALERT] Paiement introuvable chez Stripe", email: String(client.email).slice(0, 200), ip: adresseIp(req), reference: payment_id });
    return res.status(400).json({ error: "Paiement introuvable" });
  }
  if (paiement.status !== "succeeded" || paiement.currency !== "eur") {
    await tracer({ type: "alerte_securite", message: "[SECURITY ALERT] Paiement non abouti : " + paiement.status, email: String(client.email).slice(0, 200), ip: adresseIp(req), reference: payment_id });
    return res.status(400).json({ error: "Paiement non abouti" });
  }
  // Un même paiement ne peut servir qu'à une seule commande
  const [deja] = await db.query("SELECT id FROM orders WHERE payment_id = ? LIMIT 1", [payment_id]);
  if (deja.length) {
    await tracer({ type: "alerte_securite", message: "[SECURITY ALERT] Paiement déjà utilisé", email: String(client.email).slice(0, 200), ip: adresseIp(req), reference: payment_id });
    return res.status(409).json({ error: "Commande déjà enregistrée" });
  }

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    const produits = items.filter(i => !i.custom);
    const cachets = items.filter(i => i.custom);

    // Prix verifies en base : on ignore ce que le client annonce
    let sousTotal = 0;
    for (const item of items) {
      const q = parseInt(item.quantite, 10);
      if (!Number.isInteger(q) || q < 1 || q > 999) throw new Error("Quantite invalide");
      item.quantite = q;
      if (item.custom) {
        if (typeof item.custom !== "object") throw new Error("Cachet invalide");
        const d25 = String(item.custom.diametre) === "25";
        item.custom.diametre = d25 ? "25" : "30";
        const prixCachet = d25 ? 80 : 90;
        item.prix_unitaire = prixCachet;
        item.nom_produit = "Cachet laiton personnalisé Ø " + item.custom.diametre + " mm";
        sousTotal += prixCachet * q;
      } else {
        // Prix ET nom repris de la base : le navigateur ne décide de rien
        const [p] = await conn.query("SELECT prix, nom FROM products WHERE id = ? AND is_active = 1", [parseInt(item.product_id, 10)]);
        if (!p.length) throw new Error("Produit indisponible");
        item.prix_unitaire = Number(p[0].prix);
        item.nom_produit = p[0].nom;
        sousTotal += item.prix_unitaire * q;
      }
    }
    const total = sousTotal + 15;
    // Le montant payé chez Stripe doit correspondre exactement au panier recalculé
    if (paiement.amount !== Math.round(total * 100)) {
      await tracer({ type: "alerte_securite", message: "[SECURITY ALERT] Montant payé " + (paiement.amount / 100) + " ≠ panier " + total, email: String(client.email).slice(0, 200), ip: adresseIp(req), reference: payment_id });
      throw new Error("Montant incohérent");
    }
    const ref = generateRef();

    const [order] = await conn.query(
      'INSERT INTO orders (reference, client_nom, client_email, client_tel, client_adresse, total, payment_method, payment_id, statut) VALUES (?,?,?,?,?,?,?,?,?)',
      [ref, client.nom, client.email, client.tel, client.adresse, total, payment_method, payment_id, 'payee']
    );
    const orderId = order.insertId;

    for (const item of produits) {
      await conn.query(
        'INSERT INTO order_items (order_id, product_id, variant_id, nom_produit, quantite, prix_unitaire) VALUES (?,?,?,?,?,?)',
        [orderId, item.product_id, item.variant_id || null, item.nom_produit, item.quantite, item.prix_unitaire]
      );
      await conn.query('UPDATE products SET stock = stock - ? WHERE id = ?', [item.quantite, item.product_id]);
    }

    for (const c of cachets) {
      await conn.query(
        'INSERT INTO custom_orders (order_id, diametre, quantite, texte_haut, texte_bas, logo_path, notes_client) VALUES (?,?,?,?,?,?,?)',
        [orderId, c.custom.diametre, c.quantite, c.custom.texte_haut, c.custom.texte_bas, c.custom.logo_path || null, c.custom.notes || null]
      );
    }

    await conn.commit();
    await tracer({ type: 'commande', message: total.toFixed(2) + ' EUR - ' + items.length + ' article(s)', email: client.email, ip: adresseIp(req), reference: ref });
    conn.release();

    try {
      // Genere la facture et la joint a la confirmation
      let facturePdf = null, factureNumero = null;
      try {
        const { genererFacture } = require("../services/documentService");
        const doc = await genererFacture(orderId);
        facturePdf = doc.buffer;
        factureNumero = doc.numero;
      } catch (docErr) {
        console.log("Facture non generee :", docErr.message);
      }

      try {
        await require("../services/emailService").sendNouvelleCommande({
          reference: ref, client_nom: client.nom, client_email: client.email, items, total
        });
      } catch (alerteErr) {
        console.log("Alerte commande non envoyee :", alerteErr.message);
      }

      await sendOrderConfirmation({ reference: ref, email: client.email, nom: client.nom, items, total, facturePdf, factureNumero });
      if (cachets.length) {
        await sendNouvelleCommandeCachet({
          reference: ref,
          client_nom: client.nom,
          client_email: client.email,
          cachets: cachets.map(c => ({
            diametre: c.custom.diametre,
            quantite: c.quantite,
            texte_haut: c.custom.texte_haut,
            texte_bas: c.custom.texte_bas,
            logo_path: c.custom.logo_path,
            notes_client: c.custom.notes
          }))
        });
      }
    } catch (mailErr) {
      console.log('Email non envoye (SMTP non configure) :', mailErr.message);
    }

    res.json({ success: true, reference: ref, order_id: orderId });
  } catch (e) {
    await conn.rollback();
    conn.release();
    console.log('Commande refusée :', e.message);
    res.status(500).json({ error: 'Commande non enregistrée. Contactez-nous avec la référence de votre paiement.' });
  }
};

exports.getAll = async (req, res) => {
  try {
    const [rows] = await db.query('SELECT * FROM orders ORDER BY created_at DESC');
    res.json(rows);
  } catch (e) { console.log('Erreur :', e.message); res.status(500).json({ error: 'Erreur serveur' }); }
};

exports.getOne = async (req, res) => {
  try {
    const [order] = await db.query('SELECT * FROM orders WHERE id = ?', [req.params.id]);
    if (!order.length) return res.status(404).json({ error: 'Commande introuvable' });
    const [items] = await db.query('SELECT * FROM order_items WHERE order_id = ?', [req.params.id]);
    res.json({ ...order[0], items });
  } catch (e) { console.log('Erreur :', e.message); res.status(500).json({ error: 'Erreur serveur' }); }
};

exports.updateStatus = async (req, res) => {
  try {
    await db.query('UPDATE orders SET statut = ? WHERE id = ?', [req.body.statut, req.params.id]);
    res.json({ success: true });
  } catch (e) { console.log('Erreur :', e.message); res.status(500).json({ error: 'Erreur serveur' }); }
};
