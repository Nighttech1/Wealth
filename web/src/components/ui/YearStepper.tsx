import { ChevronLeft, ChevronRight } from "lucide-react";

interface YearStepperProps {
  year: number;
  onYearChange: (year: number) => void;
  minYear?: number;
  maxYear?: number;
  className?: string;
}

/** Компактный переключатель года: ‹ 2026 › */
export function YearStepper({
  year,
  onYearChange,
  minYear = 2025,
  maxYear = new Date().getFullYear(),
  className = "",
}: YearStepperProps) {
  const canPrev = year > minYear;
  const canNext = year < maxYear;

  return (
    <div
      className={`inline-flex items-center gap-0.5 rounded-lg border border-slate-800 bg-slate-950/60 p-0.5 ${className}`}
      role="group"
      aria-label="Год"
    >
      <button
        type="button"
        disabled={!canPrev}
        onClick={() => onYearChange(year - 1)}
        className="rounded-md p-1 text-slate-500 transition hover:bg-white/5 hover:text-slate-200 disabled:cursor-not-allowed disabled:opacity-30"
        aria-label="Предыдущий год"
      >
        <ChevronLeft className="h-3.5 w-3.5" />
      </button>
      <span className="min-w-[2.75rem] select-none px-1 text-center font-mono text-xs font-medium text-slate-200">
        {year}
      </span>
      <button
        type="button"
        disabled={!canNext}
        onClick={() => onYearChange(year + 1)}
        className="rounded-md p-1 text-slate-500 transition hover:bg-white/5 hover:text-slate-200 disabled:cursor-not-allowed disabled:opacity-30"
        aria-label="Следующий год"
      >
        <ChevronRight className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
