import { useEffect, useState } from "react";

export type FactRow={category:string|null;name:string;incoming:boolean;count:number;kopecks:number};
export const budgetMonthKey=(year:number,index:number)=>index===11?`${year+1}-01`:`${year}-${String(index+2).padStart(2,"0")}`;
export function useOperationFact(month:string) {
  const [result,setResult]=useState<{month:string;rows:FactRow[]}|null>(null);
  const [error,setError]=useState("");
  useEffect(()=>{
    const abort=new AbortController();
    async function update(){
      try{
        const res=await fetch("/api/v1/director/sms/budget-fact?month="+month,{signal:abort.signal,cache:"no-store"});
        if(!res.ok) throw Error();
        const data=await res.json();
        if(!abort.signal.aborted){setResult({month,rows:data.items});setError("");}
      }catch{if(!abort.signal.aborted)setError("Не удалось обновить факт из операций.");}
    }
    void update();const timer=setInterval(update,45000);
    return ()=>{abort.abort();clearInterval(timer);};
  },[month]);
  const rows=result?.month===month?result.rows:null;
  const total=(incoming:boolean)=>(rows??[]).filter(r=>r.incoming===incoming).reduce((sum,r)=>sum+r.kopecks,0)/100;
  return {rows,error,income:total(true),expense:total(false)};
}
