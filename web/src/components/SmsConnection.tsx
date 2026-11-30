import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

type Connection = "loading" | "linked" | "unlinked" | "error";
const linkStyle = "inline-flex min-h-11 items-center text-sm text-cyan-300 underline";

export function SmsConnection({ showDownload = true, onUpdated }: { showDownload?: boolean; onUpdated?: (value: string | null) => void } = {}) {
  const [status, setStatus] = useState<Connection>("loading");
  const [facts,setFacts] = useState<{last:string|null; today:number}|null>(null);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active: AbortController | undefined;
    async function check() {
      if (document.hidden) return;
      active?.abort();
      const request = new AbortController();
      active = request;
      try {
        const response = await fetch("/api/v1/director/sms/status", { cache: "no-store", signal: request.signal });
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (typeof data.linked !== "boolean") throw new Error();
        if (!request.signal.aborted) {
          setFacts(typeof data.sms_today === "number" ? {last:data.last_sms_at, today:data.sms_today} : null);
          onUpdated?.(data.updated_at ?? null);
          setStatus(data.linked ? "linked" : "unlinked");
        }
      } catch {
        if (!request.signal.aborted) setStatus("error");
      }
    }
    void check();
    const interval = window.setInterval(check, 15000);
    window.addEventListener("pageshow", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      active?.abort();
      clearInterval(interval);
      window.removeEventListener("pageshow", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [retry, onUpdated]);

  return <section aria-label="Банковские SMS" className="flex flex-wrap items-center gap-x-5 pt-3">
    {status === "loading" && <p className="text-sm text-slate-300">Проверяем привязку телефона…</p>}
    {status === "linked" && <>
      <span className="text-sm font-medium text-emerald-300">Телефон привязан</span>
      {facts && <p className="text-sm text-slate-300">SMS-операций за сегодня (МСК): {facts.today}.
        {facts.last && <> Последняя операция · <time dateTime={facts.last}>{new Date(facts.last).toLocaleString("ru-RU",{timeZone:"Europe/Moscow",dateStyle:"short",timeStyle:"short"})} МСК</time></>}</p>}
      <Link to="/transactions" className={linkStyle}>Посмотреть операции</Link>
      <a href="/api/v1/director#sms" className={linkStyle}>Управление телефоном</a>
    </>}
    {status === "unlinked" && <>
      {showDownload && <a href="/downloads/wealth-sms.apk" download className="inline-flex min-h-11 items-center rounded-lg bg-cyan-400 px-4 text-sm font-semibold text-slate-950 hover:bg-cyan-300">Скачать Wealth SMS для Android</a>}
      <a href="/api/v1/director#sms" className={linkStyle}>Привязать телефон</a>
    </>}
    {status === "error" && <>
      <span>Не удалось проверить привязку телефона.</span>
      <button type="button" className={linkStyle} onClick={() => setRetry(n => n + 1)}>Повторить проверку</button>
    </>}
  </section>;
}
