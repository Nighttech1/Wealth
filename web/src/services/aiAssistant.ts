import type { GoalHistoryRow } from "../data/mockFinancialGoals";
import type { PortfolioValueRow } from "../types/assetPortfolio";
import type { BudgetTableRow } from "../data/budget2025";
import { BUDGET_MONTHS } from "../data/budget2025";
import {
  ASSET_TASK_PROMPT,
  BUDGET_TASK_PROMPT,
  DYNAMICS_TASK_PROMPT,
  GOAL_TASK_PROMPT,
  composeAiSystemPrompt,
} from "../data/aiPrompts";
import type { AssetCategory } from "../types/asset";
import type { SnapshotStore } from "../utils/assetDynamicsSnapshots";
import {
  DEFAULT_AI_UPSTREAM_URL,
  isEffectiveAiKey,
  isServerAiProxy,
} from "../config/aiConfig";
import { formatAiApiError, tryLocalAssetParse } from "../utils/aiLocalAssetParse";
import { mergeGoalHistoryRows, mergePortfolioValueRows } from "../utils/aiRowMerge";
import {
  buildBudgetMonthCopyPatch,
  parseCopyMonthPair,
  parseMonthIndex,
} from "../utils/budgetMonthCopy";

export interface AiChatMessage {
  role: "user" | "assistant";
  content: string;
  files?: string[];
}

export interface AiAssetUpdate {
  valueRows?: PortfolioValueRow[];
  profitRows?: GoalHistoryRow[];
}

export interface AiDynamicsUpdate {
  snapshots?: SnapshotStore;
}

export interface AiGoalUpdate {
  rows?: GoalHistoryRow[];
  target?: number;
  title?: string;
  description?: string;
}

export interface AiBudgetUpdate {
  rows?: BudgetTableRow[];
}

export interface AiAssistantResult<T = unknown> {
  reply: string;
  update?: T;
}

function extractJsonBlock<T>(text: string): T | undefined {
  const match = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (match) {
    try {
      return JSON.parse(match[1]!.trim()) as T;
    } catch {
      /* fall through */
    }
  }
  return undefined;
}

function extractBalancedJson(text: string, start: number): string | undefined {
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (escape) escape = false;
      else if (c === "\\") escape = true;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') {
      inString = true;
      continue;
    }
    if (c === "{") depth++;
    if (c === "}") {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return undefined;
}

function stripJsonBlock(text: string): string {
  return text
    .replace(/```(?:json)?[\s\S]*?```/g, "")
    .replace(/\{[\s\S]*"(?:rows|valueRows|profitRows)"\s*:\s*\[[\s\S]*\]\s*[\s\S]*\}/g, "")
    .trim();
}

function tryParseAiJson<T extends object>(
  text: string,
  keys: (keyof T & string)[],
): T | undefined {
  const fromBlock = extractJsonBlock<T>(text);
  if (fromBlock && keys.some((k) => (fromBlock as Record<string, unknown>)[k] !== undefined))
    return fromBlock;

  const trimmed = text.trim();
  for (const key of keys) {
    const keyIdx = trimmed.indexOf(`"${key}"`);
    if (keyIdx < 0) continue;
    const braceStart = trimmed.lastIndexOf("{", keyIdx);
    if (braceStart < 0) continue;
    const balanced = extractBalancedJson(trimmed, braceStart);
    if (balanced) {
      try {
        const parsed = JSON.parse(balanced) as T;
        if (keys.some((k) => (parsed as Record<string, unknown>)[k] !== undefined)) return parsed;
      } catch {
        /* ignore */
      }
    }
  }

  if (trimmed.startsWith("{")) {
    const balanced = extractBalancedJson(trimmed, 0);
    if (balanced) {
      try {
        const parsed = JSON.parse(balanced) as T;
        if (keys.some((k) => (parsed as Record<string, unknown>)[k] !== undefined)) return parsed;
      } catch {
        /* ignore */
      }
    }
  }
  return undefined;
}

