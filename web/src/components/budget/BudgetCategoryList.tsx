import type { BudgetLineItem } from "../../types/budget";
import { formatRub } from "../../utils/format";
import { DragScrollArea } from "../ui/DragScrollArea";

interface BudgetCategoryListProps {
  title: string;
  items: BudgetLineItem[];
  barColor?: string;
}

export function BudgetCategoryList({
  title,
  items,
  barColor = "bg-cyan-500",
}: BudgetCategoryListProps) {
  return (
    <div>
      <h3 className="text-sm font-semibold text-slate-300">{title}</h3>
      <DragScrollArea axis="y" role="list" className="mt-3 flex max-h-[min(50vh,420px)] flex-col gap-3">
        {items.map((item) => {
          const pct = item.limit > 0 ? (item.actual / item.limit) * 100 : 0;
          const over = pct > 100;
          return (
            <div
              key={item.id}
              role="listitem"
              className="group shrink-0 rounded-xl border border-slate-800/60 bg-white/5 p-3 backdrop-blur-sm transition hover:border-cyan-500/30"
            >
              <div className="flex justify-between gap-2 text-sm">
                <span className="text-slate-200 group-hover:text-white">
                  {item.name}
                </span>
                <span className="font-mono text-slate-300">
                  {formatRub(item.actual)}
                </span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full rounded-full transition-all ${over ? "bg-rose-500" : barColor}`}
                  style={{ width: `${Math.min(pct, 100)}%` }}
                />
              </div>
              <p className="mt-1 font-mono text-xs text-slate-500">
                Лимит {formatRub(item.limit)}
                {over ? " · превышение" : ` · ${Math.round(pct)}%`}
              </p>
            </div>
          );
        })}
      </DragScrollArea>
    </div>
  );
}
