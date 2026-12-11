#!/usr/bin/env bash
# Gardien 1 : aucune dépendance de production avec une faille haute ou critique connue
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
npm audit --omit=dev --audit-level=high || { echo "[deps] faille haute ou critique (ou audit impossible) : commit bloqué"; exit 1; }
echo "[deps] OK"
