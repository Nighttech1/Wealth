# Parent supplies a running PostgreSQL service, verified release staging directory and compose array.
capture_wave_one() (
  set -euo pipefail
  umask 077
  local root="$app/backups" final="$app/backups/wave-1"
  install -d -m 700 "$root"
  if [[ -d "$final" ]]; then
    (cd "$final" && sha256sum --status -c SHA256SUMS)
    return
  fi
  local pending database
  pending=$(mktemp -d "$root/.wave-1.XXXXXXXX")
  database="wealth_wave1_${pending##*.}"
  pg=("${compose[@]}" exec -T postgres)
  cleanup() {
    if [[ "${created:-0}" == 1 ]]; then "${pg[@]}" dropdb -U finance "$database"; fi
    if [[ -d "$pending" ]]; then rm -rf -- "$pending"; fi
  }
  trap cleanup EXIT
  "${pg[@]}" pg_dump -U finance -d finance -Fc > "$pending/baseline.dump"
  "${pg[@]}" createdb -U finance -T template0 "$database"
  created=1
  "${pg[@]}" pg_restore -U finance -d "$database" --exit-on-error --no-owner < "$pending/baseline.dump"
  "${pg[@]}" psql -XAtq -v ON_ERROR_STOP=1 -U finance -d "$database" < "$stage/wave1-baseline.sql" > "$pending/totals.json"
  python3 - "$pending/totals.json" <<'PY'
import json,sys
with open(sys.argv[1]) as src:
    stats = json.load(src)
assert stats["auto_post_enabled"] is False
print("Wave 1 restore and reconciliation verified.")
for key in ("sms_totals", "booked_totals", "statement_checks", "manual_fact_cells", "possible_overlaps"):
    print(key, "present" if stats[key] else "empty")
print("synced_budget", "present" if stats["users_with_synced_budget"] else "absent")
PY
  (cd "$pending" && sha256sum baseline.dump totals.json > SHA256SUMS)
  mv "$pending" "$final"
)
capture_wave_one
