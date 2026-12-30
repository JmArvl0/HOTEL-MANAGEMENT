"use client";
import { userMessage } from "@/lib/errors";
import { Bell, BellOff, ChevronDown, RefreshCw } from "lucide-react";
import {useEffect,useRef,useState} from "react";
import {hotelRequest,useHotelResource} from "./hotel-operations-client";
import type {ReservationServiceCondition} from "@/lib/housekeeping-service";
export default function ReservationDndControl({reservationId,checkedIn,canSet=true,blocked=false,onState}:{reservationId:string;checkedIn:boolean;canSet?:boolean;blocked?:boolean;onState?:(next:"idle"|"editing"|"saving")=>void}){
 const{data,error,loading,refresh}=useHotelResource<ReservationServiceCondition>(`/api/front-desk/reservations/${encodeURIComponent(reservationId)}/service-condition`);
 const[busy,setBusy]=useState(false),[reason,setReason]=useState(""),[failure,setFailure]=useState(""),[notice,setNotice]=useState("");
 const [expanded,toggle]=useState(false);
 const editing=Boolean(reason.trim());
 useEffect(()=>{onState?.(busy?"saving":editing?"editing":"idle")},[busy,editing,onState]);
 const retries=useRef(new Map<string,{body:string;key:string}>());
 async function update(action:"set"|"clear"){
  if(busy||blocked||loading||error||!data)return;
  if(reason.trim().length<3){setFailure("Enter a service note before updating DND.");return;}
  setBusy(true);setFailure("");setNotice("");const body=JSON.stringify({action,reason:reason.trim()}),prior=retries.current.get(action);
  if(!prior||prior.body!==body)retries.current.set(action,{body,key:crypto.randomUUID()});
  try{await hotelRequest(`/api/front-desk/reservations/${encodeURIComponent(reservationId)}/service-condition`,{action,reason:reason.trim(),idempotencyKey:retries.current.get(action)!.key});
   retries.current.delete(action);setReason("");setNotice(action==="set"?"Do Not Disturb is active for this stay.":"Do Not Disturb was cleared and logged.");await refresh();toggle(false);
  }catch(e){setFailure(userMessage(e, "Unable to update the service instruction."));}finally{setBusy(false);}
 }
 if(!checkedIn)return null;
 const Icon=data?.dndActive?BellOff:Bell;
 return <section className="party-service" aria-label="Do Not Disturb service instruction">
  <div className="party-service-bar">
   <button type="button" aria-expanded={expanded} disabled={busy} onClick={()=>toggle(!expanded)}>
    <Icon size={18} aria-hidden/>
    <strong>{!data?(loading?"Checking service status…":"Service status unavailable"):data.dndActive?"Do Not Disturb active":"Do Not Disturb inactive"}</strong>
    <ChevronDown size={16} aria-hidden/>
   </button>
   <button type="button" className="party-refresh" aria-label="Refresh service instruction" disabled={loading||busy} onClick={()=>void refresh()}><RefreshCw size={16} aria-hidden/></button>
  </div>
  {(error||failure)&&<p role="alert">{failure||error}</p>}
  {notice&&<p role="status">{notice}</p>}
  {expanded&&<div className="party-service-form">
    <p>Pauses routine stayover cleaning, even after a room move. Checkout cleaning and inspections still apply.</p>
    {data?.setAt&&<small>Recorded {new Date(data.setAt).toLocaleString("en-PH",{timeZone:"Asia/Manila"})} PHT</small>}
    {data&&(data.dndActive||canSet)&&<>
      <label>Service note<textarea rows={2} maxLength={500} disabled={busy||blocked} value={reason} onChange={event=>setReason(event.target.value)}/></label>
      <div className="btn-row">
        <button type="button" className="btn btn-soft" disabled={busy} onClick={()=>{toggle(false);setReason("");setFailure("")}}>Cancel</button>
        <button type="button" className="btn btn-accent" disabled={!!error||blocked||loading||busy||reason.trim().length<3} onClick={()=>void update(data.dndActive?"clear":"set")}>{data.dndActive?"Clear DND":"Set DND"}</button>
      </div>
    </>}
  </div>}
 </section>;
}
