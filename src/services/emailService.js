const nodemailer = require("nodemailer");

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT) || 587,
  secure: Number(process.env.SMTP_PORT) === 465,
  auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  connectionTimeout: 15000
});

// Neutralise le HTML dans tout texte saisi par un visiteur avant de le mettre dans un e-mail
const h = v => String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const EXPEDITEUR = process.env.MAIL_FROM || "Les Scelles Jouve <contact@stejouve.fr>";

// Envoie via Resend si une cle API est presente, sinon via SMTP.
// Railway bloque les ports SMTP : en production, Resend est indispensable.
async function envoyer({ to, subject, html, replyTo, pieceJointe, piecesJointes }) {
  // Une seule piece jointe (ancien usage) ou plusieurs (commande administrative)
  const pj = piecesJointes && piecesJointes.length ? piecesJointes : (pieceJointe ? [pieceJointe] : []);
  const destinataires = (Array.isArray(to) ? to : [to]).map(e => ({ email: e }));

  // Brevo en priorite : Railway bloque les ports SMTP sortants
  if (process.env.BREVO_API_KEY) {
    const r = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": process.env.BREVO_API_KEY,
        "Content-Type": "application/json",
        "accept": "application/json"
      },
      body: JSON.stringify({
        sender: { name: "Les Scelles Jouve", email: process.env.MAIL_FROM || "contact@stejouve.fr" },
        to: destinataires,
        subject,
        htmlContent: html,
        replyTo: replyTo ? { email: replyTo } : undefined,
        attachment: pj.length ? pj.map(f => ({ name: f.nom, content: f.buffer.toString("base64") })) : undefined
      })
    });
    if (!r.ok) {
      const detail = await r.text();
      throw new Error("Brevo " + r.status + " : " + detail.slice(0, 200));
    }
    return;
  }

  // Repli SMTP pour le developpement local
  await transporter.sendMail({ from: EXPEDITEUR, to, subject, html, replyTo, attachments: pj.length ? pj.map(f => ({ filename: f.nom, content: f.buffer })) : undefined });
}

exports.sendOrderConfirmation = async ({ reference, email, nom, items, total, facturePdf, factureNumero }) => {
  const lignes = items.map(i =>
    `<tr><td>${h(i.nom_produit)}</td><td>${i.quantite}</td><td>${(i.prix_unitaire * i.quantite).toFixed(2)} €</td></tr>`
  ).join('');
  await envoyer({
    pieceJointe: facturePdf ? { nom: (factureNumero || "facture") + ".pdf", buffer: facturePdf } : undefined,
    to: email,
    subject: 'Confirmation commande ' + reference,
    html: '<h2>Merci ' + h(nom) + ' !</h2><p>Votre commande <strong>' + reference + '</strong> a bien été reçue.</p><table border="1" cellpadding="6"><tr><th>Produit</th><th>Qté</th><th>Total</th></tr>' + lignes + '</table><p><strong>Total : ' + total.toFixed(2) + ' €</strong></p>'
  });
};

exports.sendBatNotification = async ({ email, nom, reference }) => {
  await envoyer({
    to: email,
    subject: 'Bon à Tirer disponible — Commande ' + reference,
    html: '<h2>Votre BAT est prêt, ' + h(nom) + '</h2><p>Votre Bon à Tirer pour la commande <strong>' + reference + '</strong> est disponible. Merci de le valider pour lancer la fabrication.</p>'
  });
};

// Alerte Gilbert qu'une commande de cachet personnalise est arrivee
exports.sendNouvelleCommandeCachet = async ({ reference, client_nom, client_email, cachets }) => {
  const destinataire = process.env.CONTACT_EMAIL || 'contact@stejouve.fr';

  const lignes = cachets.map(c =>
    '<li style="margin-bottom:10px">' +
    '<strong>Cachet &Oslash; ' + h(c.diametre) + ' mm</strong> &mdash; quantit&eacute; : ' + h(c.quantite) + '<br>' +
    'Ligne du haut : ' + (h(c.texte_haut) || '&mdash;') + '<br>' +
    'Ligne du bas : ' + (h(c.texte_bas) || '&mdash;') + '<br>' +
    'Logo : ' + (c.logo_path ? 'fourni par le client' : 'aucun') +
    (c.notes_client ? '<br>Notes : ' + h(c.notes_client) : '') +
    '</li>'
  ).join('');

  await envoyer({
    to: destinataire,
    subject: 'Nouvelle commande de cachet a graver — ' + reference,
    html:
      '<h2>Nouvelle commande de cachet personnalis&eacute;</h2>' +
      '<p><strong>R&eacute;f&eacute;rence :</strong> ' + reference + '</p>' +
      '<p><strong>Client :</strong> ' + h(client_nom) + ' (' + h(client_email) + ')</p>' +
      '<h3>Cachet(s) &agrave; graver</h3>' +
      '<ul>' + lignes + '</ul>' +
      '<p>Connectez-vous &agrave; votre espace de gestion pour consulter le logo et pr&eacute;parer le BAT.</p>' +
      '<p style="color:#888;font-size:13px">D&eacute;lai annonc&eacute; au client : 6 jours ouvr&eacute;s.</p>'
  });
};

