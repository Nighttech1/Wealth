import { usePortfolio } from "../../context/PortfolioContext";

interface DraggableWidgetShellProps {
  widgetId: string;
  index: number;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}

export function DraggableWidgetShell({
  widgetId: _widgetId,
  index,
  className = "",
  style,
  children,
}: DraggableWidgetShellProps) {
  const { layoutEditMode, reorderWidgets } = usePortfolio();

  const onDragStart = (e: React.DragEvent) => {
    if (!layoutEditMode) {
      e.preventDefault();
      return;
    }
    e.dataTransfer.setData("text/plain", String(index));
    e.dataTransfer.effectAllowed = "move";
  };

  const onDragOver = (e: React.DragEvent) => {
    if (!layoutEditMode) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  };

  const onDrop = (e: React.DragEvent) => {
    if (!layoutEditMode) return;
    e.preventDefault();
    const from = Number(e.dataTransfer.getData("text/plain"));
    if (!Number.isNaN(from) && from !== index) {
      reorderWidgets(from, index);
    }
  };

  return (
    <div
      className={`h-full ${className}`}
      style={style}
      draggable={layoutEditMode}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      <div
        className={`h-full transition-shadow ${
          layoutEditMode
            ? "rounded-2xl ring-2 ring-cyan-400/70 ring-offset-0 shadow-[0_0_24px_rgba(34,211,238,0.25)]"
            : ""
        }`}
      >
        {children}
      </div>
    </div>
  );
}
