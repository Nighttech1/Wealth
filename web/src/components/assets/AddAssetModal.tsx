import { useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { usePortfolio } from "../../context/PortfolioContext";
import { iconForItem } from "../../data/categoryIcons";
import { MoneyInput } from "../ui/MoneyInput";
import type { AssetCategory } from "../../types/asset";

import { manualAssetKinds } from "./allocationByAssetType";

interface AddAssetModalProps {
  open: boolean;
  category: AssetCategory | null;
  onClose: () => void;
}

export function AddAssetModal({ open, category, onClose }: AddAssetModalProps) {
  const { addAsset } = usePortfolio();
  const [name, setName] = useState("");
  const [valueRub, setValueRub] = useState(0);
  const [kind, setKind] = useState("");
  const [metric, setMetric] = useState("");

  if (!open || !category) return null;

  const save = () => {
    if (!name.trim()) return;
    const id = `asset_${Date.now()}`;
    addAsset(category.id, {
      id,
      name: name.trim(),
      valueRub, assetKind: kind || undefined,
      metric: metric.trim() || "—",
      icon: iconForItem(id),
    });
    setKind("");
    setName("");
    setValueRub(0);
    setMetric("");
    onClose();
  };

  const modal = (
    <div className="fixed inset-0 z-[9998] flex items-center justify-center p-4" role="dialog" aria-modal>
      <button type="button" className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className="glass-card relative z-10 w-full max-w-md p-6 shadow-glow">
        <div className="flex justify-between">
          <h2 className="text-lg font-semibold text-white">Новый актив · {category.title}</h2>
          <button type="button" onClick={onClose} className="text-slate-500 hover:text-cyan-400">
            <X className="h-5 w-5" />
          </button>
        </div>
        <label className="mt-4 block">
          <span className="text-xs text-slate-500">Название</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
          />
        </label>
        <label className="mt-3 block text-sm">Вид актива
          <select className="mt-1 w-full rounded-lg bg-slate-950 px-3 py-2" value={kind} onChange={e => setKind(e.target.value)}>
            <option value="">Определить по названию</option>{manualAssetKinds.map(name => <option key={name}>{name}</option>)}
          </select>
        </label>
        <label className="mt-3 block">
          <span className="text-xs text-slate-500">Стоимость (₽)</span>
          <MoneyInput
            value={valueRub || ""}
            onValueChange={setValueRub}
            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-white"
          />
        </label>
        <label className="mt-3 block">
          <span className="text-xs text-slate-500">Метрика / примечание</span>
          <input
            value={metric}
            onChange={(e) => setMetric(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            placeholder="+5% за месяц"
          />
        </label>
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm text-slate-400">Отмена</button>
          <button type="button" onClick={save} className="rounded-lg bg-emerald-500/20 px-4 py-2 text-sm text-emerald-300">
            Добавить
          </button>
        </div>
      </div>
    </div>
  );

  return createPortal(modal, document.body);
}
