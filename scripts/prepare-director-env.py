"""Merge supplied Telegram settings with the installed private configuration."""
import json
import os
from pathlib import Path
import secrets
import subprocess
import sys

stage = Path(sys.argv[1])
envfile = Path(".director.env")
private = envfile.read_text() if envfile.exists() else ""
keys = {line.partition("=")[0] for line in private.splitlines()}
# Inspect the installed API to preserve existing authentication on the first upgrade.
cid = subprocess.check_output(["docker","ps","-q","--filter","label=com.docker.compose.project=wealth",
                               "--filter","label=com.docker.compose.service=api"], text=True).strip()
previous = {}
if cid:
    entries = json.loads(subprocess.check_output(["docker","inspect","--format","{{json .Config.Env}}",cid], text=True))
    previous = dict(entry.split("=",1) for entry in entries)

extra = []
for name in ("WEALTH_DB_PASSWORD","WEALTH_OWNER_PASSWORD","WEALTH_BOT_KEY","JWT_SECRET","INGEST_API_KEY"):
    if name in keys:
        continue
    value = previous.get(name,"")
    if value.startswith("dev-") or len(value) < 32:
        value = secrets.token_urlsafe(40)
    extra.append(name + "='" + value.replace("'","\\'") + "'")
telegram = (stage / "director.env").read_text().strip()
names = {line.partition("=")[0] for line in telegram.splitlines()}
lines = [line for line in private.splitlines() if line.partition("=")[0] not in names]
(stage / "director.env").write_text("\n".join(lines + extra + [telegram])+"\n")
os.chmod(stage / "director.env",0o600)
