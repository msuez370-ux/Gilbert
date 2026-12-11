#!/usr/bin/env bash
# À lancer une fois par ordinateur : active le contrôle avant chaque commit
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
git config core.hooksPath .githooks
chmod +x .githooks/pre-commit scripts/security/*.sh
echo "Kit sécurité actif sur ce poste."
