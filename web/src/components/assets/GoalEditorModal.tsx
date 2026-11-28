import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Check, X } from "lucide-react";
import type { FinancialGoal, GoalHistoryRow, GoalPeriodGranularity } from "../../data/mockFinancialGoals";
import { previewGoalFromRows, type GoalTimeRange } from "../../utils/goalChart";
import { GoalChart } from "../charts/GoalChart";
import { DragScrollArea } from "../ui/DragScrollArea";
import { MoneyInput } from "../ui/MoneyInput";
import { PlanFactTable } from "./PlanFactTable";
import { toggleYearInSet } from "../../utils/yearRowGroups";

import { brokerGoalHistory, type GoalAccount } from "../../utils/brokerGoalHistory";
import { BrokerGoalHistoryTable } from "./BrokerGoalHistoryTable";

interface GoalEditorModalProps {
  account?: GoalAccount | null;
  open: boolean;
  onClose: () => void;
  onSave: (goal: FinancialGoal) => void;
  initialGoal?: FinancialGoal | null;
}

const CHART_RANGES: { id: GoalTimeRange; label: string }[] = [
  { id: "3m", label: "3 мес." },
  { id: "6m", label: "6 мес." },
  { id: "12m", label: "12 мес." },
  { id: "all", label: "Всё" },
];

function defaultRows(): GoalHistoryRow[] {
  return [];
}

export function GoalEditorModal({ open, onClose, onSave, initialGoal, account }: GoalEditorModalProps) {
  const isEdit = Boolean(initialGoal);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [target, setTarget] = useState(1_000_000);
  const [inputGranularity, setInputGranularity] = useState<GoalPeriodGranularity>("month");
  const [chartRange, setChartRange] = useState<GoalTimeRange>("all");
  const [expandedYears, setExpandedYears] = useState<Set<number>>(() => new Set());
  const [rows, setRows] = useState<GoalHistoryRow[]>(defaultRows);

  useEffect(() => {
    if (!open) return;
    if (initialGoal) {
      setTitle(initialGoal.title);
      setDescription(initialGoal.description ?? "");
      setTarget(initialGoal.target);
      setInputGranularity(initialGoal.history[0]?.granularity ?? "month");
      setRows(
        initialGoal.history.length > 0
          ? initialGoal.history.map((r) => ({ ...r }))
          : defaultRows(),
      );
    } else {
      setTitle("");
      setDescription("");
      setTarget(1_000_000);
      setInputGranularity("month");
      setRows(defaultRows());
    }
    setChartRange("all");
  }, [open, initialGoal]);

  const previewGoal = useMemo(
    () => account !== undefined && initialGoal ? { ...initialGoal, title, target, history: rows } : previewGoalFromRows(title, target, description, rows),
    [title, target, description, rows, account, initialGoal],
  );

  const saveGoal = useMemo(
    () => title.trim() && target > 0 ? { ...initialGoal, id: initialGoal?.id ?? crypto.randomUUID(), title: title.trim(), description: description.trim(), target, saved: initialGoal?.saved ?? 0, history: rows } : null,
    [title, target, description, rows, initialGoal],
  );

  const resetForm = () => {
    setTitle("");
    setDescription("");
    setTarget(1_000_000);
    setRows(defaultRows());
    setInputGranularity("month");
    setChartRange("all");
  };

  const handleSave = () => {
    if (!saveGoal) return;
    onSave(saveGoal);
    if (!isEdit) resetForm();
    onClose();
  };

  if (!open) return null;

  const modal = (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4" role="dialog" aria-modal>
      <button type="button" className="absolute inset-0 bg-black/75 backdrop-blur-md" onClick={onClose} aria-label="Закрыть" />
      <div className="glass-card relative z-10 flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden shadow-glow">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-800 px-4 py-3">
          <h2 className="text-lg font-semibold text-white">
            {isEdit ? "Редактирование цели" : "Новая финансовая цель"}
          </h2>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleSave}
              disabled={!saveGoal}
              className="inline-flex items-center justify-center rounded-lg bg-emerald-500/20 p-2 text-emerald-300 hover:bg-emerald-500/30 disabled:opacity-40"
              aria-label="Сохранить"
            >
              <Check className="h-5 w-5" />
            </button>
            <button type="button" onClick={onClose} className="rounded-lg p-2 text-slate-500 hover:text-cyan-400" aria-label="Закрыть">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <DragScrollArea axis="y" className="min-h-0 flex-1 p-6 space-y-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="text-xs text-slate-500">Название цели</span>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </label>
            <label className="block">
              <span className="text-xs text-slate-500">Сумма цели (₽)</span>
              <MoneyInput
                value={target}
                onValueChange={setTarget}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-white"
              />
            </label>
          </div>
          <label className="block">
            <span className="text-xs text-slate-500">Описание</span>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </label>
          {account !== undefined && previewGoal ? <BrokerGoalHistoryTable points={brokerGoalHistory(previewGoal, account)}/> : <PlanFactTable
            title="Накопления · план и факт"
            rows={rows}
            granularity={inputGranularity}
            lockPeriod
            expandedYears={expandedYears}
            onToggleYear={(year) => setExpandedYears((prev) => toggleYearInSet(prev, year))}
          />}

          {previewGoal && (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-400">Предпросмотр</h3>
                <div className="flex gap-1 rounded-lg border border-slate-800 bg-slate-950/60 p-1">
                  {CHART_RANGES.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setChartRange(r.id)}
                      className={`rounded-md px-2 py-1 font-mono text-[10px] ${
                        chartRange === r.id ? "bg-cyan-500/20 text-cyan-300" : "text-slate-500"
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="mt-2">
                <GoalChart
                  goal={previewGoal}
                  account={account}
                  timeRange={chartRange}
                  height={240}
                  remountKey={`editor-${chartRange}-${rows.length}-${inputGranularity}`}
                />
              </div>
            </div>
          )}
        </DragScrollArea>
      </div>
    </div>
  );

  return createPortal(modal, document.body);
}
