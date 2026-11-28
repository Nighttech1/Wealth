import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Maximize2, Minimize2, Pencil, X } from "lucide-react";
import { DragScrollArea } from "../ui/DragScrollArea";
import type { FinancialGoal } from "../../data/mockFinancialGoals";
import { useValuation } from "../../context/ValuationContext";
import type { GoalTimeRange } from "../../utils/goalChart";
import { buildGoalChartData } from "../../utils/goalChart";
import { GoalChart } from "../charts/GoalChart";

import { brokerGoalHistory, type GoalAccount } from "../../utils/brokerGoalHistory";
import { BrokerGoalHistoryTable } from "./BrokerGoalHistoryTable";

interface GoalModalProps {
  account?: GoalAccount | null;
  goal: FinancialGoal | null;
  onClose: () => void;
  onEdit?: (goal: FinancialGoal) => void;
}

const TIME_RANGES: { id: GoalTimeRange; label: string }[] = [
  { id: "3m", label: "3 мес." },
  { id: "6m", label: "6 мес." },
  { id: "12m", label: "12 мес." },
  { id: "all", label: "Всё" },
];

export function GoalModal({ goal, account, onClose, onEdit }: GoalModalProps) {
  const { money } = useValuation();
  const [expanded, setExpanded] = useState(false);
  const [timeRange, setTimeRange] = useState<GoalTimeRange>("all");

  const goalId = goal?.id;
  useEffect(() => {
    if (!goalId) return;
    setExpanded(false);
    setTimeRange("all");
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [goalId]);

  if (!goal) return null;

  const chartData = account === undefined ? buildGoalChartData(goal, timeRange) : brokerGoalHistory(goal, account);
  const remaining = Math.max(0, goal.target - goal.saved);
  const progress = goal.target > 0 ? Math.max(0, Math.min(100, (goal.saved / goal.target) * 100)) : 0;
  const plannedTotal = chartData
    .filter((p) => p.isFuture && p.plannedMonthly)
    .reduce((s, p) => s + (p.plannedMonthly ?? 0), 0);

  const chartHeight = expanded ? 360 : 240;
  const chartRemountKey = expanded ? "expanded" : "compact";

  const modal = (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="goal-modal-title"
    >
      <button
        type="button"
        className="absolute inset-0 bg-black/75 backdrop-blur-md"
        aria-label="Закрыть фон"
        onClick={onClose}
      />
      <div
        className={`glass-card relative z-10 flex max-h-[92vh] w-full flex-col overflow-hidden shadow-glow ${
          expanded ? "max-w-5xl" : "max-w-lg"
        }`}
      >
        <div className="flex shrink-0 items-center justify-end gap-1 border-b border-slate-800/80 px-4 py-3">
          {onEdit && (
            <button
              type="button"
              onClick={() => onEdit(goal)}
              className="mr-auto rounded-lg p-2 text-cyan-400 transition hover:bg-white/10"
              aria-label="Изменить цель"
            >
              <Pencil className="h-5 w-5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className="rounded-lg p-2 text-slate-500 transition hover:bg-white/10 hover:text-cyan-400"
            aria-label={expanded ? "Свернуть окно" : "Развернуть окно"}
          >
            {expanded ? <Minimize2 className="h-5 w-5" /> : <Maximize2 className="h-5 w-5" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-500 transition hover:bg-white/10 hover:text-cyan-400"
            aria-label="Закрыть"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <DragScrollArea axis="y" className="min-h-0 flex-1 p-6 md:p-8">
          <h2 id="goal-modal-title" className="text-2xl font-bold text-white md:text-3xl">
            {goal.title}
          </h2>
          {goal.description && (
            <p className="mt-2 text-sm text-slate-400">{goal.description}</p>
          )}
          <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3">
              <p className="text-xs text-slate-500">Собрано</p>
              <p className="mt-1 font-mono text-lg text-emerald-400">{account === null ? "—" : money(goal.saved)}</p>
            </div>
            <div className="rounded-xl border border-cyan-500/20 bg-cyan-500/5 p-3">
              <p className="text-xs text-slate-500">Осталось</p>
              <p className="mt-1 font-mono text-lg text-cyan-400">{account === null || !goal.target ? "—" : money(remaining)}</p>
            </div>
            <div className="col-span-2 rounded-xl border border-amber-500/20 bg-amber-500/5 p-3 sm:col-span-1">
              <p className="text-xs text-slate-500">Планируемые поступления</p>
              <p className="mt-1 font-mono text-lg text-amber-200/90">{money(plannedTotal)}</p>
            </div>
          </div>
          <p className="mt-2 font-mono text-xs text-slate-500">
            {goal.target > 0 ? `Цель: ${money(goal.target)}${account === null ? "" : " · " + progress.toFixed(1) + "%"}` : "Целевая сумма пока не указана"}
          </p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-emerald-400"
              style={{ width: `${progress}%` }}
            />
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
              Динамика до цели
            </h3>
            <div className="flex gap-1 rounded-lg border border-slate-800 bg-slate-950/60 p-1" role="group">
              {TIME_RANGES.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setTimeRange(r.id)}
                  className={`rounded-md px-3 py-1 font-mono text-xs transition ${
                    timeRange === r.id
                      ? "bg-cyan-500/20 text-cyan-300"
                      : "text-slate-500 hover:text-slate-300"
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-3">
            <GoalChart
              goal={goal}
              account={account}
              timeRange={timeRange}
              height={chartHeight}
              remountKey={`${chartRemountKey}-${timeRange}`}
            />
          </div>
          <p className="mt-2 text-xs text-slate-500">
            {account === undefined ? "Сплошная заливка — факт; пунктир — план до цели." : "Точки показывают последний известный остаток в каждом месяце. Пунктир учитывает запланированные пополнения."}
          </p>
          {account !== undefined && <BrokerGoalHistoryTable points={chartData}/>}
        </DragScrollArea>
      </div>
    </div>
  );

  return createPortal(modal, document.body);
}
