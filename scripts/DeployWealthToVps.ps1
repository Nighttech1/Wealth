#Requires -Version 5.1
<#
  Полный деплой Wealth Symmetry на VPS:
  - сборка frontend (production)
  - образ API + docker compose (порт 81)
  - nginx + certbot для wealth.nighttech.ru

  Перед запуском:
    . ".\vps door\load-ssh-env.ps1"

  Из корня репозитория:
    .\scripts\DeployWealthToVps.ps1
#>
$ErrorActionPreference = "Stop"
$repo = Resolve-Path (Join-Path $PSScriptRoot "..")
Set-Location $repo

$key = $env:FINANCE_SSH_KEY
$user = $env:FINANCE_SSH_USER
$hostName = $env:FINANCE_SSH_HOST
$remote = $env:FINANCE_REMOTE_DIR

if (-not $key -or -not $user -or -not $hostName -or -not $remote) {
  Write-Error "Загрузите окружение: . `"$repo\vps door\load-ssh-env.ps1`""
}

$domain = "wealth.nighttech.ru"
$webRoot = "/var/www/$domain"
$sshTarget = "${user}@${hostName}"

Write-Host "=== 1/5 Build frontend (production) ==="
Push-Location (Join-Path $repo "web")
npm run build
Pop-Location

Write-Host "=== 2/5 Build & export API image ==="
& (Join-Path $repo "scripts\DockerExport-ApiImage.ps1")

Write-Host "=== 3/5 Upload files to $remote ==="
ssh -i $key -o StrictHostKeyChecking=accept-new $sshTarget "mkdir -p `"$remote`""

$tar = Join-Path $repo "dist\finapp-api.tar"
$webTar = Join-Path $repo "dist\wealth-web.tgz"
if (Test-Path $webTar) { Remove-Item $webTar -Force }
Push-Location (Join-Path $repo "web\dist")
tar -czf $webTar .
Pop-Location

scp -i $key $tar "${sshTarget}:${remote}/finapp-api.tar"
scp -i $key (Join-Path $repo "docker-compose.vps.yml") "${sshTarget}:${remote}/docker-compose.vps.yml"
scp -i $key -r (Join-Path $repo "db") "${sshTarget}:${remote}/"
scp -i $key $webTar "${sshTarget}:${remote}/wealth-web.tgz"

Write-Host "=== 4/5 Docker load + compose up (port 81) ==="
$dockerCmd = @"
set -e
cd '$remote'
docker load -i finapp-api.tar
docker compose -f docker-compose.vps.yml down 2>/dev/null || true
docker compose -f docker-compose.vps.yml up -d
docker compose -f docker-compose.vps.yml ps
curl -sS http://127.0.0.1:81/health || true
"@
ssh -i $key $sshTarget $dockerCmd

Write-Host "=== 5/5 Nginx + static site + certbot ==="
scp -i $key (Join-Path $repo "deploy\nginx-wealth.nighttech.ru.conf") "${sshTarget}:/tmp/nginx-wealth.nighttech.ru.conf"

$nginxCmd = @"
set -e
sudo mkdir -p '$webRoot'
mkdir -p '$remote/web'
tar -xzf '$remote/wealth-web.tgz' -C '$remote/web'
sudo rsync -a --delete '$remote/web/' '$webRoot/'
sudo cp /tmp/nginx-wealth.nighttech.ru.conf /etc/nginx/sites-available/$domain
sudo ln -sf /etc/nginx/sites-available/$domain /etc/nginx/sites-enabled/$domain
sudo nginx -t
sudo systemctl reload nginx
if [ ! -f /etc/letsencrypt/live/$domain/fullchain.pem ]; then
  sudo certbot --nginx -d $domain --non-interactive --agree-tos -m admin@nighttech.ru --redirect
else
  sudo certbot renew --nginx --quiet || true
fi
sudo nginx -t && sudo systemctl reload nginx
"@
ssh -i $key $sshTarget $nginxCmd

Write-Host ""
Write-Host "OK: https://$domain"
Write-Host "Проверка: curl -sS https://$domain/health"
