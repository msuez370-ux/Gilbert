# Sécurité — stejouve.fr (Les Scellés Jouve)

Mis à jour le 11 décembre 2026 (IKREET).

## Modèle de menaces

**Actifs** : paiements (référence Stripe uniquement, aucune carte chez nous) — critique ; données clients (nom, e-mail, adresse, téléphone) — sensible ; pièces jointes des commandes administratives (bons de commande signés) — sensible ; logos clients — sensible ; accès admin — critique ; secrets (Stripe, Brevo, JWT, base) — critique ; réputation de Gilbert auprès des administrations.

**Flux** : navigateur → Railway (Express) → MySQL Railway ; sorties vers Stripe et Brevo. Frontières de confiance : tout ce qui arrive du navigateur (formulaires, panier, fichiers, identifiant de paiement) et le webhook Stripe.

**Acteurs** : robots et scanners, spammeurs, fraudeur qui veut une commande sans payer, attaquant qui vise la boîte mail ou l'admin de Gilbert, dépendance npm piégée.

## Registre des risques

| Risque | STRIDE | CIA | Score (P×I) | Décision | Mesure | Fichier | Statut |
|---|---|---|---|---|---|---|---|
| Commande marquée « payée » sans paiement réel | T, S | I | 3×3 | Réduire | Paiement relu chez Stripe : statut, devise, montant exact, pas de réutilisation ; alerte `[SECURITY ALERT]` | `src/controllers/orderController.js` | Corrigé 11/12 |
| Prix ou nom de produit envoyés par le navigateur | T | I | 2×3 | Réduire | Prix et nom repris de la base | `orderController.js`, `routes/payment.js` | Corrigé |
| Fausses commandes de cachets dans l'admin (route publique `POST /api/configurateur/order`) | T | I | 2×2 | Éviter | Route supprimée | `src/routes/configurateur.js` | Corrigé 11/12 |
| Injection HTML dans les e-mails reçus par Gilbert (liens piégés) | T | I | 2×2 | Réduire | Échappement de tout texte visiteur | `src/services/emailService.js` | Corrigé 11/12 |
| XSS dans le journal admin | T, E | C, I | 2×3 | Réduire | Échappement à l'affichage | `public/admin/journal.html`, `demandes.html` | Corrigé 11/12 |
| Fichier piégé déguisé en image ou PDF | T | I | 2×2 | Réduire | Type lu dans le contenu, 5 Mo max, pièces des demandes stockées en base (jamais publiques), `nosniff` | `routes/commandeAdministrative.js`, `routes/configurateur.js` | Corrigé |
| Remplissage de la base par envois de fichiers | D | A | 2×2 | Réduire | Limite par IP (30/h configurateur, 5/h demandes) | idem | Corrigé |
| Spam du formulaire de contact | D | A | 2×1 | Réduire | 5 messages/h/IP, longueurs max | `src/routes/contact.js` | Corrigé |
| Force brute sur l'admin | S | C | 2×3 | Réduire | 5 essais/15 min, bcrypt, cookie `HttpOnly` `Secure` `SameSite=Strict`, jeton plus renvoyé au navigateur, JWT HS256 imposé | `server.js`, `authController.js`, `middleware/auth.js` | En place |
| Injection SQL (objet à la place d'un texte) | T | C, I | 2×3 | Réduire | Requêtes préparées partout + types stricts à la connexion | `src/**` | En place |
| Faux webhook Stripe | S | I | 1×3 | Réduire | Signature vérifiée sur le corps brut | `server.js` | En place |
| Fuite d'informations techniques dans les erreurs | I | C | 2×1 | Réduire | Messages neutres, détail dans les logs | contrôleurs | Corrigé 11/12 |
| Dépendance vulnérable | T | C, I, A | 2×3 | Réduire | `npm audit` avant chaque commit, CI hebdomadaire, Dependabot | kit sécurité | En place (0 faille) |
| Secret poussé sur GitHub (dépôt **public**) | I | C | 2×3 | Réduire | Gitleaks avant chaque commit et sur tout l'historique en CI | kit sécurité | En place (historique propre) |
| Scripts inline autorisés par la CSP (`unsafe-inline`) | T | I | 1×2 | Accepter | Le site utilise des gestionnaires inline ; à retirer lors d'une refonte | `server.js` | Accepté |
| Accès public à la base MySQL (proxy TCP Railway) | I | C | 1×3 | Accepter temporairement | Mot de passe fort géré par Railway ; à fermer quand les modifications SQL manuelles sont finies | Railway | Ouvert, à fermer |

## OWASP Top 10:2025 → mesures

- **A01 Contrôle d'accès** : routes admin derrière `requireAdmin` ; pièces jointes des demandes uniquement pour l'admin ; cookie `SameSite=Strict` (CSRF).
- **A02 Configuration** : Helmet (CSP, HSTS, nosniff, frame-ancestors none), `x-powered-by` retiré par Helmet, 404 réel pour les adresses inconnues.
- **A03 Chaîne d'approvisionnement** : lockfile commité, `npm ci --ignore-scripts` en CI, actions épinglées par SHA, Dependabot.
- **A04 Cryptographie** : bcrypt pour le mot de passe admin, HTTPS partout, secrets uniquement en variables Railway.
- **A05 Injection** : requêtes préparées, échappement HTML (pages admin et e-mails).
- **A06 Conception** : montants recalculés côté serveur, limites de taille et de débit.
- **A07 Authentification** : limite de tentatives, messages identiques, jeton en cookie `HttpOnly`.
- **A08 Intégrité** : paiement vérifié chez Stripe, webhook signé.
- **A09 Journalisation** : table `journal` (connexions, commandes, demandes, `[SECURITY ALERT]`).
- **A10 Exceptions** : erreurs neutres, refus par défaut.

## RGPD

Données minimales (commande, livraison, facturation). Paiement chez Stripe. Mentions légales et CGV en ligne. Durée de conservation : factures 10 ans (obligation comptable), demandes administratives sans suite : 3 ans.

## Avant chaque mise en production

1. `bash scripts/security/install.sh` fait une fois sur le poste.
2. Le commit passe les 3 gardiens.
3. Le workflow GitHub « Sécurité » est au vert.
4. Tester une commande de bout en bout si le paiement a été touché.
