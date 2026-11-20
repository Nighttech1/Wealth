import { Plus } from "lucide-react";

interface GreenFabProps {
  onClick: () => void;
  label: string;
  size?: "sm" | "md";
  /** Овальная кнопка с текстом */
  variant?: "circle" | "pill";
}

export function GreenFab({
  onClick,
  label,
  size = "md",
  variant = "circle",
}: GreenFabProps) {
  const dim = size === "sm" ? "h-8 w-8" : "h-11 w-11";
  const icon = size === "sm" ? "h-4 w-4" : "h-5 w-5";

  if (variant === "pill") {
    return (
      <button
        type="button"
        onClick={onClick}
        className="inline-flex shrink-0 items-center gap-2 rounded-full bg-emerald-500 px-5 py-2.5 text-sm font-medium text-slate-950 shadow-[0_0_20px_rgba(74,222,128,0.45)] transition hover:scale-[1.02] hover:bg-emerald-400"
      >
        <Plus className="h-4 w-4 shrink-0" strokeWidth={2.5} aria-hidden />
        {label}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`${dim} flex shrink-0 items-center justify-center rounded-full bg-emerald-500 text-slate-950 shadow-[0_0_20px_rgba(74,222,128,0.45)] transition hover:scale-105 hover:bg-emerald-400`}
    >
      <Plus className={icon} strokeWidth={2.5} />
    </button>
  );
}
