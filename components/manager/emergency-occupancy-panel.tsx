"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ArrowRight, Building2, ChevronDown, CircleAlert, CircleCheck, Clock3, DoorOpen,
  Layers, List, Printer, RefreshCw, Siren } from "lucide-react";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { ProfilePhoto } from "@/components/ui/profile-photo";
import { HavenSearchInput } from "@/components/ui/haven-data-controls";
import { HavenSelect } from "@/components/ui/haven-select";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { formatStayDate, formatHotelDateTime } from "@/lib/format";
import type { Party } from "@/lib/hotel-operations";
import type { RoomDiscrepancyRooms } from "@/lib/room-discrepancies";
import { useHotelResource } from "./hotel-operations-client";
import { RoomDoor, Skyline } from "./occupants-art";
import { OCCUPANTS_CHANGED } from "./occupants-events";
import "./occupants.css";

type Occupant = { name:string; type:string; status:string };
type InHouse = {
  reservationId:string; confirmationNumber:string|null; roomId:string|null; roomNumber:string|null;
  checkIn:string; checkOut:string; declaredCount:number; registeredCount:number;
  registerComplete:boolean; occupants:Occupant[];
};
export type InHouseRegister = { assessedAt:string; items:InHouse[] };

const note = "Recorded attendance does not confirm physical presence. Verify unknown entries with Front Desk.";
const room = (stay:InHouse) => stay.roomNumber ? "Room " + stay.roomNumber : "Unassigned";
const guest = (stay:InHouse) => stay.occupants[0]?.name || "No names recorded";
const tally = (stay:InHouse) => stay.registeredCount + " of " + stay.declaredCount;
const status = (stay:InHouse) => stay.registerComplete ? "Complete" : "Incomplete";
const describe = (value:string) => value ? value[0].toUpperCase() + value.slice(1).replaceAll("_"," ") : "Unknown";
const count = (total:number,noun:string) => total + " " + noun + (total === 1 ? "" : "s");
const order = new Intl.Collator("en", { numeric:true, sensitivity:"base" });
const sortOptions = [
  {value:"attention",label:"Incomplete first"}, {value:"room",label:"Room"}, {value:"guest",label:"Guest"},
];
const compareRooms = (a:InHouse,b:InHouse) => Number(!a.roomNumber)-Number(!b.roomNumber)
  || order.compare(room(a),room(b));

function Badge({stay}:{stay:InHouse}) {
  const Icon = stay.registerComplete ? CircleCheck : CircleAlert;
  return <span className="or-state" data-ok={stay.registerComplete}><Icon size={15} aria-hidden/>{status(stay)}</span>;
}

// The register has no guest IDs. Resolve photos only for the open dialog,
// and never reuse an ID if the party has changed or two names match.
function StayParty({stay,detail=false,compact=false}:{stay:InHouse;detail?:boolean;compact?:boolean}) {
  const {data} = useHotelResource<Party>(detail && stay.occupants.length
    ? "/api/staff/reservations/"+encodeURIComponent(stay.reservationId)+"/guests" : null);
  const roster = data?.status === "checked_in" ? data.members : undefined;
  const unchanged = roster?.length === stay.occupants.length && roster.every((m,i)=>
    m.name === stay.occupants[i].name && m.occupantType === stay.occupants[i].type);
  const missing = stay.declaredCount - stay.registeredCount;
  return <div className="or-party">
    {stay.occupants.map((person,i)=>{
      const member = unchanged ? roster?.[i] : null;
      const unique = member && !roster?.some(other=>other!==member && other.name===member.name);
      return <div key={i} className="or-person">
        {!compact && <ProfilePhoto guestId={unique ? member.guestId : null} size={34}/>}
        <div><strong>{person.name}</strong>{!compact && <small>{describe(person.type)}</small>}</div>
        <span data-unknown={!person.status || person.status==="unknown"}>
          {compact && describe(person.type)+" · "}{describe(person.status)}
        </span>
      </div>;
    })}
    {!stay.occupants.length && <p>No names recorded</p>}
    {!stay.registerComplete && <p className="or-missing"><CircleAlert size={16} aria-hidden/>
      {missing>0 ? count(missing,"name")+" missing" : "List needs confirmation"}</p>}
  </div>;
}

