#!/usr/bin/env bash
set -euo pipefail
stage=$1
sha=$2
cd /home/infinity/Wealth
test -f docker-compose.vps.yml
python3 "$stage/prepare-director-env.py" "$stage"
cd "$stage"
chmod 600 director.env
tar xzf backend.tgz
docker build -q -t "wealth-director:$sha" backend >/dev/null
cd /home/infinity/Wealth
env_args=()
if [[ -f .env ]]; then env_args+=(--env-file .env); fi
compose=(docker compose --project-directory "$PWD" "${env_args[@]}" --env-file "$stage/director.env" -f "$stage/docker-compose.vps.yml")
"${compose[@]}" config --quiet
# Check installed DB schema before replacing the API.
"${compose[@]}" exec -T postgres psql -U finance -d finance -v ON_ERROR_STOP=1 -qc 'select id from public.parsing_requests limit 0'
"${compose[@]}" run --rm --no-deps --pull never --entrypoint python api -c 'import os; e=os.environ; assert len(e["WEALTH_OWNER_PASSWORD"])>=20 and len(e["INGEST_API_KEY"])>=24 and len(e["JWT_SECRET"])>=32 and not e["INGEST_API_KEY"].startswith("dev-") and not e["JWT_SECRET"].startswith("dev-")'
"${compose[@]}" exec -T postgres psql -U finance -d finance -1 -v ON_ERROR_STOP=1 < "$stage/009_sms_bridge.sql"
"${compose[@]}" exec -T postgres psql -U finance -d finance -1 -v ON_ERROR_STOP=1 < "$stage/010_wealth_sessions.sql"
vhost=$(readlink -f /etc/nginx/sites-enabled/wealth.nighttech.ru)
test -f "$vhost"
cp "$vhost" "$stage/nginx.original"
cp "$vhost" "$stage/nginx.new"
python3 "$stage/guard-wealth-nginx.py" "$stage/nginx.new"
old=$(docker inspect -f '{{.Image}}' "$("${compose[@]}" ps -q api)")
docker tag "wealth-director:$sha" finapp/api:latest
rollback() {
  if [[ -f "$stage/nginx-installed" ]]; then
    sudo -n cp "$stage/nginx.original" "$vhost" && sudo -n nginx -t && sudo -n systemctl reload nginx || true
  fi
  docker tag "$old" finapp/api:latest
  local previous_env=()
  if [[ -f .env ]]; then previous_env+=(--env-file .env); fi
  if [[ -f .director.env ]]; then previous_env+=(--env-file .director.env); fi
  docker compose "${previous_env[@]}" -f docker-compose.vps.yml up -d --no-deps --force-recreate api || true
}
trap rollback ERR
"${compose[@]}" up -d --no-deps --force-recreate api
for attempt in {1..20}; do curl -fsS http://127.0.0.1:81/health >/dev/null && break; sleep 1; done
curl -fsS http://127.0.0.1:81/health >/dev/null
test "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:81/api/v1/director)" = 401
"${compose[@]}" exec -T api python -c 'import os,httpx; r=httpx.get("http://127.0.0.1:8000/api/v1/director",auth=("owner",os.environ["WEALTH_OWNER_PASSWORD"])); r.raise_for_status(); assert "Финансовый директор" in r.text'
if "${compose[@]}" run --rm --no-deps --entrypoint python telegram -c 'import os,sys; sys.exit(0 if os.getenv("TELEGRAM_BOT_TOKEN") else 1)'; then
  "${compose[@]}" run --rm --no-deps --entrypoint python telegram -c 'import os,httpx; e=os.environ; assert int(e["TELEGRAM_OWNER_ID"])>0 and len(e["WEALTH_BOT_KEY"])>=32; assert httpx.get("https://api.telegram.org/bot"+e["TELEGRAM_BOT_TOKEN"]+"/getMe").is_success'
  "${compose[@]}" up -d --no-deps --force-recreate telegram
fi
test "$(curl --max-time 15 -sS -o /dev/null -w '%{http_code}' https://wealth.nighttech.ru/api/v1/director/sms/recent)" = 401
test "$(curl --max-time 15 -sS -o /dev/null -w '%{http_code}' -H 'Content-Type: application/json' -d '{"code":"this-is-not-a-valid-pairing-code"}' https://wealth.nighttech.ru/api/v1/director/sms/pair)" = 403
"${compose[@]}" exec -T api python -m app.director.sms_smoke
if ! cmp -s "$stage/nginx.new" "$stage/nginx.original"; then
  sudo -n cp "$stage/nginx.new" "$vhost"
  touch "$stage/nginx-installed"
  sudo -n nginx -t
  sudo -n systemctl reload nginx
fi
test "$(curl -sS -o /dev/null -w '%{http_code}' https://wealth.nighttech.ru/)" = 303
curl -fsS https://wealth.nighttech.ru/api/v1/session/login | grep -q 'Пароль владельца'
install -m 600 "$stage/director.env" .director.env.next
mv .director.env.next .director.env
cp "$stage/docker-compose.vps.yml" docker-compose.vps.yml.next
mv docker-compose.vps.yml.next docker-compose.vps.yml
trap - ERR
