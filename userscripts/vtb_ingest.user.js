// ==UserScript==
// @name         Wealth Symmetry — экспорт ВТБ Онлайн
// @namespace    https://wealth-symmetry.local
// @version      0.7.0
// @description  Пассивный экспорт истории операций и аналитики ВТБ в Wealth Symmetry
// @author       Wealth Symmetry
// @match        https://online.vtb.ru/*
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @connect      wealth.nighttech.ru
// @run-at       document-idle
// ==/UserScript==

(function () {
  "use strict";

  const API_BASE = "https://wealth.nighttech.ru";
  GM_registerMenuCommand("Ключ импорта Wealth", () => {
    const value = window.prompt("Введите отдельный ключ импорта Wealth");
    if (value && value.trim()) { GM_setValue("wealthIngestKey", value.trim()); location.reload(); }
  });
  const BTN_ID = "ws-vtb-export-btn";

  const AMOUNT_RE = /^[+-]?\s*[\d\s]+(?:[,.]\d+)?\s*₽\s*$/;
  const AMOUNT_LOOSE_RE = /(-?\s*[\d\s]+(?:[,.]\d+)?)\s*₽/;
  const OPS_RE = /(\d+)\s+операци/i;
  const DATE_HEADER_RE =
    /^(Сегодня|Вчера|\d{1,2}\s+[а-яё]+(?:,\s*\d{1,2}\s+[а-яё]+)?|\d{1,2}\.\d{1,2}\.\d{4})/i;
  const SKIP_LINES = [
    "Выбрать все",
    "По сумме",
    "Категория",
    "Метки",
    "Потрачено",
    "ВТБ",
    "Главная",
    "Платежи",
    "История",
    "Справки",
    "Продукты",
    "Открыть новый",
    "Фильтр",
    "Поиск",
    "Еще",
    "Ещё",
    "Экспорт в WS",
    "WS: парсер выключен",
  ];

  /** Типичные категории ВТБ — помогают отделить категорию от названия магазина. */
  const VTB_CATEGORY_HINTS = [
    "Кафе и рестораны",
    "Супермаркеты",
    "Транспорт",
    "Красота",
    "Услуги",
    "Развлечения",
    "Табак",
    "Здоровье",
    "Между счетами",
    "Другие зачисления",
    "Маркетплейсы",
    "Аптеки",
    "Цифровой контент",
    "Платежи и переводы",
    "Переводы людям",
    "Наличные",
    "Финансовые операции",
  ];

  const RU_MONTHS = {
    январ: 1,
    феврал: 2,
    март: 3,
    апрел: 4,
    май: 5,
    июн: 6,
    июл: 7,
    август: 8,
    сентябр: 9,
    октябр: 10,
    ноябр: 11,
    декабр: 12,
  };

  function normalizeSpace(text) {
    return (text || "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
  }

  function parseAmountText(text) {
    const cleaned = normalizeSpace(text)
      .replace(/₽/g, "")
      .replace(/\s/g, "")
      .replace(",", ".");
    const n = parseFloat(cleaned);
    return Number.isFinite(n) ? n : null;
  }

  function detectPeriodLabel() {
    const bodyText = document.body.innerText || "";
    const spent = bodyText.match(/Потрачено\s+за\s+([^\n\r.]+)/i);
    if (spent) return normalizeSpace(spent[1]);

    const chips = [...document.querySelectorAll("button, span, div, a")];
    for (const el of chips) {
      const t = normalizeSpace(el.textContent);
      if (t.length <= 12 && Object.keys(RU_MONTHS).some((m) => t.toLowerCase().startsWith(m))) {
        return t.replace(/[×x✕]/gi, "").trim();
      }
    }

    const path = location.pathname + location.search;
    if (path.includes("analytics")) return "analytics";
    return "";
  }

  function monthFromPeriodLabel(label) {
    const lower = (label || "").toLowerCase();
    for (const [prefix, num] of Object.entries(RU_MONTHS)) {
      if (lower.startsWith(prefix)) return num;
    }
    return null;
  }

  function periodToIsoDate(periodLabel) {
    const now = new Date();
    const month = monthFromPeriodLabel(periodLabel);
    if (!month) {
      return now.toISOString().slice(0, 10);
    }
    const year = now.getFullYear();
    const lastDay = new Date(year, month, 0).getDate();
    const mm = String(month).padStart(2, "0");
    const dd = String(lastDay).padStart(2, "0");
    return `${year}-${mm}-${dd}`;
  }

  function shouldSkipLine(line) {
    if (!line || line.length < 2) return true;
    return SKIP_LINES.some((s) => line.includes(s));
  }

  function formatIsoDate(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function parseRussianDateHeader(text) {
    const t = normalizeSpace(text).toLowerCase();
    const now = new Date();

    if (t.startsWith("сегодня")) return formatIsoDate(now);
    if (t.startsWith("вчера")) {
      const d = new Date(now);
      d.setDate(d.getDate() - 1);
      return formatIsoDate(d);
    }

    const m = t.match(/(\d{1,2})\s+([а-яё]+)/);
    if (m) {
      const day = parseInt(m[1], 10);
      const month = monthFromPeriodLabel(m[2]);
      if (month) {
        let year = now.getFullYear();
        if (month > now.getMonth() + 1) year -= 1;
        return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      }
    }

    const dotted = t.match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/);
    if (dotted) {
      return `${dotted[3]}-${dotted[2].padStart(2, "0")}-${dotted[1].padStart(2, "0")}`;
    }
    return null;
  }

  /** Минимальные DOM-узлы с суммой (в т.ч. если ₽ в соседнем span). */
  function findAmountElements() {
    const all = [...document.querySelectorAll("*")].filter((el) => {
      if (el.tagName === "SCRIPT" || el.tagName === "STYLE" || el.tagName === "SVG") return false;
      const t = normalizeSpace(el.textContent);
      if (!t || t.length > 64) return false;
      return AMOUNT_LOOSE_RE.test(t);
    });

    return all.filter((el) => {
      const t = normalizeSpace(el.textContent);
      const match = t.match(AMOUNT_LOOSE_RE);
      if (!match) return false;
      const amountOnly = normalizeSpace(match[0]);
      if (!AMOUNT_RE.test(amountOnly)) return false;
      if (t.length - amountOnly.length > 24) return false;
      for (const child of el.querySelectorAll("*")) {
        const ct = normalizeSpace(child.textContent);
        if (ct && ct.length <= 64 && AMOUNT_LOOSE_RE.test(ct)) return false;
      }
      return true;
    });
  }

  function isVtbCategoryLine(line) {
    const lower = line.toLowerCase();
    return VTB_CATEGORY_HINTS.some(
      (h) => lower === h.toLowerCase() || lower.includes(h.toLowerCase())
    );
  }

  function findDateForElement(el) {
    const rect = el.getBoundingClientRect();
    const headers = [...document.querySelectorAll("div, span, h2, h3, h4, time, p")].filter(
      (h) => {
        const t = normalizeSpace(h.textContent);
        return t.length >= 3 && t.length <= 60 && DATE_HEADER_RE.test(t);
      }
    );

    let bestDate = null;
    let bestTop = -Infinity;
    for (const h of headers) {
      const hr = h.getBoundingClientRect();
      if (hr.top <= rect.top + 8 && hr.top > bestTop) {
        const parsed = parseRussianDateHeader(h.textContent);
        if (parsed) {
          bestTop = hr.top;
          bestDate = parsed;
        }
      }
    }
    return bestDate || formatIsoDate(new Date());
  }

  function parseHistoryRow(rowEl) {
    const lines = (rowEl.innerText || rowEl.textContent || "")
      .split("\n")
      .map(normalizeSpace)
      .filter(Boolean);

    const amountLine = lines.find((l) => AMOUNT_RE.test(l) || AMOUNT_LOOSE_RE.test(l));
    if (!amountLine) return null;

    const amount = parseAmountText(amountLine.match(AMOUNT_LOOSE_RE)?.[0] || amountLine);
    if (amount === null) return null;

    const contentLines = lines.filter(
      (l) =>
        !AMOUNT_RE.test(l) &&
        !AMOUNT_LOOSE_RE.test(l) &&
        !shouldSkipLine(l) &&
        !DATE_HEADER_RE.test(l) &&
        !OPS_RE.test(l) &&
        l.length >= 2 &&
        l.length <= 140
    );

    if (contentLines.length === 0) return null;

    let category = contentLines.find((l) => isVtbCategoryLine(l)) || "";
    let merchant = contentLines.find((l) => l !== category) || contentLines[0] || "";

    if (!category && contentLines.length >= 2) {
      merchant = contentLines[0];
      category = contentLines[1];
    } else if (!merchant && contentLines.length === 1) {
      merchant = contentLines[0];
    }

    if (shouldSkipLine(merchant) || merchant.length < 2) return null;
    if (isVtbCategoryLine(merchant) && !category) {
      category = merchant;
      merchant = "Операция";
    }

    return { merchant, category, amount };
  }

  function collectHistoryRow(el, bestByKey) {
    const text = el.innerText || el.textContent || "";
    if (!text.includes("₽")) return;
    if (text.length > 320 || text.length < 4) return;
    if (OPS_RE.test(text)) return;

    const parsed = parseHistoryRow(el);
    if (!parsed) return;

    const date = findDateForElement(el);
    const key = `${date}|${parsed.merchant}|${parsed.amount}|${parsed.category}`;
    const prev = bestByKey.get(key);
    if (!prev || text.length < prev.textLen) {
      bestByKey.set(key, { parsed, textLen: text.length, date });
    }
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /** Контейнер со скроллом списка операций (ВТБ часто виртуализирует DOM). */
  function findHistoryScrollContainer() {
    const candidates = [...document.querySelectorAll("main, section, div, ul")];
    let best = null;
    let bestScore = 0;
    for (const el of candidates) {
      if (el.scrollHeight <= el.clientHeight + 48) continue;
      const style = getComputedStyle(el);
      if (!/(auto|scroll)/.test(style.overflowY)) continue;
      const text = el.innerText || "";
      if (!text.includes("₽")) continue;
      const score = el.querySelectorAll("li, a, [role='listitem']").length;
      if (score > bestScore) {
        bestScore = score;
        best = el;
      }
    }
    return best || document.scrollingElement || document.documentElement;
  }

  function collectAllHistoryRows(bestByKey) {
    const blockSelectors = "a, li, div, button, [role='button'], [role='listitem']";
    for (const el of document.querySelectorAll(blockSelectors)) {
      collectHistoryRow(el, bestByKey);
    }
    for (const amountEl of findAmountElements()) {
      let node = amountEl.parentElement;
      for (let depth = 0; depth < 14 && node; depth += 1) {
        collectHistoryRow(node, bestByKey);
        node = node.parentElement;
      }
    }
  }

  function historyMapToOutput(bestByKey) {
    const out = [];
    let index = 0;
    for (const { parsed, date } of bestByKey.values()) {
      index += 1;
      out.push({
        id: `history-${date}-${index}-${parsed.merchant}-${parsed.amount}`
          .replace(/\s+/g, "_")
          .slice(0, 120),
        date,
        amount: parsed.amount,
        category: parsed.category || "",
        merchant: parsed.merchant,
        description: parsed.merchant,
        source_page: "history",
        currency: "RUB",
      });
    }
    return out;
  }

  /** Прокрутка списка и сбор всех загруженных в DOM операций. */
  async function scrapeHistoryOperations() {
    const bestByKey = new Map();
    const root = findHistoryScrollContainer();
    const useWindow = root === document.documentElement || root === document.body;

    const getScrollTop = () => (useWindow ? window.scrollY : root.scrollTop);
    const setScrollTop = (v) => {
      if (useWindow) window.scrollTo({ top: v, behavior: "instant" });
      else root.scrollTop = v;
    };
    const getMaxScroll = () =>
      useWindow
        ? Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
        : Math.max(0, root.scrollHeight - root.clientHeight);
    const step = () =>
      useWindow ? Math.max(280, window.innerHeight * 0.82) : Math.max(280, root.clientHeight * 0.82);

    setScrollTop(0);
    await sleep(500);
    collectAllHistoryRows(bestByKey);

    let lastCount = bestByKey.size;
    let stagnant = 0;
    const maxPasses = 80;

    for (let pass = 0; pass < maxPasses; pass += 1) {
      const pos = getScrollTop();
      const max = getMaxScroll();
      if (pos >= max - 16) stagnant += 1;
      else {
        setScrollTop(pos + step());
        stagnant = 0;
      }
      await sleep(420);
      collectAllHistoryRows(bestByKey);

      if (bestByKey.size > lastCount) {
        lastCount = bestByKey.size;
        stagnant = 0;
      } else if (stagnant >= 4) {
        break;
      }
    }

    setScrollTop(getMaxScroll());
    await sleep(700);
    collectAllHistoryRows(bestByKey);

    return historyMapToOutput(bestByKey);
  }

  function parseCategoryRow(rowEl) {
    const lines = (rowEl.innerText || rowEl.textContent || "")
      .split("\n")
      .map(normalizeSpace)
      .filter(Boolean);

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
        l.length <= 100 &&
        !/^\d+$/.test(l)
    );

    if (!category) return null;

    return {
      category,
      amount,
      operation_count: opsMatch ? parseInt(opsMatch[1], 10) : null,
    };
  }

  /** Страница «Аналитика → Расходы» — сводка по категориям (видимые строки на экране). */
  function scrapeAnalyticsCategories() {
    const period = detectPeriodLabel();
    const date = periodToIsoDate(period);
    /** category|amount → лучший (самый узкий) DOM-узел */
    const bestByKey = new Map();

    const candidates = [
      ...document.querySelectorAll("div, li, article, a, button, label, tr, span"),
    ];

    for (const el of candidates) {
      const text = el.innerText || el.textContent || "";
      if (!OPS_RE.test(text)) continue;
      if (text.length < 8 || text.length > 400) continue;

      const parsed = parseCategoryRow(el);
      if (!parsed) continue;

      const key = `${parsed.category}|${parsed.amount}`;
      const prev = bestByKey.get(key);
      if (!prev || text.length < prev.textLen) {
        bestByKey.set(key, { parsed, textLen: text.length });
      }
    }

    const out = [];
    for (const { parsed } of bestByKey.values()) {
      const opsHint = parsed.operation_count
        ? `${parsed.operation_count} операций`
        : "сводка";
      const periodHint = period ? ` за ${period}` : "";

      out.push({
        id: `analytics-${period}-${parsed.category}-${parsed.amount}`
          .replace(/\s+/g, "_")
          .slice(0, 120),
        date,
        amount: parsed.amount,
        category: parsed.category,
        merchant: `${opsHint}${periodHint}`,
        description: `${parsed.category} (${opsHint}${periodHint})`,
        operation_count: parsed.operation_count,
        period,
        source_page: "analytics",
        currency: "RUB",
      });
    }

    return out;
  }

  async function scrapeTransactions() {
    const path = (location.pathname + location.search).toLowerCase();

    if (path.includes("/history")) {
      const history = await scrapeHistoryOperations();
      if (history.length) return history;
    }

    if (path.includes("analytics") || path.includes("myfinance")) {
      const analytics = scrapeAnalyticsCategories();
      if (analytics.length) return analytics;
    }

    const history = await scrapeHistoryOperations();
    if (history.length) return history;

    return scrapeAnalyticsCategories();
  }

  function fetchParserStatus() {
    return new Promise((resolve) => {
      GM_xmlhttpRequest({
        method: "GET",
        url: `${API_BASE}/api/v1/ingest/parser-status`,
        headers: {
          Authorization: `Bearer ${GM_getValue("wealthIngestKey", "")}`,
        },
        onload(response) {
          if (response.status >= 200 && response.status < 300) {
            try {
              resolve(JSON.parse(response.responseText).enabled === true);
            } catch {
              resolve(false);
            }
          } else {
            resolve(false);
          }
        },
        onerror() {
          resolve(false);
        },
      });
    });
  }

  function postToApi(transactions) {
    return new Promise((resolve, reject) => {
      GM_xmlhttpRequest({
        method: "POST",
        url: `${API_BASE}/api/v1/ingest/vtb`,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${GM_getValue("wealthIngestKey", "")}`,
        },
        data: JSON.stringify({ transactions }),
        onload(response) {
          if (response.status >= 200 && response.status < 300) {
            try {
              resolve(JSON.parse(response.responseText));
            } catch {
              resolve({ status: "success", raw: response.responseText });
            }
          } else if (response.status === 403) {
            reject(
              new Error(
                "Парсер отключён в Wealth Symmetry. Включите его в разделе «Парсинг» на wealth.nighttech.ru."
              )
            );
          } else {
            reject(new Error(`API ${response.status}: ${response.responseText}`));
          }
        },
        onerror() {
          reject(new Error("Сеть недоступна. Запущен ли API на wealth.nighttech.ru?"));
        },
      });
    });
  }

  function setButtonState(btn, text, busy) {
    btn.textContent = text;
    btn.disabled = !!busy;
    btn.style.cursor = busy ? "wait" : "pointer";
    if (btn.dataset.parserOff === "1") {
      btn.style.opacity = "0.55";
    } else {
      btn.style.opacity = busy ? "0.7" : "1";
    }
  }

  function applyParserState(btn, enabled) {
    if (!enabled) {
      btn.dataset.parserOff = "1";
      btn.textContent = "WS: парсер выключен";
      btn.title =
        "Парсер отключён в Wealth Symmetry (раздел «Парсинг»). Данные с сайта банка не принимаются.";
      btn.style.borderColor = "rgba(251, 191, 36, 0.5)";
      btn.style.color = "#fbbf24";
      btn.style.opacity = "0.55";
    } else {
      delete btn.dataset.parserOff;
      btn.textContent = "Экспорт в WS";
      btn.title = "Wealth Symmetry: экспорт категорий/операций (только чтение DOM)";
      btn.style.borderColor = "rgba(0, 219, 233, 0.5)";
      btn.style.color = "#00dbe9";
      btn.style.opacity = "1";
    }
  }

  async function refreshParserUi(btn) {
    const enabled = await fetchParserStatus();
    applyParserState(btn, enabled);
    return enabled;
  }

  function injectButton() {
    if (document.getElementById(BTN_ID)) return;

    const btn = document.createElement("button");
    btn.id = BTN_ID;
    btn.type = "button";
    btn.textContent = "Экспорт в WS";
    btn.title = "Wealth Symmetry: экспорт категорий/операций (только чтение DOM)";
    Object.assign(btn.style, {
      position: "fixed",
      bottom: "24px",
      right: "24px",
      zIndex: "9999",
      padding: "12px 18px",
      borderRadius: "10px",
      border: "1px solid rgba(0, 219, 233, 0.5)",
      background: "rgba(5, 6, 20, 0.92)",
      color: "#00dbe9",
      fontFamily: "system-ui, sans-serif",
      fontSize: "14px",
      fontWeight: "600",
      boxShadow: "0 4px 24px rgba(0, 219, 233, 0.25)",
    });

    btn.addEventListener("click", async () => {
      if (btn.dataset.parserOff === "1") {
        alert(
          "Парсер банковских сайтов отключён в Wealth Symmetry.\n\n" +
            "Включите его в разделе «Парсинг» на wealth.nighttech.ru, если хотите снова отправлять данные."
        );
        return;
      }

      setButtonState(btn, "Сбор данных…", true);
      let transactions = [];
      try {
        transactions = await scrapeTransactions();
      } catch (err) {
        alert(`Ошибка сбора: ${err.message || err}`);
        await refreshParserUi(btn);
        return;
      }
      if (!transactions.length) {
        alert(
          "Операции не найдены на этой странице.\n\n" +
            "• История: online.vtb.ru/history — список операций с суммой в ₽\n" +
            "• Аналитика: myFinance/analytics — сводка «N операций»\n\n" +
            "Скрипт прокручивает список автоматически, но если операций мало — подождите загрузки и повторите.\n" +
            "Отладка в консоли: await WS_scrapeVtb()"
        );
        await refreshParserUi(btn);
        return;
      }

      const stillEnabled = await fetchParserStatus();
      if (!stillEnabled) {
        applyParserState(btn, false);
        alert(
          "Парсер отключён в Wealth Symmetry. Включите его в разделе «Парсинг» перед отправкой."
        );
        return;
      }

      setButtonState(btn, "Отправка…", true);
      try {
        const result = await postToApi(transactions);
        const processed = result.processed ?? transactions.length;
        const requestId = result.parsing_request_id;
        const mode =
          transactions[0]?.source_page === "analytics" ? "сводка по категориям" : "операции";
        alert(
          `Готово (${mode})!\n` +
            `Собрано операций: ${transactions.length}\n` +
            `Отправлено в API: ${processed}\n` +
            `Создана заявка парсинга — откройте раздел «Парсинг» в Wealth Symmetry и подтвердите изменения.` +
            (requestId ? `\nID заявки: ${requestId}` : "")
        );
      } catch (err) {
        alert(`Ошибка: ${err.message || err}`);
      } finally {
        await refreshParserUi(btn);
      }
    });

    document.body.appendChild(btn);
    void refreshParserUi(btn);
    setInterval(() => {
      void refreshParserUi(btn);
    }, 30000);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", injectButton);
  } else {
    injectButton();
  }

  /** Экспорт для ручной отладки в консоли: WS_scrapeVtb() */
  window.WS_scrapeVtb = scrapeTransactions;
})();