type StayAction = (stay:InHouse)=>void;
type Floor = number | "Floor not set" | "Unassigned";
const floorName = (floor:Floor) => typeof floor === "number" ? "Floor "+floor : floor;

function Floors({rows,current,floorFor,select,detail}:{
  rows:InHouse[]; current:InHouse; floorFor:(s:InHouse)=>Floor; select:StayAction; detail:StayAction;
}) {
  const inspector = useRef<HTMLElement>(null);
  const levels = new Map<Floor,InHouse[]>();
  for (const stay of rows) {
    const floor = floorFor(stay);
    const level = levels.get(floor);
    if (level) level.push(stay);
    else levels.set(floor,[stay]);
  }
  function pick(stay:InHouse) {
    if (stay === current || (inspector.current && getComputedStyle(inspector.current).display === "none")) detail(stay);
    else select(stay);
  }
  return <div className="or-floor-layout">
    <div className="or-card or-building">
      {[...levels].map(([floor,stays])=><section key={floor} className="or-level" aria-label={floorName(floor)}>
        <h3>{typeof floor === "number" ? <>Floor <b>{floor}</b></> : floor}</h3>
        <div className="or-hall">{stays.map(stay=>
          <button key={stay.reservationId} type="button" className="or-doorway" aria-pressed={stay===current}
            aria-label={[room(stay),guest(stay),status(stay),tally(stay)+" recorded"].join(" · ")}
            data-ok={stay.registerComplete} onClick={()=>pick(stay)}>
            <span className="or-roomno"><RoomDoor complete={stay.registerComplete} selected={stay===current}/>
              <strong>{stay.roomNumber && <span className="or-sr">Room </span>}{stay.roomNumber || "Unassigned"}</strong></span>
            <span className="or-guestname">{guest(stay)}</span>
            <span className="or-ratio">{stay.registerComplete ? <CircleCheck size={15} aria-hidden/> : <CircleAlert size={15} aria-hidden/>}
              {stay.registerComplete ? "Complete" : stay.registeredCount===stay.declaredCount ? "Confirm list" : tally(stay)+" names"}</span>
          </button>)}</div>
      </section>)}
    </div>
    <aside className="or-card or-inspector" ref={inspector} aria-label="Selected room" aria-live="polite">
      <div className="or-cover"><div><span>{floorFor(current)==="Unassigned" ? "Room" : floorName(floorFor(current))}</span>
        <h3>{room(current)}</h3></div><Skyline/></div>
      <div className="or-details"><div className="or-between"><strong>{tally(current)} recorded</strong><Badge stay={current}/></div>
        <StayParty stay={current}/>
        <button type="button" className="si-button primary" onClick={()=>detail(current)} aria-haspopup="dialog">
          Room details <ArrowRight size={17} aria-hidden/></button>
      </div>
    </aside>
  </div>;
}

function Register({rows,sort,setSort,detail}:{
  rows:InHouse[]; sort:string; setSort:(sort:string)=>void; detail:StayAction;
}) {
  return <section className="or-card or-book" aria-label="Stay register">
    <div className="or-index"><h3>Stay register</h3>
      <HavenSelect ariaLabel="Sort stays by" options={sortOptions} value={sort} onChange={setSort}/>
    </div>
    <div className="or-columns or-table-head" aria-hidden="true">
      <span>Room</span><span>Guest</span><span>Departure</span><span>Recorded</span><span>Register</span><span/>
    </div>
    {rows.map(stay=><details className="or-line" key={stay.reservationId}>
      <summary className="or-columns">
        <strong><DoorOpen size={16} aria-hidden/>{room(stay)}</strong><b>{guest(stay)}</b>
        <span className="or-out">{stay.checkOut ? formatStayDate(stay.checkOut) : "—"}</span>
        <span className="or-tally">{tally(stay)}<span className="or-sr"> recorded</span></span>
        <Badge stay={stay}/><ChevronDown size={17} aria-hidden/>
      </summary>
      <div className="or-reveal">
        <StayParty stay={stay}/>
        <button type="button" className="si-button" aria-haspopup="dialog" onClick={()=>detail(stay)}>
          Room details <ArrowRight size={16} aria-hidden/></button>
      </div>
    </details>)}
  </section>;
}

