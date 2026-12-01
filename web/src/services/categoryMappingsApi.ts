export type SourceDirection = "incoming" | "outgoing";

interface SourceOperation {
  bank: string;
  direction: SourceDirection;
  received_at: string;
  kopecks: number;
  card_suffix?: string | null;
  line_id: string | null;
}

export interface CounterpartySource extends SourceOperation {
  type: "counterparty";
  counterparty_kind: string;
  counterparty: string;
  count: number;
}

interface UnnamedOperation extends SourceOperation {
  type: "operation";
  id: string;
  category_locked: boolean;
}

export type SmsSource = CounterpartySource | UnnamedOperation;
export type SourceChange =
  | Pick<CounterpartySource, "type" | "bank" | "direction" | "counterparty_kind" | "counterparty" | "line_id">
  | { type: "operation"; id: string; line_id: string | null };

export function counterpartyRole(kind: string | null | undefined, incoming: boolean) {
  if (kind === "merchant") return "Магазин";
  return incoming ? "Отправитель" : "Получатель";
}

export const smsBankNames: Record<string,string> = { vtb: "ВТБ", tbank: "Т-Банк" };
export const smsDate = new Intl.DateTimeFormat("ru-RU", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Moscow" });
export const smsAmount = new Intl.NumberFormat("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: "always" });

export function sourceKey(row: SmsSource) {
  return row.type === "operation" ? row.id : JSON.stringify([row.bank,row.direction,row.counterparty_kind,row.counterparty]);
}

const sourcesEndpoint = "/api/v1/director/sms/sources";

export async function loadSmsSources(params: URLSearchParams, signal: AbortSignal): Promise<{items: SmsSource[]; has_more: boolean}> {
  const response = await fetch(sourcesEndpoint + "?" + params, { signal, cache: "no-store" });
  if (!response.ok) throw Error("Не удалось загрузить источники операций. Попробуй обновить список.");
  return response.json();
}

export async function saveSourceChanges(changes: SourceChange[]) {
  const response = await fetch(sourcesEndpoint, {
    method: "PUT", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ changes }),
  });
  if (!response.ok) {
    const json = await response.json().catch(() => null);
    throw Error(typeof json?.detail === "string" ? json.detail : "Не удалось сохранить изменения. Попробуй ещё раз.");
  }
  const receipt = await response.json();
  if (receipt.saved !== changes.length) throw Error("Сервер не подтвердил запись категории.");
}
