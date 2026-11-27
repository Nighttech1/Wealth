import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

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
  useEffect(()=>{
    const controller=new AbortController();
    async function load(){
      try {
        const r=await fetch(url,{cache:"no-store",signal:controller.signal});
        if(!r.ok) throw Error();
        const next=await r.json() as Quote;
        if(!controller.signal.aborted) {setQuote(next);setError("");}
      } catch {if(!controller.signal.aborted) setError("Не удалось загрузить настройки курса.");}
      finally {if(!controller.signal.aborted) setBusy(false);}
    }
    void load();
    const timer=window.setInterval(load,3600000);
    return ()=>{controller.abort();window.clearInterval(timer);};
  },[]);
  async function save(code:string){
    setBusy(true);setError("");
    try {
      const r=await fetch(url+"/"+encodeURIComponent(code),{method:"PUT"});
      if(!r.ok) throw Error();
      setQuote(prev=>({...prev,currency:code}));
    } catch {setError("Не удалось сохранить валюту.");}
    finally {setBusy(false);}
  }
  return <Context.Provider value={{...quote,...valuation(quote),busy,error,save}}>{children}</Context.Provider>;
}
