#!/usr/bin/env bash
# Keep active images plus two release tags for rollback. Never prune volumes or other repositories.
set -euo pipefail
space() { df -Pm /var/lib/docker | awk 'NR==2 {print $4}'; }
echo "Free before Wealth release: $(space) MiB"
if (( $(space) < 1536 )); then
  mapfile -t tags < <(docker image ls --format '{{.Tag}}' wealth-api | grep -Ex '[0-9a-f]{40}' || true)
  for tag in "${tags[@]:2}"; do
    if [[ -z "$(docker ps -aq --filter "ancestor=wealth-api:$tag")" ]]; then
      docker image rm "wealth-api:$tag"
    fi
  done
fi
echo "Free after release cache check: $(space) MiB"
if (( $(space) < 768 )); then
  docker system df
  du -xsm /opt/wealth /var/lib/docker /var/lib/containerd /var/log /tmp 2>/dev/null || true
  echo "Insufficient free space for the image, database backup and restore check." >&2
  exit 1
fi
