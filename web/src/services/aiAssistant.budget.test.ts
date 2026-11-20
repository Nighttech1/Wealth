import { describe, expect, it, vi, afterEach } from "vitest";
import { budget2025Rows } from "../data/budget2025";

const rows2025 = budget2025Rows.map((r) => ({ ...r, months: [...r.months] }));
import {
  mergeBudgetRows,
  askBudgetAi,
  tryParseBudgetJson,
  collectGroupLineRows,
} from "./aiAssistant";

describe("askBudgetAi demo mode", () => {
  it("заполняет строку бюджета по команде без API-ключа", async () => {
    const result = await askBudgetAi({
      apiKey: "",
      apiBaseUrl: "https://api.openai.com/v1",
      model: "gpt-4o-mini",
      year: 2026,
      messages: [{ role: "user", content: "продукты 50000 май" }],
      rows: rows2025,
    });
    expect(result.update?.rows?.length).toBe(1);
    const patch = result.update!.rows![0];
    expect(patch.id).toBe("food");
    expect(patch.months[3]).toBe(50_000);
    expect(result.reply).toMatch(/50/);
  });

  it("массово заполняет все строки в демо без API-ключа", async () => {
    const result = await askBudgetAi({
      apiKey: "",
      apiBaseUrl: "https://api.openai.com/v1",
      model: "gpt-4o-mini",
      year: 2026,
      messages: [
        {
          role: "user",
          content: "заполни случайные значения от 10000 до 50000 для всех позиций мая 2026",
        },
      ],
      rows: rows2025,
    });
    expect(result.update?.rows?.length).toBeGreaterThan(5);
    expect(result.reply).toMatch(/Обновил/);
    expect(result.reply).not.toMatch(/"rows"/);
  });

  it("в демо заполняет только пассивный доход при уточнении", async () => {
    const result = await askBudgetAi({
      apiKey: "",
      apiBaseUrl: "https://api.openai.com/v1",
      model: "gpt-4o-mini",
      year: 2026,
      messages: [
        {
          role: "user",
          content:
            "заполни случайные значения от 10000 до 50000 только для источников пассивного дохода мая",
        },
      ],
      rows: rows2025,
    });
    const ids = result.update?.rows?.map((r) => r.id) ?? [];
    expect(ids.length).toBeGreaterThan(0);
    expect(ids.every((id) => id.startsWith("income-"))).toBe(true);
    expect(ids).not.toContain("food");
    expect(ids).not.toContain("income-gip");
  });

  it("collectGroupLineRows возвращает строки пассивного дохода", () => {
    const lines = collectGroupLineRows(rows2025, "income-passive-gr");
    expect(lines.map((r) => r.id)).toContain("income-iis");
    expect(lines.map((r) => r.id)).not.toContain("income-gip");
  });

  it("tryParseBudgetJson разбирает сырой JSON из ответа модели", () => {
    const raw = `{"rows":[{"id":"food","months":[null,null,25000,null,null,null,null,null,null,null,null]}]}`;
    const parsed = tryParseBudgetJson(raw);
    expect(parsed?.rows?.[0].id).toBe("food");
    expect(parsed?.rows?.[0].months[2]).toBe(25_000);
  });

  it("tryParseBudgetJson разбирает JSON в markdown-блоке", () => {
    const raw = `Готово.\n\`\`\`json\n{"rows":[{"id":"food","months":[null,null,12000,null,null,null,null,null,null,null,null]}]}\n\`\`\``;
    const parsed = tryParseBudgetJson(raw);
    expect(parsed?.rows?.[0].months[2]).toBe(12_000);
  });

  it("mergeBudgetRows применяет патч к таблице", () => {
    const patch = rows2025.find((r) => r.id === "food")!;
    const months = [...patch.months];
    months[3] = 12_000;
    const merged = mergeBudgetRows(rows2025, [{ ...patch, months }]);
    const food = merged.find((r) => r.id === "food");
    expect(food?.months[3]).toBe(12_000);
  });

  it("mergeBudgetRows принимает строковые числа из ответа ИИ", () => {
    const patch = rows2025.find((r) => r.id === "food")!;
    const months = [...patch.months];
    months[3] = "25000" as unknown as number;
    const merged = mergeBudgetRows(rows2025, [{ ...patch, months }]);
    expect(merged.find((r) => r.id === "food")?.months[3]).toBe(25_000);
  });

  it("копирует значения мая в август в демо", async () => {
    const rows = rows2025.map((r) => ({ ...r, months: [...r.months] }));
    rows.find((r) => r.id === "food")!.months[3] = 12_000;
    const result = await askBudgetAi({
      apiKey: "",
      apiBaseUrl: "https://api.openai.com/v1",
      model: "gpt-4o-mini",
      year: 2026,
      messages: [
        {
          role: "user",
          content: "скопируй во все ячейки августа 2026 значения мая 2026",
        },
      ],
      rows,
    });
    expect(result.update?.rows?.length).toBeGreaterThan(0);
    expect(result.update!.rows!.find((r) => r.id === "food")!.months[6]).toBe(12_000);
    expect(result.reply).toMatch(/Скопировал/i);
  });

  it("распознаёт «мая» в команде массового заполнения", async () => {
    const result = await askBudgetAi({
      apiKey: "",
      apiBaseUrl: "https://api.openai.com/v1",
      model: "gpt-4o-mini",
      year: 2026,
      messages: [
        {
          role: "user",
          content: "заполни случайные значения от 10000 до 50000 для всех позиций мая 2026",
        },
      ],
      rows: rows2025,
    });
    const food = result.update!.rows!.find((r) => r.id === "food");
    expect(food?.months[3]).toBeGreaterThanOrEqual(10_000);
    expect(food?.months[3]).toBeLessThanOrEqual(50_000);
  });
});

describe("askBudgetAi with API key", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("вызывает модель и применяет только строки из ответа", async () => {
    const passiveIds = collectGroupLineRows(rows2025, "income-passive-gr").map(
      (r) => r.id,
    );
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content: `Заполнил пассивный доход за май.\n\`\`\`json\n{"rows":[${passiveIds
                .slice(0, 2)
                .map(
                  (id) =>
                    `{"id":"${id}","months":[null,null,null,22000,null,null,null,null,null,null,null,null]}`,
                )
                .join(",")}]}\n\`\`\``,
            },
          },
        ],
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await askBudgetAi({
      apiKey: "sk-test-fake",
      apiBaseUrl: "https://api.openai.com/v1",
      model: "gpt-4o-mini",
      year: 2026,
      messages: [
        {
          role: "user",
          content:
            "заполни случайные значения от 10000 до 50000 только для источников пассивного дохода мая",
        },
      ],
      rows: rows2025,
    });

    expect(fetchMock).toHaveBeenCalled();
    expect(result.update?.rows?.length).toBe(2);
    expect(result.update!.rows!.every((r) => passiveIds.includes(r.id))).toBe(true);
    expect(result.update!.rows!.some((r) => r.id === "food")).toBe(false);
  });
});