async function callAiChat(
  apiKey: string,
  apiBaseUrl: string,
  model: string,
  systemPrompt: string,
  context: string,
  messages: AiChatMessage[],
  attachments: string[] = [],
  upstreamUrl = DEFAULT_AI_UPSTREAM_URL,
): Promise<string> {
  type ContentPart =
    | { type: "text"; text: string }
    | { type: "image_url"; image_url: { url: string } };

  const buildContent = (text: string, files: string[]): string | ContentPart[] => {
    let textBody = text;
    const imageParts: ContentPart[] = [];
    for (const file of files) {
      if (file.startsWith("data:image/")) {
        imageParts.push({ type: "image_url", image_url: { url: file } });
      } else if (!file.startsWith("[Файл:")) {
        textBody += `\n\n---\n${file}`;
      }
    }
    if (imageParts.length === 0) return textBody;
    return [{ type: "text", text: textBody }, ...imageParts];
  };

  const apiMessages = [
    { role: "system", content: systemPrompt },
    { role: "user", content: buildContent(context, attachments) },
    ...messages.map((m, index) => {
      const isLastUser =
        m.role === "user" && index === messages.length - 1;
      const text = m.files?.length
        ? `${m.content}\n[Файлы: ${m.files.join(", ")}]`
        : m.content;
      if (isLastUser && attachments.length > 0) {
        return { role: m.role, content: buildContent(text, attachments) };
      }
      return { role: m.role, content: text };
    }),
  ];

  const base = apiBaseUrl.replace(/\/$/, "");
  const useProxy = isServerAiProxy(base);
  const controller = new AbortController();
  const timeoutMs = 120_000;
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (isEffectiveAiKey(apiKey)) {
    headers.Authorization = `Bearer ${apiKey.trim()}`;
    if (useProxy) {
      headers["X-OpenAI-Base-Url"] = upstreamUrl.replace(/\/$/, "");
    }
  }

  let res: Response;
  try {
    res = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify({ model, messages: apiMessages, temperature: 0.2 }),
      signal: controller.signal,
    });
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError") {
      throw new Error(`ИИ не ответил за ${timeoutMs / 1000} сек. Проверьте API-ключ и интернет.`);
    }
    throw e;
  } finally {
    clearTimeout(timeoutId);
  }

  if (!res.ok) {
    const err = await res.text();
    throw new Error(formatAiApiError(res.status, err));
  }

  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  return data.choices?.[0]?.message?.content ?? "Пустой ответ модели.";
}

const BUDGET_PROMPT = BUDGET_TASK_PROMPT;
const GOAL_PROMPT = GOAL_TASK_PROMPT;
const ASSET_PROMPT = ASSET_TASK_PROMPT;

function tryBudgetMonthCopy(
  userText: string,
  rows: BudgetTableRow[],
): AiAssistantResult<AiBudgetUpdate> | null {
  const pair = parseCopyMonthPair(userText);
  if (!pair) return null;
  const patch = buildBudgetMonthCopyPatch(rows, pair.from, pair.to);
  if (patch.length === 0) return null;
  return {
    reply: `Скопировал значения из «${BUDGET_MONTHS[pair.from]}» в «${BUDGET_MONTHS[pair.to]}» (${patch.length} строк).`,
    update: { rows: patch },
  };
}

function findRowId(rows: BudgetTableRow[], text: string): string | null {
  const lower = text.toLowerCase();
  const byId = rows.find((r) => lower.includes(r.id));
  if (byId) return byId.id;

  const aliases: [string, string][] = [
    ["гип", "income-gip"],
    ["продукт", "food"],
    ["хавчик", "food"],
    ["аренд", "rent"],
    ["инвест", "invest-gr"],
    ["доход", "income"],
    ["расход", "expenses"],
    ["теле2", "tele2"],
    ["зал", "gym"],
  ];
  for (const [key, id] of aliases) {
    if (lower.includes(key)) return id;
  }

  const byLabel = rows.find(
    (r) => r.label && lower.includes(r.label.toLowerCase().slice(0, Math.min(6, r.label.length))),
  );
  return byLabel?.id ?? null;
}