function EmergencyList({rows}:{rows:InHouse[]}) {
  const list = useRef<HTMLDivElement>(null);
  const [expanded,setExpanded] = useState(true);
  function toggleAll() {
    list.current?.querySelectorAll("details").forEach(el=>{el.open=!expanded;});
    setExpanded(!expanded);
  }
  return <section className="or-card or-emergency">
    <div className="or-between">
      <h3><Siren size={18} aria-hidden/>All checked-in stays</h3>
      <button type="button" className="si-button" onClick={toggleAll}>{expanded?"Collapse all":"Expand all"}</button>
    </div>
    <div ref={list} className="or-muster">{rows.map(stay=>
      <details key={stay.reservationId} open={expanded}>
        <summary><span><strong>{room(stay)}</strong><small>{tally(stay)} recorded</small></span>
          <Badge stay={stay}/><ChevronDown size={17} aria-hidden/></summary>
        <StayParty stay={stay} compact/>
      </details>)}</div>
  </section>;
}

function Printable({rows,emergency,filtered,checked}:{rows:InHouse[]; emergency:boolean; filtered:boolean; checked:string}) {
  return createPortal(<div className="or-printout">
    <h1>Haven · {emergency?"Emergency":"In-house"} register</h1>
    <p>{checked} · {filtered?"Filtered list":"All stays"} · {count(rows.length,"stay")}</p>
    <p>{note}</p>
    {rows.map(stay=><section key={stay.reservationId}>
      <h2>{room(stay)} · {status(stay)} · {tally(stay)} recorded</h2>
      <p>{stay.occupants.map(m=>m.name+" ("+describe(m.type)+", "+describe(m.status)+")").join("  /  ") || "No names recorded"}</p>
    </section>)}
  </div>,document.body);
}

