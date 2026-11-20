#Requires -Version 5.1
<#
  По SSH: docker load + docker compose up на VPS (после DockerScpBundleToVps).

  Перед запуском:
    . ".\vps door\load-ssh-env.ps1"

  Запуск из корня репозитория:
    .\scripts\DockerRemoteLoadAndUp.ps1
#>
$ErrorActionPreference = "Stop"
$repo = Resolve-Path (Join-Path $PSScriptRoot "..")

$key = $env:FINANCE_SSH_KEY
$user = $env:FINANCE_SSH_USER
$hostName = $env:FINANCE_SSH_HOST
$remote = $env:FINANCE_REMOTE_DIR

if (-not $key -or -not $user -or -not $hostName -or -not $remote) {
  Write-Error "Загрузите окружение: . `"$repo\vps door\load-ssh-env.ps1`""
}

$bash = "set -e; cd `"$remote`" && docker load -i finapp-api.tar && docker compose -f docker-compose.vps.yml up -d && docker compose -f docker-compose.vps.yml ps"

Write-Host "ssh: docker load + compose up ..."
ssh -i $key -o StrictHostKeyChecking=accept-new "${user}@${hostName}" $bash

Write-Host "Hint: curl http://${hostName}:8000/health (if port 8000 open)"
