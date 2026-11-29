import { useEffect, useState } from "react";

import { watchFinanceChanges } from "../../services/budgetCatalog";

export type FactRow={portfolio?:boolean;director?:boolean;category:string|null;name:string;incoming:boolean;count:number;kopecks:number};
export const budgetMonthKey=(year:number,index:number)=>index===11?`${year+1}-01`:`${year}-${String(index+2).padStart(2,"0")}`;
export function useOperationFact(month:string) {
  const [result,setResult]=useState<{month:string;rows:FactRow[]}|null>(null);
  const [error,setError]=useState("");
  useEffect(()=>{
    const abort=new AbortController();
    let sequence=0;
    async function update(){
      const request=++sequence;
      try{
        const res=await fetch("/api/v1/director/sms/budget-fact?month="+month,{signal:abort.signal,cache:"no-store"});
        if(!res.ok) throw Error();
        const data=await res.json();
        if(!abort.signal.aborted && request===sequence) {
          const grouped=new Map<string,FactRow>();
          for(const entry of data.items as FactRow[]) {
            const category=entry.category ?? (entry.incoming ? "inc-unmapped" : "exp-unmapped");
            const old=grouped.get(category);
            grouped.set(category,{...entry, category, count:entry.count+(old?.count??0), kopecks:entry.kopecks+(old?.kopecks??0)});
          }
          setResult({month,rows:[...grouped.values()]});setError("");
        }
      }catch{if(!abort.signal.aborted)setError("Не удалось обновить факт из операций.");}
    }
    const unsubscribe=watchFinanceChanges(update);
    void update();const timer=setInterval(update,45000);
    return ()=>{abort.abort();unsubscribe();clearInterval(timer);};
  },[month]);
  const rows=result?.month===month?result.rows:null;
  const total=(incoming:boolean)=>(rows??[]).filter(r=>r.incoming===incoming).reduce((sum,r)=>sum+r.kopecks,0)/100;
  return {rows,error,income:total(true),expense:total(false)};
}
