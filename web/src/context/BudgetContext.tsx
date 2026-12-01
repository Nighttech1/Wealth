import { useDirectorValues } from "../services/directorValues";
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
  BUDGET_AVAILABLE_YEARS,
  getBudgetRowsForYear,
  migrateBudgetMonths,
  type BudgetTableRow,
} from "../data/budget2025";
import type { ScheduledTransaction } from "../types/budget";
import { mergeBudgetRows } from "../services/aiAssistant";
import { cleanBudgetExamples } from "../utils/budgetDemoCleanup";
import { ensurePlanSnapshot, loadPlanSnapshots, savePlanSnapshots } from "../utils/budgetPlanSnapshots";
import { getCurrentBudgetContext } from "../utils/budgetMonth";
import { markUserDataInitialized } from "../services/appBackup";
import { useAppRestore } from "./AppRestoreContext";
import {
  addLineUnderRow,
  addSubLineUnderRow,
  renameBudgetRow,
} from "../utils/budgetRowOps";
import { recalculateBudgetRollups } from "../utils/budgetRollups";

import { budgetLayout, type DeletedCategories, catalogEndpoint, watchFinanceChanges, type BudgetCategory } from "../services/budgetCatalog";

const STORAGE_KEY = "finance-budget-store";
const UPCOMING_KEY = "finance-budget-upcoming";

import type {RowOrder} from "../utils/budgetRowOrder";

interface BudgetStore {
  orderByYear?: Record<string, RowOrder>;
  years: number[];
  rowsByYear: Record<string, BudgetTableRow[]>;
}

function cloneRows(rows: BudgetTableRow[]): BudgetTableRow[] {
  return rows.map((r) => ({ ...r, months: [...r.months] }));
}

function templateStore(): BudgetStore {
  const years = [...BUDGET_AVAILABLE_YEARS];
  const rowsByYear: Record<string, BudgetTableRow[]> = {};
  for (const y of years) {
    rowsByYear[String(y)] = cloneRows(getBudgetRowsForYear(y));
  }
  return { years, rowsByYear };
}

function loadStore(): BudgetStore {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as BudgetStore;
      if (Array.isArray(parsed.years) && parsed.rowsByYear) {
        const migrated: Record<string, BudgetTableRow[]> = {};
        for (const [y, rows] of Object.entries(parsed.rowsByYear)) {
          migrated[y] = migrateBudgetMonths(rows as BudgetTableRow[]);
        }
        const snapshots = loadPlanSnapshots();
        const clean = cleanBudgetExamples(migrated, snapshots);
        const snapshotsChanged = Object.keys(clean.snapshots).some(key=>clean.snapshots[key]!==snapshots[key]);
        const examplesFound = snapshotsChanged || Object.keys(migrated).some(key=>clean.rowsByYear[key]!==migrated[key]);
        let values = migrated;
        if (examplesFound) {
          // The recovery copy is local to this device and is excluded from finance-* synchronization.
          try {
            const backupKey = "wealth-budget-before-demo-cleanup-v1";
            if (!localStorage.getItem(backupKey)) localStorage.setItem(backupKey,JSON.stringify({store:parsed,snapshots}));
            if (snapshotsChanged) savePlanSnapshots(clean.snapshots);
            values = clean.rowsByYear;
          } catch { /* If device storage is full, retain the original budget. */ }
        }
        return { orderByYear:parsed.orderByYear, years: parsed.years, rowsByYear: Object.fromEntries(
          Object.entries(values).map(([year, rows])=>[year, recalculateBudgetRollups(rows)]),
        ) };
      }
    }
  } catch {
    /* ignore */
  }

  return templateStore();
}

function loadUpcoming(): ScheduledTransaction[] {
  try {
    const raw = localStorage.getItem(UPCOMING_KEY);
    if (raw) return JSON.parse(raw) as ScheduledTransaction[];
  } catch {
    /* ignore */
  }
  return [];
}

