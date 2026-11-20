# Neural Finance Web (React)

Три раздела: **Активы**, **Бюджет**, **Инвестиции** — React, TypeScript, Tailwind, Recharts, Lucide.

## Запуск

Из корня репозитория (нужен Node.js или portable в `.tools/`):

```powershell
.\scripts\start-assets-web.ps1
```

Откройте **http://localhost:5173**

## Сборка

```powershell
cd web
npm install
npm run build
npm run preview
```

## Разделы

| URL | Раздел |
|-----|--------|
| `/` | Активы — Net Worth, donut, карточки категорий |
| `/budget` | Бюджет и потоки — KPI, ComposedChart 6 мес., личные/операционные расходы, календарь |

Навигация: вкладки сверху (десктоп) или снизу (мобильный).

Кнопка **Empty demo** — пустое состояние только для раздела «Активы».
