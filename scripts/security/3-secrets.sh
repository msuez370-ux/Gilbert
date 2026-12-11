#!/usr/bin/env bash
# Gardien 3 : aucun secret ne doit partir sur GitHub (le dépôt est public).
#   sans option : fichiers prêts à être commités ; --full : tout l'historique
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
command -v gitleaks >/dev/null || { echo "[secrets] gitleaks absent : commit bloqué (voir README-SECURITE.md)"; exit 1; }
# Refuse tout fichier .env réel (seul .env.example est autorisé)
if git diff --cached --name-only | grep -E '(^|/)\.env($|\.)' | grep -v '\.env\.example$'; then
  echo "[secrets] fichier .env dans le commit : bloqué"; exit 1
fi
if [ "${1:-}" = "--full" ]; then
  gitleaks git --no-banner --redact --config .gitleaks.toml .
else
  gitleaks git --no-banner --redact --staged --config .gitleaks.toml .
fi
echo "[secrets] OK"
