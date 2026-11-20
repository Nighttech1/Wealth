#Requires -Version 5.1
<#
  Копирует на VPS: образ finapp-api.tar, docker-compose.vps.yml, каталог db/migrations.
  Git не нужен — только scp.

  Перед запуском в той же сессии PowerShell:
    . ".\vps door\load-ssh-env.ps1"

  Запуск из корня репозитория:
    .\scripts\DockerScpBundleToVps.ps1

  Удалённый каталог: $env:FINANCE_REMOTE_DIR (по умолчанию /home/infinity/Finance).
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

$tar = Join-Path $repo "dist\finapp-api.tar"
if (-not (Test-Path -LiteralPath $tar)) {
  Write-Error "Нет файла $tar — сначала выполните .\scripts\DockerExport-ApiImage.ps1"
}

$target = "${user}@${hostName}:${remote}"

Write-Host "ssh: создание каталога на VPS..."
ssh -i $key -o StrictHostKeyChecking=accept-new "${user}@${hostName}" "mkdir -p `"$remote`""

Write-Host "scp: finapp-api.tar ..."
scp -i $key -o StrictHostKeyChecking=accept-new $tar "${target}/finapp-api.tar"

Write-Host "scp: docker-compose.vps.yml ..."
scp -i $key -o StrictHostKeyChecking=accept-new (Join-Path $repo "docker-compose.vps.yml") "${target}/docker-compose.vps.yml"

Write-Host "scp: db (миграции) ..."
scp -i $key -o StrictHostKeyChecking=accept-new -r (Join-Path $repo "db") "${target}/"

Write-Host "OK: files on VPS. Next: .\scripts\DockerRemoteLoadAndUp.ps1"
