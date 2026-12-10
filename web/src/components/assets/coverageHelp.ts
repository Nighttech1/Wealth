export function coverageAction(reason:string) {
  if (/SMS/.test(reason)) return "Нужна банковская выписка с остатками, пополнениями, выводами и начислениями за выбранные даты.";
  if (/начало периода или курса/.test(reason)) return "Нужны остаток, цена и курс на открытие периода. Можно выбрать месяц, для которого сохранена начальная оценка.";
  if (/конечной цены/.test(reason)) return "Обнови оценку на конец периода. Для облигации нужны цена и НКД, для валютной позиции — курс.";
  if (/месяц|датирован/i.test(reason) && !/однозначной/.test(reason)) return "Нужны точные даты и суммы операций из выписки.";
  if (/однозначной/.test(reason)) return "Проверь даты и суммы вложений и возвратов. Если всё верно, используй денежный результат за период.";
  if (/курс/.test(reason)) return "Проверь валюту операции и исторический курс на её дату.";
  if (/перенос|движени/i.test(reason)) return "Сверь инструмент, количество, сумму и валюту движения с выпиской.";
  if (/Журнал/.test(reason)) return "Обнови историю операций брокера до начала периода или выбери полностью загруженный месяц.";
  if (/Границы|Нет оценки в выбранном/.test(reason)) return "Выбери период, за который по счетам есть оценки на общие даты.";
  return "Сверь начальную и конечную стоимость и все операции по выписке за выбранный период.";
}

export type CoverageGap={name:string;reason:string};
export function groupGaps(rows:CoverageGap[]) {
  const groups=new Map<string,string[]>();
  for(const row of rows) {
    const names=groups.get(row.reason)??[];
    names.push(row.name);
    groups.set(row.reason,names);
  }
  return [...groups];
}
