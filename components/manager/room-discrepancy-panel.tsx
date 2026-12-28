"use client";

import { Monitor, ScanEye, RefreshCw, CheckCheck } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { OperationsConfirm } from "./operations-confirm";
import { ModalChange, ModalNote } from "@/components/ui/modal-parts";
import { formatHotelDateTime } from "@/lib/format";
import { userMessage } from "@/lib/errors";
import {useRef,useState} from "react";
import {hotelRequest,useHotelResource} from "./hotel-operations-client";
import type {RoomDiscrepancy,RoomDiscrepancyList} from "@/lib/room-discrepancies";

const occupancyLabel=(value:unknown)=>String(value??"unknown").replaceAll("_"," ");
export function RoomDiscrepancyPanel({role,focusId,onFollow}:{role:string;focusId?:string;onFollow?:(id:string)=>void}){
 const{data,error,loading,refresh}=useHotelResource<RoomDiscrepancyList>("/api/staff/room-discrepancies");
 const[busy,setBusy]=useState<string|null>(null),[notice,setNotice]=useState(""),[failure,setFailure]=useState(""),[reasons,setReasons]=useState<Record<string,string>>({});
 const [confirm,setConfirm]=useState<RoomDiscrepancy|null>(null);
 const [selected,select]=useState(focusId);
 const issue=data?.items.find(row=>row.id===selected);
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
   if(action==="resolve")select(undefined);
   setReasons(current=>({...current,[item.id]:""}));await refresh();
  }catch(e){setFailure(userMessage(e, "Unable to update discrepancy."));}
  finally{setBusy(null);}
 }
 function evidence(item:RoomDiscrepancy) {
   return <div className="ob-compare">
     <div><small><Monitor size={15}/>Room record</small><b>{occupancyLabel(item.systemSnapshot.expectedOccupancy)}</b></div>
     <span aria-hidden="true">⇄</span>
     <div><small><ScanEye size={15}/>Observed</small><b>{occupancyLabel(item.observedOccupancy)}</b></div>
   </div>;
 }
 return <section className="ops-issues" aria-label="Room discrepancy investigation">
  <div className="si-title"><h2>Room issues</h2><div className="si-tools">
    {data&&<small>Checked {formatHotelDateTime(data.assessedAt)} PHT</small>}
    <button className="si-button" type="button" disabled={!!busy||loading} onClick={()=>void refresh()}><RefreshCw size={15}/>Refresh</button>
  </div></div>
  {confirm&&<OperationsConfirm aside={<><h3>After confirmation</h3><ModalChange before={{label:"Report now",value:"Investigating"}} after={{label:"After you confirm",value:"Resolved"}}/><p>The room status and reservation stay the same.</p></>} title={"Resolve Room "+confirm.roomNumber+" discrepancy?"} action="Confirm resolution" cancel={()=>setConfirm(null)} confirm={()=>{setConfirm(null);void act(confirm,"resolve");}}>
    <ModalNote title="Your reason">{reasons[confirm.id]}</ModalNote></OperationsConfirm>}
  {selected&&data&&!issue&&<p role="status">That issue is no longer open.</p>}
  {!issue&&(error||failure)&&<p role="alert">{failure||error}</p>}{!issue&&notice&&<p role="status">{notice}</p>}
  {loading&&!data?<p role="status">Loading open discrepancies…</p>:data?.items.length?<div className="ob-issues">
   {data.items.map(item=><article className="si-box ob-issue" key={item.id}>
     <div className="ob-line"><h3>Room {item.roomNumber}</h3><span className="ob-state" data-tone={item.status==="open"?"danger":"caution"}>{item.status==="open"?"On hold":"Investigating"}</span></div>
     {evidence(item)}
     <p>{item.reason}</p>
     <div className="ob-line"><small>{item.reporter??"Staff"} · {formatHotelDateTime(item.reportedAt)} PHT</small>
       <button className="si-button" type="button" aria-haspopup="dialog" onClick={()=>{setFailure("");setNotice("");select(item.id);}}>
         {role==="front_desk"?(item.status==="open"?"Investigate":"Review findings"):"View issue"}
       </button>
     </div>
   </article>)}
  </div>:data&&!error?<p className="ob-line"><CheckCheck size={18}/>No open room discrepancies.</p>:null}
  {issue&&!confirm&&<Modal isOpen title={"Room "+issue.roomNumber+" · "+(issue.status==="open"?"On hold":"Investigating")}
    className="staff-task-dialog ob-modal" description={(issue.reporter??"Staff")+" · "+formatHotelDateTime(issue.reportedAt)+" PHT"}
    onClose={()=>{if(!busy)select(undefined);}} confirmDiscard={false} closeOnOverlayClick={!busy} closeOnEscape={!busy} showCloseButton={!busy}
    footer={role==="front_desk"&&<button className="btn btn-accent" type="button" disabled={locked||(reasons[issue.id]??"").trim().length<3}
      onClick={()=>issue.status==="open"?void act(issue,"investigate"):setConfirm(issue)}>
      {busy?"Saving…":issue.status==="open"?"Refresh and investigate":"Resolve discrepancy"}</button>}>
    <div className="modal-stack">
      {evidence(issue)}
      <p>{issue.reason}</p>
      {issue.investigatedAt&&<small>Investigation opened {formatHotelDateTime(issue.investigatedAt)} PHT</small>}
      {issue.status==="investigating"&&<div className="ob-evidence">
        {Object.entries({Room:issue.systemSnapshot.roomStatus,Housekeeping:issue.systemSnapshot.housekeeping,Reservation:issue.systemSnapshot.reservationStatus}).map(([field,value])=>
          <div key={field}><small>{field}</small><b>{occupancyLabel(value)}</b></div>)}
      </div>}
      {issue.handoverId&&onFollow&&<button type="button" className="btn btn-soft" disabled={locked} onClick={()=>onFollow(issue.handoverId)}>Open linked follow-up</button>}
      {role==="front_desk"?<label className="modal-field">{issue.status==="open"?"Investigation note":"Resolution reason"}
        <textarea required minLength={3} rows={3} disabled={locked} maxLength={500} value={reasons[issue.id]??""} onChange={event=>setReasons(current=>({...current,[issue.id]:event.target.value}))}/>
        {(reasons[issue.id]??"").trim().length<3&&<small>Enter at least 3 characters.</small>}</label>:<small>Front Desk investigates and resolves this issue.</small>}
      {notice&&<p role="status">{notice}</p>}
      {(failure||error)&&<p role="alert">{failure||error} <button type="button" disabled={!!busy||loading} className="btn btn-soft" onClick={()=>void refresh()}>Refresh issue</button></p>}
    </div>
  </Modal>}
 </section>;
}

