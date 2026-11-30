import {useRef, type PointerEvent} from "react";
import {GripVertical} from "lucide-react";

type Props = {rowId:string; label:string; siblings:string[]; move:(ids:string[])=>void};
export function BudgetRowGrip({rowId,label,siblings,move}:Props) {
  const drag = useRef<{start:number; target:HTMLElement|null; after:boolean}|null>(null);
  const clear = () => {
    drag.current?.target?.removeAttribute("data-drop-edge");
    drag.current = null;
  };
  function drop(id:string, after:boolean) {
    if (id === rowId || !siblings.includes(id)) return;
    const ids = siblings.filter(key => key !== rowId);
    ids.splice(ids.indexOf(id)+(after ? 1 : 0),0,rowId);
    move(ids);
  }
  function track(e:PointerEvent<HTMLButtonElement>) {
    const state = drag.current;
    if (!state || Math.abs(e.clientY-state.start)<4 && !state.target) return;
    const region = e.currentTarget.closest<HTMLElement>(".drag-scroll-area");
    if (!region) return;
    const rect = region.getBoundingClientRect();
    if (e.clientY < rect.top+38) region.scrollTop-=18;
    if (e.clientY > Math.min(rect.bottom,window.innerHeight)-28) region.scrollTop+=18;
    const row = document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLElement>("[data-budget-row]");
    state.target?.removeAttribute("data-drop-edge");
    state.target = null;
    if (!row || !region.contains(row) || !siblings.includes(row.dataset.budgetRow!) || row.dataset.budgetRow===rowId) return;
    const box = row.getBoundingClientRect();
    state.after = e.clientY >= box.top+box.height/2;
    state.target = row;
    row.dataset.dropEdge = state.after ? "after" : "before";
  }
  return <button type="button" aria-label={"Переместить "+label}
    title="Перетащи строку или используй стрелки вверх и вниз" className="budget-row-grip"
    onClick={e=>e.stopPropagation()}
    onKeyDown={e=>{
      const direction = e.key==="ArrowUp" ? -1 : e.key==="ArrowDown" ? 1 : 0;
      if (!direction) return;
      e.preventDefault();
      const to = siblings[siblings.indexOf(rowId)+direction];
      if (to) drop(to,direction>0);
    }}
    onPointerDown={e=>{
      if (!e.isPrimary || e.button!==0) return;
      e.stopPropagation();
      drag.current={start:e.clientY,target:null,after:false};
      e.currentTarget.setPointerCapture(e.pointerId);
    }}
    onPointerMove={track}
    onPointerUp={e=>{
      track(e);
      const state = drag.current;
      if (state?.target) drop(state.target.dataset.budgetRow!,state.after);
      clear();
    }}
    onPointerCancel={clear} onLostPointerCapture={clear}>
    <GripVertical size={15} aria-hidden="true"/>
  </button>;
}
