import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  ASSETS_SNAPSHOT_STORAGE_KEY,
  loadSnapshots,
  mergeSnapshotStore,
  saveSnapshotStore,
  snapshotPortfolioMonth,
  syncSnapshotsFromPortfolio,
  type SnapshotStore,
} from "../utils/assetDynamicsSnapshots";
import {
  applyAssetValuePatch,
  snapshotPatchForAssetValues,
  syncPortfolioFromSnapshotPatch,
} from "../utils/portfolioSync";
import { deleteAssetDetail } from "../utils/assetDetailStore";
import { markUserDataInitialized } from "../services/appBackup";
import { shouldUseDemoSeedData } from "../utils/userDataGuard";
import { useAppRestore } from "./AppRestoreContext";
import { mockFinancialGoals, type FinancialGoal } from "../data/mockFinancialGoals";
import { mockPortfolio } from "../data/mockAssets";
import { iconForCategory, iconForItem } from "../data/categoryIcons";
import type { AssetCategory, AssetItem, PortfolioSummary } from "../types/asset";
import type { WidgetLayoutConfig } from "../types/widgetLayout";
import { isValidWidgetLayoutStore, layoutForWidget } from "../utils/widgetLayout";

const WIDGET_ORDER_KEY = "finance-widget-order";
const WIDGET_LAYOUT_KEY = "finance-widget-layout";
const VISIBLE_CATS_KEY = "finance-visible-categories";
const GOALS_KEY = "finance-goals";
const PORTFOLIO_KEY = "finance-portfolio";

export type WidgetId = "allocation" | `category-${string}`;

function defaultWidgetOrder(categories: AssetCategory[]): WidgetId[] {
  return ["allocation", ...categories.map((c) => `category-${c.id}` as WidgetId)];
}

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw) as T;
  } catch {
    /* ignore */
  }
  return fallback;
}

function saveJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

function isValidPortfolio(value: unknown): value is PortfolioSummary {
  if (!value || typeof value !== "object") return false;
  const p = value as PortfolioSummary;
  return Array.isArray(p.categories) && typeof p.netWorthRub === "number";
}

/** Иконки Lucide нельзя хранить в JSON — всегда восстанавливаем по id */
function enrichPortfolio(p: PortfolioSummary): PortfolioSummary {
  const categories = (p.categories ?? []).map((c) => ({
    ...c,
    items: (c.items ?? []).map((item) => ({
      ...item,
      icon: iconForItem(item.id),
    })),
  }));
  const netWorthRub =
    typeof p.netWorthRub === "number"
      ? p.netWorthRub
      : categories.reduce((s, c) => s + (c.totalRub ?? 0), 0);
  return {
    netWorthRub,
    changePercent: p.changePercent ?? 0,
    currency: p.currency ?? "RUB",
    categories,
  };
}

function emptyPortfolio(): PortfolioSummary {
  return enrichPortfolio({
    netWorthRub: 0,
    changePercent: 0,
    currency: "RUB",
    categories: [],
  });
}

function loadPortfolio(): PortfolioSummary {
  try {
    const raw = localStorage.getItem(PORTFOLIO_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (isValidPortfolio(parsed)) return enrichPortfolio(parsed);
    }
  } catch {
    /* ignore */
  }
  return shouldUseDemoSeedData() ? enrichPortfolio(mockPortfolio) : emptyPortfolio();
}

function loadGoals(): FinancialGoal[] {
  const stored = loadJson<FinancialGoal[] | null>(GOALS_KEY, null);
  if (stored) return stored;
  return shouldUseDemoSeedData() ? mockFinancialGoals : [];
}

/** Без icon — иначе JSON.stringify ломает компоненты и при загрузке падает React */
function portfolioForStorage(p: PortfolioSummary) {
  return {
    ...p,
    categories: p.categories.map((c) => ({
      ...c,
      items: c.items.map(({ icon: _icon, ...item }) => item),
    })),
  };
}