function tryParseBudgetJson(text: string): AiBudgetUpdate | undefined {
  const fromBlock = extractJsonBlock<AiBudgetUpdate>(text);
  if (fromBlock?.rows?.length) return fromBlock;

  const trimmed = text.trim();
  if (trimmed.startsWith("{")) {
    const balanced = extractBalancedJson(trimmed, 0);
    if (balanced) {
      try {
        const parsed = JSON.parse(balanced) as AiBudgetUpdate;
        if (parsed.rows?.length) return parsed;
      } catch {
        /* ignore */
      }
    }
  }

  const rowsIdx = trimmed.indexOf('"rows"');
  if (rowsIdx >= 0) {
    const braceStart = trimmed.lastIndexOf("{", rowsIdx);
    if (braceStart >= 0) {
      const balanced = extractBalancedJson(trimmed, braceStart);
      if (balanced) {
        try {
          const parsed = JSON.parse(balanced) as AiBudgetUpdate;
          if (parsed.rows?.length) return parsed;
        } catch {
          /* ignore */
        }
      }
    }
  }

  return undefined;
}

function normalizeBudgetPatch(
  base: BudgetTableRow[],
  patch: BudgetTableRow[],
): BudgetTableRow[] {
  const known = new Set(base.map((r) => r.id));
  return patch
    .filter((row) => known.has(row.id) && Array.isArray(row.months))
    .map((row) => {
      const baseRow = base.find((r) => r.id === row.id)!;
      const months = [...baseRow.months];
      for (let i = 0; i < BUDGET_MONTHS.length; i++) {
        const coerced = coerceMonthValue(row.months[i]);
        if (coerced !== null) months[i] = coerced;
      }
      return { ...baseRow, months };
    });
}

function budgetApplyReply(patch: BudgetTableRow[], monthHint?: string): string {
  const monthPart = monthHint ? ` за ${monthHint}` : "";
  return `Обновил ${patch.length} строк бюджета${monthPart}. Данные применены к таблице.`;
}

function isRandomFillRequest(userText: string): boolean {
  return /случайн|рандом|random/i.test(userText);
}

function isExplicitFullBudgetFill(userText: string): boolean {
  return /заполни все|все позиц|всех позиц|все строки|весь бюджет/i.test(userText);
}

function isScopedFillRequest(userText: string): boolean {
  const lower = userText.toLowerCase();
  return /только|источник|пассив|активн|групп|раздел|секци|категори|продукт|расход|инвест|аренд|iis|облигац/i.test(
    lower,
  );
}

/** line-строки внутри группы (не включая вложенные группы другого уровня) */
export function collectGroupLineRows(
  rows: BudgetTableRow[],
  groupId: string,
): BudgetTableRow[] {
  const start = rows.findIndex((r) => r.id === groupId);
  if (start < 0) return [];
  const groupIndent = rows[start]!.indent;
  const result: BudgetTableRow[] = [];
  for (let i = start + 1; i < rows.length; i++) {
    const row = rows[i];
    if (row.kind === "section") break;
    if (row.kind === "group" && row.indent <= groupIndent) break;
    if (row.kind === "line") result.push(row);
  }
  return result;
}

function rowsForScopedBulkFill(
  rows: BudgetTableRow[],
  userText: string,
): BudgetTableRow[] {
  const lower = userText.toLowerCase();
  if (/пассивн/.test(lower)) {
    return collectGroupLineRows(rows, "income-passive-gr");
  }
  if (/активн/.test(lower) && /доход/.test(lower)) {
    return collectGroupLineRows(rows, "income-active-gr");
  }
  if (/продукт|хавчик|food/.test(lower)) {
    return rows.filter((r) => r.id === "food" || r.id === "products-gr");
  }
  if (/инвест/.test(lower)) {
    return collectGroupLineRows(rows, "invest-gr");
  }
  if (isExplicitFullBudgetFill(userText)) {
    return rows.filter((r) => r.kind === "line" || r.kind === "section");
  }
  return rows.filter((r) => r.kind === "line");
}

