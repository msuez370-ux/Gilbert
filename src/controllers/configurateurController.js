const db = require('../config/db');

exports.submitOrder = async (req, res) => {
  const { diametre, quantite, texte_haut, texte_bas, notes_client, order_id } = req.body;
  const logo_path = req.file ? '/uploads/' + req.file.filename : null;
  try {
    const [result] = await db.query(
      'INSERT INTO custom_orders (order_id, diametre, quantite, texte_haut, texte_bas, logo_path, notes_client) VALUES (?,?,?,?,?,?,?)',
      [order_id || null, diametre, quantite, texte_haut, texte_bas, logo_path, notes_client]
    );
    res.json({ success: true, id: result.insertId });
  } catch (e) { console.log('Configurateur :', e.message); res.status(500).json({ error: 'Erreur serveur' }); }
};

exports.getAll = async (req, res) => {
  try {
    const [rows] = await db.query('SELECT co.*, o.reference, o.client_nom, o.client_email FROM custom_orders co LEFT JOIN orders o ON co.order_id = o.id ORDER BY co.id DESC');
    res.json(rows);
  } catch (e) { console.log('Configurateur :', e.message); res.status(500).json({ error: 'Erreur serveur' }); }
};

exports.updateBat = async (req, res) => {
  try {
    const statut = req.body.statut_bat;
    await db.query("UPDATE custom_orders SET statut_bat = ? WHERE id = ?", [statut, req.params.id]);

    // Previent le client quand son BAT est envoye
    if (statut === "envoye") {
      try {
        const [rows] = await db.query(
          "SELECT o.reference, o.client_nom, o.client_email FROM custom_orders c JOIN orders o ON o.id = c.order_id WHERE c.id = ?",
          [req.params.id]
        );
        if (rows.length && rows[0].client_email) {
          const { sendBatNotification } = require("../services/emailService");
          await sendBatNotification({
            email: rows[0].client_email,
            nom: rows[0].client_nom,
            reference: rows[0].reference
          });
        }
      } catch (mailErr) {
        console.log("Email BAT non envoye :", mailErr.message);
      }
    }

    res.json({ success: true });
  } catch (e) { console.log('Configurateur :', e.message); res.status(500).json({ error: 'Erreur serveur' }); }
};