export default function EmergencyOccupancyPanel({focusId="",onReservation}:{
  focusId?:string; onReservation?:(id:string)=>void;
}) {
  const {data,error,loading,refresh} = useHotelResource<InHouseRegister>("/api/staff/occupants/in-house");
  const [view,setView] = useState<"floors"|"register">("floors");
  const [emergency,setEmergency] = useState(focusId==="emergency");
  const [search,setSearch] = useState("");
  const [incomplete,setIncomplete] = useState(false);
  const [sort,setSort] = useState("attention");
  const [selected,select] = useState(emergency ? "" : focusId);
  const [opened,open] = useState(selected);
  const [print,askPrint] = useState(false);
  useEffect(()=>{
    function partyChanged() {
      askPrint(false);
      void refresh();
    }
    window.addEventListener(OCCUPANTS_CHANGED,partyChanged);
    return ()=>window.removeEventListener(OCCUPANTS_CHANGED,partyChanged);
  },[refresh]);
  const needFloors = !emergency && view==="floors" && data?.items.some(stay=>stay.roomId);
  const directory = useHotelResource<RoomDiscrepancyRooms>(needFloors ? "/api/staff/room-discrepancies?scope=rooms" : null);
  const floorFor = useMemo(()=>{
    const floors = new Map(directory.data?.rooms?.map(item=>[item.id,item.floor]));
    // A room number need not encode its floor. Keep stays with missing
    // locations visible even if the directory request fails.
    return (stay:InHouse):Floor => !stay.roomId && !stay.roomNumber ? "Unassigned"
      : (stay.roomId ? floors.get(stay.roomId) : null) ?? "Floor not set";
  },[directory.data]);
  const {matching,rows} = useMemo(()=>{
    const items = data?.items ?? [];
    if (emergency) return {matching:items,rows:items};
    const query = search.trim().toLowerCase();
    const matching = query ? items.filter(stay=>[room(stay),stay.confirmationNumber,...stay.occupants.map(o=>o.name)]
      .some(value=>value?.toLowerCase().includes(query))) : items;
    const rows = matching.filter(stay=>!incomplete || !stay.registerComplete);
    if (view==="floors") {
      const rank = (stay:InHouse) => {
        const floor = floorFor(stay);
        return typeof floor==="number" ? -floor : floor==="Unassigned" ? Infinity : Number.MAX_SAFE_INTEGER;
      };
      rows.sort((a,b)=>rank(a)-rank(b) || compareRooms(a,b));
    } else {
      rows.sort((a,b)=>(sort==="guest" ? order.compare(guest(a),guest(b)) : sort==="attention"
        ? Number(a.registerComplete)-Number(b.registerComplete) : 0) || compareRooms(a,b));
    }
    return {matching,rows};
  },[data,emergency,view,incomplete,search,sort,floorFor]);
  const current = rows.find(stay=>stay.reservationId===selected) ?? rows.find(stay=>!stay.registerComplete) ?? rows[0];
  const stay = opened && data?.items.find(item=>item.reservationId===opened);
  const names = rows.reduce((sum,item)=>sum+item.registeredCount,0);
  const missing = matching.filter(item=>!item.registerComplete).length;
  const checked = data?.assessedAt ? formatHotelDateTime(data.assessedAt)+" PHT" : "Time unavailable";
  const canPrint = !loading && !error && !!rows.length;
  const filtered = rows.length!==data?.items.length;
  function detail(item:InHouse) {select(item.reservationId);open(item.reservationId);}
  function reload() {
    void refresh();
    if (needFloors) void directory.refresh();
  }

  return <section className="or-root" aria-label="In-house occupant register">
    <header className="or-between or-header">
      <h2>{emergency?"Emergency register":"In-house occupants"}</h2>
      {!emergency && <SlidingRail active={view} role="group" aria-label="Occupant view">
        <button type="button" aria-pressed={view==="floors"} onClick={()=>setView("floors")}><Layers size={16} aria-hidden/>Floors</button>
        <button type="button" aria-pressed={view==="register"} onClick={()=>setView("register")}><List size={17} aria-hidden/>Register</button>
      </SlidingRail>}
      <div className="or-actions">
        <button type="button" className={"si-button "+(emergency?"primary":"or-alarm")} aria-pressed={emergency} onClick={()=>setEmergency(!emergency)}>
          {emergency?<ArrowLeft size={17} aria-hidden/>:<Siren size={17} aria-hidden/>}{emergency?"Back to register":"Emergency view"}
        </button>
        <button type="button" className="si-button or-icon" disabled={loading} aria-label="Refresh register" title="Refresh register" onClick={reload}><RefreshCw size={17} aria-hidden/></button>
        <button type="button" className="si-button or-icon" disabled={!canPrint} aria-label="Print / Save as PDF" title="Print / Save as PDF"
          onClick={()=>askPrint(true)} aria-haspopup="dialog"><Printer size={17} aria-hidden/></button>
      </div>
    </header>
    {error && <div className="or-notice" role="alert"><span>{error} {data && "Showing the last available register."}</span>
      <button className="si-button" type="button" disabled={loading} onClick={reload}>Retry</button></div>}
    {!emergency && <div className="or-filters">
      <HavenSearchInput label="Search register" placeholder="Room, guest or booking" value={search} onValueChange={setSearch} debounceMs={100}/>
      <SlidingRail active={incomplete?"incomplete":"all"} role="group" aria-label="Filter stays">
        <button type="button" aria-pressed={!incomplete} onClick={()=>setIncomplete(false)}>All stays{data && <b>{matching.length}</b>}</button>
        <button type="button" aria-pressed={incomplete} onClick={()=>setIncomplete(true)}>Incomplete only{data && <b>{missing}</b>}</button>
      </SlidingRail>
      {data && <span className="or-updated"><Clock3 size={15} aria-hidden/>Checked {checked}</span>}
    </div>}
    {needFloors && directory.error && <div className="or-notice" role="alert">
      <span>Floor information could not be refreshed. All matching stays are listed.</span>
      <button className="si-button" type="button" disabled={directory.loading} onClick={()=>void directory.refresh()}>Retry floors</button>
    </div>}
    {opened && data && !stay && <p role="status">The selected stay is no longer on the register.</p>}
    {emergency && <><p className="or-notice"><CircleAlert size={17} aria-hidden/>{note}</p>
      {data && <div className="or-between"><strong>{count(rows.length,"stay")} · {count(names,"name")} recorded · {missing} incomplete</strong>
        <span className="or-updated">Checked {checked}</span></div>}</>}
    {loading && !data ? <p role="status">Loading in-house register…</p>
      : data && !rows.length ? <div className="or-card or-empty"><Building2 size={24} aria-hidden/>
        <h3 role="status">{data.items.length?"No matching stays":"No checked-in stays"}</h3>
        {!!data.items.length && <button type="button" className="si-button" onClick={()=>{setSearch("");setIncomplete(false);}}>Clear filters</button>}
      </div> : rows.length>0 && (emergency ? <EmergencyList rows={rows}/>
        : view==="floors" ? <Floors rows={rows} current={current} floorFor={floorFor} select={item=>select(item.reservationId)} detail={detail}/>
        : <Register rows={rows} sort={sort} setSort={setSort} detail={detail}/>)}
    {!emergency && !!rows.length && <div className="or-between or-foot">
      <b>{filtered ? rows.length+" of "+data?.items.length+" stays" : count(rows.length,"stay")} · {count(names,"name")} recorded</b>
      <span>{note}</span>
    </div>}
    {canPrint && <Printable rows={rows} checked={checked} emergency={emergency} filtered={filtered}/>}
    {print && canPrint && <Modal isOpen title="Print register" size="sm" description={checked} onClose={()=>askPrint(false)} className="staff-task-dialog or-dialog"
      footer={<div className="staff-task-actions"><ModalCloseButton>Cancel</ModalCloseButton>
        <button className="btn btn-primary" type="button" onClick={()=>{askPrint(false);window.print();}}><Printer size={16} aria-hidden/>Print / Save as PDF</button>
      </div>}>
      <div className="or-details"><strong>{filtered?"Filtered register":"All checked-in stays"} · {count(rows.length,"stay")}</strong>
        <p>Includes rooms, guest names and recorded attendance. Keep the copy private.</p>
        <p className="or-notice">{note}</p>
      </div>
    </Modal>}
    {stay && <Modal isOpen title={room(stay)} onClose={()=>open("")} className="staff-task-dialog or-dialog"
      description={[stay.confirmationNumber,stay.checkIn && formatStayDate(stay.checkIn),stay.checkOut && formatStayDate(stay.checkOut)].filter(Boolean).join(" · ")}
      footer={<div className="staff-task-actions"><ModalCloseButton>Done</ModalCloseButton>
        {error ? <button type="button" className="btn btn-primary" disabled={loading} onClick={reload}>Refresh list</button>
          : onReservation && <button type="button" className="btn btn-primary" disabled={loading}
            onClick={()=>{open("");onReservation(stay.reservationId);}}>Review reservation <ArrowRight size={16} aria-hidden/></button>}
      </div>}>
      <div className="or-details">
        <div className="or-between"><strong>{tally(stay)} recorded</strong><Badge stay={stay}/></div>
        <StayParty key={stay.reservationId} stay={stay} detail={!error}/>
        <p className="or-notice">{error?"This list may have changed. Refresh before opening the reservation.":note}</p>
      </div>
    </Modal>}
  </section>;
}
