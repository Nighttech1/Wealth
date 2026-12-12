#!/usr/bin/env bash
set -euo pipefail
stage=$1
sha=$2
app=/opt/wealth
domain=wealth.nighttech.ru
web=/var/www/wealth.nighttech.ru
install -d -m 700 "$app"
cd "$app"
running=$(docker ps -q --filter label=com.docker.compose.project=wealth --filter label=com.docker.compose.service=api)
if [[ -z "$running" ]] && ss -H -ltn 'sport = :81' | grep -q .; then
  echo "Port 81 already has a listener. No service was replaced." >&2
  exit 1
fi
python3 "$stage/prepare-director-env.py" "$stage"
sed -i '/^WEALTH_API_IMAGE=/d' "$stage/director.env"
echo "WEALTH_API_IMAGE=wealth-api:$sha" >> "$stage/director.env"
# Detect the existing loopback-only Telegram egress before binding the bot.
for proxy in http://127.0.0.1:10809 socks5h://127.0.0.1:10808; do
  if curl -x "$proxy" --max-time 8 -fsS -o /dev/null https://api.telegram.org/; then
    sed -i '/^WEALTH_TELEGRAM_PROXY=/d' "$stage/director.env"
    echo "WEALTH_TELEGRAM_PROXY=$proxy" >> "$stage/director.env"
    break
  fi
done
if [[ -f "$stage/wealth-image-source" ]]; then
  read -r match < "$stage/wealth-image-source"
  [[ "$match" =~ ^[0-9a-f]{40}$ ]]
  docker tag "wealth-api:$match" "wealth-api:$sha"
else
  gzip -dc "$stage/wealth-images.gz" | docker load
fi
tar xzf "$stage/wealth-db.tgz"
compose=(docker compose --project-directory "$app")
if [[ -f .env ]]; then compose+=(--env-file .env); fi
compose+=(--env-file "$stage/director.env" -f "$stage/docker-compose.vps.yml")
"${compose[@]}" config --quiet
# Persist generated credentials before initializing the new PostgreSQL volume.
install -m 600 "$stage/director.env" .director.env.next
mv .director.env.next .director.env
install -m 600 "$stage/docker-compose.vps.yml" docker-compose.vps.yml
"${compose[@]}" up -d --no-recreate --wait --wait-timeout 120 postgres
psql=("${compose[@]}" exec -T postgres psql -X -U finance -d finance -v ON_ERROR_STOP=1)
"${psql[@]}" -qc 'CREATE TABLE IF NOT EXISTS wealth_schema_versions(name text PRIMARY KEY)'
# Databases initialized via the old initdb mount already contain migration 002.
"${psql[@]}" -qc "INSERT INTO wealth_schema_versions SELECT '002_asset_categories.sql' WHERE to_regclass('public.asset_categories') IS NOT NULL AND EXISTS (SELECT FROM pg_constraint WHERE conrelid=to_regclass('public.assets') AND conname='assets_category_slug_check') ON CONFLICT DO NOTHING"
# Capture existing installations before the next accounting migration.
if [[ "$("${psql[@]}" -Atqc "SELECT to_regclass('public.sms_events') IS NOT NULL")" == t ]]; then
  source "$stage/wave1-baseline.sh"
