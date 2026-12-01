import { useBalances, useOperationHistory } from "../context/DashboardDataContext";
import { formatBudgetRub } from "../utils/format";

const moscowMonth = new Intl.DateTimeFormat("sv-SE", {timeZone:"Europe/Moscow",year:"numeric",month:"2-digit"});
const moscowLabel = new Intl.DateTimeFormat("ru-RU", {timeZone:"Europe/Moscow",year:"numeric",month:"long"});

export function OpeningBalances() {
  const accounts = useBalances();
  const { months, error } = useOperationHistory();
  const path = window.location.pathname;
  let label = "";
  let amount: number | undefined;
  if (path === "/" && accounts.loaded) {
    label = "Остаток на подключённых счетах";
    amount = accounts.items.reduce((total, item) => item.asset_id === "@skip" ? total : total + Number(item.amount), 0);
  } else if (path === "/budget" && months) {
    const now = new Date();
    const rows = months[moscowMonth.format(now)] ?? [];
    label = "Чистый поток по операциям · " + moscowLabel.format(now);
    amount = rows.reduce((total, row) => total + (row.incoming ? row.kopecks : -row.kopecks), 0) / 100;
  }
  return <main className="mx-auto min-h-screen max-w-7xl px-4 py-8 md:px-8">
    <section className="glass-card p-6 md:p-8" aria-busy="true" aria-label="Загрузка Wealth">
      <h1 className="text-3xl font-bold text-white">{path === "/" ? "Активы" : path === "/budget" ? "Бюджет" : "Wealth"}</h1>
      {amount !== undefined && <>
        <p className="mt-5 text-sm text-slate-300">{label}</p>
        <p data-testid="opening-confirmed-total" className="mt-1 font-mono text-4xl font-semibold text-cyan-400">{formatBudgetRub(amount)}</p>
      </>}
      <p role="status" className="mt-4 text-sm text-slate-400">{error && !accounts.loaded ? "Не удалось получить сохранённые данные. Пробуем снова…" : "Загружаем настройки и сохранённые данные…"}</p>
    </section>
  </main>;
}
