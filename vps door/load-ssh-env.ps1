#Requires -Version 5.1
<#
  Задаёт переменные SSH/VPS для репозитория Finance в текущей сессии PowerShell.

  Удалённый каталог приложения на VPS: /home/infinity/Wealth
  (тот же уровень в /home/infinity/, что и BoardGames, Sputnik, Vernatun bot и др.)

  Запуск из корня репозитория Finance (обязательно с точкой и пробелом в начале — чтобы переменные остались в сессии):

    . ".\vps door\load-ssh-env.ps1"

  Переопределение без правки этого файла: рядом может лежать finance-ssh-env.local.ps1
  (в .gitignore) — если он есть, выполняется после значений по умолчанию (удобно сменить путь к ключу).

  Первый раз на сервере каталог нужно создать вручную или по SSH, например:
    ssh -i $env:FINANCE_SSH_KEY "$env:FINANCE_SSH_USER@$env:FINANCE_SSH_HOST" "mkdir -p /home/infinity/Wealth"

  Оркестратор: после деплоя проверяйте ssh/scp и сценарии на VPS; без проверки не считайте задачу выполненной.
#>
$ErrorActionPreference = "Stop"
$here = $PSScriptRoot

# --- Значения по умолчанию (VPS; каталог Wealth Symmetry) ---
$env:FINANCE_SSH_KEY = "D:\Infinity server\.ssh\id_ed25519"
$env:FINANCE_SSH_USER = "infinity"
$env:FINANCE_SSH_HOST = "155.212.187.181"
$env:FINANCE_REMOTE_DIR = "/home/infinity/Wealth"

# Совместимость со скриптами из репозитория Vernatun (те же имена переменных, другой удалённый каталог)
$env:VERNATUN_SSH_KEY = $env:FINANCE_SSH_KEY
$env:VERNATUN_SSH_USER = $env:FINANCE_SSH_USER
$env:VERNATUN_SSH_HOST = $env:FINANCE_SSH_HOST
$env:VERNATUN_REMOTE_BOT_DIR = $env:FINANCE_REMOTE_DIR

$local = Join-Path $here "finance-ssh-env.local.ps1"
if (Test-Path -LiteralPath $local) {
  . $local
  Write-Host "Переопределения загружены: $local"
}

# Единый источник правды — FINANCE_* (в т.ч. после local). Зеркало Vernatun всегда совпадает с ним.
$env:VERNATUN_SSH_KEY = $env:FINANCE_SSH_KEY
$env:VERNATUN_SSH_USER = $env:FINANCE_SSH_USER
$env:VERNATUN_SSH_HOST = $env:FINANCE_SSH_HOST
$env:VERNATUN_REMOTE_BOT_DIR = $env:FINANCE_REMOTE_DIR

Write-Host @"
Finance / VPS:
  FINANCE_SSH_USER@FINANCE_SSH_HOST = $($env:FINANCE_SSH_USER)@$($env:FINANCE_SSH_HOST)
  FINANCE_REMOTE_DIR = $($env:FINANCE_REMOTE_DIR)
  FINANCE_SSH_KEY существует: $(Test-Path -LiteralPath $env:FINANCE_SSH_KEY)
(Зеркало VERNATUN_* задано для совместимости; VERNATUN_REMOTE_BOT_DIR = каталог Finance на сервере.)
"@
