import { formatRub } from "../../utils/format";

interface OffsetDonutTooltipProps {
  active?: boolean;
  payload?: Array<{ name?: string; value?: number; color?: string }>;
  coordinate?: { x?: number; y?: number };
}

/**
 * Подсказка для donut с выносной линией — не перекрывает диаграмму.
 * Фон: тёмный, 30% непрозрачности (70% прозрачности).
 */
export function OffsetDonutTooltip({ active, payload, coordinate }: OffsetDonutTooltipProps) {
  if (!active || !payload?.length || !coordinate?.x || !coordinate?.y) return null;

  const entry = payload[0];
  const name = entry.name ?? "";
  const value = entry.value ?? 0;
  const cx = coordinate.x;
  const cy = coordinate.y;

  const tipX = cx + 72;
  const tipY = cy - 36;
  const boxW = 128;
  const boxH = 52;

  return (
    <g pointerEvents="none">
      <line
        x1={cx}
        y1={cy}
        x2={tipX}
        y2={tipY + boxH / 2}
        stroke="rgba(148, 163, 184, 0.55)"
        strokeWidth={1}
        strokeDasharray="3 2"
      />
      <rect
        x={tipX}
        y={tipY}
        width={boxW}
        height={boxH}
        rx={10}
        fill="rgba(16, 19, 26, 0.3)"
        stroke="rgba(100, 116, 139, 0.45)"
        strokeWidth={1}
      />
      <text x={tipX + 10} y={tipY + 18} fill="#e2e8f0" fontSize={11} fontWeight={600}>
        {name.length > 14 ? `${name.slice(0, 13)}…` : name}
      </text>
      <text x={tipX + 10} y={tipY + 36} fill="#94a3b8" fontSize={11} fontFamily="monospace">
        {formatRub(value)}
      </text>
    </g>
  );
}