interface BudgetContextValue {
  orderByYear?: Record<string, RowOrder>;
  orderSiblings: (parent:string, ids:string[]) => void;
  catalog: BudgetCategory[];
  catalogStatus: string;
  years: number[];
  rowsByYear: Record<string, BudgetTableRow[]>;
  selectedYear: number;
  setSelectedYear: (y: number) => void;
  selectedMonthIndex: number;
  setSelectedMonthIndex: (i: number) => void;
  rows: BudgetTableRow[];
  updateCell: (rowId: string, monthIndex: number, value: number | null) => void;
  applyCellDelta: (
    rowId: string,
    fiscalYear: number,
    monthIndex: number,
    delta: number,
  ) => void;
  updateNote: (rowId: string, note: string) => void;
  applyAiRows: (patch: BudgetTableRow[]) => void;
  restoreRows: (rows: BudgetTableRow[]) => void;
  addYear: (year: number) => void;
  addBudgetLine: (parentRowId: string, label?: string) => void;
  addBudgetSubLine: (parentRowId: string, label?: string) => void;
  renameBudgetRow: (rowId: string, label: string) => void;
  upcoming: ScheduledTransaction[];
  updateUpcoming: (items: ScheduledTransaction[]) => void;
  addUpcoming: () => void;
  removeUpcoming: (id: string) => void;
}

const BudgetContext = createContext<BudgetContextValue | null>(null);

