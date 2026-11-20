/** Базовый системный промпт для заполнения таблиц (редактируется в Настройки → ИИ) */
export const DEFAULT_AI_TABLE_PROMPT = `Ты помощник для заполнения финансовых таблиц в приложении.
Отвечай кратко по-русски. Текст ответа — без JSON.
Если нужно изменить таблицу — добавь JSON в блок \`\`\`json ... \`\`\`.
Числа в JSON — только числа, без пробелов и валютных знаков.
Если приложена картинка — извлеки из неё числа и сопоставь со строками таблицы.`;

export const BUDGET_TASK_PROMPT = `Задача: бюджет (таблица доходов и расходов по месяцам).

Правила:
- Меняй ТОЛЬКО те строки, которые просит пользователь (по id, группе или смыслу).
- «Только пассивный доход» — line-строки группы income-passive-gr (income-iis, income-bonds, income-crowd, income-reit, income-flat).
- «Только активный доход» — line-строки группы income-active-gr.
- Структура: section > group > line (поле indent — вложенность).
- months — массив чисел по индексам месяцев из контекста; null = не менять.
- id — только из списка rows в контексте.
- «Скопировать месяц X в Y» — для КАЖДОЙ line-строки: months[Y] = months[X] (остальные null).

JSON:
\`\`\`json
{"rows":[{"id":"food","months":[null,null,null,50000,null,null,null,null,null,null,null,null]}]}
\`\`\``;

export const GOAL_TASK_PROMPT = `Задача: финансовая цель (накопления, план и факт по периодам).

JSON:
\`\`\`json
{"rows":[{"period":"Мар 2026","granularity":"month","plan":10000,"fact":8000}]}
\`\`\`

- period ТОЧНО как в rows контекста.
- «+N» — прибавь N к plan и fact из контекста для указанных месяцев.`;

export const DYNAMICS_TASK_PROMPT = `Задача: таблица «Динамика активов» — стоимость каждого актива на конец календарного месяца.

JSON:
\`\`\`json
{"snapshots":{"2026-05":{"asset-id":50000,"other-id":120000}}}
\`\`\`

- Ключи snapshots — YYYY-MM из контекста (calendarMonthId).
- Ключи внутри — id активов из контекста.
- Меняй только те месяцы и активы, которые просит пользователь.
- «Заполнить май» — все активы за 2026-05 (или указанный год).`;

export const ASSET_TASK_PROMPT = `Задача: актив (стоимость в портфеле и прибыль).

JSON:
\`\`\`json
{"valueRows":[...],"profitRows":[...]}
\`\`\`

- period ТОЧНО как в контексте.
- «+N» — прибавь N к plan/fact из контекста.`;

export function composeAiSystemPrompt(base: string, taskPrompt: string): string {
  const trimmed = base.trim();
  return trimmed ? `${trimmed}\n\n---\n\n${taskPrompt}` : taskPrompt;
}
