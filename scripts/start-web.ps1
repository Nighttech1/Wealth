#Requires -Version 5.1
<#
  Legacy: Flutter Web (порт 8080). Основной дашборд Wealth Symmetry — web/ на :5173:
    .\scripts\start-assets-web.ps1

  API: .\scripts\start-local.ps1  -> http://localhost:18080
#>
$ErrorActionPreference = "Stop"
$repo = Resolve-Path (Join-Path $PSScriptRoot "..")
Set-Location $repo

$envFile = Join-Path $repo ".env"
$apiBase = "http://localhost:18080"
if (Test-Path -LiteralPath $envFile) {
  Get-Content $envFile | ForEach-Object {
    $line = $_.Trim()
    if ($line -match "^FINANCE_API_BASE_URL=(.+)$") {
      $apiBase = $Matches[1].Trim().Trim('"').Trim("'")
    }
  }
}

Write-Host "Flutter Web -> API $apiBase (chrome, web-port 8080)"
Set-Location (Join-Path $repo "frontend")
flutter pub get
# Фиксированный порт 8080 — проще для CORS и закладок
flutter run -d chrome --web-port=8080 --dart-define=FINANCE_API_BASE_URL=$apiBase
