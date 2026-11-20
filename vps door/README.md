# Папка «vps door» — доступ к VPS для проекта Finance

В репозитории **Finance** рабочий каталог на сервере: **`/home/infinity/Wealth`** (рядом с BoardGames, Sputnik, Vernatun bot и др.).

Файл **`load-ssh-env.ps1`** задаёт в сессии PowerShell путь к ключу, пользователя, хост и переменные **`FINANCE_*`**, а также зеркала **`VERNATUN_*`** для совместимости со скриптами из проекта Vernatun (`VERNATUN_REMOTE_BOT_DIR` указывает на тот же `/home/infinity/Wealth`).

## Что сделать один раз (при необходимости)

1. **На VPS создайте каталог проекта** (если ещё нет):
   ```powershell
   . ".\vps door\load-ssh-env.ps1"
   ssh -i $env:FINANCE_SSH_KEY "$env:FINANCE_SSH_USER@$env:FINANCE_SSH_HOST" "mkdir -p /home/infinity/Wealth"
   ```

2. **Опционально — свой ключ или хост без правки `load-ssh-env.ps1`:** создайте **`finance-ssh-env.local.ps1`** в этой папке (файл в `.gitignore`). Он выполняется **после** значений по умолчанию и может переопределить `FINANCE_*` (зеркало `VERNATUN_*` выровняется автоматически).

## Как пользоваться в терминале Cursor (PowerShell)

Загрузить переменные в **текущую** сессию (важна **точка** и пробел в начале):

```powershell
. ".\vps door\load-ssh-env.ps1"
```

После этого команды `ssh` / `scp` с вашим ключом смогут использовать те же данные, что заданы в переменных окружения.

## Как подключить ИИ-агента в другом проекте

Скопируйте содержимое файла **`CURSOR-AGENT-PROMPT.txt`** в правила проекта (например, в `.cursor/rules/…`) или вставьте в системный промпт / первое сообщение чата — там по шагам расписано: сначала `load-ssh-env`, потом проверки, потом `ssh`/`scp`.

## Имена переменных

- **Основные для Finance:** `FINANCE_SSH_KEY`, `FINANCE_SSH_USER`, `FINANCE_SSH_HOST`, `FINANCE_REMOTE_DIR` (последняя = `/home/infinity/Wealth`).
- **Зеркало для скриптов Vernatun:** после `load-ssh-env.ps1` также заданы `VERNATUN_SSH_KEY`, `VERNATUN_SSH_USER`, `VERNATUN_SSH_HOST`, `VERNATUN_REMOTE_BOT_DIR` (удалённый каталог — тот же Finance на VPS).

## Деплой без Git (образ с ноутбука → файл → VPS)

Используется фиксированный тег образа **`finapp/api:latest`**. Git **не обязателен**: достаточно скопировать файлы на сервер.

### Порядок (PowerShell, из корня проекта Finance на ноутбуке)

1. Установите Docker Desktop и убедитесь, что команды `docker` и `docker compose` работают.
2. Загрузите переменные SSH (для шагов 4–5):
   ```powershell
   . ".\vps door\load-ssh-env.ps1"
   ```
3. Соберите образ API и сохраните в архив:
   ```powershell
   .\scripts\DockerExport-ApiImage.ps1
   ```
   Получится файл **`dist\finapp-api.tar`** (его обычно не коммитят — см. `.gitignore`).
4. Скопируйте на VPS архив, `docker-compose.vps.yml` и каталог `db`:
   ```powershell
   .\scripts\DockerScpBundleToVps.ps1
   ```
5. На VPS загрузите образ и поднимите стек:
   ```powershell
   .\scripts\DockerRemoteLoadAndUp.ps1
   ```
   Либо вручную по SSH:
   ```bash
   cd /home/infinity/Wealth
   docker load -i finapp-api.tar
   docker compose -f docker-compose.vps.yml up -d
   ```

На VPS в каталоге должны лежать: `finapp-api.tar`, `docker-compose.vps.yml`, папка `db/migrations/` (скрипт копирует весь `db/`).

**Порт 8000** должен быть доступен снаружи (firewall / security group), иначе проверка «с телефона» не сработает.

**Обновление только API:** повторите шаги 3–5. Если менялись только SQL-миграции, скопируйте заново папку `db` (шаг 4) и при необходимости пересоздайте том Postgres или примените `scripts/apply_migrations.py` на сервере с подходящим `DATABASE_URL`.

---

## Безопасность

- Не коммитьте `finance-ssh-env.local.ps1` и не кладите в репозиторий приватные ключи.
- В `load-ssh-env.ps1` зашиты хост и путь к ключу для удобства; при публикации репозитория в открытый доступ замените на шаблон + только `finance-ssh-env.local.ps1`.
- Файл `Server door.txt` (если он у вас есть в старом проекте) — заметка для человека; для скриптов используйте переменные после `load-ssh-env.ps1` или переопределения в локальном файле.