function buildBudgetAiContext(year: number, rows: BudgetTableRow[]): string {
  const catalog = rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    label: r.label,
    indent: r.indent,
  }));
  return [
    `Бюджет ${year}`,
    `months indexes: ${BUDGET_MONTHS.map((m, i) => `${i}=${m}`).join(", ")}`,
    `rows: ${JSON.stringify(catalog)}`,
  ].join("\n");
}

function coerceMonthValue(value: unknown): number | null {
  if (typeof value === "number" && !Number.isNaN(value)) return value;
  if (typeof value === "string") {
    const trimmed = value.replace(/\s/g, "").replace(",", ".");
    if (trimmed === "") return null;
    const n = Number(trimmed);
    if (!Number.isNaN(n)) return n;
  }
  return null;
}


function getCurrentMonthIndexFallback(): number {
  const m = new Date().getMonth();
  const names = [
    "Январь",
    "Февраль",
    "Март",
    "Апрель",
    "Май",
    "Июнь",
    "Июль",
    "Август",
    "Сентябрь",
    "Октябрь",
    "Ноябрь",
    "Декабрь",
  ];
  const idx = BUDGET_MONTHS.indexOf(names[m] as (typeof BUDGET_MONTHS)[number]);
  return idx >= 0 ? idx : 3;
}

function demoBudgetParse(
  userText: string,
  rows: BudgetTableRow[],
): AiAssistantResult<AiBudgetUpdate> {
  const copyResult = tryBudgetMonthCopy(userText, rows);
  if (copyResult) return copyResult;

  const monthIndex = parseMonthIndex(userText) ?? getCurrentMonthIndexFallback();
  const monthName = BUDGET_MONTHS[monthIndex] ?? "месяц";

  if (isRandomFillRequest(userText) || isExplicitFullBudgetFill(userText)) {
    const rangeMatch = userText.match(/(\d[\d\s]*)\s*(?:до|-)\s*(\d[\d\s]*)/);
    const min = rangeMatch
      ? parseInt(rangeMatch[1].replace(/\s/g, ""), 10)
      : 10_000;
    const max = rangeMatch
      ? parseInt(rangeMatch[2].replace(/\s/g, ""), 10)
      : 50_000;

    const targetRows = isScopedFillRequest(userText)
      ? rowsForScopedBulkFill(rows, userText)
      : rows.filter((r) => r.kind === "line" || r.kind === "section");

    const patch = targetRows.map((row) => {
      const months = [...row.months];
      months[monthIndex] =
        Math.floor(Math.random() * (max - min + 1)) + min;
      return { ...row, months };
    });

    return {
      reply: budgetApplyReply(patch, monthName),
      update: { rows: patch },
    };
  }

  const numbers = [...userText.matchAll(/(\d[\d\s]*)/g)]
    .map((m) => parseInt(m[1].replace(/\s/g, ""), 10))
    .filter((n) => !Number.isNaN(n) && n >= 0);

  if (numbers.length === 0) {
    return {
      reply: "Демо: напишите «продукты 50000 май» или «income-gip 80000 июль». Либо укажите API-ключ в Настройки → ИИ.",
    };
  }

  const rowId = findRowId(rows, userText);
  const amount = numbers[0];

  if (!rowId) {
    return { reply: "Не нашёл строку бюджета. Уточните категорию: продукты, гип, аренда, инвестиции…" };
  }

  const target = rows.find((r) => r.id === rowId);
  if (!target) {
    return { reply: `Строка ${rowId} не найдена.` };
  }

  const months = [...target.months];
  months[monthIndex] = amount;

  return {
    reply: `Записал ${amount.toLocaleString("ru-RU")} ₽ в «${target.label}» за ${BUDGET_MONTHS[monthIndex]}.`,
    update: { rows: [{ ...target, months }] },
  };
}

