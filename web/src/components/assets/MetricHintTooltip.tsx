import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { HelpCircle } from "lucide-react";
import type { AssetMetricId } from "../../utils/assetMetrics";
import { ASSET_METRIC_HINTS } from "../../utils/assetMetrics";

interface MetricHintTooltipProps {
  metricId: AssetMetricId;
  enabled: boolean;
}

export function MetricHintTooltip({ metricId, enabled }: MetricHintTooltipProps) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState({ top: 0, left: 0, placement: "top" as "top" | "bottom" });
  const buttonRef = useRef<HTMLButtonElement>(null);
  const tooltipId = useId();

  useEffect(() => {
    if (!open || !buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    const width = Math.min(300, window.innerWidth * 0.7);
    const left = Math.min(
      Math.max(8, rect.left + rect.width / 2 - width / 2),
      window.innerWidth - width - 8,
    );
    const spaceAbove = rect.top;
    const spaceBelow = window.innerHeight - rect.bottom;
    const placement = spaceAbove >= 120 || spaceAbove > spaceBelow ? "top" : "bottom";
    const top =
      placement === "top" ? rect.top - 8 : rect.bottom + 8;
    setCoords({ top, left, placement });
  }, [open]);

  if (!enabled) return null;

  const tooltip =
    open &&
    createPortal(
      <>
        <button
          type="button"
          className="fixed inset-0 z-[100000] cursor-default bg-transparent"
          aria-label="Закрыть подсказку"
          onClick={() => setOpen(false)}
        />
        <div
          id={tooltipId}
          role="tooltip"
          className="fixed z-[100001] rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-xs leading-relaxed text-slate-300 shadow-2xl"
          style={{
            top: coords.placement === "top" ? undefined : coords.top,
            bottom: coords.placement === "top" ? window.innerHeight - coords.top : undefined,
            left: coords.left,
            width: Math.min(300, window.innerWidth * 0.7),
            transform: coords.placement === "top" ? "translateY(-100%)" : undefined,
          }}
        >
          {ASSET_METRIC_HINTS[metricId]}
        </div>
      </>,
      document.body,
    );

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="ml-1.5 inline-flex rounded-full p-0.5 align-middle text-slate-500 hover:text-cyan-400 focus:text-cyan-400 focus:outline-none"
        aria-describedby={open ? tooltipId : undefined}
        aria-expanded={open}
        aria-label="Как считается показатель"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
      >
        <HelpCircle className="h-3.5 w-3.5" />
      </button>
      {tooltip}
    </>
  );
}