fi
for sql in db/migrations/*.sql; do
  name=$(basename "$sql")
  [[ "$name" =~ ^[0-9]+_[a-z0-9_]+\.sql$ ]]
  if [[ "$("${psql[@]}" -Atqc "SELECT count(*) FROM wealth_schema_versions WHERE name='$name'")" == 0 ]]; then
    { cat "$sql"; echo; echo "INSERT INTO wealth_schema_versions VALUES ('$name');"; } | "${psql[@]}" -1 >/dev/null
  fi
done
"${compose[@]}" up -d --no-deps api tinvest
"${psql[@]}" -qc "UPDATE tinvest_connections c SET next_sync=now()
  WHERE c.error IS NULL AND c.next_sync > now() AND EXISTS (
    SELECT 1 FROM tinvest_accounts a WHERE a.user_id=c.user_id AND a.active AND a.cash_availability IS NULL);"
# An outgoing worker can finish a scheduled refresh before its replacement
# starts. Bring the first calendar import forward if it still has not run.
"${psql[@]}" -qc "UPDATE tinvest_connections c SET next_sync=now()
  WHERE c.error IS NULL AND c.next_sync > now()
  AND EXISTS (SELECT 1 FROM tinvest_accounts a CROSS JOIN LATERAL jsonb_array_elements(a.positions) p
    WHERE a.user_id=c.user_id AND a.active AND p->>'kind' IN ('share','bond')
      AND coalesce(p->>'uid',p->>'figi') IS NOT NULL)
  AND NOT EXISTS (SELECT 1 FROM tinvest_accounts a CROSS JOIN LATERAL jsonb_array_elements(a.positions) p
    WHERE a.user_id=c.user_id AND a.active AND p ? 'annualPayouts');"
"${psql[@]}" -qc "UPDATE tinvest_connections c SET next_sync=now()
  WHERE c.error IS NULL AND c.next_sync > now() AND EXISTS (
    SELECT 1 FROM tinvest_accounts a CROSS JOIN LATERAL jsonb_array_elements(a.positions) p
    WHERE a.user_id=c.user_id AND a.active AND p->>'kind'='bond'
      AND p ? 'bondProjection' AND coalesce(p#>>'{bondProjection,yearEnd,version}','') <> '2');"
for attempt in {1..30}; do curl -fsS http://127.0.0.1:81/health >/dev/null 2>&1 && break; sleep 1; done
curl -fsS http://127.0.0.1:81/health
test "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:81/api/v1/director)" = 401
curl -fsS http://127.0.0.1:81/api/v1/session/login | grep -q 'Пароль владельца'
"${compose[@]}" exec -T api python -c 'from app.director.sms_smoke import main; main("http://127.0.0.1:8000/api/v1/director/sms/")'
"${compose[@]}" exec -T tinvest python - <<'PYBANK'
from app.director.tinvest import BASE, client
with client("") as api:
    api.headers.pop("Authorization")
    r = api.post(BASE+"UsersService/GetAccounts", json={"status":"ACCOUNT_STATUS_OPEN"})
    print("Investment broker TLS verified, unauthenticated response:", r.status_code)
    if r.status_code not in (401,403):
        raise SystemExit("Unexpected investment broker response")
PYBANK
echo 'Wealth API, DB migrations and private access verified on 127.0.0.1:81'
install -d -m 755 "$web" "$web/.well-known/acme-challenge"
tar xzf "$stage/wealth-site.tgz" -C "$web"
test -s "$web/index.html"
vhost=/etc/nginx/sites-available/$domain
enabled=/etc/nginx/sites-enabled/$domain
# Keep the first HTTP vhost limited to ACME while DNS and TLS are being prepared.
if [[ ! -e "$vhost" ]]; then
  cat > "$vhost" <<EOF
server {
    listen 80;
    server_name $domain;
    root $web;
    location ^~ /.well-known/acme-challenge/ { try_files \$uri =404; }
    location / { return 503; }
}
EOF
fi
if [[ ! -e "$enabled" ]]; then ln -s "$vhost" "$enabled"; fi
nginx -t && systemctl reload nginx
echo "Published Wealth IPv4 records: $(getent ahostsv4 "$domain" | awk '{print $1}' | sort -u | xargs)"
echo "Published zone nameservers: $(if command -v dig >/dev/null; then dig +short NS nighttech.ru | xargs; fi)"
"${compose[@]}" --profile telegram up -d --no-deps telegram
if [[ ! -s "/etc/letsencrypt/live/$domain/fullchain.pem" ]]; then
  probe="wealth-$sha"
  printf '%s' "$sha" > "$web/.well-known/acme-challenge/$probe"
  trap 'rm -f "$web/.well-known/acme-challenge/$probe"' EXIT
  test "$(curl --noproxy '*' -fsS -H "Host: $domain" "http://127.0.0.1/.well-known/acme-challenge/$probe")" = "$sha"
  if [[ "$(curl --max-time 12 -fsS "http://$domain/.well-known/acme-challenge/$probe" || true)" != "$sha" ]]; then
    echo "::error::Public DNS or inbound HTTP does not route wealth.nighttech.ru to this VPS. The internal release is running on port 81."
    exit 1
  fi
  certbot certonly --non-interactive --webroot -w "$web" -d "$domain" --keep-until-expiring --agree-tos --register-unsafely-without-email
fi
cp "$stage/nginx-wealth.nighttech.ru.conf" "$stage/wealth.conf"
python3 "$stage/guard-wealth-nginx.py" "$stage/wealth.conf"
cp "$vhost" "$stage/nginx.before"
install -m 644 "$stage/wealth.conf" "$vhost"
if ! nginx -t; then cp "$stage/nginx.before" "$vhost"; exit 1; fi
systemctl reload nginx
for attempt in {1..10}; do
  [[ "$(curl --max-time 6 -s -o /dev/null -w '%{http_code}' "https://$domain/" || true)" == 303 ]] && break
  sleep 1
done
test "$(curl -sS -o /dev/null -w '%{http_code}' "https://$domain/")" = 303
curl -fsS "https://$domain/api/v1/session/login" | grep -q 'Пароль владельца'
"${compose[@]}" exec -T api python -m app.director.sms_smoke

"${compose[@]}" exec -T telegram python - <<'PYCODE'
import os,httpx
try:
    with httpx.Client(proxy=os.getenv("WEALTH_TELEGRAM_PROXY") or None, timeout=15) as tg:
        r=tg.get("https://api.telegram.org/bot"+os.environ["TELEGRAM_BOT_TOKEN"]+"/getMe")
        r.raise_for_status()
        print("Telegram verified: @"+r.json()["result"]["username"])
    response=httpx.post(os.environ["WEALTH_INTERNAL_API"]+"/api/v1/director/message",
                        headers={"Authorization":"Bearer "+os.environ["WEALTH_BOT_KEY"]},json={"text":"/help"})
    response.raise_for_status()
    print("Telegram-to-Wealth service access verified")
except Exception as exc:
    raise SystemExit("Telegram verification failed: " + type(exc).__name__)
PYCODE
if [[ -s "$app/downloads/wealth-sms.apk" ]]; then
  exec 9>"$app/downloads/.publish.lock"
  flock 9
  install -d -m 755 "$web/downloads"
  install -m 644 "$app/downloads/wealth-sms.apk" "$web/downloads/wealth-sms.apk.next"
  mv "$web/downloads/wealth-sms.apk"{.next,}
  if [[ -s "$app/downloads/wealth-sms.json" ]]; then
    install -m 644 "$app/downloads/wealth-sms.json" "$web/downloads/wealth-sms.json.next"
    mv "$web/downloads/wealth-sms.json"{.next,}
  fi
fi
