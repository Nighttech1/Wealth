#!/usr/bin/env bash
set -euo pipefail
python scripts/apply_migrations.py
WEALTH_QA_DATABASE=fixture PYTHONPATH=backend python -m pytest -q backend/tests/test_tinvest.py backend/tests/test_owner_budget_categories.py backend/tests/test_balance_snapshot.py
PYTHONPATH=backend python scripts/wave1-fixture.py
python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8081 >/tmp/wealth-qa-api.log 2>&1 &
api=$!
trap 'kill "$api" || true' EXIT
curl -fsS --retry 15 --retry-delay 1 --retry-all-errors http://127.0.0.1:8081/health >/dev/null
tmp=$(mktemp -d)
chmod 755 "$tmp"
cp -r web/dist "$tmp/site"
openssl req -x509 -newkey rsa:2048 -nodes -subj /CN=wealth.nighttech.ru -keyout "$tmp/key" -out "$tmp/cert" -days 1 2>/dev/null
cp deploy/nginx-wealth.nighttech.ru.conf "$tmp/vhost"
python scripts/guard-wealth-nginx.py "$tmp/vhost"
python - "$tmp" <<'PY'
from pathlib import Path
import sys
d = Path(sys.argv[1])
v = (d/"vhost").read_text().split("\nserver {")[1]
v = "server {" + v
v = v.replace('/var/www/wealth.nighttech.ru', str(d/'site')).replace('127.0.0.1:81', '127.0.0.1:8081')
v = v.replace('/etc/letsencrypt/live/wealth.nighttech.ru/fullchain.pem',str(d/'cert'))
v = v.replace('/etc/letsencrypt/live/wealth.nighttech.ru/privkey.pem',str(d/'key'))
v = "\n".join(l for l in v.splitlines() if 'options-ssl-nginx' not in l and 'ssl_dhparam' not in l)
v = v.replace('listen [::]:443 ssl;', '').replace('listen 443 ssl;', 'listen 127.0.0.1:9443 ssl;')
(d/'qa.conf').write_text('events {} http { include /etc/nginx/mime.types; '+v+'\n}')
PY
sudo nginx -c "$tmp/qa.conf" -p "$tmp"
python scripts/wealth_startup_check.py
python scripts/wealth_browser_check.py preview
