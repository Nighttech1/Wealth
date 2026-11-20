import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useAppRestore } from "./AppRestoreContext";
import type { ComparisonPeriod } from "../utils/percentChange";
import { DEFAULT_AI_TABLE_PROMPT } from "../data/aiPrompts";
import {
  DEFAULT_AI_API_BASE_URL,
  DEFAULT_AI_UPSTREAM_URL,
  EMBEDDED_AI_API_KEY,
} from "../config/aiConfig";
import {
  DEFAULT_YEAR_FINANCIAL_PARAMS,
  normalizeYearFinancialParams,
  type YearFinancialParams,
} from "../types/yearFinancialParams";

const PERIOD_KEY = "finance-comparison-period";
const YEAR_FINANCIAL_KEY = "finance-year-financial-params";
const AI_KEY = "finance-ai-api-key";
const AI_BASE_KEY = "finance-ai-api-base";
const AI_UPSTREAM_KEY = "finance-ai-upstream-url";
const AI_MODEL_KEY = "finance-ai-model";
const AI_TABLE_PROMPT_KEY = "finance-ai-table-prompt";
const METRIC_HINTS_KEY = "finance-show-metric-hints";

interface SettingsContextValue {
  comparisonPeriod: ComparisonPeriod;
  setComparisonPeriod: (p: ComparisonPeriod) => void;
  showMetricHints: boolean;
  setShowMetricHints: (v: boolean) => void;
  aiApiKey: string;
  setAiApiKey: (key: string) => void;
  aiApiBaseUrl: string;
  setAiApiBaseUrl: (url: string) => void;
  aiUpstreamUrl: string;
  setAiUpstreamUrl: (url: string) => void;
  aiModel: string;
  setAiModel: (model: string) => void;
  aiTablePrompt: string;
  setAiTablePrompt: (prompt: string) => void;
  resetAiTablePrompt: () => void;
  yearFinancialParams: Record<number, YearFinancialParams>;
  setYearFinancialParam: (
    year: number,
    field: keyof YearFinancialParams,
    value: number,
  ) => void;
  addYearFinancialRow: (year: number) => void;
  getYearFinancialParams: (year: number) => YearFinancialParams;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

function loadPeriod(): ComparisonPeriod {
  try {
    const raw = localStorage.getItem(PERIOD_KEY);
    if (
      raw === "month" ||
      raw === "quarter" ||
      raw === "half_year" ||
      raw === "year"
    ) {
      return raw;
    }
  } catch {
    /* ignore */
  }
  return "month";
}

function loadString(key: string, fallback: string): string {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

const LEGACY_UPSTREAM_URLS = new Set([
  "https://api.openai.com/v1",
  "https://openrouter.ai/api/v1",
]);

function loadUpstreamUrl(): string {
  const stored = loadString(AI_UPSTREAM_KEY, DEFAULT_AI_UPSTREAM_URL).replace(/\/$/, "");
  if (LEGACY_UPSTREAM_URLS.has(stored)) {
    return DEFAULT_AI_UPSTREAM_URL;
  }
  return stored || DEFAULT_AI_UPSTREAM_URL;
}

function loadAiModel(): string {
  const stored = loadString(AI_MODEL_KEY, "openai/gpt-4o-mini");
  if (stored === "gpt-4o-mini" || stored === "gpt-4o") {
    return `openai/${stored}`;
  }
  return stored;
}

function loadYearFinancialParams(): Record<number, YearFinancialParams> {
  try {
    const raw = localStorage.getItem(YEAR_FINANCIAL_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, Partial<YearFinancialParams>>;
    const out: Record<number, YearFinancialParams> = {};
    for (const [key, value] of Object.entries(parsed)) {
      const year = Number(key);
      if (Number.isFinite(year)) out[year] = normalizeYearFinancialParams(value);
    }
    return out;
  } catch {
    return {};
  }
}

function loadBool(key: string, fallback: boolean): boolean {
  try {
    const raw = localStorage.getItem(key);
    if (raw === "0") return false;
    if (raw === "1") return true;
  } catch {
    /* ignore */
  }
  return fallback;
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [comparisonPeriod, setPeriodState] = useState<ComparisonPeriod>(loadPeriod);
  const [aiApiKey, setAiKeyState] = useState(() => {
    const stored = loadString(AI_KEY, "");
    if (stored && stored.toLowerCase() !== "proxy") return stored;
    return EMBEDDED_AI_API_KEY !== "proxy" ? EMBEDDED_AI_API_KEY : stored;
  });
  const [aiApiBaseUrl, setAiBaseState] = useState(() =>
    loadString(AI_BASE_KEY, DEFAULT_AI_API_BASE_URL),
  );
  const [aiUpstreamUrl, setAiUpstreamState] = useState(loadUpstreamUrl);
  const [aiModel, setAiModelState] = useState(loadAiModel);
  const [aiTablePrompt, setAiTablePromptState] = useState(() =>
    loadString(AI_TABLE_PROMPT_KEY, DEFAULT_AI_TABLE_PROMPT),
  );
  const [showMetricHints, setHintsState] = useState(() => loadBool(METRIC_HINTS_KEY, true));
  const [yearFinancialParams, setYearFinancialParamsState] = useState(loadYearFinancialParams);
  const { restoreGeneration } = useAppRestore();

  useEffect(() => {
    if (restoreGeneration === 0) return;
    setPeriodState(loadPeriod());
    setAiKeyState(() => {
      const stored = loadString(AI_KEY, "");
      if (stored && stored.toLowerCase() !== "proxy") return stored;
      return EMBEDDED_AI_API_KEY !== "proxy" ? EMBEDDED_AI_API_KEY : stored;
    });
    setAiBaseState(loadString(AI_BASE_KEY, DEFAULT_AI_API_BASE_URL));
    setAiUpstreamState(loadUpstreamUrl());
    setAiModelState(loadAiModel());
    setAiTablePromptState(loadString(AI_TABLE_PROMPT_KEY, DEFAULT_AI_TABLE_PROMPT));
    setHintsState(loadBool(METRIC_HINTS_KEY, true));
    setYearFinancialParamsState(loadYearFinancialParams());
  }, [restoreGeneration]);

  const setComparisonPeriod = useCallback((p: ComparisonPeriod) => {
    setPeriodState(p);
    try {
      localStorage.setItem(PERIOD_KEY, p);
    } catch {
      /* ignore */
    }
  }, []);

  const setAiApiKey = useCallback((key: string) => {
    setAiKeyState(key);
    try {
      localStorage.setItem(AI_KEY, key);
    } catch {
      /* ignore */
    }
  }, []);

  const setAiApiBaseUrl = useCallback((url: string) => {
    setAiBaseState(url);
    try {
      localStorage.setItem(AI_BASE_KEY, url);
    } catch {
      /* ignore */
    }
  }, []);

  const setAiUpstreamUrl = useCallback((url: string) => {
    setAiUpstreamState(url);
    try {
      localStorage.setItem(AI_UPSTREAM_KEY, url);
    } catch {
      /* ignore */
    }
  }, []);

  const setAiModel = useCallback((model: string) => {
    setAiModelState(model);
    try {
      localStorage.setItem(AI_MODEL_KEY, model);
    } catch {
      /* ignore */
    }
  }, []);

  const setAiTablePrompt = useCallback((prompt: string) => {
    setAiTablePromptState(prompt);
    try {
      localStorage.setItem(AI_TABLE_PROMPT_KEY, prompt);
    } catch {
      /* ignore */
    }
  }, []);

  const resetAiTablePrompt = useCallback(() => {
    setAiTablePrompt(DEFAULT_AI_TABLE_PROMPT);
  }, [setAiTablePrompt]);

  const setShowMetricHints = useCallback((v: boolean) => {
    setHintsState(v);
    try {
      localStorage.setItem(METRIC_HINTS_KEY, v ? "1" : "0");
    } catch {
      /* ignore */
    }
  }, []);

  const setYearFinancialParam = useCallback(
    (year: number, field: keyof YearFinancialParams, value: number) => {
      setYearFinancialParamsState((prev) => {
        const current = prev[year] ?? DEFAULT_YEAR_FINANCIAL_PARAMS;
        const next = {
          ...prev,
          [year]: { ...current, [field]: value },
        };
        try {
          localStorage.setItem(YEAR_FINANCIAL_KEY, JSON.stringify(next));
        } catch {
          /* ignore */
        }
        return next;
      });
    },
    [],
  );

  const addYearFinancialRow = useCallback((year: number) => {
    setYearFinancialParamsState((prev) => {
      const next = {
        ...prev,
        [year]: prev[year] ?? { ...DEFAULT_YEAR_FINANCIAL_PARAMS },
      };
      try {
        localStorage.setItem(YEAR_FINANCIAL_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  const getYearFinancialParams = useCallback(
    (year: number): YearFinancialParams =>
      yearFinancialParams[year] ?? DEFAULT_YEAR_FINANCIAL_PARAMS,
    [yearFinancialParams],
  );

  const value = useMemo(
    () => ({
      comparisonPeriod,
      setComparisonPeriod,
      showMetricHints,
      setShowMetricHints,
      aiApiKey,
      setAiApiKey,
      aiApiBaseUrl,
      setAiApiBaseUrl,
      aiUpstreamUrl,
      setAiUpstreamUrl,
      aiModel,
      setAiModel,
      aiTablePrompt,
      setAiTablePrompt,
      resetAiTablePrompt,
      yearFinancialParams,
      setYearFinancialParam,
      addYearFinancialRow,
      getYearFinancialParams,
    }),
    [
      comparisonPeriod,
      setComparisonPeriod,
      showMetricHints,
      setShowMetricHints,
      aiApiKey,
      setAiApiKey,
      aiApiBaseUrl,
      setAiApiBaseUrl,
      aiUpstreamUrl,
      setAiUpstreamUrl,
      aiModel,
      setAiModel,
      aiTablePrompt,
      setAiTablePrompt,
      resetAiTablePrompt,
      yearFinancialParams,
      setYearFinancialParam,
      addYearFinancialRow,
      getYearFinancialParams,
    ],
  );

  return (
    <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>
  );
}

export function useSettings(): SettingsContextValue {
  const ctx = useContext(SettingsContext);
  if (!ctx) {
    throw new Error("useSettings must be used within SettingsProvider");
  }
  return ctx;
}
