"use client";

import { Monitor, ScanEye, RefreshCw, CheckCheck } from "lucide-react";
import { OperationsConfirm } from "./operations-confirm";
import { ModalChange, ModalNote } from "@/components/ui/modal-parts";
import { formatHotelDateTime } from "@/lib/format";
import { userMessage } from "@/lib/errors";
import {useRef,useState} from "react";
import {hotelRequest,useHotelResource} from "./hotel-operations-client";
import type {RoomDiscrepancy,RoomDiscrepancyList} from "@/lib/room-discrepancies";

const occupancyLabel=(value:unknown)=>String(value??"unknown").replaceAll("_"," ");
export function RoomDiscrepancyPanel({role,focusId}:{role:string;focusId?:string}){
 const{data,error,loading,refresh}=useHotelResource<RoomDiscrepancyList>("/api/staff/room-discrepancies");
 const[busy,setBusy]=useState<string|null>(null),[notice,setNotice]=useState(""),[failure,setFailure]=useState(""),[reasons,setReasons]=useState<Record<string,string>>({});
 const [confirm,setConfirm]=useState<RoomDiscrepancy|null>(null);
 const locked=Boolean(busy||loading||error);
 const retries=useRef(new Map<string,{body:string;key:string}>());
 async function act(item:RoomDiscrepancy,action:"investigate"|"resolve"){
  if(locked||(reasons[item.id]??"").trim().length<3||role!=="front_desk")return;
  setBusy(item.id);setFailure("");setNotice("");
  const payload={action,reason:(reasons[item.id]??"").trim(),expectedVersion:item.version},body=JSON.stringify(payload),prior=retries.current.get(item.id);
  if(!prior||prior.body!==body)retries.current.set(item.id,{body,key:crypto.randomUUID()});
  try{
   await hotelRequest(`/api/front-desk/room-discrepancies/${item.id}/resolve`,{...payload,idempotencyKey:retries.current.get(item.id)!.key});
   retries.current.delete(item.id);
   setNotice(action==="investigate"?`Room ${item.roomNumber} snapshot refreshed for investigation.`:`Room ${item.roomNumber} discrepancy resolved.`);
   setReasons(current=>({...current,[item.id]:""}));await refresh();
  }catch(e){setFailure(userMessage(e, "Unable to update discrepancy."));}
  finally{setBusy(null);}
 }
 return <section className="hotel-ops ops-issues" aria-label="Room discrepancy investigation">
  <div className="si-title"><div><h2>Room discrepancy investigation</h2><p>Compare the room record with the staff observation before resolving.</p></div><button className="si-button" type="button" disabled={!!busy||loading} onClick={()=>void refresh()}><RefreshCw size={15} aria-hidden="true"/>Refresh</button></div>
  {confirm&&<OperationsConfirm aside={<><h3>The report after this</h3><ModalChange before={{label:"Report now",value:"Open"}} after={{label:"After you confirm",value:"Resolved"}}/><p>The room status and the reservation do not change.</p></>} title={"Resolve Room "+confirm.roomNumber+" discrepancy?"} action="Confirm resolution" cancel={()=>setConfirm(null)} confirm={()=>{setConfirm(null);void act(confirm,"resolve");}}>
    <ModalNote title="Your reason">{reasons[confirm.id]}</ModalNote></OperationsConfirm>}
  {focusId&&data&&!data.items.some(i=>i.id===focusId)&&<p role="status">That issue is no longer open.</p>}
  {(error||failure)&&<p role="alert">{failure||error}</p>}{notice&&<p role="status">{notice}</p>}
  {loading&&!data?<p role="status">Loading open discrepancies…</p>:data?.items.length?<ul className="hotel-ops-list">{data.items.slice().sort((a,b)=>Number(b.id===focusId)-Number(a.id===focusId)).map(item=><li className="ops-investigate" key={item.id}>
   <div className="ops-evidence"><header className="si-heading"><h3>Room {item.roomNumber}</h3><span className="ops-state">{item.status}</span></header>
    <div className="ops-pair">
      <div><small><Monitor size={15} aria-hidden="true"/>System record</small><strong>{occupancyLabel(item.systemSnapshot.expectedOccupancy)}</strong></div>
      <div><small><ScanEye size={15} aria-hidden="true"/>Physical observation</small><strong>{occupancyLabel(item.observedOccupancy)}</strong></div>
    </div><p>{item.reason}</p><small>{item.reporter??"Staff"} · {formatHotelDateTime(item.reportedAt)} PHT</small>
    {item.investigatedAt&&<p>Investigation opened {formatHotelDateTime(item.investigatedAt)} PHT</p>}
    {item.status==="investigating"&&<small>Current system snapshot: {occupancyLabel(item.systemSnapshot.roomStatus)}, housekeeping {occupancyLabel(item.systemSnapshot.housekeeping)}, reservation {occupancyLabel(item.systemSnapshot.reservationStatus)}.</small>}
   </div>
   {role==="front_desk"?<div className="ops-investigation-form"><label>{item.status==="open"?"Investigation note":"Resolution reason"}<textarea required minLength={3} disabled={locked} maxLength={500} value={reasons[item.id]??""} onChange={event=>setReasons(current=>({...current,[item.id]:event.target.value}))}/><small>{(reasons[item.id]??"").trim().length<3?"Enter at least 3 characters.":"Note ready"}</small></label>
    {item.status==="open"?<button className="si-button primary" type="button" disabled={locked||(reasons[item.id]??"").trim().length<3} onClick={()=>void act(item,"investigate")}>Refresh and investigate</button>:<button className="si-button primary" type="button" disabled={locked||(reasons[item.id]??"").trim().length<3} onClick={()=>setConfirm(item)}>Resolve discrepancy</button>}
   </div>:<small>Front Desk investigation required.</small>}
  </li>)}</ul>:data&&!error?<p className="ops-clear"><CheckCheck size={18} aria-hidden="true"/>No open room discrepancies.</p>:null}
  {data&&<small>Snapshot generated {formatHotelDateTime(data.assessedAt)} PHT.</small>}
 </section>;
}

