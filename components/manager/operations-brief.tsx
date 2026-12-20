"use client";
import { useEffect, useState } from "react";
import { AlarmClock, CalendarDays, Users, DoorOpen, Moon, RefreshCw } from "lucide-react";
import { CloseStatus } from "./close-status";
import type { Handover, NightAudit } from "@/lib/hotel-operations";
import type { RoomDiscrepancyList } from "@/lib/room-discrepancies";
import type { InHouseRegister } from "./emergency-occupancy-panel";
import { formatHotelDateTime, formatStayDate } from "@/lib/format";
import { useHotelResource } from "./hotel-operations-client";
import { ModuleSummaryCards } from "./module-summary-cards";

export function OperationsBrief({go}:{go:(tab:string,id?:string)=>void}) {
  const [showAll,setShowAll]=useState(false);
  const [recentFirst,setRecentFirst]=useState(false);
  const work=useHotelResource<{items:Handover[]}>("/api/staff/handover?archived=false");
  const register=useHotelResource<InHouseRegister>("/api/staff/occupants/in-house");
  const rooms=useHotelResource<RoomDiscrepancyList>("/api/staff/room-discrepancies");
  const audit=useHotelResource<NightAudit>("/api/staff/night-audit");
  const sources=[work,register,rooms,audit];
  const {refresh:a}=work,{refresh:b}=register,{refresh:c}=rooms,{refresh:d}=audit;
  useEffect(()=>{
    const refresh=()=>{if(!document.hidden){void a();void b();void c();void d();}};
    document.addEventListener("visibilitychange",refresh);
    return ()=>document.removeEventListener("visibilitychange",refresh);
  },[a,b,c,d]);
  const busy=sources.some(s=>s.loading);
  const failed=sources.some(s=>s.error);
  const day=audit.error?null:audit.data;
  const pending=work.error?undefined:work.data?.items.filter(t=>!t.archived&&t.status!=="resolved");
  const late=pending?.filter(t=>t.due_at&&Date.parse(t.due_at)<(work.updatedAt??0))
    .sort((x,y)=>Date.parse(x.due_at!)-Date.parse(y.due_at!));
  const stays=register.error?undefined:register.data?.items;
  const recorded=stays?.reduce((n,t)=>n+t.registeredCount,0);
  const missing=stays?.filter(t=>!t.registerComplete);
  const issues=rooms.error?undefined:rooms.data?.items;
  const blocks=day?.active?day.blockers.length:undefined;
  const attention=[
    ...(blocks?[{icon:Moon,tab:"audit",id:"",title:"Day close",detail:blocks===1?"1 required check":blocks+" required checks",action:"Review checks"}]:[]),
    ...(issues??[]).map(t=>({icon:DoorOpen,tab:"discrepancies",id:t.id,title:"Room "+t.roomNumber,detail:"Occupancy · "+t.status,action:"Review issue"})),
    ...(late??[]).map(t=>({icon:AlarmClock,tab:"handover",id:t.id,title:t.text.split("\n")[0],detail:"Overdue · "+formatHotelDateTime(t.due_at),action:"Open follow-up"})),
    ...(missing??[]).map(t=>({icon:Users,tab:"occupants",id:t.reservationId,title:t.roomNumber?"Room "+t.roomNumber:"Unassigned",detail:"Incomplete register",action:"Review stay"}))
  ];
  const agenda=[...(pending??[])].sort((x,y)=>recentFirst
    ? Date.parse(y.updated_at)-Date.parse(x.updated_at)
    : (x.due_at?Date.parse(x.due_at):Infinity)-(y.due_at?Date.parse(y.due_at):Infinity)
      || Date.parse(y.updated_at)-Date.parse(x.updated_at)
  ).slice(0,5);
  const placeholder=busy?"Checking…":"Unavailable";
  return <>
    <div className="ops-day">
      <div className="ops-date">
        <span className="ops-symbol"><CalendarDays size={19} aria-hidden="true"/></span>
        <div>
          <h2>Operating day{day?.active && <time dateTime={day.businessDate}>{formatStayDate(day.businessDate)}</time>}</h2>
          {day?.active ? day.businessDate !== day.calendarDate &&
            <small>Prior day open · Today is {formatStayDate(day.calendarDate)}</small>
            : <small>{day ? "Tracking inactive" : placeholder}</small>}
        </div>
      </div>
      {day?.active && <CloseStatus blockers={day.blockers.length} compact/>}
      <button className="si-button" disabled={busy} onClick={()=>sources.forEach(s=>void s.refresh())}><RefreshCw size={15}/>Refresh</button>
    </div>
    {failed&&<p role="alert">Some sections could not refresh. Unavailable counts are excluded from this brief.</p>}
    <ModuleSummaryCards layout="workload" ariaLabel="Operations workload" onSelect={key=>go(key)} cards={[
      {queue:"handover",label:pending?.length===1?"Follow-up":"Follow-ups",value:pending?.length??"—",hint:late?late.length+" overdue":placeholder,icon:AlarmClock,tone:late?.length?"danger":"today"},
      {queue:"occupants",label:recorded===1?"Name recorded":"Names recorded",value:recorded??"—",hint:missing?missing.length===1?"1 incomplete stay":missing.length+" incomplete stays":placeholder,icon:Users,tone:"today"},
      {queue:"discrepancies",label:issues?.length===1?"Room issue":"Room issues",value:issues?.length??"—",hint:issues?issues.filter(i=>i.status==="investigating").length+" under review":placeholder,icon:DoorOpen,tone:issues?.length?"danger":issues?"done":undefined},
      {queue:"audit",label:blocks===1?"Close blocker":"Close blockers",value:blocks??"—",hint:day?day.active?day.warnings.length===1?"1 advisory check":day.warnings.length+" advisory checks":"Tracking inactive":placeholder,icon:Moon,tone:blocks?"today":blocks===0?"done":undefined}
    ]}/>
    <div className="ops-brief">
      <section className="si-box">
        <header className="si-heading">
          <h2>Needs attention</h2>
          {!!attention.length && <small>{attention.length} {attention.length===1?"task":"tasks"}</small>}
        </header>
        {attention.slice(0,showAll?undefined:6).map(t=><div key={t.tab+t.id} className="ops-row ops-task">
          <span className="ops-symbol"><t.icon size={17} aria-hidden="true"/></span>
          <span className="ops-copy">{t.title}<small>{t.detail}</small></span>
          <button type="button" className="si-button" aria-label={`${t.title}, ${t.detail}, ${t.action}`} onClick={()=>go(t.tab,t.id)}>
            {t.action}
          </button>
        </div>)}
        {!attention.length&&<p>{busy||failed?placeholder:"No urgent items in the available queues."}</p>}
        {attention.length>6&&<button className="si-button ops-more" aria-expanded={showAll} onClick={()=>setShowAll(!showAll)}>
          {showAll?"Show fewer tasks":`Show all ${attention.length} tasks`}
        </button>}
      </section>
      <section className="si-box">
        <header className="si-heading">
          <h2>Follow-ups</h2>
          <div className="ops-segment" role="group" aria-label="Order follow-ups">
            <button aria-pressed={!recentFirst} onClick={()=>setRecentFirst(false)}>Due first</button>
            <button aria-pressed={recentFirst} onClick={()=>setRecentFirst(true)}>Recent</button>
          </div>
        </header>
        {agenda.map(t=>{
          const overdue=!recentFirst&&t.due_at&&Date.parse(t.due_at)<(work.updatedAt??0);
          return <button key={t.id} className="ops-row" onClick={()=>go("handover",t.id)}>
            <span className="ops-copy">{t.text.split("\n")[0]}<small data-late={!!overdue}>
              {recentFirst?"Updated "+formatHotelDateTime(t.updated_at):t.due_at?
                (overdue?"Overdue · ":"Due ")+formatHotelDateTime(t.due_at):"No due time"}
            </small></span>
            <span className="ops-state">{t.status.replace("_"," ")}</span>
          </button>;
        })}
        {!agenda.length&&<p>{work.loading||work.error?placeholder:"No active follow-ups."}</p>}
        <button className="si-button ops-more" onClick={()=>go("handover")}>All department follow-ups</button>
      </section>
    </div>
    {work.updatedAt&&!work.error&&<small>Follow-ups assessed {formatHotelDateTime(work.updatedAt)} PHT</small>}
  </>;
}
