import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";

type Quote = {currency:string; rates:Record<string,number>; date:string|null; stale:boolean};
const initial:Quote={currency:"RUB",rates:{RUB:1},date:null,stale:false};
const url="/api/v1/director/valuation";
const numbers=new Intl.NumberFormat("ru-RU",{maximumFractionDigits:2});

export function valuation(quote:Quote) {
  function convert(value:number, from="RUB") {
    const code=from.toUpperCase();
    if (!Number.isFinite(value)) return null;
    if (code===quote.currency) return value;
    const base=quote.rates[code], target=quote.rates[quote.currency];
    return base>0 && target>0 ? value*base/target : null;
  }
  function plain(value:number|null|undefined,from="RUB") {
    const n=value==null?null:convert(value,from);
    return n==null?"—":numbers.format(n);
  }
  function total(amounts:Map<string,number>|null) {
    if (!amounts) return null;
    let sum=0;
    for(const [code,value] of amounts) {
      const n=convert(value,code);
      if(n==null) return null;
      sum+=n;
    }
    return sum;
  }
  function money(value:number,from="RUB") {
    const n=convert(value,from);
    return n==null?"—":new Intl.NumberFormat("ru-RU",{style:"currency",currency:quote.currency,maximumFractionDigits:quote.currency==="RUB"?0:2}).format(n);
  }
  return {convert,plain,total,money};
}

const Context=createContext({...initial,...valuation(initial),busy:true,error:"",save:async (_code:string)=>{}});
export const useValuation=()=>useContext(Context);

export function ValuationProvider({children}:{children:ReactNode}) {
  const [quote,setQuote]=useState(initial);
  const [busy,setBusy]=useState(true);
  const [error,setError]=useState("");
  const revision = useRef(0);
  const saving = useRef(false);
  useEffect(()=>{
    const controller=new AbortController();
    async function load(){
      if (saving.current) return;
      const request = ++revision.current;
      const current = () => !controller.signal.aborted && request === revision.current;
      try {
        const r=await fetch(url,{cache:"no-store",signal:controller.signal});
        if(!r.ok) throw Error();
        const next=await r.json() as Quote;
        if(current()) {setQuote(next);setError("");}
      } catch {if(current()) setError("Не удалось загрузить настройки курса.");}
      finally {if(current()) setBusy(false);}
    }
    void load();
    window.addEventListener("wealth-synchronization",load);
    const timer=window.setInterval(load,3600000);
    return ()=>{window.removeEventListener("wealth-synchronization",load);controller.abort();window.clearInterval(timer);};
  },[]);
  async function save(code:string){
    if (saving.current) return;
    saving.current = true;
    ++revision.current;
    setBusy(true);setError("");
    try {
      const r=await fetch(url+"/"+encodeURIComponent(code),{method:"PUT"});
      if(!r.ok) throw Error();
      setQuote(prev=>({...prev,currency:code}));
    } catch {setError("Не удалось сохранить валюту.");}
    finally {saving.current = false;setBusy(false);}
  }
  return <Context.Provider value={{...quote,...valuation(quote),busy,error,save}}>{children}</Context.Provider>;
}
