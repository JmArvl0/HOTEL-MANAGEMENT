"use client";
import { CalendarClock, ClipboardList, Contact, DoorOpen, LayoutDashboard, Moon, Tags, Users } from "lucide-react";
import { HavenSelect } from "@/components/ui/haven-select";
import { OperationsBrief } from "./operations-brief";
import "./staff-inbox.css";
import "./operations-hub.css";
import {useEffect,useState} from "react";
import type {Role} from "@/lib/types";
import type {OperatingDay} from "@/lib/hotel-operations";
import HandoverPanel from "./handover-panel";
import NightAuditPanel from "./night-audit-panel";
import GuestDuplicatesPanel from "./guest-duplicates-panel";
import EmergencyOccupancyPanel from "./emergency-occupancy-panel";
import {RoomDiscrepancyPanel} from "./room-discrepancy-panel";
import {HotelFeeCatalog} from "./hotel-fee-picker";
import {useHotelResource} from "./hotel-operations-client";
const viewIcons = {overview:LayoutDashboard,handover:ClipboardList,occupants:Users,discrepancies:DoorOpen,audit:Moon,fees:Tags,duplicates:Contact};
export function OperatingDateBanner(){
 const{data,error,loading,refresh}=useHotelResource<OperatingDay>("/api/staff/operational-date");
 useEffect(()=>{if(error)return;const timer=window.setInterval(()=>void refresh(),30000);return()=>window.clearInterval(timer);},[refresh,error]);
 if(error)return <div className="hotel-ops-banner" role="alert"><span>Operating day unavailable. {error}</span><button type="button" className="btn btn-soft" onClick={()=>void refresh()} disabled={loading}>{loading?"Retrying…":"Retry operating day"}</button></div>;
 if(!data&&loading)return <p className="hotel-ops-banner" role="status">Checking operating day…</p>;
 return data?.active&&data.lagging?<p className="hotel-ops-banner" role="status">Operating day {data.businessDate} remains open · Calendar day {data.calendarDate} ({data.timezone})</p>:null;
}
export default function HotelOperationsPanel({role,actorId,onReservation,onTasks,onRoom,onGuest,initialTab,onCash,onFolios}:{
 role:Role; actorId?:string; onReservation?:(id:string)=>void; onTasks?:()=>void; onRoom?:(id:string)=>void;
 onGuest?:(id:string)=>void; initialTab?:"handover"|"audit"; onCash?:()=>void; onFolios?:()=>void;
}){
 const full=["front_desk","manager","owner"].includes(role);
 const identity=role==="manager"||role==="owner";
 const [view,open]=useState({tab:full?initialTab??"overview":"handover",id:""});
 const tabs=[
   ...(full?[["overview","Overview"]]:[]),
   ["handover","Department follow-ups"],
   ...(full?[["occupants","Occupants"],["discrepancies","Room issues"],["audit","Day close"],["fees","Fee catalog"]]:[]),
   ...(identity?[["duplicates","Identity review"]]:[]),
 ];
 const go=(tab:string,id="")=>open({tab,id});
 const {tab,id}=view;
 return <div className="si-workspace ops-hub">
   <header className="si-title"><h1>Haven Operations Hub</h1>
     <span className="ops-zone"><CalendarClock size={15} aria-hidden="true"/> Manila time · PHT</span></header>
   {full&&<div className="ops-picker"><HavenSelect ariaLabel="Operations section" value={tab} options={tabs.map(([value,label])=>({value,label}))} onChange={key=>go(key)}/></div>}
   {full&&<nav className="ops-nav" aria-label="Hotel operation views">
     {tabs.map(([key,label])=>{
       const Icon=viewIcons[key as keyof typeof viewIcons];
       return <button type="button" key={key} aria-pressed={tab===key} onClick={()=>go(key)}><Icon size={16} aria-hidden="true"/>{label}</button>;
     })}
   </nav>}
   {tab==="handover"&&<HandoverPanel role={role} actorId={actorId} focusId={id} onReservation={onReservation} onTasks={onTasks} onRoom={onRoom} onGuest={onGuest}/>}
   {full&&tab==="overview"&&<OperationsBrief go={go}/>}
   {full&&tab==="occupants"&&<EmergencyOccupancyPanel focusId={id} onReservation={onReservation}/>}
   {full&&tab==="discrepancies"&&<RoomDiscrepancyPanel role={role} focusId={id}/>}
   {full&&tab==="audit"&&<NightAuditPanel role={role} onReservation={onReservation} onCash={onCash} onFolios={onFolios}/>}
   {full&&tab==="fees"&&<HotelFeeCatalog editable={role==="owner"}/>}
   {identity&&tab==="duplicates"&&<GuestDuplicatesPanel/>}
 </div>;
}