function demoDynamicsParse(
  userText: string,
  categories: AssetCategory[],
  snapshots: SnapshotStore,
): AiAssistantResult<AiDynamicsUpdate> {
  const lower = userText.toLowerCase();
  if (
    lower.includes("май") &&
    (lower.includes("случай") || lower.includes("заполн") || lower.includes("1000") || lower.includes("5000"))
  ) {
    const yearMatch = userText.match(/20\d{2}/);
    const year = yearMatch ? Number(yearMatch[0]) : new Date().getFullYear();
    const monthId = `${year}-05`;
    const patch: SnapshotStore = { [monthId]: {} };
    for (const cat of categories) {
      for (const item of cat.items) {
        patch[monthId]![item.id] = randomInt(1000, 5000);
      }
    }
    return {
      reply: `Заполнил стоимости всех активов за май ${year} случайными значениями от 1 000 до 5 000 ₽.`,
      update: { snapshots: patch },
    };
  }

  const numbers = [...userText.matchAll(/(\d[\d\s]*)/g)]
    .map((m) => parseInt(m[1].replace(/\s/g, ""), 10))
    .filter((n) => !Number.isNaN(n) && n > 0);

  if (numbers.length > 0) {
    const asset = categories.flatMap((c) => c.items).find((i) => lower.includes(i.name.toLowerCase()));
    const monthId = lower.includes("май")
      ? `${new Date().getFullYear()}-05`
      : Object.keys(snapshots).at(-1) ?? `${new Date().getFullYear()}-05`;
    const targetId = asset?.id ?? categories[0]?.items[0]?.id;
    if (targetId) {
      return {
        reply: `Записал ${numbers[0].toLocaleString("ru-RU")} ₽ для актива в ${monthId}.`,
        update: { snapshots: { [monthId]: { [targetId]: numbers[0] } } },
      };
    }
  }

  return {
    reply: "Демо: «заполни случайным образом все ячейки за май от 1000 до 5000» или «квартира 500000 май».",
  };
}

