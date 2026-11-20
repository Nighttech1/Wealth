#Requires -Version 5.1
<#
  Этап 1: поднять postgres + api на localhost (порты из .env, по умолчанию API 18080, DB 5433).
  Не использует 3000, 3001, 8000 на хосте.

  Из корня репозитория:
    .\scripts\start-local.ps1
#>
$ErrorActionPreference = "Stop"
$repo = Resolve-Path (Join-Path $PSScriptRoot "..")
Set-Location $repo

$envFile = Join-Path $repo ".env"
$example = Join-Path $repo ".env.example"
if (-not (Test-Path -LiteralPath $envFile) -and (Test-Path -LiteralPath $example)) {
  Copy-Item -LiteralPath $example -Destination $envFile
  Write-Host "Created .env from .env.example"
}

if (Test-Path -LiteralPath $envFile) {
  Get-Content $envFile | ForEach-Object {
    $line = $_.Trim()
    if ($line -and -not $line.StartsWith("#") -and $line -match "=") {
      $k, $v = $line -split "=", 2
      [Environment]::SetEnvironmentVariable($k.Trim(), $v.Trim().Trim('"').Trim("'"), "Process")
    }
  }
}

$apiPort = if ($env:FINANCE_API_PORT) { $env:FINANCE_API_PORT } else { "18080" }
Write-Host "docker compose up -d (API http://localhost:$apiPort) ..."
docker compose --env-file $envFile up -d --build

Write-Host "Wait for health..."
Start-Sleep -Seconds 8
curl.exe -sS "http://localhost:$apiPort/health"
Write-Host ""
curl.exe -sS "http://localhost:$apiPort/db/health"
Write-Host ""
