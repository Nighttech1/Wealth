import type { GoalHistoryRow } from "../data/mockFinancialGoals";
import type { PortfolioValueRow } from "../types/assetPortfolio";
import { adjustedPortfolioValue } from "../types/assetPortfolio";
import type { YearFinancialParams } from "../types/yearFinancialParams";
import { DEFAULT_YEAR_FINANCIAL_PARAMS } from "../types/yearFinancialParams";
import {
  computeCagr,
  computeCumulativeNpvToIndex,
  computeDiscountedPaybackYears,
  computeMoic,
  computeNpv,
} from "./yearFinancialMetrics";

export type AssetMetricId =
  | "roi"
  | "net"
  | "npv"
  | "irr"
  | "payback"
  | "moic"
  | "cagr";

export const ASSET_METRIC_LABELS: Record<AssetMetricId, string> = {
  roi: "Рентабельность",
  net: "Чистый доход",
  npv: "NPV",
  irr: "IRR",
  payback: "Окупаемость",
  moic: "MOIC",
  cagr: "CAGR",
};

/** Подсказки: формула и пояснение расчёта */
export const ASSET_METRIC_HINTS: Record<AssetMetricId, string> = {
  net: "Чистый доход = прибыль + прирост стоимости за период. Берётся из таблиц «Генерация прибыли» и «Стоимость в портфеле».",
  roi: "Рентабельность (%) = (прибыль + прирост) ÷ скорректированная стоимость × 100. Скорректированная стоимость = значение в портфеле − прирост − пополнения.",
  npv: "NPV (₽) = Σ (денежный поток ÷ (1 + инфляция/100)^(t/12)), где t — номер месяца в выбранном году. Денежный поток = прибыль + прирост. Ставка инфляции — из Настройки → Финансы.",
  irr: "IRR (%): план = базовый IRR из настроек года; факт = годовая доходность от скорректированной стоимости: ((прибыль + прирост) ÷ база) × 12 × 100.",
  payback: "Дисконтированная окупаемость (лет) = момент, когда накопленные дисконтированные потоки (с учётом инфляции) покрывают начальные вложения (базовая стоимость + пополнения на старте года).",
  moic: "MOIC = (стоимость на конец года + сумма прибыли за год) ÷ (базовая стоимость на начало + все пополнения за год). Показывает, во сколько раз вырос вложенный капитал.",
  cagr: "CAGR (% годовых) = ((стоимость на конец ÷ база на начало)^(12 ÷ число месяцев) − 1) × 100. База — скорректированная стоимость первого месяца года.",
};

function alignProfitRow(
  valueRow: PortfolioValueRow,
  profitRows: GoalHistoryRow[],
  index: number,
): GoalHistoryRow {
  const byPeriod = profitRows.find((p) => p.period === valueRow.period);
  return (
    byPeriod ??
    profitRows[index] ?? {
      period: valueRow.period,
      granularity: valueRow.granularity,
      plan: 0,
      fact: 0,
    }
  );
}

/** Показатели по периодам выбранного года */
export function computeAssetMetricRows(
  metricId: AssetMetricId,
  valueRows: PortfolioValueRow[],
  profitRows: GoalHistoryRow[],
  yearParams: YearFinancialParams = DEFAULT_YEAR_FINANCIAL_PARAMS,
): GoalHistoryRow[] {
  const inflation = yearParams.inflationPercent;
  const baseIrr = yearParams.baseIrrPercent;

  const yearPaybackPlan = computeDiscountedPaybackYears(valueRows, profitRows, inflation, "plan");
  const yearPaybackFact = computeDiscountedPaybackYears(valueRows, profitRows, inflation, "fact");
  const yearMoicPlan = computeMoic(valueRows, profitRows, "plan");
  const yearMoicFact = computeMoic(valueRows, profitRows, "fact");
  const yearCagrPlan = computeCagr(valueRows, "plan");
  const yearCagrFact = computeCagr(valueRows, "fact");
  const yearNpvPlan = computeNpv(valueRows, profitRows, inflation, "plan");
  const yearNpvFact = computeNpv(valueRows, profitRows, inflation, "fact");

  return valueRows.map((v, i) => {
    const profit = alignProfitRow(v, profitRows, i);
    const basePlan = adjustedPortfolioValue(v, "plan");
    const baseFact = adjustedPortfolioValue(v, "fact");
    const incomePlan = profit.plan + v.growthPlan;
    const incomeFact = profit.fact + v.growthFact;

    let plan = 0;
    let fact = 0;

    switch (metricId) {
      case "net":
        plan = incomePlan;
        fact = incomeFact;
        break;
      case "roi":
        plan = basePlan > 0 ? (incomePlan / basePlan) * 100 : 0;
        fact = baseFact > 0 ? (incomeFact / baseFact) * 100 : 0;
        break;
      case "npv":
        plan = i === valueRows.length - 1 ? yearNpvPlan : computeCumulativeNpvToIndex(valueRows, profitRows, inflation, "plan", i);
        fact = i === valueRows.length - 1 ? yearNpvFact : computeCumulativeNpvToIndex(valueRows, profitRows, inflation, "fact", i);
        break;
      case "irr":
        plan = baseIrr;
        fact = baseFact > 0 ? (incomeFact / baseFact) * 100 * 12 : 0;
        break;
      case "payback":
        plan = yearPaybackPlan ?? 0;
        fact = yearPaybackFact ?? 0;
        break;
      case "moic":
        plan = yearMoicPlan;
        fact = yearMoicFact;
        break;
      case "cagr":
        plan = yearCagrPlan;
        fact = yearCagrFact;
        break;
    }

    return {
      period: v.period,
      granularity: v.granularity,
      plan: Math.round(plan * 100) / 100,
      fact: Math.round(fact * 100) / 100,
    };
  });
}

export function metricDisplayValue(metricId: AssetMetricId, value: number): string {
  if (metricId === "net" || metricId === "npv") {
    return new Intl.NumberFormat("ru-RU", {
      style: "currency",
      currency: "RUB",
      maximumFractionDigits: 0,
    }).format(value);
  }
  if (metricId === "payback") {
    if (value <= 0) return "—";
    return `${value.toFixed(2)} лет`;
  }
  if (metricId === "moic") {
    if (value <= 0) return "—";
    return `${value.toFixed(2)}×`;
  }
  return `${value.toFixed(1)}%`;
}
