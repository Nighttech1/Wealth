#Requires -Version 5.1
<#
  React-дашборд «Активы» (Vite). Из корня репозитория:
    .\scripts\start-assets-web.ps1
  Откроется http://localhost:5173
#>
$ErrorActionPreference = "Stop"
$repo = Resolve-Path (Join-Path $PSScriptRoot "..")
$nodeDir = Join-Path $repo ".tools\node-v22.14.0-win-x64"
if (Test-Path (Join-Path $nodeDir "node.exe")) {
  $env:Path = "$nodeDir;" + $env:Path
}
$web = Join-Path $repo "web"
Set-Location $web

if (-not (Test-Path "node_modules")) {
  Write-Host "npm install ..."
  npm install
}

Write-Host "Vite dev server -> http://127.0.0.1:5173"
npx vite
