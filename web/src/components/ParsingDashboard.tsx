import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Check, FileInput, PauseCircle, PlayCircle, X } from "lucide-react";
import { useBudget } from "../context/BudgetContext";
import {
  parsingApi,
  type BudgetCellChange,
  type ParsingRequestDetail,
  type ParsingRequestListItem,
} from "../services/parsingApi";

function formatMoney(n: number) {
  return new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 }).format(Math.round(n));
}

function statusLabel(status: string) {
  if (status === "pending") return "Ожидает подтверждения";
  if (status === "approved") return "Подтверждена";
  if (status === "rejected") return "Отклонена";
  return status;
}

function CellPreviewTable({
  changes,
  getCurrentValue,
}: {
  changes: BudgetCellChange[];
  getCurrentValue: (lineId: string, fiscalYear: number, monthIndex: number) => number | null;
}) {
  if (!changes.length) {
    return (
      <p className="text-sm text-slate-500">
        Нет новых изменений для таблицы бюджета (все операции уже были импортированы ранее).
      </p>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-slate-800/80">
      <table className="min-w-full text-left text-sm">
        <thead className="bg-slate-900/60 text-xs uppercase tracking-wider text-slate-500">
          <tr>
            <th className="px-4 py-3">Строка бюджета</th>
            <th className="px-4 py-3">Год</th>
            <th className="px-4 py-3">Месяц</th>
            <th className="px-4 py-3">Сейчас</th>
            <th className="px-4 py-3">После апрува</th>
            <th className="px-4 py-3">Операций</th>
          </tr>
        </thead>
        <tbody>
          {changes.map((c) => {
            const current = getCurrentValue(c.budget_line_id, c.fiscal_year, c.month_index);
            const after = (current ?? 0) + c.delta;
            return (
              <tr key={`${c.budget_line_id}-${c.fiscal_year}-${c.month_index}`} className="border-t border-slate-800/60">
                <td className="px-4 py-3 font-medium text-slate-100">{c.budget_line_label}</td>
                <td className="px-4 py-3 text-slate-400">{c.fiscal_year}</td>
                <td className="px-4 py-3 text-slate-400">{c.month_name}</td>
                <td className="px-4 py-3 text-slate-300">{current == null ? "—" : formatMoney(current)}</td>
                <td className="px-4 py-3 font-semibold text-cyan-300">{formatMoney(after)}</td>
                <td className="px-4 py-3 text-slate-500">{c.item_count}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function ParsingDashboard() {
  const { rowsByYear, applyCellDelta } = useBudget();
  const [list, setList] = useState<ParsingRequestListItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ParsingRequestDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [acting, setActing] = useState(false);
  const [parserEnabled, setParserEnabled] = useState(true);
  const [parserSaving, setParserSaving] = useState(false);

  const loadParserStatus = useCallback(async () => {
    try {
      const data = await parsingApi.getParserStatus();
      setParserEnabled(data.enabled);
    } catch {
      /* API недоступен — оставляем включённым по умолчанию */
    }
  }, []);

  const loadList = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await parsingApi.list();
      setList(data.requests);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadDetail = useCallback(async (id: string) => {
    setDetailLoading(true);
    setError(null);
    try {
      const data = await parsingApi.get(id);
      setDetail(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadList();
    void loadParserStatus();
  }, [loadList, loadParserStatus]);

  useEffect(() => {
    if (selectedId) void loadDetail(selectedId);
    else setDetail(null);
  }, [selectedId, loadDetail]);

  const getCurrentValue = useCallback(
    (lineId: string, fiscalYear: number, monthIndex: number) => {
      const rows = rowsByYear[String(fiscalYear)];
      if (!rows) return null;
      const row = rows.find((r) => r.id === lineId);
      if (!row) return null;
      return row.months[monthIndex] ?? null;
    },
    [rowsByYear],
  );

  const newItems = useMemo(
    () => detail?.items.filter((i) => i.item_status === "new") ?? [],
    [detail],
  );

  async function handleToggleParser() {
    setParserSaving(true);
    setError(null);
    try {
      const next = !parserEnabled;
      const data = await parsingApi.setParserStatus(next);
      setParserEnabled(data.enabled);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setParserSaving(false);
    }
  }

  async function handleApprove() {
    if (!detail || detail.status !== "pending") return;
    setActing(true);
    try {
      const result = await parsingApi.approve(detail.id);
      for (const c of result.cell_changes) {
        applyCellDelta(c.budget_line_id, c.fiscal_year, c.month_index, c.delta);
      }
      setDetail(result.request);
      await loadList();
    } catch (e) {
      alert(e instanceof Error ? e.message : String(e));
    } finally {
      setActing(false);
    }
  }

  async function handleReject() {
    if (!detail || detail.status !== "pending") return;
    if (!confirm("Отклонить заявку? Изменения в бюджет не попадут.")) return;
    setActing(true);
    try {
      const updated = await parsingApi.reject(detail.id);
      setDetail(updated);
      await loadList();
    } catch (e) {
      alert(e instanceof Error ? e.message : String(e));
    } finally {
      setActing(false);
    }
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 md:px-8">
      <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-cyan-400">
            <FileInput className="h-6 w-6" aria-hidden />
            <h1 className="text-2xl font-semibold text-white">Парсинг</h1>
          </div>
          <p className="mt-2 max-w-2xl text-sm text-slate-500">
            Заявки на внесение изменений из банковских парсеров. Перед записью в бюджет вы видите,
            какие ячейки таблицы изменятся после подтверждения.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={parserSaving}
            onClick={() => void handleToggleParser()}
            title={
              parserEnabled
                ? "Временно запретить приём данных с банковских сайтов (Tampermonkey)"
                : "Снова разрешить экспорт с банковских сайтов"
            }
            className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-medium transition disabled:opacity-60 ${
              parserEnabled
                ? "border-amber-500/40 bg-amber-500/10 text-amber-200 hover:border-amber-400/60"
                : "border-emerald-500/40 bg-emerald-500/10 text-emerald-200 hover:border-emerald-400/60"
            }`}
          >
            {parserEnabled ? (
              <>
                <PauseCircle className="h-4 w-4" aria-hidden />
                Приостановить парсинг с банков
              </>
            ) : (
              <>
                <PlayCircle className="h-4 w-4" aria-hidden />
                Включить парсинг с банков
              </>
            )}
          </button>
          {!selectedId && (
            <button
              type="button"
              onClick={() => void loadList()}
              className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-400 hover:text-cyan-300"
            >
              Обновить
            </button>
          )}
        </div>
      </div>

      {!parserEnabled && (
        <p className="mb-6 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
          Парсер с банковских сайтов выключен. Скрипт Tampermonkey на ВТБ не сможет отправить новые
          данные, пока вы не нажмёте «Включить парсинг с банков».
        </p>
      )}

      {error && (
        <p className="mb-6 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          {error}
        </p>
      )}

      {selectedId && detail ? (
        <section className="space-y-6">
          <button
            type="button"
            onClick={() => setSelectedId(null)}
            className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-cyan-300"
          >
            <ArrowLeft className="h-4 w-4" />
            К списку заявок
          </button>

          <div className="glass-card p-6 shadow-glow-sm md:p-8">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-xl font-semibold text-white">{detail.title}</h2>
                <p className="mt-1 text-sm text-slate-500">
                  {statusLabel(detail.status)} · {detail.summary.total} операций ·{" "}
                  {detail.summary.new_count} новых · {detail.summary.duplicate_count} дубликатов
                </p>
              </div>
              {detail.status === "pending" && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={acting}
                    onClick={() => void handleApprove()}
                    className="inline-flex items-center gap-2 rounded-xl bg-cyan-600/90 px-4 py-2.5 text-sm font-medium text-white hover:bg-cyan-500 disabled:opacity-60"
                  >
                    <Check className="h-4 w-4" />
                    Подтвердить
                  </button>
                  <button
                    type="button"
                    disabled={acting}
                    onClick={() => void handleReject()}
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-700 px-4 py-2.5 text-sm text-slate-300 hover:border-red-500/50 hover:text-red-300 disabled:opacity-60"
                  >
                    <X className="h-4 w-4" />
                    Отклонить
                  </button>
                </div>
              )}
            </div>

            <h3 className="mt-8 text-sm font-semibold uppercase tracking-wider text-slate-400">
              Изменения в таблице бюджета
            </h3>
            <div className="mt-4">
              {detailLoading ? (
                <p className="text-sm text-slate-500">Загрузка…</p>
              ) : (
                <CellPreviewTable changes={detail.cell_changes} getCurrentValue={getCurrentValue} />
              )}
            </div>

            <h3 className="mt-8 text-sm font-semibold uppercase tracking-wider text-slate-400">
              Операции ({newItems.length} новых)
            </h3>
            <ul className="mt-4 max-h-96 space-y-2 overflow-y-auto">
              {detail.items.map((item) => (
                <li
                  key={item.id}
                  className={`rounded-lg border px-4 py-3 text-sm ${
                    item.item_status === "new"
                      ? "border-slate-800 bg-white/5"
                      : "border-slate-800/50 bg-slate-950/40 opacity-70"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium text-slate-100">
                      {item.merchant || item.description || "Операция"}
                    </span>
                    <span className={item.amount < 0 ? "text-red-300" : "text-emerald-300"}>
                      {formatMoney(item.amount)} ₽
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {item.raw_category || "—"} → {item.mapped_category || "—"}
                    {item.budget_month_name && item.budget_fiscal_year
                      ? ` · ${item.budget_month_name} ${item.budget_fiscal_year}`
                      : ""}
                    {item.item_status === "duplicate" ? " · уже в базе" : ""}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : (
        <section className="glass-card p-6 shadow-glow-sm md:p-8">
          {loading && <p className="text-sm text-slate-500">Загрузка заявок…</p>}
          {!loading && list.length === 0 && (
            <p className="text-sm text-slate-500">
              Заявок пока нет. Экспортируйте операции с ВТБ через Tampermonkey — они появятся здесь.
            </p>
          )}
          {!loading && list.length > 0 && (
            <ul className="space-y-3">
              {list.map((req) => (
                <li key={req.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(req.id)}
                    className="w-full rounded-xl border border-slate-800/80 bg-white/5 p-4 text-left transition hover:border-cyan-500/40 hover:bg-cyan-500/5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-slate-100">{req.title}</span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs ${
                          req.status === "pending"
                            ? "bg-amber-500/15 text-amber-300"
                            : req.status === "approved"
                              ? "bg-emerald-500/15 text-emerald-300"
                              : "bg-slate-700/50 text-slate-400"
                        }`}
                      >
                        {statusLabel(req.status)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {req.summary.total} операций · {req.summary.new_count} новых ·{" "}
                      {new Date(req.created_at).toLocaleString("ru-RU")}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </main>
  );
}
