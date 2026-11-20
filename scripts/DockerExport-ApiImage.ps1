#Requires -Version 5.1
<#
  Собирает образ API на ноутбуке и сохраняет в dist/finapp-api.tar (без Git).

  Запуск из корня репозитория Finance:
    .\scripts\DockerExport-ApiImage.ps1

  Требуется Docker Desktop / Docker Engine и docker compose.
#>
$ErrorActionPreference = "Stop"
$repo = Resolve-Path (Join-Path $PSScriptRoot "..")
Set-Location $repo

$outDir = Join-Path $repo "dist"
if (-not (Test-Path -LiteralPath $outDir)) {
  New-Item -ItemType Directory -Path $outDir | Out-Null
}

$tar = Join-Path $outDir "finapp-api.tar"
if (Test-Path -LiteralPath $tar) {
  Remove-Item -LiteralPath $tar -Force
}

Write-Host "docker compose build api ..."
docker compose -f (Join-Path $repo "docker-compose.yml") build api

Write-Host "docker save finapp/api:latest -> $tar"
docker save finapp/api:latest -o $tar

$size = (Get-Item $tar).Length / 1MB
Write-Host ("OK: image saved " + [math]::Round($size, 2) + " MB -> next: .\scripts\DockerScpBundleToVps.ps1")