// Alerte Gilbert pour toute nouvelle commande
exports.sendNouvelleCommande = async ({ reference, client_nom, client_email, items, total }) => {
  const destinataire = process.env.CONTACT_EMAIL || "contact@stejouve.fr";
  const lignes = (items || []).map(i =>
    "<li>" + h(i.nom_produit || i.nom || i.name || "Article") + " &times; " + h(i.quantite || i.qty || 1) + "</li>"
  ).join("");
  await envoyer({
    to: destinataire,
    subject: "Nouvelle commande sur le site — " + reference,
    html:
      "<h2>Nouvelle commande</h2>" +
      "<p><strong>R&eacute;f&eacute;rence :</strong> " + reference + "</p>" +
      "<p><strong>Client :</strong> " + h(client_nom) + " (" + h(client_email) + ")</p>" +
      "<p><strong>Montant :</strong> " + Number(total).toFixed(2) + " &euro;</p>" +
      "<ul>" + lignes + "</ul>" +
      "<p>D&eacute;tail, facture et bon de livraison dans votre espace de gestion.</p>"
  });
};

// Formulaire de contact du site
exports.envoyerContact = async ({ nom, email, telephone, organisme, sujet, message }) => {
  const destinataire = process.env.CONTACT_EMAIL || 'contact@stejouve.fr';
  await envoyer({
    to: destinataire,
    replyTo: email,
    subject: 'Nouveau message du site — ' + String(sujet || 'Contact').replace(/[\r\n]/g, ' ').slice(0, 100),
    html:
      '<h2>Nouveau message depuis le site</h2>' +
      '<p><strong>Nom :</strong> ' + h(nom) + '</p>' +
      '<p><strong>Email :</strong> ' + h(email) + '</p>' +
      '<p><strong>Telephone :</strong> ' + (h(telephone) || 'non renseigne') + '</p>' +
      '<p><strong>Organisme :</strong> ' + (h(organisme) || 'non renseigne') + '</p>' +
      '<p><strong>Sujet :</strong> ' + (h(sujet) || 'non renseigne') + '</p>' +
      '<hr><p><strong>Message :</strong></p><p>' + h(message).replace(/\n/g, '<br>') + '</p>'
  });
};

// Commande administrative : alerte a Gilbert (avec les pieces jointes) et accuse de reception au client
exports.envoyerCommandeAdministrative = async (d, pieces) => {
  const esc = v => String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const ligne = (label, v) => "<tr><td style=\"padding:4px 12px 4px 0;color:#666\">" + label + "</td><td style=\"padding:4px 0\"><strong>" + (esc(v) || "—") + "</strong></td></tr>";
  const tableau =
    "<table style=\"border-collapse:collapse;font-size:14px\">" +
    ligne("Référence", d.reference) +
    ligne("Type", d.type_demande) +
    ligne("Organisme", d.organisme) +
    ligne("SIRET", d.siret) +
    ligne("Code service Chorus Pro", d.code_service) +
    ligne("N° d'engagement", d.num_engagement) +
    ligne("Contact", d.contact_nom) +
    ligne("Téléphone", d.telephone) +
    ligne("E-mail", d.email) +
    ligne("Adresse de livraison", d.adresse_livraison) +
    "</table>" +
    "<p><strong>Articles et gravure :</strong></p><p style=\"white-space:pre-line\">" + esc(d.details) + "</p>";

  await envoyer({
    to: process.env.CONTACT_EMAIL || "contact@stejouve.fr",
    replyTo: d.email,
    subject: "Commande administrative " + d.reference + " — " + d.organisme,
    html: "<h2>Nouvelle demande administrative</h2>" + tableau +
      "<p>" + (pieces.length ? pieces.length + " pièce(s) jointe(s) à ce message." : "Aucune pièce jointe.") + "</p>",
    piecesJointes: pieces
  });

  await envoyer({
    to: d.email,
    subject: "Votre demande " + d.reference + " — Les Scellés Jouve",
    html: "<p>Bonjour,</p>" +
      "<p>Nous avons bien reçu votre demande (" + esc(d.type_demande.toLowerCase()) + "). Elle porte la référence <strong>" + esc(d.reference) + "</strong>.</p>" +
      "<p>Nous revenons vers vous sous 24 heures ouvrées avec le devis et, pour les cachets gravés, le bon à tirer à valider. Aucun paiement n'est demandé à cette étape : la facture sera déposée sur Chorus Pro après livraison.</p>" +
      "<p><strong>Récapitulatif :</strong></p>" + tableau +
      "<p>Pour toute question, répondez simplement à cet e-mail ou appelez le 06 77 76 06 69.</p>" +
      "<p>Les Scellés Jouve<br>47 rue Vivienne, 75002 Paris</p>",
    replyTo: process.env.CONTACT_EMAIL || undefined
  });
};
