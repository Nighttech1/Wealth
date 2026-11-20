#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

export FINANCE_API_PORT=18080
export FINANCE_DB_PORT=5433
docker compose up -d --build --wait
cd web
npm run dev -- --config vite.codespaces.config.ts
