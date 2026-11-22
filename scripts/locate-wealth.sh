#!/usr/bin/env bash
set -eu
for command in docker nginx; do command -v "$command" >&2 || true; done
if command -v docker >/dev/null; then
  docker ps --format '{{.Names}} {{.Image}} {{.Ports}}' >&2 || true
  instances=$(docker ps --filter label=com.docker.compose.project=wealth --filter label=com.docker.compose.service=api -q)
  if [[ -n "$instances" ]]; then
    folder=$(docker inspect --format '{{index .Config.Labels "com.docker.compose.project.working_dir"}}' "$instances")
    if [[ -f "$folder/docker-compose.vps.yml" ]]; then echo "$folder"; exit 0; fi
  fi
fi
ls -ld /var/www/wealth* /etc/nginx/sites-enabled/*wealth* /etc/nginx/conf.d/*wealth* >&2 2>/dev/null || true
find /opt /home /srv -maxdepth 5 -iname '*wealth*' -print 2>/dev/null | head -50 >&2 || true
sudo -n -l 2>/dev/null | sed -n '/may run the following/,$p' | head -20 >&2 || true
if [[ -f /home/infinity/Wealth/docker-compose.vps.yml ]]; then echo /home/infinity/Wealth; exit 0; fi
echo 'Existing Wealth Compose installation was not found.' >&2
exit 1