export async function askDynamicsAi(params: {
  apiKey: string;
  apiBaseUrl: string;
  model: string;
  categories: AssetCategory[];
  calendarMonths: string[];
  snapshots: SnapshotStore;
  messages: AiChatMessage[];
  fileTexts?: string[];
  tablePromptBase?: string;
  upstreamUrl?: string;
}): Promise<AiAssistantResult<AiDynamicsUpdate>> {
  const {
    apiKey,
    apiBaseUrl,
    model,
    categories,
    calendarMonths,
    snapshots,
    messages,
    fileTexts = [],
    tablePromptBase = "",
    upstreamUrl = DEFAULT_AI_UPSTREAM_URL,
  } = params;

  const userText = messages.filter((m) => m.role === "user").at(-1)?.content ?? "";
  if (!isEffectiveAiKey(apiKey) && !isServerAiProxy(apiBaseUrl)) {
    return demoDynamicsParse(userText, categories, snapshots);
  }

  const assets = categories.flatMap((c) =>
    c.items.map((i) => ({ id: i.id, name: i.name, category: c.title })),
  );
  const context = [
    `calendarMonths: ${JSON.stringify(calendarMonths)}`,
    `assets: ${JSON.stringify(assets)}`,
    `snapshots: ${JSON.stringify(snapshots)}`,
    fileTexts.length ? `Файлы:\n${fileTexts.join("\n---\n")}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const raw = await callAiChat(
    apiKey,
    apiBaseUrl,
    model,
    composeAiSystemPrompt(tablePromptBase, DYNAMICS_TASK_PROMPT),
    context,
    messages,
    fileTexts,
    upstreamUrl,
  );
  const parsed = tryParseAiJson<AiDynamicsUpdate>(raw, ["snapshots"]);
  const hasUpdate = Boolean(parsed?.snapshots && Object.keys(parsed.snapshots).length > 0);
  return {
    reply:
      stripJsonBlock(raw).trim() ||
      (hasUpdate ? "Таблица динамики активов обновлена." : raw),
    update: hasUpdate ? { snapshots: parsed!.snapshots } : undefined,
  };
}

export async function askAssetAi(params: {
  apiKey: string;
  apiBaseUrl: string;
  model: string;
  assetName: string;
  messages: AiChatMessage[];
  valueRows: PortfolioValueRow[];
  profitRows: GoalHistoryRow[];
  fileTexts?: string[];
  tablePromptBase?: string;
  upstreamUrl?: string;
}): Promise<AiAssistantResult<AiAssetUpdate>> {
  const {
    apiKey,
    apiBaseUrl,
    model,
    assetName,
    messages,
    valueRows,
    profitRows,
    fileTexts = [],
    tablePromptBase = "",
    upstreamUrl = DEFAULT_AI_UPSTREAM_URL,
  } = params;

  const userText = messages.filter((m) => m.role === "user").at(-1)?.content ?? "";

  const localFirst = tryLocalAssetParse(userText, valueRows, profitRows);
  if (localFirst?.update) {
    return localFirst;
  }

  if (!isEffectiveAiKey(apiKey) && !isServerAiProxy(apiBaseUrl)) {
    return localFirst ?? { reply: "Демо: укажите API-ключ или напишите, например: «план прибыли январь-июнь 2026 по 2000»." };
  }

  const context = [
    `Актив: ${assetName}`,
    `valueRows: ${JSON.stringify(valueRows)}`,
    `profitRows: ${JSON.stringify(profitRows)}`,
    fileTexts.length ? `Файлы:\n${fileTexts.join("\n---\n")}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  let raw: string;
  try {
    raw = await callAiChat(
      apiKey,
      apiBaseUrl,
      model,
      composeAiSystemPrompt(tablePromptBase, ASSET_PROMPT),
      context,
      messages,
      fileTexts,
      upstreamUrl,
    );
  } catch (e) {
    const fallback = tryLocalAssetParse(userText, valueRows, profitRows);
    if (fallback?.update) {
      return {
        ...fallback,
        reply: `${fallback.reply}\n\n(Заполнено локально — облачный API недоступен.)`,
      };
    }
    throw e;
  }
  const parsed = tryParseAiJson<AiAssetUpdate>(raw, ["valueRows", "profitRows"]);
  const update: AiAssetUpdate | undefined = parsed
    ? {
        valueRows: parsed.valueRows?.length
          ? mergePortfolioValueRows(valueRows, parsed.valueRows)
          : undefined,
        profitRows: parsed.profitRows?.length
          ? mergeGoalHistoryRows(profitRows, parsed.profitRows)
          : undefined,
      }
    : undefined;
  const hasUpdate = Boolean(update?.valueRows?.length || update?.profitRows?.length);
  return {
    reply:
      stripJsonBlock(raw).trim() ||
      (hasUpdate ? "Данные актива обновлены в таблице." : raw),
    update: hasUpdate ? update : undefined,
  };
}

export async function askGoalAi(params: {
  apiKey: string;
  apiBaseUrl: string;
  model: string;
  goalTitle: string;
  messages: AiChatMessage[];
  rows: GoalHistoryRow[];
  target: number;
  fileTexts?: string[];
  tablePromptBase?: string;
}): Promise<AiAssistantResult<AiGoalUpdate>> {
  const { apiKey, apiBaseUrl, model, goalTitle, messages, rows, target, fileTexts = [], tablePromptBase = "" } = params;

  if (!isEffectiveAiKey(apiKey) && !isServerAiProxy(apiBaseUrl)) {
    const text = messages.filter((m) => m.role === "user").at(-1)?.content ?? "";
    const nums = [...text.matchAll(/(\d[\d\s]*)/g)]
      .map((m) => parseInt(m[1].replace(/\s/g, ""), 10))
      .filter((n) => !Number.isNaN(n) && n > 0);
    if (nums.length > 0 && rows.length > 0) {
      const next = [...rows];
      const i = next.length - 1;
      next[i] = { ...next[i], fact: nums[0], plan: nums[1] ?? nums[0] };
      return { reply: `Записал факт ${nums[0].toLocaleString("ru-RU")} ₽.`, update: { rows: next } };
    }
    return { reply: "Демо: укажите API-ключ или напишите «факт 50000»." };
  }

  const context = [
    `Цель: ${goalTitle}`,
    `target: ${target}`,
    `rows: ${JSON.stringify(rows)}`,
    fileTexts.length ? `Файлы:\n${fileTexts.join("\n---\n")}` : "",
  ].join("\n");

  const raw = await callAiChat(
    apiKey,
    apiBaseUrl,
    model,
    composeAiSystemPrompt(tablePromptBase, GOAL_PROMPT),
    context,
    messages,
    fileTexts,
  );
  const parsed = tryParseAiJson<AiGoalUpdate>(raw, ["rows"]);
  const mergedRows = parsed?.rows?.length
    ? mergeGoalHistoryRows(rows, parsed.rows)
    : undefined;
  const update: AiGoalUpdate | undefined =
    mergedRows || parsed?.target !== undefined
      ? {
          rows: mergedRows,
          target: parsed?.target,
          title: parsed?.title,
          description: parsed?.description,
        }
      : undefined;
  const hasUpdate = Boolean(mergedRows?.length || parsed?.target !== undefined);
  return {
    reply:
      stripJsonBlock(raw).trim() ||
      (hasUpdate ? "Данные цели обновлены в таблице." : raw),
    update: hasUpdate ? update : undefined,
  };
}

export async function askBudgetAi(params: {
  apiKey: string;
  apiBaseUrl: string;
  model: string;
  year: number;
  messages: AiChatMessage[];
  rows: BudgetTableRow[];
  fileTexts?: string[];
  tablePromptBase?: string;
}): Promise<AiAssistantResult<AiBudgetUpdate>> {
  const { apiKey, apiBaseUrl, model, year, messages, rows, fileTexts = [], tablePromptBase = "" } = params;
  const userText = messages.filter((m) => m.role === "user").at(-1)?.content ?? "";

  const copyFallback = () => tryBudgetMonthCopy(userText, rows);

  if (!isEffectiveAiKey(apiKey) && !isServerAiProxy(apiBaseUrl)) {
    return demoBudgetParse(userText, rows);
  }

  const context = buildBudgetAiContext(year, rows);

  const raw = await callAiChat(
    apiKey,
    apiBaseUrl,
    model,
    composeAiSystemPrompt(tablePromptBase, BUDGET_PROMPT),
    context,
    messages,
    fileTexts,
  );
  const parsed = tryParseBudgetJson(raw);
  const normalized = parsed?.rows
    ? normalizeBudgetPatch(rows, parsed.rows)
    : [];
  const monthHint = parseMonthIndex(userText) !== null
    ? BUDGET_MONTHS[parseMonthIndex(userText)!]
    : undefined;

  if (normalized.length > 0) {
    return {
      reply: stripJsonBlock(raw).trim() || budgetApplyReply(normalized, monthHint),
      update: { rows: normalized },
    };
  }

  const copied = copyFallback();
  if (copied) return copied;

  return {
    reply: stripJsonBlock(raw).trim() || "Не удалось распознать данные для таблицы. Попробуйте переформулировать.",
  };
}

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export { extractDocumentText as readFileAsText } from "../utils/documentExtract";

function mergeBudgetRows(base: BudgetTableRow[], patch: BudgetTableRow[]): BudgetTableRow[] {
  const byId = new Map(patch.map((r) => [r.id, r]));
  return base.map((row) => {
    const p = byId.get(row.id);
    if (!p?.months) return row;
    return {
      ...row,
      months: row.months.map((v, i) => {
        const coerced = coerceMonthValue(p.months[i]);
        return coerced !== null ? coerced : v;
      }),
    };
  });
}

export { mergeBudgetRows, tryParseBudgetJson, normalizeBudgetPatch };
