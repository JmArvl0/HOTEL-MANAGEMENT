"use client";
import { ChevronRight, DoorOpen, CircleCheck, CircleAlert, RefreshCw, Siren } from "lucide-react";
import { DownloadMenu, printDownload } from "@/components/ui/download-menu";
import {useHotelResource} from "./hotel-operations-client";
import type {Party} from "@/lib/hotel-operations";
type Occupant={name:string;type:string;status:string};
type InHouse={reservationId:string;confirmationNumber:string|null;roomId:string|null;roomNumber:string|null;checkIn:string;checkOut:string;declaredCount:number;registeredCount:number;registerComplete:boolean;occupants:Occupant[]};
export type InHouseRegister={assessedAt:string;items:InHouse[]};
import { Modal } from "@/components/ui/Modal";
import { ProfilePhoto } from "@/components/ui/profile-photo";
import {useState} from "react";
import {formatStayDate,formatHotelDateTime} from "@/lib/format";
import {HavenSearchInput} from "@/components/ui/haven-data-controls";

// The emergency register deliberately has no guest identifiers. Resolve linked
// profiles for a single selected stay, and never guess when the roster changed.
function StayParty({stay,detail=false}:{stay:InHouse;detail?:boolean}) {
 const {data}=useHotelResource<Party>(detail&&stay.occupants.length?"/api/staff/reservations/"+encodeURIComponent(stay.reservationId)+"/guests":null);
 const roster=data?.status==="checked_in"?data.members:undefined;
 const unchanged=roster?.length===stay.occupants.length&&roster.every((m,i)=>m.name===stay.occupants[i].name&&m.occupantType===stay.occupants[i].type);
 return <div className="ob-party">
   {stay.occupants.map((o,i)=>{
     const member=unchanged?roster?.[i]:null;
     const unique=member&&!roster?.some(other=>other!==member&&other.name===member.name);
     return <div key={i}><ProfilePhoto guestId={unique?member.guestId:null} size={34}/><div>
       <strong>{o.name}</strong><small>{[o.type,o.status].filter(Boolean).join(" · ").replaceAll("_"," ")}</small>
     </div></div>;
   })}
   {!stay.occupants.length&&<p>No names recorded</p>}
 </div>;
}
export default function EmergencyOccupancyPanel({focusId="",onReservation}:{
  focusId?:string; onReservation?:(id:string)=>void;
}){
 const {data,error,loading,refresh}=useHotelResource<InHouseRegister>("/api/staff/occupants/in-house");
 const [search,setSearch]=useState("");
 const [incomplete,setIncomplete]=useState(false);

 const [emergency,setEmergency]=useState(focusId==="emergency");
 const [selected,setSelected]=useState(emergency?"":focusId);
 const items=data?.items??[];
 const query=search.toLowerCase().trim();
 const rows=items.filter(t=>emergency||((!incomplete||!t.registerComplete)&&
   [t.roomNumber,t.confirmationNumber,...t.occupants.map(o=>o.name)].some(v=>v?.toLowerCase().includes(query))));
 const stay=items.find(t=>t.reservationId===selected);
 const room=(t:InHouse)=>t.roomNumber?"Room "+t.roomNumber:"Unassigned";
 const status=(t:InHouse)=><span className="ob-state" data-tone={t.registerComplete?"good":"caution"}>
   {t.registerComplete?<CircleCheck size={15}/>:<CircleAlert size={15}/>}{t.registerComplete?"Complete":"Incomplete"}</span>;
 return <section className="ops-register" data-emergency={emergency} aria-label="In-house occupant register">
   <header className="si-title"><h2>{emergency?"Emergency register":"In-house occupants"}</h2>
     <div className="si-tools">
       <button className={emergency?"si-button primary":"si-button"} aria-pressed={emergency} onClick={()=>setEmergency(!emergency)}>
         <Siren size={16}/>{emergency?"Back to register":"Emergency view"}</button>
       <button className="si-button" disabled={loading} onClick={()=>void refresh()}><RefreshCw size={15}/>Refresh</button>
       <DownloadMenu label="Download in-house register" actions={[printDownload]} disabled={loading||!!error||!rows.length}/>
     </div>
   </header>
   <p className="ops-guidance">Recorded attendance does not confirm physical presence. Verify unknown entries with Front Desk.</p>
   {error&&<p role="alert">{error} {data&&"Showing the last available register."}</p>}
   {!emergency&&<div className="si-tools">
     <HavenSearchInput label="Search register" placeholder="Room, guest or booking" value={search} onValueChange={setSearch}/>
     <button className={incomplete?"si-button primary":"si-button"} aria-pressed={incomplete} onClick={()=>setIncomplete(!incomplete)}>Incomplete only</button>
   </div>}
   {data&&<div className="si-title"><small>{rows.length} of {items.length} stays · {rows.reduce((total,t)=>total+t.registeredCount,0)} names recorded · {rows.filter(t=>!t.registerComplete).length} incomplete</small>
     <small>Checked {formatHotelDateTime(data.assessedAt)} PHT</small></div>}
   {selected&&data&&!stay&&<p role="status">The selected stay is no longer on the register.</p>}
   {loading&&!data?<p role="status">Loading in-house register…</p>:data&&!rows.length&&<p>{items.length?"No matching stays.":"No checked-in stays."}</p>}
   {!!rows.length&&<div className="si-box ob-roster">{rows.map(t=>emergency?
     <details key={t.reservationId} open><summary><strong>{room(t)}</strong>{status(t)}<small>{t.registeredCount} of {t.declaredCount} recorded</small></summary><StayParty stay={t}/></details>:
     <div key={t.reservationId}>
       <button className="ob-stay" type="button" aria-haspopup="dialog" onClick={()=>setSelected(t.reservationId)}>
         <strong><DoorOpen size={17}/>{room(t)}</strong>
         <span>{t.occupants[0]?.name??"No names recorded"}<small>{t.confirmationNumber}</small></span>
         <small>{t.registeredCount} of {t.declaredCount} recorded</small>
         {status(t)}<ChevronRight size={17}/>
       </button>
       <div className="ob-print-only"><StayParty stay={t}/></div>
     </div>)}</div>}
   {stay&&<Modal isOpen title={room(stay)} className="staff-task-dialog ob-modal" description={[stay.confirmationNumber,stay.checkIn&&formatStayDate(stay.checkIn),stay.checkOut&&formatStayDate(stay.checkOut)].filter(Boolean).join(" · ")} onClose={()=>setSelected("")}
     footer={onReservation&&<button type="button" className="btn btn-accent" onClick={()=>{setSelected("");onReservation(stay.reservationId);}}>Review reservation</button>}>
     <div className="ob-line">{status(stay)}<strong>{stay.registeredCount} of {stay.declaredCount} recorded</strong></div>
     <StayParty key={stay.reservationId} stay={stay} detail/>
   </Modal>}
 </section>;
}
