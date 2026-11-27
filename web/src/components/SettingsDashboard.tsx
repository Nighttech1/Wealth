import { useEffect, useState } from "react";
import { Bot, Building2, Database, Download, Eye, RotateCcw, Settings, Wallet } from "lucide-react";
import { DEFAULT_AI_TABLE_PROMPT } from "../data/aiPrompts";
import { POLZA_API_URL } from "../config/aiConfig";
import { usePortfolio } from "../context/PortfolioContext";
import { useSettings } from "../context/SettingsContext";
import {
  COMPARISON_PERIOD_LABELS,
  type ComparisonPeriod,
} from "../utils/percentChange";
import { BankAccountSettings } from "./assets/BankBalances";
import { SmsConnection } from "./SmsConnection";
import { TInvestSettings } from "./TInvestConnection";
import { BankCategoryMappingsPanel } from "./settings/BankCategoryMappingsPanel";
import { YearFinancialParamsTable } from "./settings/YearFinancialParamsTable";
import { BackupSettingsPanel } from "./settings/BackupSettingsPanel";

const PERIODS: ComparisonPeriod[] = ["month", "quarter", "half_year", "year"];

const CATEGORY_LABELS: Record<string, string> = {
  liquidity: "Ликвидность",
  investments: "Инвестиции",
  real_estate: "Недвижимость и фонды",
  transport: "Бизнес и транспорт",
  alternative: "Альтернативные",
};

type SettingsTab = "view" | "finance" | "banks" | "ai" | "backup";

const TABS: { id: SettingsTab; label: string; icon: typeof Eye }[] = [
  { id: "view", label: "Вид", icon: Eye },
  { id: "finance", label: "Финансы", icon: Wallet },
  { id: "banks", label: "Банки", icon: Building2 },
  { id: "backup", label: "Бэкап", icon: Database },
  { id: "ai", label: "ИИ", icon: Bot },
];

function WealthSmsDownload() {
  const [version, setVersion] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch("/downloads/wealth-sms.json", { cache: "no-store", signal: controller.signal })
      .then(async response => {
        if (!response.ok) return;
        const release = await response.json();
        if (!controller.signal.aborted && typeof release.version === "string") setVersion(release.version);
      })
      .catch(() => {}); // The APK link also works while release metadata is unavailable.
    return () => controller.abort();
  }, []);

  return (
    <section id="wealth-sms" aria-labelledby="wealth-sms-title" className="glass-card mt-4 p-5 md:p-6">
      <h2 id="wealth-sms-title" className="text-xl font-semibold text-white">Wealth SMS для Android</h2>
      <p className="mt-2 text-sm text-slate-300">
        Передаёт операции из SMS ВТБ и Т-Банка в историю Wealth.
        Для обновления установи APK поверх приложения — привязка телефона сохранится.
      </p>
      <a href="/downloads/wealth-sms.apk" download="wealth-sms.apk"
        className="mt-4 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-cyan-400 px-5 py-3 font-semibold text-slate-950 hover:bg-cyan-300 focus-visible:outline focus-visible:outline-offset-2 focus-visible:outline-cyan-300">
        <Download className="h-5 w-5" aria-hidden />
        {version ? `Скачать APK · версия ${version}` : "Скачать APK"}
      </a>
    </section>
  );
}

