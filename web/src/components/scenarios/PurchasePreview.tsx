import { useState } from "react";
import { useBalances } from "../assets/BankBalances";
import { formatRub } from "../../utils/format";

function project(cash: number, flow: number, price: number, running: number, purchase: number | null) {
  let balance = cash;
  let minimum = cash;
  let shortage = cash < 0 ? 0 : null;
  let asset = 0;
  for (let month = 0; month < 12; month++) {
    if (month === purchase) {
      asset = price;
      balance -= price;
      minimum = Math.min(minimum, balance);
      if (balance < 0 && shortage === null) shortage = month;
    }
    balance += flow - (purchase !== null && month >= purchase ? running : 0);
    minimum = Math.min(minimum, balance);
    if (balance < 0 && shortage === null) shortage = month;
  }
  return { balance, minimum, capital: balance + asset, shortage };
}

export function PurchasePreview() {
  const { items, status } = useBalances();
  const cards = items.filter(s => (s.origin === "vtb" || s.origin === "tbank") && s.asset_id !== "@skip");
  const initial = cards.length ? String(Math.round(cards.reduce((v,s) => v + Number(s.amount), 0) * 100) / 100) : "";
  const [cash, setCash] = useState<string | null>(null);
  const [flow, setFlow] = useState("");
  const [price, setPrice] = useState("");
  const [running, setRunning] = useState("0");
  const [delay, setDelay] = useState("6");
  const start = cash ?? initial;
  const inputs = [
    ["Деньги на старте, ₽", start, setCash],
    ["Доходы минус расходы в месяц, ₽", flow, setFlow],
    ["Цена покупки, ₽", price, setPrice],
    ["Содержание в месяц, ₽", running, setRunning],
    ["Отложить на месяцев", delay, setDelay],
  ] as const;
  const valid = inputs.every(([,v]) => v.trim() !== "" && Number.isFinite(Number(v))) &&
    Number(price) > 0 && Number(running) >= 0 && Number.isInteger(Number(delay)) && Number(delay) >= 1 && Number(delay) <= 11;
  const startMonth = new Intl.DateTimeFormat("en", { timeZone: "Europe/Moscow", year: "numeric", month: "numeric" }).formatToParts(new Date());
  const year = Number(startMonth.find(p => p.type === "year")?.value);
  const month = Number(startMonth.find(p => p.type === "month")?.value);
  const monthName = (offset: number) => new Date(Date.UTC(year, month - 1 + offset, 1)).toLocaleDateString("ru-RU", { month: "short", year: "numeric", timeZone: "UTC" });
  return <section aria-label="Когда покупать" className="glass-card mt-6 space-y-4 p-5">
    <h2 className="text-xl font-semibold">Когда покупать</h2>
    <p className="text-sm text-slate-400">12 месяцев с {monthName(0)}. Покупка за свои деньги в начале месяца. Стоимость покупки постоянна. Денежный поток учтён в конце каждого месяца.</p>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{inputs.map(([label, value, set]) =>
      <label key={label} className="grid gap-1 text-sm">{label}
        <input type="number" step={set === setDelay ? "1" : "0.01"} value={value} onChange={e => set(e.target.value)}
          className="min-w-0 rounded-lg border border-slate-700 bg-slate-950 p-2" />
      </label>)}</div>
    <p className="text-xs text-slate-400">{cash === null ? (initial ? "Деньги на старте взяты из включённых карт ВТБ и Т-Банка." : status || "Введи начальный остаток по картам.") : "Деньги на старте заданы вручную."}</p>
    {valid ? <div className="grid gap-3 sm:grid-cols-3">{[null, 0, Number(delay)].map(offset => {
      const result = project(Number(start), Number(flow), Number(price), Number(running), offset);
      return <article key={offset ?? "base"} className="rounded-lg border border-slate-700 p-3">
        <h3 className="font-semibold">{offset === null ? "Без покупки" : offset === 0 ? "Купить сейчас" : "Купить позже"}</h3>
        {offset !== null && <p className="text-xs text-slate-400">{monthName(offset)}</p>}
        <dl className="mt-2 text-sm"><dt>Деньги через год</dt><dd>{formatRub(result.balance)}</dd>
          <dt>Деньги и стоимость покупки</dt><dd>{formatRub(result.capital)}</dd>
          <dt>Минимум денег</dt><dd>{formatRub(result.minimum)}</dd></dl>
        {result.shortage !== null && <p className="mt-1 text-amber-300">Нехватка денег · {monthName(result.shortage)}</p>}
      </article>;
    })}</div> : <p className="text-sm text-slate-400">Укажи остаток, месячный поток, положительную цену покупки, расходы на содержание от нуля и отсрочку от 1 до 11 месяцев.</p>}
  </section>;
}
