"use client";

import { useCallback, useState } from "react";
import { AlarmClock, ArrowRight, ArrowRightLeft, CalendarDays, CheckCircle2, ChevronRight, CircleAlert, Clock3, DoorOpen, ListTodo, Moon, RefreshCw, Users } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { ProfilePhoto } from "@/components/ui/profile-photo";
import { HavenSearchInput } from "@/components/ui/haven-data-controls";
import { HavenSelect } from "@/components/ui/haven-select";
import { useVisibleRefresh } from "@/hooks/use-visible-refresh";
import type { Handover, NightAudit } from "@/lib/hotel-operations";
import type { DuplicateCandidate } from "@/lib/guest-duplicates";
import type { RoomDiscrepancyList } from "@/lib/room-discrepancies";
import type { Role } from "@/lib/types";
import type { InHouseRegister } from "./emergency-occupancy-panel";
import { formatHotelDateTime, formatStayDate } from "@/lib/format";
import { useHotelResource } from "./hotel-operations-client";
import { OperationsArt, type OperationsMotif } from "./operations-art";

type Links = { rooms:{id:string;number:string}[];assignees:{id:string;name:string}[] };
type Work = {
  tab:string; id:string; title:string; place:string; detail:string; action:string;
  status:string; tone:"danger"|"caution"|"good"|"info"; art:OperationsMotif;
  rank:number; order:number; owner?:string; personId?:string|null; time?:string;
  compare?:[string,string]; progress?:boolean; late?:boolean; updated?:number;
};
const toText = (value:unknown)=>String(value??"unknown").replaceAll("_"," ");
const titleCase = (value:string)=>toText(value).replace(/\b\w/g,c=>c.toUpperCase());
const localTime=new Intl.DateTimeFormat("en-PH",{timeZone:"Asia/Manila",hour:"numeric",minute:"2-digit"});
const localDate=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Manila"});
const deadline=(due:number,now:number)=>Number.isFinite(due)
  ? localDate.format(due)===localDate.format(now)?localTime.format(due):formatHotelDateTime(due)
  :"No deadline";
