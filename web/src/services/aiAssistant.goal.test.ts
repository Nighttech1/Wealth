import { describe, expect, it, vi, afterEach } from "vitest";
import { askGoalAi } from "./aiAssistant";

const sampleRows = [
  { period: "Фев", granularity: "month" as const, plan: 85_000, fact: 85_000 },
  { period: "Мар", granularity: "month" as const, plan: 92_000, fact: 92_000 },
  { period: "Апр", granularity: "month" as const, plan: 98_000, fact: 98_000 },
];

describe("askGoalAi demo mode", () => {
  it("распознаёт факт без API-ключа", async () => {
    const result = await askGoalAi({
      apiKey: "",
      apiBaseUrl: "https://api.openai.com/v1",
      model: "gpt-4o-mini",
      goalTitle: "Подушка",
      messages: [{ role: "user", content: "факт 50000" }],
      rows: [{ period: "Май 2026", granularity: "month", plan: 10_000, fact: 0 }],
      target: 1_000_000,
    });
    expect(result.update?.rows?.[0].fact).toBe(50_000);
  });
});

describe("askGoalAi with API key", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("мерджит частичный ответ ИИ в существующие строки", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content: `Обновил март–апрель.\n\`\`\`json\n{"rows":[{"period":"Mar","granularity":"month","plan":102000,"fact":102000},{"period":"Apr","granularity":"month","plan":108000,"fact":108000}]}\n\`\`\``,
            },
          },
        ],
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await askGoalAi({
      apiKey: "sk-test",
      apiBaseUrl: "https://api.openai.com/v1",
      model: "gpt-4o-mini",
      goalTitle: "Квартира",
      messages: [{ role: "user", content: "за март-апрель план и факт +10000" }],
      rows: sampleRows,
      target: 1_000_000,
    });

    expect(result.update?.rows).toHaveLength(3);
    expect(result.update!.rows![1]!.plan).toBe(102_000);
    expect(result.update!.rows![2]!.fact).toBe(108_000);
    expect(result.reply).not.toMatch(/"rows"/);
  });
});
