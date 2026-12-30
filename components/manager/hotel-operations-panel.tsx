"use client";
import { ArrowLeft, Plus, ShieldAlert, ClipboardList, Contact, DoorOpen, LayoutDashboard, Moon, Tags, Users } from "lucide-react";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { OperationsBrief } from "./operations-brief";
import "./staff-inbox.css";
import "./operations-hub.css";
import {useLayoutEffect,useRef,useState} from "react";
import type {Role} from "@/lib/types";
import type {OperatingDay} from "@/lib/hotel-operations";
import HandoverPanel from "./handover-panel";
import NightAuditPanel from "./night-audit-panel";
import GuestDuplicatesPanel from "./guest-duplicates-panel";
import EmergencyOccupancyPanel from "./emergency-occupancy-panel";
import {RoomDiscrepancyPanel} from "./room-discrepancy-panel";
import {HotelFeeCatalog} from "./hotel-fee-picker";
import {useHotelResource} from "./hotel-operations-client";
import { useVisibleRefresh } from "@/hooks/use-visible-refresh";
const viewIcons = {overview:LayoutDashboard,handover:ClipboardList,occupants:Users,discrepancies:DoorOpen,audit:Moon,fees:Tags,duplicates:Contact};
export function OperatingDateBanner(){
 const{data,error,loading,refresh}=useHotelResource<OperatingDay>("/api/staff/operational-date");
 useVisibleRefresh(refresh,30_000,!error);
 if(error)return <div className="hotel-ops-banner" role="alert"><span>Operating day unavailable. {error}</span><button type="button" className="btn btn-soft" onClick={()=>void refresh()} disabled={loading}>{loading?"Retrying…":"Retry operating day"}</button></div>;
 if(!data&&loading)return <p className="hotel-ops-banner" role="status">Checking operating day…</p>;
 return data?.active&&data.lagging?<p className="hotel-ops-banner" role="status">Operating day {data.businessDate} remains open · Calendar day {data.calendarDate} ({data.timezone})</p>:null;
}
type HubProps = {
 role:Role; actorId?:string; onReservation?:(id:string)=>void; onTasks?:()=>void; onRoom?:(id:string)=>void;
 onGuest?:(id:string)=>void; initialTab?:"handover"|"audit"|"fees"; onCash?:()=>void; onFolios?:()=>void;
 onRules?:(from:"audit"|"fees",feeCode?:string)=>void;
};
export default function HotelOperationsPanel(props: HubProps) {
 return <OperationsWorkspace key={props.role + ":" + (props.actorId ?? "")} {...props}/>;
}
function OperationsWorkspace({role,actorId,onReservation,onTasks,onRoom,onGuest,initialTab,onCash,onFolios,onRules}: HubProps){
 const full=["front_desk","manager","owner"].includes(role);
 const identity=role==="manager"||role==="owner";
 const [view,open]=useState<{tab:string;id:string;back?:{tab:"audit"|"discrepancies";id:string}}>({
   tab:full||initialTab==="handover"?initialTab??"overview":"overview",id:""
 });
 const tabs=[
   ["overview","Overview"],
   ["handover",full?"Follow-ups":"Department follow-ups"],
   ...(full?[["occupants","Occupants"],["discrepancies","Room issues"],["audit","Day close"],["fees","Fee catalog"]]:[]),
   ...(identity?[["duplicates","Identity review"]]:[]),
 ];
 const go=(tab:string,id="")=>open({tab,id});
 const {tab,id,back}=view;
 const nav=useRef<HTMLElement>(null);
 const previous=useRef(initialTab && role==="owner" ? null : tab);
 useLayoutEffect(()=>{
   if(previous.current!==tab&&(previous.current===null||document.activeElement===document.body))
     nav.current?.querySelector<HTMLElement>('[aria-pressed=true]')?.focus();
   previous.current=tab;
 },[tab]);
 return <div className="si-workspace ops-hub">
   <header className="si-title ob-header">
     <h1>Hotel Operations</h1>
     <div className="si-tools">
       {full&&tab!=="occupants"&&<button type="button" className="si-button" onClick={()=>go("occupants","emergency")}><ShieldAlert size={17}/>Emergency list</button>}
       {tab!=="handover"&&<button type="button" className="si-button primary" onClick={()=>go("handover","new")}><Plus size={17}/>New follow-up</button>}
     </div>
   </header>
   <nav ref={nav} className="ops-nav" aria-label="Hotel operation views" data-full={full}>
     <SlidingRail active={tab} scrollControls className="ops-rail">
     {tabs.map(([key,label])=>{
       const Icon=viewIcons[key as keyof typeof viewIcons];
       return <button type="button" key={key} aria-pressed={tab===key} onClick={()=>{if(tab!==key)go(key)}}><Icon size={17} aria-hidden="true"/>{label}</button>;
     })}
     </SlidingRail>
   </nav>
   {full&&tab==="handover"&&back&&<div><button type="button" className="si-button" onClick={()=>go(back.tab,back.id)}>
     <ArrowLeft size={16} aria-hidden/>Back to {back.tab==="audit"?"day close":"room issue"}
   </button></div>}
   {tab==="handover"&&<HandoverPanel role={role} actorId={actorId} focusId={id==="new"?"":id} createOnOpen={id==="new"} onReservation={onReservation} onTasks={onTasks} onRoom={onRoom} onGuest={onGuest}/>}
   {tab==="overview"&&<OperationsBrief role={role} go={go}/>}
   {full&&tab==="occupants"&&<EmergencyOccupancyPanel focusId={id} onReservation={onReservation}/>}
   {full&&tab==="discrepancies"&&<RoomDiscrepancyPanel role={role} focusId={id}
     onFollow={(key,issue)=>open({tab:"handover",id:key,back:{tab:"discrepancies",id:issue}})}/>}
   {full&&tab==="audit"&&<NightAuditPanel role={role} onReservation={onReservation} onCash={onCash}
     onFollow={()=>open({tab:"handover",id:"",back:{tab:"audit",id:""}})} onFolios={onFolios} onRules={onRules && (()=>onRules("audit"))}/>}
   {full&&tab==="fees"&&<HotelFeeCatalog onEdit={role==="owner" && onRules ? fee=>onRules("fees",fee?.code) : undefined}/>}
   {identity&&tab==="duplicates"&&<GuestDuplicatesPanel focusId={id}/>}
 </div>;
}