export function RoomDiscrepancyReporter({roomId,roomNumber,taskId,role}:{roomId:string;roomNumber:string;taskId?:string;role:string}){
 const[show,open]=useState(false);
 const[observed,setObserved]=useState<"occupied"|"vacant"|"uncertain">("uncertain"),[reason,setReason]=useState(""),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false),retry=useState<{body:string;key:string}|null>(null);
 if(!["housekeeping","front_desk"].includes(role))return null;
 async function submit(event:React.FormEvent){
  event.preventDefault();setBusy(true);setError("");setNotice("");
  const payload={observedOccupancy:observed,reason:reason.trim(),taskId:taskId??null},body=JSON.stringify(payload),prior=retry[0];
  const request=prior?.body===body?prior:{body,key:crypto.randomUUID()};if(request!==prior)retry[1](request);
  try{await hotelRequest(`/api/housekeeping/rooms/${encodeURIComponent(roomId)}/discrepancies`,{...payload,idempotencyKey:request.key});setNotice(`Occupancy observation for room ${roomNumber} sent to Front Desk.`);setReason("");setObserved("uncertain");retry[1](null);open(false);}
  catch(e){setError(userMessage(e, "Unable to report room discrepancy."));}
  finally{setBusy(false);}
 }
 return <>
  <button type="button" className="btn btn-soft" onClick={()=>{setNotice("");setError("");open(true);}}>Report occupancy discrepancy</button>
  {notice&&<p role="status">{notice}</p>}
  {show&&<Modal isOpen title={"Report Room "+roomNumber} onClose={()=>{if(!busy){open(false);setReason("");setObserved("uncertain");setError("");}}} className="staff-task-dialog ob-modal" showCloseButton={!busy} closeOnEscape={!busy} closeOnOverlayClick={!busy}>
  <form className="modal-stack" onSubmit={submit}>
  <p>Describe the room without guest names or private details.</p>
  {error&&<p role="alert">{error}</p>}
  <label className="modal-field">What did you observe?<select value={observed} onChange={event=>setObserved(event.target.value as typeof observed)}><option value="uncertain">Uncertain</option><option value="occupied">Occupied</option><option value="vacant">Vacant</option></select></label>
  <label className="modal-field">What did you see?<textarea required minLength={3} maxLength={500} value={reason} onChange={event=>setReason(event.target.value)}/></label>
  <button className="btn btn-accent" type="submit" disabled={busy||reason.trim().length<3}>{busy?"Sending…":"Send to Front Desk"}</button>
 </form></Modal>}</>;
}
