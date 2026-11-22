#!/usr/bin/env bash
set -eu
for command in docker nginx; do command -v "$command" >&2 || true; done
if command -v docker >/dev/null; then
  if ! docker info >/dev/null 2>&1 && sudo -n docker info >/dev/null 2>&1; then
    docker() { sudo -n docker "$@"; }
  fi
  echo "Matching Wealth containers (including stopped):" >&2
  docker ps -a --format '{{.Names}} {{.Image}} {{.Status}}' | grep -Ei 'wealth|finapp' >&2 || true
  echo "Matching persistent volumes:" >&2
  docker volume ls --format '{{.Name}}' | grep -Ei 'wealth|finance' >&2 || true
  instances=$(docker ps --filter label=com.docker.compose.project=wealth --filter label=com.docker.compose.service=api -q || true)
  if [[ -n "$instances" ]]; then
    folder=$(docker inspect --format '{{index .Config.Labels "com.docker.compose.project.working_dir"}}' "$instances")
    if [[ -f "$folder/docker-compose.vps.yml" ]]; then echo "$folder"; exit 0; fi
  fi
fi
ls -ld /var/www/wealth* /etc/nginx/sites-enabled/*wealth* /etc/nginx/conf.d/*wealth* >&2 2>/dev/null || true
find /opt /home /srv -maxdepth 5 -iname '*wealth*' -print 2>/dev/null | head -50 >&2 || true
printf 'Wealth DNS: ' >&2
if getent ahostsv4 wealth.nighttech.ru | head -1 | awk '{print $1}' | grep -Fxq "$(printf '%s' "$SSH_CONNECTION" | cut -d' ' -f3)"; then echo 'matches SSH interface' >&2; else echo 'no matching IPv4 on SSH interface' >&2; fi
systemctl list-units --all --no-legend | grep -Ei 'wealth|finapp' | cut -c1-150 >&2 || true
if sudo -n true 2>/dev/null; then
  echo 'Active Nginx entries mentioning Wealth:' >&2
  sudo -n nginx -T 2>/dev/null | grep -E '^[[:space:]]*server_name .*wealth[.]nighttech[.]ru' >&2 || true
  sudo -n find /opt /srv /home /root /var/www -maxdepth 5 -iname '*wealth*' -print 2>/dev/null | head -50 >&2 || true
fi
if [[ -f /home/infinity/Wealth/docker-compose.vps.yml ]]; then echo /home/infinity/Wealth; exit 0; fi
echo 'Existing Wealth Compose installation was not found.' >&2
exit 1
