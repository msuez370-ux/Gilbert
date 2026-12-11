# Kit sécurité — les 3 gardiens

Avant chaque commit, trois contrôles se lancent automatiquement. Si l'un échoue, le commit est bloqué.

1. **Secrets** (`scripts/security/3-secrets.sh`) : Gitleaks cherche des clés, mots de passe ou jetons. Tout fichier `.env` réel est refusé.
2. **Code** (`scripts/security/2-sast.sh`) : ESLint avec le module sécurité (eval, injections, chemins de fichiers).
3. **Dépendances** (`scripts/security/1-audit-deps.sh`) : `npm audit`, refus si une faille haute ou critique existe.

Les mêmes contrôles tournent sur GitHub à chaque envoi et chaque lundi (`.github/workflows/security.yml`). Dependabot propose les mises à jour chaque semaine.

## Installation sur un nouvel ordinateur

```bash
npm install                        # installe ESLint et ses règles
bash scripts/security/install.sh   # active le contrôle avant commit
```

Il faut aussi Gitleaks : https://github.com/gitleaks/gitleaks/releases (version 8.21.2).

## Vérifier tout l'historique

```bash
bash scripts/security/3-secrets.sh --full
```

## Si un secret est parti sur GitHub

Le dépôt est public : le régénérer immédiatement chez le fournisseur (Stripe, Brevo, Railway…). Le retirer du code ne suffit pas.