interface PortfolioContextValue {
  portfolio: PortfolioSummary;
  goals: FinancialGoal[];
  widgetOrder: WidgetId[];
  visibleCategoryIds: Set<string>;
  layoutEditMode: boolean;
  setLayoutEditMode: (v: boolean) => void;
  reorderWidgets: (fromIndex: number, toIndex: number) => void;
  setCategoryVisible: (categoryId: string, visible: boolean) => void;
  addGoal: (goal: FinancialGoal) => void;
  updateGoal: (goal: FinancialGoal) => void;
  deleteGoal: (goalId: string) => void;
  addCategory: (category: AssetCategory) => void;
  updateCategory: (categoryId: string, patch: Partial<Pick<AssetCategory, "title" | "color">>) => void;
  deleteCategory: (categoryId: string) => void;
  widgetLayouts: Record<string, WidgetLayoutConfig>;
  getWidgetLayout: (widgetId: string) => WidgetLayoutConfig;
  setWidgetLayout: (widgetId: string, layout: WidgetLayoutConfig) => void;
  setAssetKind: (categoryId: string, itemId: string, kind: string) => void;
  addAsset: (categoryId: string, item: AssetItem) => void;
  deleteAsset: (categoryId: string, assetId: string) => void;
  updateAssetValues: (values: Record<string, number>) => void;
  syncFromSnapshotPatch: (patch: SnapshotStore) => void;
  portfolioRevision: number;
  assetDetailsRevision: number;
  touchAssetDetails: () => void;
  visibleCategories: AssetCategory[];
  orderedWidgetIds: WidgetId[];
}

const PortfolioContext = createContext<PortfolioContextValue | null>(null);