const filters = [
  {value:"all",label:"All work"},{value:"attention",label:"Needs attention"},
  {value:"late",label:"Overdue"},{value:"progress",label:"In progress"},
  {value:"unassigned",label:"Unassigned"},{value:"recent",label:"Recent follow-ups"},
];
const match:Record<string,(t:Work)=>boolean> = {
  all:()=>true,attention:t=>t.rank<=3,late:t=>!!t.late,progress:t=>!!t.progress,
  unassigned:t=>t.tab==="handover"&&!t.personId,recent:t=>t.tab==="handover",
};
function State({item}:{item:Work}) {
  const Icon=item.late?AlarmClock:item.tone==="danger"?CircleAlert:item.tone==="good"?CheckCircle2:Clock3;
  return <span className="ob-state" data-tone={item.tone}><Icon aria-hidden size={15}/>{item.status}</span>;
}
function WorkRow({item,open,recent}:{item:Work;open:()=>void;recent:boolean}) {
  return <button type="button" onClick={open} className="ob-job">
    <span className="ob-line"><State item={item}/><small>{recent&&item.updated?"Updated "+formatHotelDateTime(item.updated):item.time}</small></span>
    <span className="ob-row"><OperationsArt kind={item.art}/><span><strong>{item.title}</strong><small>{item.place}{item.owner?" · "+item.owner:""}</small></span><ChevronRight size={16}/></span>
  </button>;
}
function Feature({item,open}:{item:Work;open:()=>void}) {
  return <section className="si-box ob-focus" aria-label="Selected concern">
    <div className="ob-subject">
      <div>
        <div className="ob-line"><State item={item}/><small>{item.tab==="discrepancies"?"Room issues":item.place}</small></div>
        <h2>{item.tab==="discrepancies"&&<span>{item.place} · </span>}{item.title}</h2>
        {item.detail&&<p>{item.detail}</p>}
      </div>
      <OperationsArt kind={item.art}/>
    </div>
    <div className="ob-decision">
      {item.compare?<div className="ob-compare">
        <div><small>System</small><b>{item.compare[0]}</b></div><ArrowRightLeft size={18}/>
        <div><small>Observed</small><b>{item.compare[1]}</b></div>
      </div>:<div className="ob-responsible">
        {item.owner&&<><ProfilePhoto userId={item.personId} size={38}/><div><small>{item.personId?"Assigned to":"Department"}</small><b>{item.owner}</b></div></>}
        {item.time&&<div><small>{item.tab==="handover"?"Due · Manila":"Stay"}</small><b>{item.time}</b></div>}
      </div>}
      <div className="ob-line ob-action">{item.compare&&<small><Users size={15}/> Front Desk</small>}
        <button type="button" className="si-button primary" onClick={open}>{item.action}<ArrowRight size={16}/></button>
      </div>
    </div>
  </section>;
}
export function OperationsBrief({go,role}:{go:(tab:string,id?:string)=>void;role:Role}) {
  const full=["front_desk","manager","owner"].includes(role);
  const identity=role==="manager"||role==="owner";
  const [show,setShow]=useState(false);
  const [search,setSearch]=useState("");
  const [filter,pick]=useState("all");
  const [queueSearch,query]=useState("");
  const work=useHotelResource<{items:Handover[]}>("/api/staff/handover?archived=false");
  const register=useHotelResource<InHouseRegister>(full?"/api/staff/occupants/in-house":null);
  const rooms=useHotelResource<RoomDiscrepancyList>(full?"/api/staff/room-discrepancies":null);
  const audit=useHotelResource<NightAudit>(full?"/api/staff/night-audit":null);
  // The identity check scans the guest directory. Only request it when opening the full queue.
  const pairs=useHotelResource<DuplicateCandidate[]>(identity&&show?"/api/staff/guests/duplicates":null);
  const pending=work.error?undefined:work.data?.items.filter(t=>!t.archived&&t.status!=="resolved");
  const links=useHotelResource<Links>(pending?.some(t=>t.room_id||t.assigned_user)?"/api/staff/handover/references?scope=brief":null);
  const {refresh:a}=work,{refresh:b}=register,{refresh:c}=rooms,{refresh:d}=audit;
  const refresh=useCallback(()=>{void a();void b();void c();void d();},[a,b,c,d]);
  useVisibleRefresh(refresh,60_000);
  const sources=full?[work,register,rooms,audit]:[work];
  const busy=sources.some(s=>s.loading);
  const failed=sources.some(s=>s.error);
  const day=audit.error?null:audit.data;
  const stays=register.error?undefined:register.data?.items;
  const recorded=stays?.reduce((n,t)=>n+t.registeredCount,0);
  const missing=stays?.filter(t=>!t.registerComplete);
  const issues=rooms.error?undefined:rooms.data?.items;
  const blocks=day?.active?day.blockers.length:undefined;
  const names=new Map(links.data?.assignees?.map(a=>[a.id,a.name]));
  const numbers=new Map(links.data?.rooms?.map(r=>[r.id,r.number]));
  const queue:Work[]=[];
  for(const issue of issues??[]) {
    const progress=issue.status==="investigating";
    queue.push({tab:"discrepancies",id:issue.id,title:"Verify room occupancy",place:"Room "+issue.roomNumber,
      status:progress?"Investigating":"On hold",tone:progress?"caution":"danger",rank:progress?2:0,order:Date.parse(issue.reportedAt),
      art:"rooms",action:role==="front_desk"?(progress?"Review findings":"Investigate"):"View issue",
      detail:"Hold new arrivals until Front Desk verifies the room.",progress,
      compare:[titleCase(toText(issue.systemSnapshot.expectedOccupancy)),titleCase(issue.observedOccupancy)]});
  }
  let overdue=0;
  for(const note of pending??[]) {
    const [title,...rest]=note.text.trim().split(/\r?\n/);
    const due=note.due_at?Date.parse(note.due_at):Infinity;
    const late=due<(work.updatedAt??0);
    if(late)overdue++;
    const dept=titleCase(note.assigned_role??"department"),number=numbers.get(note.room_id??"");
    const progress=note.status==="in_progress";
    queue.push({tab:"handover",id:note.id,place:number?"Room "+number:dept,title:title||"Follow-up",detail:rest.join("\n"),
      owner:note.assigned_user?names.get(note.assigned_user)??"Assigned staff":dept,personId:note.assigned_user,
      time:deadline(due,work.updatedAt??0),status:late?"Overdue":progress?"In progress":"Open",
      tone:late?"danger":progress?"info":"caution",rank:late?1:5,order:due,updated:Date.parse(note.updated_at),
      art:note.assigned_role==="maintenance"?"repair":note.assigned_role==="housekeeping"?"clean":/pickup|transport|airport|transfer/i.test(title)?"ride":"service",
      action:"Open follow-up",late,progress});
  }
  if(day?.active)queue.push({tab:"audit",id:"",place:"Day close · "+formatStayDate(day.businessDate),title:blocks?"Review closing checks":"Review the operating day",
    detail:blocks?blocks+(blocks===1?" check needs attention.":" checks need attention."):"All required checks passed.",
    tone:blocks?"caution":"good",status:blocks?"Blocked":"Ready",rank:blocks?3:6,order:0,art:"audit",action:"Review day close"});
  for(const stay of missing??[])queue.push({tab:"occupants",id:stay.reservationId,place:stay.roomNumber?"Room "+stay.roomNumber:"Unassigned room",
    title:"Complete the occupant register",detail:stay.registeredCount+" of "+stay.declaredCount+" names recorded.",
    action:"Review stay",status:"Incomplete",tone:"caution",rank:3,order:1,art:"identity",time:formatStayDate(stay.checkIn)+" – "+formatStayDate(stay.checkOut)});
  if(identity&&show&&!pairs.error&&!pairs.loading)for(const pair of pairs.data??[])if(!pair.decision||pair.decision==="needs_identity_review")queue.push({
    tab:"duplicates",id:pair.pairKey,title:pair.guests.map(g=>g.name).join(" / "),detail:pair.reason,place:pair.reason,
    action:"Review pair",tone:"info",rank:4,order:0,art:"identity",status:"Identity review"});
  const select=(term:string)=>queue.filter(t=>match[filter](t)&&[t.title,t.place,t.detail,t.status,t.owner,t.time].join(" ").toLowerCase().includes(term.trim().toLowerCase()))
    .sort((x,y)=>filter==="recent"?(y.updated??0)-(x.updated??0):x.rank-y.rank||x.order-y.order||(y.updated??0)-(x.updated??0));
  const items=select(search).filter(t=>t.tab!=="duplicates");
  const first=items[0], results=show?select(queueSearch):[];
  const placeholder=busy?"Checking…":"Unavailable";
  const metrics:{key:string;label:string;icon:typeof Moon;n?:number;sub?:string;alert?:boolean}[]=full?[
    {key:"handover",label:"Follow-ups",icon:AlarmClock,n:pending?.length,sub:pending?(overdue?overdue+" overdue":"On track"):placeholder,alert:!!overdue},
    {key:"occupants",label:"Names recorded",icon:Users,n:recorded,sub:missing?(missing.length?missing.length+" incomplete":"Complete"):placeholder},
    {key:"discrepancies",label:"Room issues",icon:DoorOpen,n:issues?.length,sub:issues?issues.filter(i=>i.status==="investigating").length+" under review":placeholder,alert:!!issues?.length},
    {key:"audit",label:"Day close",icon:Moon,n:blocks,sub:day?day.active?blocks?(blocks===1?"Required check":"Required checks"):"Ready":"Inactive":placeholder},
  ]:[
    {key:"all",label:"Open",icon:ListTodo,n:pending?.length},{key:"late",label:"Overdue",icon:AlarmClock,n:pending?overdue:undefined,alert:!!overdue},
    {key:"progress",label:"In progress",icon:Clock3,n:pending?.filter(t=>t.status==="in_progress").length},
    {key:"unassigned",label:"Unassigned",icon:Users,n:pending?.filter(t=>!t.assigned_user).length},
  ];
  const renderRow=(item:Work)=><WorkRow key={item.tab+item.id} item={item} open={()=>go(item.tab,item.id)} recent={filter==="recent"}/>;
  return <>
    <div className="si-title ob-toolbar">
      {full&&<div className="ob-line ob-day"><CalendarDays size={17}/><h2>Operating day</h2>
        <button type="button" onClick={()=>go("audit")} data-lag={day?.active&&day.businessDate!==day.calendarDate}>
          {day?.active?formatStayDate(day.businessDate)+" · Open":day?"Inactive":placeholder}<ChevronRight size={14}/></button>
        {day?.active&&day.businessDate!==day.calendarDate&&<small>Today {formatStayDate(day.calendarDate)}</small>}
      </div>}
      <div className="si-tools">
        <HavenSearchInput label="Search operations" value={search} onValueChange={setSearch} placeholder="Work, room or staff"/>
        <HavenSelect ariaLabel="Filter work" value={filter} onChange={pick} options={filters}/>
        <button type="button" title="Refresh" aria-label="Refresh operations" className="si-button" disabled={busy} onClick={()=>{refresh();void links.refresh();}}><RefreshCw size={16}/></button>
      </div>
    </div>
    {failed&&<p role="alert">Some sections could not refresh. Unavailable counts are excluded from this brief.</p>}
    {links.error&&<p role="alert">Room and staff labels unavailable. Refresh to try again.</p>}
    <div className="ob-stats" role="group" aria-label="Operations workload">
      {metrics.map(({icon:Icon,key,label,n,sub,alert})=><button type="button" key={key} className="si-box" data-alert={alert} aria-pressed={full?undefined:filter===key}
        onClick={()=>full?go(key):pick(filter===key?"all":key)}>
        <span className="ob-line">{label}<Icon size={17}/></span><span><strong>{n??"—"}</strong> {sub&&<small>{sub}</small>}</span>
      </button>)}
    </div>
    {(search||filter!=="all")&&<div className="si-title"><span>{items.length} {items.length===1?"match":"matches"}</span>
      <button className="si-link" onClick={()=>{setSearch("");pick("all");}}>Clear filters</button></div>}
    {first?<Feature item={first} open={()=>go(first.tab,first.id)}/>:<p role="status" className="si-box ob-empty">
      {busy?"Checking work…":search||filter!=="all"?"No matching work.":failed?"No work to show from available sections.":"No pending work."}</p>}
    {(items.length>1||identity)&&<section className="ob-up">
      <div className="si-title"><h2>{items.length>1?"Up next":"Work queue"}</h2>
        <button type="button" className="si-link" onClick={()=>{query(search);setShow(true);}}>View all <ArrowRight size={16}/></button></div>
      <div>{items.slice(1,4).map(renderRow)}</div>
    </section>}
    {show&&<Modal isOpen title="Work queue" className="staff-task-dialog ob-modal" onClose={()=>setShow(false)} size="md">
      <div className="ob-queue">
        <HavenSearchInput value={queueSearch} onValueChange={query} label="Search queue" placeholder="Work, room or staff"/>
        <HavenSelect ariaLabel="Filter queue" value={filter} options={filters} onChange={pick}/>
        {pairs.loading&&<p role="status">Checking identity reviews…</p>}
        {pairs.error&&<p role="alert">Identity reviews unavailable. <button className="btn btn-soft" onClick={()=>void pairs.refresh()}>Retry</button></p>}
        {results.map(renderRow)}
        {!results.length&&!pairs.loading&&<p>No matching work.</p>}
      </div>
    </Modal>}
  </>;
}
