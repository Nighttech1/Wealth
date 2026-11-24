import { useState } from "react";
import { Pencil, Target } from "lucide-react";
import { usePortfolio } from "../../context/PortfolioContext";
import type { FinancialGoal } from "../../data/mockFinancialGoals";
import { formatRub } from "../../utils/format";
import { estimateGoalTargetDate } from "../../utils/goalChart";
import { DragScrollArea } from "../ui/DragScrollArea";
import { GreenFab } from "../ui/GreenFab";
import { GoalEditorModal } from "./GoalEditorModal";
import { GoalModal } from "./GoalModal";

import { goalPurpose, goalSource, stamp, type Balance } from "./BankBalances";
import { useAssetList } from "./AssetListTools";

export function FinancialGoalsBlock({sources=[],refresh}:{sources?:Balance[];refresh?:()=>void}) {
  const { goals, addGoal, updateGoal } = usePortfolio();
  const [selectedGoal, setSelectedGoal] = useState<FinancialGoal | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<FinancialGoal | null>(null);

  const list=useAssetList();
  const [saving,setSaving]=useState(false);
  const [linkError,setLinkError]=useState("");
  async function bindGoal(title:string,source_id:string) {
    setSaving(true);setLinkError("");
    try {
      const res=await fetch("/api/v1/director/tinvest/goal-link",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({purpose:goalPurpose(title),source_id})});
      if(!res.ok) throw Error(res.status===409?"Этот счёт уже выбран для другой цели.":"Не удалось сохранить привязку.");
      refresh?.();
    } catch(e) {setLinkError(e instanceof Error?e.message:"Ошибка связи.");}
    finally {setSaving(false);}
  }
  const displayed=[...goals];
  for(const [key,title] of [["mortgage","Ипотека"],["car","На машину"]]) {
    if(sources.some(s=>s.origin==="broker") && !displayed.some(g=>goalPurpose(g.title)===key))
      displayed.push({id:"linked-"+key,title,saved:0,target:0,history:[]});
  }
  const valued=displayed.map(g=>{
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
      <div className="flex w-full min-w-0 flex-col gap-3 overflow-visible">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Target className="h-4 w-4 text-cyan-400" aria-hidden />
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Финансовые цели
            </p>
          </div>
          <GreenFab label="Добавить цель" onClick={openCreate} />
        </div>
        {linkError && <p role="alert">{linkError}</p>}
        {list.controls}
        <DragScrollArea
          axis="x"
          className="-mx-1 flex gap-3 overflow-x-auto overflow-y-visible px-1 py-4"
        >
          {list.rows(valued,g=>g.title,g=>g.saved).map((goal) => {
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
                  {source && <p data-goal-source={source.id} className="mt-1 text-xs text-cyan-300">{source.name} · {stamp(source.observed_at)} МСК</p>}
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
                {goalPurpose(goal.title) && sources.some(s=>s.origin==="broker") && <label className="block px-5 pb-3 text-xs text-slate-400">
                  Счёт цели
                  <select aria-label={"Счёт цели "+goal.title} disabled={saving} value={source?.purpose?source.id:""} onChange={e=>void bindGoal(goal.title,e.target.value)}
                    className="mt-1 block min-h-9 max-w-full rounded-lg border border-slate-700 bg-slate-950 px-2 text-slate-200">
                    <option value="">{source && !source.purpose?"Авто · "+source.name:"Выбрать автоматически"}</option>
                    {sources.filter(s=>s.origin==="broker").map(s=><option key={s.id} value={s.id}>{s.name} · …{s.id.slice(-4)}</option>)}
                  </select>
                  {!source && <span>Выбери счёт, с которого брать остаток.</span>}
                </label>}
              </div>
            );
          })}
        </DragScrollArea>
      </div>
      <GoalModal
        goal={selectedGoal}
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
