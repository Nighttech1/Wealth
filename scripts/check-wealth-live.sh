#!/usr/bin/env bash
set -euo pipefail
domain=wealth.nighttech.ru
df -h /var/lib/docker /opt/wealth
python3 - <<'PY'
import os
s = os.statvfs("/var/lib/docker")
print("Filesystem free MiB (total / unprivileged):", s.f_bfree*s.f_frsize//1048576,s.f_bavail*s.f_frsize//1048576)
PY
for dir in /var/www/wealth.nighttech.ru /home/infinity/Wealth /opt/wealth /var/cache/apt/archives /root/.cache /home /root /opt /var/www /var/backups /srv /usr /var/lib /var/cache /var/log /swapfile; do
  if [[ -e "$dir" ]]; then du -xsm "$dir"; fi
done
db=$(docker ps -aq --filter label=com.docker.compose.project=wealth --filter label=com.docker.compose.service=postgres)
docker inspect --format '{{.State.Status}} restart={{.RestartCount}} image={{.Image}}' "$db"
docker logs --tail 60 "$db" 2>&1 | grep -Ei "no space|permission denied|exec format|incompatible|checksum|fatal:|panic:|could not|ready to accept|illegal instruction" | cut -c1-220 | tail -8 || true
docker image ls --filter dangling=true --format '{{.ID}} {{.Size}}' | head -15 || true
docker exec "$db" pg_isready -U finance -d finance
api=$(docker ps --filter label=com.docker.compose.project=wealth --filter label=com.docker.compose.service=api -q)
# Count status codes only. Keep account data, client addresses and source names off the runner.
docker logs --since 24h "$api" 2>&1 | awk '
  /"PUT \/api\/v1\/director\/sms\/sources HTTP/ {counts["source",$(NF-1)]++}
  /"POST \/api\/v1\/director\/sms\/categories HTTP/ {counts["category",$(NF-1)]++}
  END {for (key in counts) {split(key,k,SUBSEP); if (k[2] ~ /^[0-9][0-9][0-9]$/) print "Category write HTTP",k[1],k[2],counts[key]}}'
docker exec -i "$api" python - <<'PYDIAG'
from collections import Counter
from app.db import db_connection
from app.director import sms_sources as sources
from app.budget_categories_catalog import owner_budget_categories
from app.user_context import get_or_create_default_user_id
from pydantic import ValidationError
from fastapi import HTTPException
owner = get_or_create_default_user_id()
with db_connection() as conn:
    catalog = owner_budget_categories(conn,owner)
    counts = Counter()
    offset = 0
    while True:
        batch = sources.list_sources(conn, owner, None, None, "", offset, 100)
        for row in batch["items"]:
            named = row["type"] == "counterparty"
            args = {k:row[k] for k in (("type","bank","direction","counterparty_kind","counterparty") if named else ("type","id"))}
            flow = "income" if row["direction"] == "incoming" else "expense"
            args["line_id"] = next(k for k,v in catalog.items() if v["flow"] == flow and k != row["line_id"])
            try:
                with conn.transaction(force_rollback=True):
                    if named:
                        rule = sources.CounterpartyRule(**args)
                        sources.save_rule(conn,owner,catalog,rule)
                    else:
                        sources.assign_event(conn,owner,catalog,row["id"],args["line_id"])
                counts["valid"] += 1
            except Exception as error:
                counts[type(error).__name__] += 1
        if not batch["has_more"]: break
        offset += len(batch["items"])
    print("Category assignment rollback check",dict(counts))
PYDIAG
tg=$(docker ps --filter label=com.docker.compose.project=wealth --filter label=com.docker.compose.service=telegram -q)
curl -fsS http://127.0.0.1:81/health
echo "Nginx TLS listeners:"
ss -H -lntp 'sport = :443' | cut -c1-180
echo | openssl s_client -connect "$domain:443" -servername "$domain" 2>/dev/null | openssl x509 -noout -subject -ext subjectAltName
echo "Nginx listener configuration:"
nginx -T 2>/dev/null | grep -E '^[[:space:]]*(listen .*443|server_name .*wealth\.nighttech|ssl_preread|map \$ssl_preread)' | sort -u
for attempt in {1..8}; do
  if [[ "$(curl --max-time 8 -s -w '%{http_code}' -o /dev/null https://$domain/ || true)" == 303 ]]; then break; fi
  sleep 2
done
test "$(curl -sS -o /dev/null -w '%{http_code}' https://$domain/)" = 303
curl -fsS https://$domain/api/v1/session/login | grep -q 'Пароль владельца'
docker exec "$api" python -m app.director.sms_smoke
docker exec -i "$api" python - <<'PY'
import secrets, httpx
from app.director.sessions import authorize,digest
t=secrets.token_urlsafe(32)
authorize(digest(t),"director",1)
with httpx.Client(base_url="https://wealth.nighttech.ru") as c:
    h={"Authorization":"Bearer "+t}
    assert c.post("/api/v1/director/message",headers=h,json={"text":"/help"}).is_success
    assert c.get("/api/v1/session/check",headers=h).status_code==401
print("Director session accepted and confined to director operations")
PY
if [[ -s /opt/wealth/downloads/wealth-sms.apk ]]; then
  install -d -m 755 /var/www/wealth.nighttech.ru/downloads
  install -m 644 /opt/wealth/downloads/wealth-sms.apk /var/www/wealth.nighttech.ru/downloads/wealth-sms.apk.next
  mv /var/www/wealth.nighttech.ru/downloads/wealth-sms.apk{.next,}
  docker exec -i "$api" python - <<'PY'
import hashlib, os,httpx
url="https://wealth.nighttech.ru/downloads/wealth-sms.apk"
assert httpx.get(url).status_code==303
r=httpx.get(url,auth=("owner",os.environ["WEALTH_OWNER_PASSWORD"]))
r.raise_for_status()
assert r.content[:2]==b"PK"
print("Protected APK SHA256",hashlib.sha256(r.content).hexdigest())
PY
fi
if docker inspect vernatun-telegram-proxy >/dev/null 2>&1; then
  echo 'VPS Telegram egress network and listener metadata:'
  docker inspect --format '{{.HostConfig.NetworkMode}} {{json .NetworkSettings.Ports}} {{range .Mounts}}{{.Destination}} {{end}}' vernatun-telegram-proxy
  pid=$(docker inspect --format '{{.State.Pid}}' vernatun-telegram-proxy)
  nsenter -t "$pid" -n ss -lntp | grep -E 'xray|socks' | head -12 || true
fi
docker exec -i "$tg" python - <<'PY'
import os,httpx
try:
    r=httpx.get("https://api.telegram.org/bot"+os.environ["TELEGRAM_BOT_TOKEN"]+"/getMe",timeout=12)
    assert r.is_success
    print("Telegram bot verified:",r.json()["result"]["username"])
except Exception:
    raise SystemExit("Telegram getMe could not be verified")
PY
