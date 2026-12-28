"use client";

import { useState, useEffect } from "react";
import { History, ImagePlus } from "lucide-react";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { byId } from "@/lib/repair-catalog";
import { impactLabels, type ImpactFlag } from "@/lib/repair-priority";
import { PhotoInput, type RepairDraft } from "./repair-fields";
import { Equipment } from "./equipment";

type Entry = {
  id:string; kind:"report"|"progress"|"event"; event:string; issue?:string|null; equipment?:string|null;
  priority?:string|null; reason?:string|null; flags?:string[]; note?:string|null; at:string;
  photoUrl?:string|null; reporter?:string|null;
};

export function RepairHistory({ orderId,canAdd=false }:{orderId:string;canAdd?:boolean}) {
  const [open,setOpen]=useState(false);
  return <details className="rp-history" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary><History size={17} aria-hidden/>Activity &amp; photos</summary>
    {open && <Entries key={orderId} orderId={orderId} canAdd={canAdd}/>}
  </details>;
}

function Entries({orderId,canAdd}:{orderId:string;canAdd:boolean}){
  const endpoint="/api/maintenance/orders/"+encodeURIComponent(orderId)+"/evidence";
  const [data,setData]=useState<Entry[]|null>(null), [loadError,setLoadError]=useState(false);
  const [refresh,setRefresh]=useState(0),[draft,setDraft]=useState<RepairDraft>({});
  const [note,setNote]=useState(""),[message,setMessage]=useState(""),[busy,setBusy]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    fetchPublic(endpoint,{cache:"no-store",signal:controller.signal}).then(async res=>{
      const result=await readResponse(res);
      if(!res.ok||!Array.isArray(result.data))throw Error();
      if(!controller.signal.aborted){setLoadError(false);setData(result.data);}
    }).catch(()=>{if(!controller.signal.aborted)setLoadError(true);});
    return ()=>controller.abort();
  },[endpoint,refresh]);
  async function save(){
    if(busy||!canAdd||!draft.photo)return;
    setBusy(true);setMessage("");
    try {
      const response=await fetchPublic(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({photo:draft.photo,note:note.trim()||undefined})});
      if(!response.ok)throw Error();
      setDraft({});setNote("");setMessage("Photo saved.");setRefresh(n=>n+1);
    } catch {setMessage("Could not confirm the photo. Check the history before trying again.");setRefresh(n=>n+1);}
    finally{setBusy(false);}
  }
  return <div className="rp-log">
    {canAdd&&<div className="rp-upload">
      <PhotoInput value={draft} disabled={busy} onChange={p=>setDraft(d=>({...d,...p}))}/>
      {draft.photo&&<><input aria-label="Photo note" maxLength={300} value={note} onChange={e=>setNote(e.target.value)} placeholder="Photo note (optional)" disabled={busy}/>
        <button type="button" className="btn btn-accent" onClick={()=>void save()} disabled={busy}><ImagePlus size={16} aria-hidden/>{busy?"Saving…":"Save photo"}</button></>}
      {message&&<span role="status">{message}</span>}
    </div>}
    {loadError?<div role="alert">Activity unavailable. <button type="button" className="btn btn-soft" onClick={()=>setRefresh(n=>n+1)}>Retry</button></div>:
    data===null?<p role="status">Loading activity…</p>:!data.length?<p>No activity recorded yet.</p>:data.map(row=>{
      const stamp=new Date(row.at);
      const label=row.equipment && Object.hasOwn(byId,row.equipment) ? byId[row.equipment].name : "";
      const event=row.kind==="report"?"Reported":row.kind==="progress"?"Progress photo":row.event.replaceAll("_"," ");
      return <article key={row.id}>
        <header><strong>{event}</strong><small>{[row.reporter,!Number.isNaN(stamp.getTime())&&stamp.toLocaleString("en-PH",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Manila"})].filter(Boolean).join(" · ")}</small></header>
        {row.issue&&<div className="rp-snapshot"><Equipment equipment={row.equipment} issue={row.issue}/><div>{label&&<small>{label}</small>}<p>{row.issue}</p></div></div>}
        {row.priority&&<p>Initial priority · {row.priority}</p>}
        {row.reason&&<p>{row.reason}</p>}
        {!!row.flags?.length&&<p>{row.flags.map(k=>impactLabels[k as ImpactFlag]).filter(Boolean).join(" · ")}</p>}
        {row.note && row.note!==row.issue&&<p>{row.note}</p>}
        {row.photoUrl?.startsWith("/api/maintenance/") && <a href={row.photoUrl} target="_blank" rel="noopener noreferrer">
          {/* eslint-disable-next-line @next/next/no-img-element -- The authenticated resource requires the viewer's session. */}
          <img src={row.photoUrl} loading="lazy" alt={row.kind==="report"?"Original report photo":"Repair progress photo"}/>
        </a>}
      </article>;
    })}
  </div>;
}