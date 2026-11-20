import { GripVertical } from "lucide-react";
import { usePortfolio } from "../../context/PortfolioContext";

export function WidgetMoveButton() {
  const { layoutEditMode, setLayoutEditMode } = usePortfolio();

  return (
    <button
      type="button"
      onClick={() => setLayoutEditMode(!layoutEditMode)}
      className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition ${
        layoutEditMode
          ? "border-cyan-500/50 bg-cyan-500/15 text-cyan-300"
          : "border-slate-700 bg-slate-900/80 text-slate-500 hover:text-cyan-400"
      }`}
      title="Перетащите виджет на новое место"
      aria-label="Перенести виджет"
    >
      <GripVertical className="h-4 w-4" />
    </button>
  );
}