export function RoomDiscrepancyReporter({roomId,roomNumber,taskId,role}:{roomId:string;roomNumber:string;taskId?:string;role:string}){
 const[observed,setObserved]=useState<"occupied"|"vacant"|"uncertain">("uncertain"),[reason,setReason]=useState(""),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false),retry=useState<{body:string;key:string}|null>(null);
 if(!["housekeeping","front_desk"].includes(role))return null;
 async function submit(event:React.FormEvent){
  event.preventDefault();setBusy(true);setError("");setNotice("");
  const payload={observedOccupancy:observed,reason:reason.trim(),taskId:taskId??null},body=JSON.stringify(payload),prior=retry[0];
  const request=prior?.body===body?prior:{body,key:crypto.randomUUID()};if(request!==prior)retry[1](request);
  try{await hotelRequest(`/api/housekeeping/rooms/${encodeURIComponent(roomId)}/discrepancies`,{...payload,idempotencyKey:request.key});setNotice(`Occupancy observation for room ${roomNumber} sent to Front Desk.`);setReason("");retry[1](null);}
  catch(e){setError(userMessage(e, "Unable to report room discrepancy."));}
  finally{setBusy(false);}
 }
 return <details className="room-specs">
  <summary>Report occupancy discrepancy</summary>
  <form className="hotel-ops room-discrepancy-report" onSubmit={submit}>
  <p>Use this when the physical room appears occupied, vacant or uncertain compared with the room assignment. Do not include guest names or private details in the report.</p>
  {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  <label>What did you observe?<select value={observed} onChange={event=>setObserved(event.target.value as typeof observed)}><option value="uncertain">Uncertain</option><option value="occupied">Occupied</option><option value="vacant">Vacant</option></select></label>
  <label>What did you see?<textarea required minLength={3} maxLength={500} value={reason} onChange={event=>setReason(event.target.value)}/></label>
  <button className="btn btn-soft" type="submit" disabled={busy||reason.trim().length<3}>{busy?"Sending…":"Send to Front Desk"}</button>
 </form></details>;
}
