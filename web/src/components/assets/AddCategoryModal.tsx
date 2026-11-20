import { useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { DEFAULT_CATEGORY_COLOR } from "../../data/categoryColorPalette";
import { slugFromTitle, usePortfolio } from "../../context/PortfolioContext";
import type { AssetCategory } from "../../types/asset";
import { CategoryColorPicker } from "../ui/CategoryColorPicker";

interface AddCategoryModalProps {
  open: boolean;
  onClose: () => void;
}

export function AddCategoryModal({ open, onClose }: AddCategoryModalProps) {
  const { addCategory } = usePortfolio();
  const [title, setTitle] = useState("");
  const [color, setColor] = useState(DEFAULT_CATEGORY_COLOR);

  if (!open) return null;

  const save = () => {
    if (!title.trim()) return;
    const id = slugFromTitle(title);
    const cat: AssetCategory = {
      id,
      title: title.trim(),
      totalRub: 0,
      color,
      items: [],
    };
    addCategory(cat);
    setTitle("");
    setColor(DEFAULT_CATEGORY_COLOR);
    onClose();
  };

  const modal = (
    <div className="fixed inset-0 z-[9998] flex items-center justify-center p-4" role="dialog" aria-modal>
      <button type="button" className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className="glass-card relative z-10 w-full max-w-md p-6 shadow-glow">
        <div className="flex justify-between">
          <h2 className="text-lg font-semibold text-white">Новая категория</h2>
          <button type="button" onClick={onClose} className="text-slate-500 hover:text-cyan-400">
            <X className="h-5 w-5" />
          </button>
        </div>
        <label className="mt-4 block">
          <span className="text-xs text-slate-500">Название</span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
            placeholder="Например: Драгоценности"
          />
        </label>
        <div className="mt-4">
          <CategoryColorPicker value={color} onChange={setColor} label="Цвет категории" />
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm text-slate-400">Отмена</button>
          <button type="button" onClick={save} className="rounded-lg bg-emerald-500/20 px-4 py-2 text-sm text-emerald-300">
            Создать
          </button>
        </div>
      </div>
    </div>
  );

  return createPortal(modal, document.body);
}
