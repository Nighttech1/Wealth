import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useAppRestore } from "./AppRestoreContext";
import { synchronizeFinancialRecords } from "../services/cloudSync";

const endpoint = "/api/v1/settings/synchronization";
export const synchronizationEvent = "wealth-synchronization";
type Schedule = {interval_minutes:number; last_success:string|null; last_attempt:string|null; error:string|null};
const Context = createContext<{
  schedule:Schedule|null; error:string; save:(minutes:number)=>Promise<void>;
} | null>(null);

export function SynchronizationProvider({children}:{children:ReactNode}) {
  const [schedule,setSchedule] = useState<Schedule|null>(null);
  const [error,setError] = useState("");
  const [localError,setLocalError] = useState("");
  const revision = useRef(0);
  const {reloadFromLocalStorage} = useAppRestore();
  useEffect(()=>{
    let active = true, busy = false;
    let previous: string|null|undefined;
    let lastLocal = Date.now();
    async function check() {
      if (busy) return;
      busy = true;
      const seq = revision.current;
      try {
        const response = await fetch(endpoint,{cache:"no-store"});
        if (!response.ok) throw Error();
        const state:Schedule = await response.json();
        if (!active || seq !== revision.current) return;
        setSchedule(state);
        setError("");
        const completed = previous !== undefined && previous !== state.last_attempt;
        previous = state.last_attempt;
        if (completed || Date.now()-lastLocal >= state.interval_minutes*60000) {
          window.dispatchEvent(new Event(synchronizationEvent));
          const records = await synchronizeFinancialRecords();
          if (!active) return;
          if (records.applied) reloadFromLocalStorage();
          setLocalError(records.message);
          lastLocal = Date.now();
        }
      } catch {if (active) setError("Не удалось получить статус синхронизации.");}
      finally {busy=false;}
    }
    void check();
    const timer = window.setInterval(check,30000);
    window.addEventListener("focus",check);
    return ()=>{active=false; clearInterval(timer); window.removeEventListener("focus",check);};
  },[reloadFromLocalStorage]);
  async function save(minutes:number) {
    const response = await fetch(endpoint,{method:"PUT", headers:{"Content-Type":"application/json"},
      body:JSON.stringify({minutes})});
    if (!response.ok) throw Error("Не удалось сохранить интервал.");
    const saved:Schedule = await response.json();
    revision.current++;
    setSchedule(saved); setError("");
  }
  return <Context.Provider value={{schedule,error:error || localError,save}}>{children}</Context.Provider>;
}

export function useSynchronization() {
  const value = useContext(Context);
  if (!value) throw Error("SynchronizationProvider is missing");
  return value;
}
