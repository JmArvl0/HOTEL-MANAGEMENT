"use client";
import { ChevronDown, CircleCheck, CircleAlert, RefreshCw, Siren } from "lucide-react";
import { DownloadMenu, printDownload } from "@/components/ui/download-menu";
import {useHotelResource} from "./hotel-operations-client";
type Occupant={name:string;type:string;status:string};
type InHouse={reservationId:string;confirmationNumber:string|null;roomId:string|null;roomNumber:string|null;checkIn:string;checkOut:string;declaredCount:number;registeredCount:number;registerComplete:boolean;occupants:Occupant[]};
export type InHouseRegister={assessedAt:string;items:InHouse[]};
import {useState} from "react";
import {formatHotelDateTime} from "@/lib/format";
import {HavenSearchInput} from "@/components/ui/haven-data-controls";

export default function EmergencyOccupancyPanel({focusId="",onReservation}:{
  focusId?:string; onReservation?:(id:string)=>void;
}){
 const {data,error,loading,refresh}=useHotelResource<InHouseRegister>("/api/staff/occupants/in-house");
 const [search,setSearch]=useState("");
 const [incomplete,setIncomplete]=useState(false);
 const [emergency,setEmergency]=useState(false);
 const items=data?.items??[];
 const query=search.toLowerCase().trim();
 const rows=items.filter(t=>emergency||((!incomplete||!t.registerComplete)&&
   [t.roomNumber,t.confirmationNumber,...t.occupants.map(o=>o.name)].some(v=>v?.toLowerCase().includes(query))))
   .sort((a,b)=>Number(b.reservationId===focusId)-Number(a.reservationId===focusId));
 return <section className="hotel-ops ops-register" data-emergency={emergency} aria-label="In-house occupant register">
   <header className="si-title"><h2>{emergency?"Emergency register":"In-house occupant register"}</h2>
     <div className="si-tools">
       <button className={emergency?"si-button primary":"si-button"} aria-pressed={emergency} onClick={()=>setEmergency(!emergency)}><Siren size={16} aria-hidden="true"/>{emergency?"Exit emergency view":"Emergency view"}</button>
       <button className="si-button" disabled={loading} onClick={()=>void refresh()}><RefreshCw size={15} aria-hidden="true"/>Refresh</button>
       <DownloadMenu label="Download in-house register" actions={[printDownload]} disabled={loading||!!error||!items.length}/>
     </div>
   </header>
   <p className="ops-guidance">Recorded attendance does not confirm physical presence. Verify missing or unknown entries with Front Desk.</p>
   {error&&<p role="alert">{error} Only the last available register is shown.</p>}
   {!emergency&&<div className="si-tools">
     <HavenSearchInput label="Search register" placeholder="Room, guest or booking" value={search} onValueChange={setSearch}/>
     <button className={incomplete?"si-button primary":"si-button"} aria-pressed={incomplete} onClick={()=>setIncomplete(!incomplete)}>Incomplete only</button>
   </div>}
   {data&&<div className="ops-roster-stats">
     <span><strong>{rows.length} of {items.length}</strong> stays shown</span>
     <span><strong>{rows.reduce((total,t)=>total+t.registeredCount,0)}</strong> names recorded</span>
     <span><strong>{rows.filter(t=>!t.registerComplete).length}</strong> incomplete</span>
     <small>Assessed {formatHotelDateTime(data.assessedAt)} PHT</small>
   </div>}
   {focusId&&data&&!items.some(t=>t.reservationId===focusId)&&<p role="status">The selected stay is no longer on the register.</p>}
   {loading&&!data?<p role="status">Loading in-house register…</p>:data&&!rows.length&&<p>{items.length?"No matching stays.":"No checked-in stays have an active room assignment."}</p>}
   <div className="ops-roster">{rows.map(t=><details key={t.reservationId+String(emergency)} open={emergency||focusId===t.reservationId} className="ops-stay">
     <summary><span className="ops-room">
       <strong>{t.roomNumber?"Room "+t.roomNumber:"Unassigned"}</strong>
       <small>{t.confirmationNumber}</small>
     </span>
     <span className="ops-recorded">{t.registeredCount} of {t.declaredCount} {t.declaredCount===1?"name":"names"} recorded</span>
     <b data-warn={!t.registerComplete}>{t.registerComplete?<CircleCheck size={15} aria-hidden="true"/>:<CircleAlert size={15} aria-hidden="true"/>}
       {t.registerComplete?"Complete":"Incomplete"}</b>
     <ChevronDown size={16} aria-hidden="true"/>
     </summary>
     {t.occupants.map((o,i)=><div key={i}><strong>{o.name}</strong><span>{o.type} · {o.status}</span></div>)}
     {!t.occupants.length&&<p>No names recorded</p>}
     {onReservation&&!emergency&&<button className="si-button" onClick={()=>onReservation(t.reservationId)}>Review reservation</button>}
   </details>)}</div>
 </section>;
}
