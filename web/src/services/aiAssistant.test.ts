import { describe, expect, it, vi, afterEach } from "vitest";
import { askAssetAi } from "./aiAssistant";

const sampleValueRows = [
  {
    period: "Май 2026",
    granularity: "month" as const,
    plan: 1_000_000,
    fact: 900_000,
    growthPlan: 30_000,
    growthFact: 25_000,
    contributionPlan: 10_000,
    contributionFact: 8_000,
  },
];

const sampleProfitRows = [
  {
    period: "Май 2026",
    granularity: "month" as const,
    plan: 50_000,
    fact: 45_000,
  },
];

describe("askAssetAi demo mode", () => {
  it("распознаёт стоимость без API-ключа", async () => {
    const result = await askAssetAi({
      apiKey: "",
      apiBaseUrl: "https://api.openai.com/v1",
      model: "gpt-4o-mini",
      assetName: "Квартира",
      messages: [{ role: "user", content: "стоимость актива 5 000 000" }],
      valueRows: sampleValueRows,
      profitRows: sampleProfitRows,
    });
    expect(result.update?.valueRows?.[0].fact).toBe(5_000_000);
    expect(result.reply).toMatch(/5/);
  });

  it("распознаёт пополнение без API-ключа", async () => {
    const result = await askAssetAi({
      apiKey: "",
      apiBaseUrl: "https://api.openai.com/v1",
      model: "gpt-4o-mini",
      assetName: "Квартира",
      messages: [{ role: "user", content: "пополнение 100 000" }],
      valueRows: sampleValueRows,
      profitRows: sampleProfitRows,
    });
    expect(result.update?.valueRows?.[0].contributionFact).toBe(100_000);
  });

  it("заполняет май случайными значениями 1000–5000 без API-ключа", async () => {
    const valueRows = [
      {
        period: "Апр 2026",
        granularity: "month" as const,
        plan: 100,
        fact: 100,
        growthPlan: 0,
        growthFact: 0,
        contributionPlan: 0,
        contributionFact: 0,
      },
      {
        period: "Май 2026",
        granularity: "month" as const,
        plan: 0,
        fact: 0,
        growthPlan: 0,
        growthFact: 0,
        contributionPlan: 0,
        contributionFact: 0,
      },
    ];
    const profitRows = [
      { period: "Май 2026", granularity: "month" as const, plan: 0, fact: 0 },
    ];
    const result = await askAssetAi({
      apiKey: "",
      apiBaseUrl: "https://api.openai.com/v1",
      model: "gpt-4o-mini",
      assetName: "Квартира",
      messages: [{ role: "user", content: "заполни случайным образом все ячейки за май от 1000 до 5000" }],
      valueRows,
      profitRows,
    });
    const mayValue = result.update?.valueRows?.find((r) => r.period === "Май 2026");
    const mayProfit = result.update?.profitRows?.find((r) => r.period === "Май 2026");
    expect(mayValue?.plan).toBeGreaterThanOrEqual(1000);
    expect(mayValue?.plan).toBeLessThanOrEqual(5000);
    expect(mayValue?.contributionPlan).toBeGreaterThanOrEqual(1000);
    expect(mayProfit?.plan).toBeGreaterThanOrEqual(1000);
  });

  it("распознаёт прибыль без API-ключа", async () => {
    const result = await askAssetAi({
      apiKey: "",
      apiBaseUrl: "https://api.openai.com/v1",
      model: "gpt-4o-mini",
      assetName: "Квартира",
      messages: [{ role: "user", content: "прибыль 120000" }],
      valueRows: sampleValueRows,
      profitRows: sampleProfitRows,
    });
    expect(result.update?.profitRows?.[0].fact).toBe(120_000);
  });
});

describe("askAssetAi with API key", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("мерджит valueRows из ответа ИИ", async () => {
    const valueRows = [
      {
        period: "Янв 2026",
        granularity: "month" as const,
        plan: 40_000,
        fact: 47_784,
        growthPlan: 0,
        growthFact: 0,
        contributionPlan: 0,
        contributionFact: 0,
      },
      {
        period: "Фев 2026",
        granularity: "month" as const,
        plan: 50_000,
        fact: 50_000,
        growthPlan: 0,
        growthFact: 0,
        contributionPlan: 0,
        contributionFact: 0,
      },
    ];
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content: `Готово.\n\`\`\`json\n{"valueRows":[{"period":"Feb 2026","granularity":"month","plan":67784,"fact":67784,"growthPlan":0,"growthFact":0,"contributionPlan":0,"contributionFact":0}]}\n\`\`\``,
            },
          },
        ],
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await askAssetAi({
      apiKey: "sk-test",
      apiBaseUrl: "https://api.openai.com/v1",
      model: "gpt-4o-mini",
      assetName: "REITs",
      messages: [{ role: "user", content: "февраль +20000 от января" }],
      valueRows,
      profitRows: sampleProfitRows,
    });

    expect(result.update?.valueRows).toHaveLength(2);
    expect(result.update!.valueRows![0]!.fact).toBe(47_784);
    expect(result.update!.valueRows![1]!.fact).toBe(67_784);
    expect(result.reply).not.toMatch(/valueRows/);
  });

  it("заполняет план прибыли январь-июнь 2026 по 2000 без обращения к API", async () => {
    const profitRows = [
      { period: "янв 2026", granularity: "month" as const, plan: 0, fact: 0 },
      { period: "фев 2026", granularity: "month" as const, plan: 0, fact: 0 },
      { period: "мар 2026", granularity: "month" as const, plan: 0, fact: 0 },
      { period: "апр 2026", granularity: "month" as const, plan: 0, fact: 0 },
      { period: "май 2026", granularity: "month" as const, plan: 0, fact: 0 },
      { period: "июн 2026", granularity: "month" as const, plan: 0, fact: 0 },
    ];
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const result = await askAssetAi({
      apiKey: "sk-test",
      apiBaseUrl: "http://localhost:18080/api/v1/ai",
      model: "gpt-4o-mini",
      assetName: "Счёт",
      messages: [
        {
          role: "user",
          content: "замени значения в план прибыли январь-июнь 2026 года - поставь там по 2000 руб",
        },
      ],
      valueRows: sampleValueRows,
      profitRows,
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.update?.profitRows?.slice(0, 6).every((r) => r.plan === 2000)).toBe(true);
  });

  it("передаёт ключ в прокси через Authorization", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: "OK" } }],
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await askAssetAi({
      apiKey: "sk-test-user-key",
      apiBaseUrl: "http://localhost:18080/api/v1/ai",
      model: "gpt-4o-mini",
      assetName: "REITs",
      messages: [{ role: "user", content: "тест" }],
      valueRows: sampleValueRows,
      profitRows: sampleProfitRows,
    });

    expect(fetchMock).toHaveBeenCalledOnce();
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer sk-test-user-key");
    expect(headers["X-OpenAI-Base-Url"]).toBe("https://polza.ai/api/v1");
  });
});
