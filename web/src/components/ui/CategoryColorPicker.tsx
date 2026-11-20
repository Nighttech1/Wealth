import { CATEGORY_COLOR_PALETTE } from "../../data/categoryColorPalette";

interface CategoryColorPickerProps {
  value: string;
  onChange: (color: string) => void;
  label?: string;
}

export function CategoryColorPicker({ value, onChange, label = "Цвет категории" }: CategoryColorPickerProps) {
  return (
    <div>
      <p className="text-xs text-slate-500">{label}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {CATEGORY_COLOR_PALETTE.map((c) => {
          const selected = value.toLowerCase() === c.toLowerCase();
          const isLight = c === "#ffffff";
          return (
            <button
              key={c}
              type="button"
              onClick={() => onChange(c)}
              className={`h-8 w-8 rounded-full border-2 transition ${
                selected ? "border-cyan-400 scale-110" : "border-transparent hover:border-slate-500"
              } ${isLight ? "ring-1 ring-slate-600" : ""}`}
              style={{ backgroundColor: c }}
              aria-label={`Цвет ${c}`}
              aria-pressed={selected}
            />
          );
        })}
      </div>
      <label className="mt-3 block">
        <span className="text-xs text-slate-500">Свой цвет (HEX)</span>
        <div className="mt-1 flex items-center gap-2">
          <input
            type="color"
            value={value.startsWith("#") && value.length >= 7 ? value.slice(0, 7) : "#22d3ee"}
            onChange={(e) => onChange(e.target.value)}
            className="h-9 w-12 cursor-pointer rounded border border-slate-700 bg-slate-950"
          />
          <input
            type="text"
            value={value}
            onChange={(e) => onChange(e.target.value.trim())}
            className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-white"
            placeholder="#22d3ee"
          />
        </div>
      </label>
    </div>
  );
}
