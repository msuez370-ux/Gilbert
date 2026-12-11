#!/usr/bin/env bash
# Gardien 2 : analyse du code serveur (eval, injections, chemins de fichiers…)
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
[ -x node_modules/.bin/eslint ] || { echo "[sast] ESLint absent : lancer npm install. Commit bloqué"; exit 1; }
node_modules/.bin/eslint --max-warnings 20 server.js src
echo "[sast] OK"