export function PortfolioProvider({ children }: { children: ReactNode }) {
  const initial = loadPortfolio();
  const [portfolio, setPortfolio] = useState<PortfolioSummary>(initial);
  const [goals, setGoals] = useState<FinancialGoal[]>(loadGoals);
  const [widgetOrder, setWidgetOrder] = useState<WidgetId[]>(() =>
    loadJson(WIDGET_ORDER_KEY, defaultWidgetOrder(initial.categories)),
  );
  const [visibleCategoryIds, setVisibleCategoryIds] = useState<Set<string>>(() => {
    const arr = loadJson<string[] | null>(VISIBLE_CATS_KEY, null);
    if (arr) return new Set(arr);
    return new Set(initial.categories.map((c) => c.id));
  });
  const [layoutEditMode, setLayoutEditMode] = useState(false);
  const [widgetLayouts, setWidgetLayouts] = useState<Record<string, WidgetLayoutConfig>>(() =>
    loadJson(WIDGET_LAYOUT_KEY, {}),
  );
  const [portfolioRevision, setPortfolioRevision] = useState(0);
  const [assetDetailsRevision, setAssetDetailsRevision] = useState(0);
  const { restoreGeneration } = useAppRestore();

  useEffect(() => {
    if (restoreGeneration === 0) return;
    const nextPortfolio = loadPortfolio();
    setPortfolio(nextPortfolio);
    setGoals(loadGoals());
    setWidgetOrder(loadJson(WIDGET_ORDER_KEY, defaultWidgetOrder(nextPortfolio.categories)));
    const visibleArr = loadJson<string[] | null>(VISIBLE_CATS_KEY, null);
    setVisibleCategoryIds(
      new Set(visibleArr ?? nextPortfolio.categories.map((c) => c.id)),
    );
    const layouts = loadJson<Record<string, WidgetLayoutConfig>>(WIDGET_LAYOUT_KEY, {});
    setWidgetLayouts(isValidWidgetLayoutStore(layouts) ? layouts : {});
    setPortfolioRevision((v) => v + 1);
    setAssetDetailsRevision((v) => v + 1);
  }, [restoreGeneration]);

  const bumpPortfolioRevision = useCallback(() => {
    setPortfolioRevision((v) => v + 1);
  }, []);

  const touchAssetDetails = useCallback(() => {
    setAssetDetailsRevision((v) => v + 1);
  }, []);

  useEffect(() => {
    syncSnapshotsFromPortfolio(portfolio.categories, new Date(), ASSETS_SNAPSHOT_STORAGE_KEY);
  }, [portfolio]);

  const reorderWidgets = useCallback(
    (fromIndex: number, toIndex: number) => {
      setWidgetOrder((prev) => {
        const next = [...prev];
        const [removed] = next.splice(fromIndex, 1);
        next.splice(toIndex, 0, removed);
        try {
          localStorage.setItem(WIDGET_ORDER_KEY, JSON.stringify(next));
        } catch {
          /* ignore */
        }
        return next;
      });
    },
    [],
  );

  const setCategoryVisible = useCallback((categoryId: string, visible: boolean) => {
    setVisibleCategoryIds((prev) => {
      const next = new Set(prev);
      if (visible) next.add(categoryId);
      else next.delete(categoryId);
      try {
        localStorage.setItem(VISIBLE_CATS_KEY, JSON.stringify([...next]));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  const persistGoals = useCallback((next: FinancialGoal[]) => {
    saveJson(GOALS_KEY, next);
  }, []);

  const persistPortfolio = useCallback((next: PortfolioSummary) => {
    saveJson(PORTFOLIO_KEY, portfolioForStorage(next));
    markUserDataInitialized();
  }, []);

  const addGoal = useCallback(
    (goal: FinancialGoal) => {
      setGoals((prev) => {
        const next = [...prev, goal];
        persistGoals(next);
        return next;
      });
    },
    [persistGoals],
  );

  const updateGoal = useCallback(
    (goal: FinancialGoal) => {
      setGoals((prev) => {
        const next = prev.map((g) => (g.id === goal.id ? goal : g));
        persistGoals(next);
        return next;
      });
    },
    [persistGoals],
  );

  const deleteGoal = useCallback(
    (goalId: string) => {
      setGoals((prev) => {
        const next = prev.filter((g) => g.id !== goalId);
        persistGoals(next);
        return next;
      });
    },
    [persistGoals],
  );

  const getWidgetLayout = useCallback(
    (widgetId: string) => layoutForWidget(widgetId, widgetLayouts),
    [widgetLayouts],
  );

  const setWidgetLayout = useCallback((widgetId: string, layout: WidgetLayoutConfig) => {
    setWidgetLayouts((prev) => {
      const next = { ...prev, [widgetId]: layout };
      saveJson(WIDGET_LAYOUT_KEY, next);
      return next;
    });
  }, []);

  const updateCategory = useCallback(
    (categoryId: string, patch: Partial<Pick<AssetCategory, "title" | "color">>) => {
      setPortfolio((prev) => {
        const categories = prev.categories.map((c) =>
          c.id === categoryId ? { ...c, ...patch } : c,
        );
        const next = { ...prev, categories };
        persistPortfolio(next);
        return next;
      });
    },
    [persistPortfolio],
  );

  const addCategory = useCallback((category: AssetCategory) => {
    setPortfolio((prev) => {
      const next = {
        ...prev,
        categories: [...prev.categories, { ...category, items: category.items ?? [] }],
      };
      persistPortfolio(next);
      return next;
    });
    const wid = `category-${category.id}` as WidgetId;
    setWidgetOrder((prev) => {
      const next = prev.includes(wid) ? prev : [...prev, wid];
      try {
        localStorage.setItem(WIDGET_ORDER_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
    setVisibleCategoryIds((vis) => {
      const n = new Set(vis);
      n.add(category.id);
      try {
        localStorage.setItem(VISIBLE_CATS_KEY, JSON.stringify([...n]));
      } catch {
        /* ignore */
      }
      return n;
    });
  }, []);

  const deleteCategory = useCallback(
    (categoryId: string) => {
      setPortfolio((prev) => {
        const categories = prev.categories.filter((c) => c.id !== categoryId);
        const netWorthRub = categories.reduce((s, c) => s + c.totalRub, 0);
        const next = { ...prev, categories, netWorthRub };
        persistPortfolio(next);
        return next;
      });
      const wid = `category-${categoryId}` as WidgetId;
      setWidgetOrder((prev) => {
        const next = prev.filter((id) => id !== wid);
        saveJson(WIDGET_ORDER_KEY, next);
        return next;
      });
      setVisibleCategoryIds((vis) => {
        const n = new Set(vis);
        n.delete(categoryId);
        saveJson(VISIBLE_CATS_KEY, [...n]);
        return n;
      });
    },
    [persistPortfolio],
  );

  const setAssetKind = useCallback((categoryId: string, itemId: string, kind: string) => {
    setPortfolio(prev => {
      const categories = prev.categories.map(c => c.id !== categoryId ? c : { ...c,
        items: c.items.map(item => item.id === itemId ? { ...item, assetKind: kind || undefined } : item),
      });
      const next = { ...prev, categories };
      persistPortfolio(next);
      return next;
    });
  }, [persistPortfolio]);

  const addAsset = useCallback(
    (categoryId: string, item: AssetItem) => {
      setPortfolio((prev) => {
        const categories = prev.categories.map((c) => {
          if (c.id !== categoryId) return c;
          const items = [...c.items, { ...item, enteredByOwner: true }];
          const totalRub = items.reduce((s, i) => s + i.valueRub, 0);
          return { ...c, items, totalRub };
        });
        const netWorthRub = categories.reduce((s, c) => s + c.totalRub, 0);
        const next = { ...prev, categories, netWorthRub };
        persistPortfolio(next);
        return next;
      });
    },
    [persistPortfolio],
  );

  const deleteAsset = useCallback(
    (categoryId: string, assetId: string) => {
      setPortfolio((prev) => {
        const categories = prev.categories.map((c) => {
          if (c.id !== categoryId) return c;
          const items = c.items.filter((i) => i.id !== assetId);
          const totalRub = items.reduce((s, i) => s + i.valueRub, 0);
          return { ...c, items, totalRub };
        });
        const netWorthRub = categories.reduce((s, c) => s + c.totalRub, 0);
        const next = { ...prev, categories, netWorthRub };
        persistPortfolio(next);
        deleteAssetDetail(assetId);
        return next;
      });
    },
    [persistPortfolio],
  );

  const updateAssetValues = useCallback(
    (values: Record<string, number>) => {
      if (Object.keys(values).length === 0) return;
      const snapPatch = snapshotPatchForAssetValues(values);
      const mergedSnaps = mergeSnapshotStore(loadSnapshots(ASSETS_SNAPSHOT_STORAGE_KEY), snapPatch);
      saveSnapshotStore(mergedSnaps, ASSETS_SNAPSHOT_STORAGE_KEY);
      setPortfolio((prev) => {
        const next = applyAssetValuePatch(prev, values);
        persistPortfolio(next);
        snapshotPortfolioMonth(next.categories, new Date(), ASSETS_SNAPSHOT_STORAGE_KEY);
        return next;
      });
      bumpPortfolioRevision();
    },
    [persistPortfolio, bumpPortfolioRevision],
  );

  const syncFromSnapshotPatch = useCallback(
    (patch: SnapshotStore) => {
      const mergedSnaps = mergeSnapshotStore(loadSnapshots(ASSETS_SNAPSHOT_STORAGE_KEY), patch);
      saveSnapshotStore(mergedSnaps, ASSETS_SNAPSHOT_STORAGE_KEY);
      setPortfolio((prev) => {
        const next = syncPortfolioFromSnapshotPatch(prev, patch);
        persistPortfolio(next);
        snapshotPortfolioMonth(next.categories, new Date(), ASSETS_SNAPSHOT_STORAGE_KEY);
        return next;
      });
      bumpPortfolioRevision();
    },
    [persistPortfolio, bumpPortfolioRevision],
  );

  const visibleCategories = useMemo(
    () => portfolio.categories.filter((c) => visibleCategoryIds.has(c.id)),
    [portfolio.categories, visibleCategoryIds],
  );

  const orderedWidgetIds = useMemo(() => {
    const ids = new Set(widgetOrder);
    const merged: WidgetId[] = [...widgetOrder];
    if (!ids.has("allocation")) merged.unshift("allocation");
    for (const c of portfolio.categories) {
      const wid = `category-${c.id}` as WidgetId;
      if (!ids.has(wid)) merged.push(wid);
    }
    return merged.filter((id) => {
      if (id === "allocation") return true;
      const catId = id.replace("category-", "");
      return visibleCategoryIds.has(catId);
    });
  }, [widgetOrder, portfolio.categories, visibleCategoryIds]);

  const value = useMemo(
    () => ({
      portfolio,
      goals,
      widgetOrder,
      visibleCategoryIds,
      layoutEditMode,
      setLayoutEditMode,
      reorderWidgets,
      setCategoryVisible,
      addGoal,
      updateGoal,
      deleteGoal,
      addCategory,
      updateCategory,
      deleteCategory,
      widgetLayouts,
      getWidgetLayout,
      setWidgetLayout,
      setAssetKind,
      addAsset,
      deleteAsset,
      updateAssetValues,
      syncFromSnapshotPatch,
      portfolioRevision,
      assetDetailsRevision,
      touchAssetDetails,
      visibleCategories,
      orderedWidgetIds,
    }),
    [
      portfolio,
      goals,
      widgetOrder,
      visibleCategoryIds,
      layoutEditMode,
      reorderWidgets,
      setCategoryVisible,
      addGoal,
      updateGoal,
      deleteGoal,
      addCategory,
      updateCategory,
      deleteCategory,
      widgetLayouts,
      getWidgetLayout,
      setWidgetLayout,
      setAssetKind,
      addAsset,
      deleteAsset,
      updateAssetValues,
      syncFromSnapshotPatch,
      portfolioRevision,
      assetDetailsRevision,
      touchAssetDetails,
      visibleCategories,
      orderedWidgetIds,
    ],
  );

  return (
    <PortfolioContext.Provider value={value}>{children}</PortfolioContext.Provider>
  );
}

export function usePortfolio(): PortfolioContextValue {
  const ctx = useContext(PortfolioContext);
  if (!ctx) throw new Error("usePortfolio must be used within PortfolioProvider");
  return ctx;
}

export function slugFromTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-zа-яё0-9]+/gi, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 32) || `cat_${Date.now()}`;
}

export { iconForCategory };
