/**
 * Логика парсинга DOM ВТБ (дублирует userscripts/vtb_ingest.user.js).
 * Запуск: node scripts/test-vtb-scrape-logic.mjs
 */

const AMOUNT_RE = /^[+-]?\s*[\d\s]+(?:[,.]\d+)?\s*₽\s*$/;
const AMOUNT_LOOSE_RE = /(-?\s*[\d\s]+(?:[,.]\d+)?)\s*₽/;
const OPS_RE = /(\d+)\s+операци/i;
const SKIP_LINES = ["Выбрать все", "По сумме", "Категория", "Метки", "Потрачено", "Еще", "Ещё"];
const VTB_CATEGORY_HINTS = [
  "Кафе и рестораны",
  "Супермаркеты",
  "Транспорт",
  "Красота",
  "Другие зачисления",
];

function normalizeSpace(text) {
  return (text || "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

function parseAmountText(text) {
  const cleaned = normalizeSpace(text).replace(/₽/g, "").replace(/\s/g, "").replace(",", ".");
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : null;
}

function shouldSkipLine(line) {
  if (!line || line.length < 2) return true;
  return SKIP_LINES.some((s) => line.includes(s));
}

function isVtbCategoryLine(line) {
  const lower = line.toLowerCase();
  return VTB_CATEGORY_HINTS.some(
    (h) => lower === h.toLowerCase() || lower.includes(h.toLowerCase())
  );
}

function parseCategoryRowText(innerText) {
  const lines = innerText.split("\n").map(normalizeSpace).filter(Boolean);
  const opsLine = lines.find((l) => OPS_RE.test(l));
  if (!opsLine) return null;
  const opsMatch = opsLine.match(OPS_RE);
  const amountLine = lines.find((l) => AMOUNT_RE.test(l));
  if (!amountLine) return null;
  const amount = parseAmountText(amountLine);
  if (amount === null) return null;
  const category = lines.find(
    (l) =>
      !OPS_RE.test(l) &&
      !AMOUNT_RE.test(l) &&
      !shouldSkipLine(l) &&
      l.length >= 3 &&
      l.length <= 100
  );
  if (!category) return null;
  return {
    category,
    amount,
    operation_count: opsMatch ? parseInt(opsMatch[1], 10) : null,
  };
}

function scrapeFromHtmlBlocks(blocks) {
  const seen = new Map();
  for (const html of blocks) {
    const text = html.replace(/<[^>]+>/g, "\n");
    const parsed = parseCategoryRowText(text);
    if (!parsed) continue;
    const key = `${parsed.category}|${parsed.amount}`;
    const size = text.length;
    const prev = seen.get(key);
    if (!prev || size < prev.size) seen.set(key, { parsed, size });
  }
  return [...seen.values()].map((v) => v.parsed);
}

function parseHistoryRowText(innerText) {
  const lines = innerText.split("\n").map(normalizeSpace).filter(Boolean);
  const amountLine = lines.find((l) => AMOUNT_RE.test(l) || AMOUNT_LOOSE_RE.test(l));
  if (!amountLine) return null;
  const amount = parseAmountText(amountLine.match(AMOUNT_LOOSE_RE)?.[0] || amountLine);
  if (amount === null) return null;
  const contentLines = lines.filter(
    (l) =>
      !AMOUNT_RE.test(l) &&
      !AMOUNT_LOOSE_RE.test(l) &&
      !shouldSkipLine(l) &&
      !OPS_RE.test(l) &&
      l.length >= 2 &&
      l.length <= 140
  );
  if (!contentLines.length) return null;

  let category = contentLines.find((l) => isVtbCategoryLine(l)) || "";
  let merchant = contentLines.find((l) => l !== category) || contentLines[0] || "";

  if (!category && contentLines.length >= 2) {
    merchant = contentLines[0];
    category = contentLines[1];
  }

  return { merchant, category, amount };
}

function runTests() {
  let passed = 0;
  let failed = 0;

  function assert(name, cond) {
    if (cond) {
      passed += 1;
      console.log(`OK  ${name}`);
    } else {
      failed += 1;
      console.error(`FAIL ${name}`);
    }
  }

  const rowText = `Кафе и рестораны\n40 операций\n-19 966 ₽`;
  const parsed = parseCategoryRowText(rowText);
  assert("parses category row", parsed?.category === "Кафе и рестораны");
  assert("parses amount", parsed?.amount === -19966);
  assert("parses ops count", parsed?.operation_count === 40);

  assert("amount regex nested", AMOUNT_RE.test("-31 102,96 ₽"));
  assert("amount loose regex", AMOUNT_LOOSE_RE.test("Rest Mayakovskaya\n-1 000 ₽"));

  const multi = scrapeFromHtmlBlocks([
    `<div><div>Кафе и рестораны</div><div>18 операций</div><div><span>-31</span><span>102,96 ₽</span></div></div>`,
    `<div><div>Супермаркеты</div><div>21 операций</div><div>-14 648,43 ₽</div></div>`,
    `<div><div>Маркетплейсы</div><div>2 операции</div><div>-9 579 ₽</div></div>`,
  ]);
  assert("multi block scrape count", multi.length === 3);
  assert("multi block categories", multi.some((r) => r.category === "Супермаркеты"));

  const row2 = parseCategoryRowText(`Супермаркеты\n6 операций\n-7 014,63 ₽`);
  assert("supermarket row", row2?.category === "Супермаркеты" && row2.amount === -7014.63);

  const hist = parseHistoryRowText("ПОРТО МИКОНОС_ЗБР\nКафе и рестораны\n-5 000 ₽");
  assert("history merchant", hist?.merchant === "ПОРТО МИКОНОС_ЗБР");
  assert("history category", hist?.category === "Кафе и рестораны");
  assert("history amount", hist?.amount === -5000);

  const hist2 = parseHistoryRowText("ТК Lenta-124\nСупермаркеты\n-2 424,04 ₽");
  assert("history lenta", hist2?.merchant === "ТК Lenta-124" && hist2.amount === -2424.04);

  const hist3 = parseHistoryRowText("Rest Mayakovskaya\nКафе и рестораны\n-1 000 ₽");
  assert("history cafe hint", hist3?.category === "Кафе и рестораны");

  const income = parseHistoryRowText(
    '"Рекомендуй и получай. Зарплатная карта..."\nДругие зачисления\n+1 000 ₽'
  );
  assert("history income amount", income?.amount === 1000);
  assert("history income category", income?.category === "Другие зачисления");

  const AMOUNT_LOOSE = /(-?\s*[\d\s]+(?:[,.]\d+)?)\s*₽/;
  assert("loose amount in line", AMOUNT_LOOSE.test("АО МОСПРОЕКТ-4\n+87 609 ₽"));

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}

runTests();
