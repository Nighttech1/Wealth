import { useValuation } from "../../context/ValuationContext";
import { useDirectorValues, mergePeriods } from "../../services/directorValues";
import { useState } from "react";
import { Pencil, Target } from "lucide-react";
import { usePortfolio } from "../../context/PortfolioContext";
import type { FinancialGoal } from "../../data/mockFinancialGoals";
import { estimateGoalTargetDate } from "../../utils/goalChart";
import { DragScrollArea } from "../ui/DragScrollArea";
import { GreenFab } from "../ui/GreenFab";
import { GoalEditorModal } from "./GoalEditorModal";
import { GoalModal } from "./GoalModal";

import { goalPurpose, goalSource, type Balance } from "./BankBalances";

export function FinancialGoalsBlock({sources=[]}:{sources?:Balance[];refresh?:()=>void}) {
  const {money:formatRub}=useValuation();
  const { goals, addGoal, updateGoal } = usePortfolio();
  const [selectedGoal, setSelectedGoal] = useState<FinancialGoal | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<FinancialGoal | null>(null);

  const displayed=[...goals];
  for(const [key,title] of [["mortgage","Ипотека"],["car","На машину"]]) {
    if(sources.some(s=>s.origin==="broker") && !displayed.some(g=>goalPurpose(g.title)===key))
      displayed.push({id:"linked-"+key,title,saved:0,target:0,history:[]});
  }
  const values = useDirectorValues();
  const valued=displayed.map(base=>{
    const entries = values.filter(v=>v.scope==="goal" && v.target===base.id);
    const history = mergePeriods(base.history,entries,{granularity:"month",period:"",plan:0,fact:0});
    const g = {...base, history, saved:entries.some(v=>v.metric==="fact") ? history.reduce((sum,r)=>sum+r.fact,0) : base.saved};
    const source=goalSource(g.title,sources);
    return source?{...g,saved:Number(source.amount)}:g;
  });
  const openCreate = () => {
    setEditingGoal(null);
    setEditorOpen(true);
  };

  const openEdit = (goal: FinancialGoal) => {
    setEditingGoal(goal);
    setEditorOpen(true);
  };

  const closeEditor = () => {
    setEditorOpen(false);
    setEditingGoal(null);
  };

  return (
    <>
      <section aria-label="Финансовые цели" className="flex w-full min-w-0 flex-col gap-3 overflow-visible">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Target className="h-4 w-4 text-cyan-400" aria-hidden />
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Финансовые цели
            </p>
          </div>
          <GreenFab label="Добавить цель" onClick={openCreate} />
        </div>
        <DragScrollArea
          axis="x"
          className="-mx-1 flex gap-3 overflow-x-auto overflow-y-visible px-1 py-4"
        >
          {valued.map((goal) => {
            const source=goalSource(goal.title,sources);
            const remaining = Math.max(0, goal.target - goal.saved);
            const pct = goal.target>0 ? Math.min(100, Math.max(0,goal.saved / goal.target * 100)) : 0;
            return (
              <div
                key={goal.id}
                className="relative min-w-[280px] shrink-0 rounded-xl border border-slate-800/80 bg-white/5 backdrop-blur-md transition hover:border-cyan-500/40 hover:bg-slate-800/60 hover:shadow-glow-sm"
              >
                <button
                  type="button"
                  data-no-drag-scroll
                  onClick={() => openEdit(goal)}
                  className="absolute right-3 top-3 z-10 rounded-md p-1.5 text-cyan-400/90 transition hover:bg-cyan-500/15 hover:text-cyan-300"
                  aria-label={`Изменить цель ${goal.title}`}
                >
                  <Pencil className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => goal.target>0 ? setSelectedGoal(goal) : openEdit(goal)}
                  className="w-full cursor-pointer rounded-xl px-5 py-4 pt-9 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-500/60"
                >
                  <p className="pr-16 text-sm font-medium text-slate-200">{goal.title}</p>
                  {source && <p data-goal-source={source.id} className="mt-1 text-xs text-cyan-300">{source.name}</p>}
                  {goal.description && (
                    <p className="mt-1 line-clamp-2 text-xs text-slate-500">{goal.description}</p>
                  )}
                  <p data-goal-balance={source?.id} className="mt-2 font-mono text-sm text-emerald-400/90">
                    {!source && goal.id.startsWith("linked-")?"Остаток не получен":formatRub(goal.saved)}
                  </p>
                  <p className="font-mono text-xs text-slate-500">
                    {goal.target>0 ? "Осталось "+formatRub(remaining) : "Указать целевую сумму"}
                  </p>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full rounded-full bg-cyan-500/80"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  {(() => {
                    const targetDate = estimateGoalTargetDate(goal);
                    if (!targetDate) return null;
                    return (
                      <p className="mt-2 text-xs text-slate-500">
                        План: <span className="text-cyan-400/90">{targetDate}</span>
                      </p>
                    );
                  })()}
                </button>

              </div>
            );
          })}
        </DragScrollArea>
      </section>
      <GoalModal
        goal={valued.find(g=>g.id===selectedGoal?.id) ?? selectedGoal}
        onClose={() => setSelectedGoal(null)}
        onEdit={(g) => {
          setSelectedGoal(null);
          openEdit(g);
        }}
      />
      <GoalEditorModal
        open={editorOpen}
        initialGoal={editingGoal}
        onClose={closeEditor}
        onSave={(g) => {
          if (goals.some(old=>old.id===g.id)) updateGoal(g);
          else addGoal(g);
          closeEditor();
        }}
      />
    </>
  );
}