export function SettingsDashboard() {
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (id === "account-mapping" || id === "phone" || id === "category-rules") document.getElementById(id)?.scrollIntoView();
  }, []);
  const [updated, setUpdated] = useState<string | null>(null);
  const [tab, setTab] = useState<SettingsTab>(window.location.hash === "#category-rules" ? "banks" : "view");
  const {
    comparisonPeriod,
    setComparisonPeriod,
    showMetricHints,
    setShowMetricHints,
    aiApiKey,
    setAiApiKey,
    aiApiBaseUrl,
    setAiApiBaseUrl,
    aiUpstreamUrl,
    setAiUpstreamUrl,
    aiModel,
    setAiModel,
    aiTablePrompt,
    setAiTablePrompt,
    resetAiTablePrompt,
  } = useSettings();
  const { portfolio, visibleCategoryIds, setCategoryVisible } = usePortfolio();

  return (
    <main className="wealth-settings mx-auto max-w-3xl px-4 py-6 md:px-8 md:py-10">
      <header className="glass-card p-6 shadow-glow md:p-8">
        <div className="flex items-start gap-3">
          <Settings className="h-8 w-8 text-cyan-400" aria-hidden />
          <div>
            <h1 className="text-3xl font-bold text-white">НАСТРОЙКИ</h1>
            {updated && <p className="mt-1 text-slate-400">Последнее обновление данных Wealth · <time dateTime={updated}>{new Date(updated).toLocaleString("ru-RU", {timeZone:"Europe/Moscow"})} МСК</time></p>}
          </div>
        </div>
      </header>

      <WealthSmsDownload />
      <section id="phone" aria-labelledby="phone-title" className="glass-card mt-4 p-5 md:p-6">
        <h2 id="phone-title" className="text-xl font-semibold">Подключение телефона</h2>
        <p className="mt-1 text-sm text-slate-400">Операции ВТБ и Т-Банка из банковских SMS на Android.</p>
        <SmsConnection onUpdated={setUpdated} showDownload={false} />
      </section>

      <section id="wallets" aria-labelledby="wallets-title" className="glass-card mt-4 space-y-5 p-5 text-slate-200 md:p-6">
        <h2 id="wallets-title" className="text-xl font-semibold text-white">Подключения кошельков</h2>
        <section aria-labelledby="wallet-invest-title" className="space-y-3">
          <h3 id="wallet-invest-title" className="font-semibold">Т-Инвестиции</h3>
          <TInvestSettings />
          <a href="/investments/tbank" className="inline-block py-2 text-sm text-cyan-300 underline">Портфель и движения</a>
        </section>
        <BankAccountSettings />
      </section>

      <nav
        className="mt-6 grid grid-cols-3 gap-1 rounded-xl border border-slate-800 bg-slate-950/60 p-1 sm:flex"
        aria-label="Разделы настроек"
      >
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
              tab === id
                ? "bg-cyan-500/20 text-cyan-300 ring-1 ring-cyan-500/40"
                : "text-slate-400 hover:bg-slate-800/60 hover:text-slate-200"
            }`}
          >
            <Icon className="h-4 w-4" aria-hidden />
            {label}
          </button>
        ))}
      </nav>

      {tab === "view" && (
        <section className="glass-card mt-6 p-6 shadow-glow-sm md:p-8">
          <div className="flex items-center gap-2">
            <Eye className="h-5 w-5 text-cyan-400" />
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
              Активы · видимость виджетов
            </h2>
          </div>
          <p className="mt-2 text-sm text-slate-500">
            Выберите, какие категории показывать на экране «Активы». Виджет «Распределение» всегда
            отображается.
          </p>
          <ul className="mt-4 space-y-2">
            {portfolio.categories.map((cat) => {
              const checked = visibleCategoryIds.has(cat.id);
              const label = CATEGORY_LABELS[cat.id] ?? cat.title;
              return (
                <li key={cat.id}>
                  <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-800/80 bg-white/5 px-4 py-3 transition hover:border-slate-700">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => setCategoryVisible(cat.id, e.target.checked)}
                      className="accent-emerald-400"
                    />
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: cat.color }}
                    />
                    <span className="text-sm text-slate-200">{label}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {tab === "finance" && (
        <section className="glass-card mt-6 p-6 shadow-glow-sm md:p-8">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
            Временной лаг для +/- %
          </h2>
          <p className="mt-2 text-sm text-slate-500">
            Зелёные и красные проценты справа от сумм считаются по выбранному интервалу.
          </p>
          <fieldset className="mt-6 space-y-3">
            <legend className="sr-only">Период сравнения</legend>
            {PERIODS.map((id) => {
              const meta = COMPARISON_PERIOD_LABELS[id];
              const active = comparisonPeriod === id;
              return (
                <label
                  key={id}
                  className={`flex cursor-pointer items-start gap-4 rounded-xl border p-4 transition ${
                    active
                      ? "border-cyan-500/50 bg-cyan-500/10 shadow-glow-sm"
                      : "border-slate-800/80 bg-white/5 hover:border-slate-700"
                  }`}
                >
                  <input
                    type="radio"
                    name="comparison-period"
                    value={id}
                    checked={active}
                    onChange={() => setComparisonPeriod(id)}
                    className="mt-1 accent-cyan-400"
                  />
                  <div>
                    <span className="font-medium text-slate-200">{meta.title}</span>
                    <p className="mt-1 text-sm text-slate-500">{meta.description}</p>
                  </div>
                </label>
              );
            })}
          </fieldset>

          <div className="mt-8 border-t border-slate-800 pt-6">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
              Подсказки к показателям
            </h3>
            <p className="mt-2 text-sm text-slate-500">
              В окне актива при нажатии на «?» у финансового показателя показывается формула расчёта.
            </p>
            <label className="mt-4 flex cursor-pointer items-center gap-3 rounded-xl border border-slate-800/80 bg-white/5 px-4 py-3">
              <input
                type="checkbox"
                checked={showMetricHints}
                onChange={(e) => setShowMetricHints(e.target.checked)}
                className="accent-cyan-400"
              />
              <span className="text-sm text-slate-200">Показывать подсказки к показателям</span>
            </label>
          </div>

          <YearFinancialParamsTable />
        </section>
      )}

      {(tab === "finance" || tab === "banks") && <BankCategoryMappingsPanel />}

      {tab === "backup" && <BackupSettingsPanel />}

      {tab === "ai" && (
        <section className="glass-card mt-6 p-6 shadow-glow-sm md:p-8">
          <div className="flex items-center gap-2">
            <Bot className="h-5 w-5 text-cyan-400" />
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
              Нейросеть для заполнения таблиц
            </h2>
          </div>
          <p className="mt-2 text-sm text-slate-500">
            ИИ работает через агрегатор{" "}
            <a
              href="https://polza.ai/dashboard/playground"
              target="_blank"
              rel="noreferrer"
              className="text-cyan-400 hover:underline"
            >
              Polza AI
            </a>
            . Ключ хранится в браузере и передаётся на локальный сервер — так обходится CORS. Адрес
            прокси оставьте{" "}
            <span className="font-mono text-cyan-400/90">http://localhost:18080/api/v1/ai</span>.
          </p>
          <div className="mt-6 space-y-4">
            <label className="block">
              <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
                API-ключ
              </span>
              <input
                type="password"
                value={aiApiKey}
                onChange={(e) => setAiApiKey(e.target.value)}
                placeholder="pza_... (ключ с polza.ai)"
                className="mt-2 w-full rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-3 font-mono text-sm text-slate-200 placeholder:text-slate-600 focus:border-cyan-500/50 focus:outline-none focus:ring-1 focus:ring-cyan-500/40"
                autoComplete="off"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Адрес нашего сервера (прокси, без CORS)
              </span>
              <input
                type="url"
                value={aiApiBaseUrl}
                onChange={(e) => setAiApiBaseUrl(e.target.value)}
                placeholder="http://localhost:18080/api/v1/ai"
                className="mt-2 w-full rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-3 font-mono text-sm text-slate-200 placeholder:text-slate-600 focus:border-cyan-500/50 focus:outline-none focus:ring-1 focus:ring-cyan-500/40"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Сервер Polza AI (куда прокси отправляет запрос)
              </span>
              <input
                type="url"
                value={aiUpstreamUrl}
                onChange={(e) => setAiUpstreamUrl(e.target.value)}
                placeholder={POLZA_API_URL}
                className="mt-2 w-full rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-3 font-mono text-sm text-slate-200 placeholder:text-slate-600 focus:border-cyan-500/50 focus:outline-none focus:ring-1 focus:ring-cyan-500/40"
              />
              <p className="mt-1 text-xs text-slate-600">
                По умолчанию{" "}
                <button
                  type="button"
                  onClick={() => setAiUpstreamUrl(POLZA_API_URL)}
                  className="text-cyan-400 hover:underline"
                >
                  {POLZA_API_URL}
                </button>
                . Ключ берите в{" "}
                <a
                  href="https://polza.ai/dashboard/playground"
                  target="_blank"
                  rel="noreferrer"
                  className="text-cyan-400 hover:underline"
                >
                  личном кабинете Polza
                </a>
                .
              </p>
            </label>
            <label className="block">
              <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Модель
              </span>
              <input
                type="text"
                value={aiModel}
                onChange={(e) => setAiModel(e.target.value)}
                placeholder="openai/gpt-4o-mini"
                className="mt-2 w-full rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-3 font-mono text-sm text-slate-200 placeholder:text-slate-600 focus:border-cyan-500/50 focus:outline-none focus:ring-1 focus:ring-cyan-500/40"
              />
            </label>
            <div className="block">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
                  Базовый системный промпт для таблиц
                </span>
                <button
                  type="button"
                  onClick={resetAiTablePrompt}
                  className="inline-flex items-center gap-1 text-xs text-cyan-400 hover:text-cyan-300"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Сбросить
                </button>
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Общие правила для всех чатов. К ним автоматически добавляется задача конкретной
                таблицы (бюджет, цель или актив).
              </p>
              <textarea
                value={aiTablePrompt}
                onChange={(e) => setAiTablePrompt(e.target.value)}
                rows={8}
                className="mt-2 w-full rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-3 font-mono text-xs leading-relaxed text-slate-200 placeholder:text-slate-600 focus:border-cyan-500/50 focus:outline-none focus:ring-1 focus:ring-cyan-500/40"
                spellCheck={false}
              />
              {!aiTablePrompt.trim() && (
                <p className="mt-1 text-xs text-amber-400/90">
                  Пустой промпт — используются только задачи таблиц без общей части.
                </p>
              )}
            </div>
          </div>
          <p className="mt-4 rounded-xl border border-amber-500/20 bg-amber-500/5 px-4 py-3 text-xs text-slate-500">
            Без ключа чат работает в демо-режиме: распознаёт простые команды (числа, копирование
            месяца). С ключом — отправляет запрос к выбранной модели.
          </p>
          <details className="mt-4 rounded-xl border border-slate-800 bg-slate-950/40 px-4 py-3">
            <summary className="cursor-pointer text-xs text-slate-500">
              Пример промпта по умолчанию
            </summary>
            <pre className="mt-2 whitespace-pre-wrap text-[11px] text-slate-600">
              {DEFAULT_AI_TABLE_PROMPT}
            </pre>
          </details>
        </section>
      )}
    </main>
  );
}