export function BudgetProvider({ children }: { children: ReactNode }) {
  const [rawStore, setStore] = useState<BudgetStore>(loadStore);
  const [catalog, setCatalog] = useState<BudgetCategory[]>([]);
  const [deleted, setDeleted] = useState<DeletedCategories>({});
  const [catalogStatus, setCatalogStatus] = useState("Загрузка категорий…");
  useEffect(() => {
    let current: AbortController;
    async function refresh() {
      current?.abort();
      const request = current = new AbortController();
      try {
        const response = await fetch(catalogEndpoint, { signal: request.signal, cache: "no-store" });
        if (!response.ok) throw Error();
        const data = await response.json();
        if (!request.signal.aborted) {
          const overrides = new Set<string>(data.updated_ids);
          const inactive = new Set<string>(data.inactive_default_ids);
          setCatalog((data.categories as BudgetCategory[]).map(entry => ({ ...entry, customized: overrides.has(entry.id), inactive: inactive.has(entry.id) })));
          setDeleted(data.deleted ?? {});
          setCatalogStatus("");
        }
      } catch { if (!request.signal.aborted) setCatalogStatus("Не удалось загрузить категории."); }
    }
    void refresh();
    const unsubscribe = watchFinanceChanges(refresh);
    return () => { current?.abort(); unsubscribe(); };
  }, []);
  const director = useDirectorValues();
  const store = useMemo(() => {
    const plans = new Map(director.filter(v => v.scope === "budget" && v.metric === "plan")
      .map(v => [v.target + "/" + v.month, v.cleared ? null : v.amount]));
    const rowsByYear = Object.fromEntries(Object.entries(rawStore.rowsByYear).map(([year, rows]) => {
      const layout = budgetLayout(rows, catalog, deleted);
      const months = Array.from({length: 12}, (_, i) => i === 11
        ? (Number(year) + 1) + "-01" : year + "-" + String(i + 2).padStart(2, "0"));
      const updated: BudgetTableRow[] = [];
      const ids = new Set(layout.map(row => row.id));
      for (const row of layout) {
        const baseId = row.id.startsWith("plan-") ? row.id.slice(5) : row.id;
        const projected = row.months.map((amount, i) => {
          const key = baseId + "/" + months[i];
          return plans.has(key) ? plans.get(key)! : amount;
        });
        if (row.kind === "group") {
          updated.push(row);
          // A category can gain its first child after the owner sets a monthly plan.
          // Keep its own amount on a leaf so that the group can roll up all its children.
          if (!ids.has("plan-" + row.id) && months.some(m => plans.has(row.id + "/" + m))) {
            updated.push({...row, id:"plan-"+row.id, label:"Основной план", kind:"line",
              indent:row.indent+1, months:months.map(m => plans.get(row.id + "/" + m) ?? null)});
          }
        } else {
          updated.push({...row, months:projected});
        }
      }
      return [year, recalculateBudgetRollups(updated)];
    }));
    return {...rawStore, rowsByYear};
  }, [rawStore, catalog, deleted, director]);
  const [selectedYear, setSelectedYear] = useState(() => {
    const now = new Date();
    const fiscal = now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
    return store.years.includes(fiscal) ? fiscal : store.years[store.years.length - 1] ?? 2026;
  });
  const [selectedMonthIndex, setSelectedMonthIndex] = useState(
    () => getCurrentBudgetContext()?.monthIndex ?? 2,
  );
  const [upcoming, setUpcoming] = useState<ScheduledTransaction[]>(loadUpcoming);
  const { restoreGeneration } = useAppRestore();

  useEffect(() => {
    if (restoreGeneration === 0) return;
    const nextStore = loadStore();
    setStore(nextStore);
    setUpcoming(loadUpcoming());
    const now = new Date();
    const fiscal = now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
    setSelectedYear(nextStore.years.includes(fiscal) ? fiscal : nextStore.years[nextStore.years.length - 1] ?? 2026);
  }, [restoreGeneration]);

  useEffect(() => {
    const ctx = getCurrentBudgetContext();
    if (!ctx) return;
    setSelectedMonthIndex(ctx.monthIndex);
    const yearRows = store.rowsByYear[String(ctx.fiscalYear)];
    if (yearRows) {
      ensurePlanSnapshot(ctx.fiscalYear, ctx.monthIndex, yearRows);
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(rawStore));
      markUserDataInitialized();
    } catch {
      /* ignore */
    }
  }, [rawStore]);

  useEffect(() => {
    try {
      localStorage.setItem(UPCOMING_KEY, JSON.stringify(upcoming));
    } catch {
      /* ignore */
    }
  }, [upcoming]);

  const rows = useMemo(() => {
    const raw =
      store.rowsByYear[String(selectedYear)] ?? cloneRows(getBudgetRowsForYear(selectedYear));
    return recalculateBudgetRollups(raw);
  }, [store, selectedYear]);

  const updateRows = useCallback(
    (year: number, nextRows: BudgetTableRow[]) => {
      setStore((prev) => ({
        ...prev,
        rowsByYear: { ...prev.rowsByYear, [String(year)]: nextRows },
      }));
    },
    [],
  );

  const updateCell = useCallback(
    (rowId: string, monthIndex: number, value: number | null) => {
      const raw =
        store.rowsByYear[String(selectedYear)] ?? cloneRows(getBudgetRowsForYear(selectedYear));
      const next = raw.map((r) => {
        if (r.id !== rowId) return r;
        const months = [...r.months];
        months[monthIndex] = value;
        return { ...r, months };
      });
      updateRows(selectedYear, next);
    },
    [store.rowsByYear, selectedYear, updateRows],
  );

  const applyCellDelta = useCallback(
    (rowId: string, fiscalYear: number, monthIndex: number, delta: number) => {
      setStore((prev) => {
        const yearKey = String(fiscalYear);
        const raw =
          budgetLayout(prev.rowsByYear[yearKey] ?? cloneRows(getBudgetRowsForYear(fiscalYear)), catalog, deleted);
        const next = recalculateBudgetRollups(
          raw.map((r) => {
            if (r.id !== rowId) return r;
            const months = [...r.months];
            const cur = months[monthIndex] ?? 0;
            months[monthIndex] = (cur ?? 0) + delta;
            return { ...r, months };
          }),
        );
        return {
          ...prev,
          rowsByYear: { ...prev.rowsByYear, [yearKey]: next },
        };
      });
    },
    [catalog, deleted],
  );

  const updateNote = useCallback(
    (rowId: string, note: string) => {
      const next = rows.map((r) => (r.id === rowId ? { ...r, note } : r));
      updateRows(selectedYear, next);
    },
    [rows, selectedYear, updateRows],
  );

  const applyAiRows = useCallback(
    (patch: BudgetTableRow[]) => {
      setStore((prev) => {
        const yearKey = String(selectedYear);
        const current =
          prev.rowsByYear[yearKey] ?? cloneRows(getBudgetRowsForYear(selectedYear));
        const merged = recalculateBudgetRollups(mergeBudgetRows(current, patch));
        return {
          ...prev,
          rowsByYear: {
            ...prev.rowsByYear,
            [yearKey]: merged,
          },
        };
      });
    },
    [selectedYear],
  );

  const restoreRows = useCallback(
    (snapshot: BudgetTableRow[]) => {
      updateRows(selectedYear, migrateBudgetMonths(snapshot.map((r) => ({ ...r, months: [...r.months] }))));
    },
    [selectedYear, updateRows],
  );

  const addBudgetLine = useCallback(
    (parentRowId: string, label = "Новая строка") => {
      const raw =
        store.rowsByYear[String(selectedYear)] ?? cloneRows(getBudgetRowsForYear(selectedYear));
      updateRows(selectedYear, addLineUnderRow(raw, parentRowId, label));
    },
    [store.rowsByYear, selectedYear, updateRows],
  );

  const addBudgetSubLine = useCallback(
    (parentRowId: string, label = "Новая строка") => {
      const raw =
        store.rowsByYear[String(selectedYear)] ?? cloneRows(getBudgetRowsForYear(selectedYear));
      updateRows(selectedYear, addSubLineUnderRow(raw, parentRowId, label));
    },
    [store.rowsByYear, selectedYear, updateRows],
  );

  const renameBudgetRowById = useCallback(
    (rowId: string, label: string) => {
      setStore(previous => {
        const key = String(selectedYear);
        const original = previous.rowsByYear[key] ?? getBudgetRowsForYear(selectedYear);
        const raw = original.some(row => row.id === rowId) ? original :
          recalculateBudgetRollups(budgetLayout(original, catalog, deleted));
        return { ...previous, rowsByYear: { ...previous.rowsByYear, [key]: renameBudgetRow(raw, rowId, label) } };
      });
    },
    [selectedYear, catalog, deleted],
  );

  const orderSiblings = useCallback((parent:string, ids:string[]) => {
    setStore(prev => ({...prev, orderByYear:{...prev.orderByYear,
      [selectedYear]:{...prev.orderByYear?.[selectedYear], [parent]:ids},
    }}));
  }, [selectedYear]);

  const addYear = useCallback((year: number) => {
    setStore((prev) => {
      if (prev.years.includes(year)) return prev;
      const template = prev.rowsByYear[String(prev.years[prev.years.length - 1]!)] ??
        cloneRows(getBudgetRowsForYear(year));
      const blank = template.map((r) => ({
        ...r,
        months: r.months.map(() => null as number | null),
      }));
      return {
        ...prev, years: [...prev.years, year].sort((a, b) => a - b),
        rowsByYear: { ...prev.rowsByYear, [String(year)]: blank },
      };
    });
    setSelectedYear(year);
  }, []);

  const updateUpcoming = useCallback((items: ScheduledTransaction[]) => {
    setUpcoming(items);
  }, []);

  const addUpcoming = useCallback(() => {
    setUpcoming((prev) => [
      ...prev,
      {
        id: `tx-${Date.now()}`,
        title: "Новая операция",
        amount: -10_000,
        daysUntil: 7,
        type: "expense",
      },
    ]);
  }, []);

  const removeUpcoming = useCallback((id: string) => {
    setUpcoming((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const value = useMemo(
    () => ({
      catalog, catalogStatus, orderByYear:store.orderByYear, orderSiblings,
      years: store.years,
      rowsByYear: store.rowsByYear,
      selectedYear,
      setSelectedYear,
      selectedMonthIndex,
      setSelectedMonthIndex,
      rows,
      updateCell,
      applyCellDelta,
      updateNote,
      applyAiRows,
      restoreRows,
      addYear,
      addBudgetLine,
      addBudgetSubLine,
      renameBudgetRow: renameBudgetRowById,
      upcoming,
      updateUpcoming,
      addUpcoming,
      removeUpcoming,
    }),
    [orderSiblings, store.orderByYear,
      catalog, catalogStatus, store.years,
      store.rowsByYear,
      selectedYear,
      selectedMonthIndex,
      rows,
      updateCell,
      applyCellDelta,
      updateNote,
      applyAiRows,
      restoreRows,
      addYear,
      addBudgetLine,
      addBudgetSubLine,
      renameBudgetRowById,
      upcoming,
      updateUpcoming,
      addUpcoming,
      removeUpcoming,
    ],
  );

  return <BudgetContext.Provider value={value}>{children}</BudgetContext.Provider>;
}

export function useBudget(): BudgetContextValue {
  const ctx = useContext(BudgetContext);
  if (!ctx) throw new Error("useBudget must be used within BudgetProvider");
  return ctx;
}
