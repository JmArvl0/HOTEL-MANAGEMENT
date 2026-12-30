"use client";

import { useMemo, useRef, useState } from "react";
import {
  ArrowRight, CheckCheck, ChevronRight, Clock3, Columns2, DoorOpen, FileSearch,
  History, Layers, Link2, LockKeyhole, Monitor, RefreshCw, ScanEye, Search, UserRound,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { ModalChange, ModalNote, ModalTimeline } from "@/components/ui/modal-parts";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { HavenSearchInput } from "@/components/ui/haven-data-controls";
import { formatHotelDateTime, HOTEL_TIME_ZONE } from "@/lib/format";
import { userMessage } from "@/lib/errors";
import type { RoomDiscrepancy as Issue, RoomDiscrepancyList, RoomDiscrepancyRooms } from "@/lib/room-discrepancies";
import { hotelRequest, useHotelResource } from "./hotel-operations-client";
import { RoomDiscrepancyReporter } from "./room-discrepancy-report";
import { OperationsConfirm } from "./operations-confirm";
import "./room-discrepancy.css";

export { RoomDiscrepancyReporter };
type Room = RoomDiscrepancyRooms["rooms"][number];
type Props = { role: string; focusId?: string; onFollow?: (id:string, issueId:string) => void };
type Filter = "all" | Issue["status"];
const filters = [["all", "All"], ["open", "On hold"], ["investigating", "Investigating"]] as const;
const byNumber = new Intl.Collator("en", { numeric:true });
const shortStamp = new Intl.DateTimeFormat("en-PH", { timeZone:HOTEL_TIME_ZONE, month:"short",day:"numeric",hour:"numeric",minute:"2-digit" });
const stamp = (value:string) => !isNaN(Date.parse(value)) ? shortStamp.format(new Date(value)) : "—";
const titleCase = (value:unknown) => String(value ?? "Unknown").replaceAll("_"," ").replace(/^./, c => c.toUpperCase());
const floorLabel = (room?:Room) => room?.floor == null ? "Floor not set" : "Floor " + room.floor;
const stateLabel = (issue:Issue) => issue.status === "open" ? "On hold" : "Investigating";

function RoomSketch({ state }: {state:unknown}) {
  return <svg viewBox="0 0 100 76" aria-hidden="true" className="ri-sketch" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 69h92M41 68V7h39v61M45 68V11h31v57M51 37h7m-7 0v6M69 67V16H51v13"/>
    <path d="M23 40V16h12v10M20 31h17M12 69V55h22v14M16 54v-6h15v6" opacity=".52"/>
    {state === "occupied" ? <g><rect x="55" y="41" width="32" height="25" rx="5" fill="var(--ri-fill)"/><path d="M64 41V31h13v10M64 48v11m7-11v11m7-11v11M60 67v1m22-1v1"/></g>
      : state === "vacant" ? <path d="M52 69V32m0-1v-4M70 69V26m-24 43 19-6 1-47-20-5" fill="var(--ri-fill)"/>
      : <g><circle cx="74" cy="51" r="16" fill="var(--ri-fill)"/><path d="M69 47c0-7 10-7 10 0 0 4-5 4-5 8m0 4v1" strokeWidth="2.6"/></g>}
  </svg>;
}

function State({issue}:{issue:Issue}) {
  const Icon = issue.status === "open" ? LockKeyhole : FileSearch;
  return <span className="ri-state" data-state={issue.status}><Icon size={14} aria-hidden/>{stateLabel(issue)}</span>;
}

function Comparison({issue}:{issue:Issue}) {
  return <span className="ri-pair">
    <span className="sr-only">Room record</span>{titleCase(issue.systemSnapshot.expectedOccupancy)}
    <ArrowRight size={15} aria-hidden/>
    <span className="sr-only">Observed</span>{titleCase(issue.observedOccupancy)}
  </span>;
}

function Evidence({issue}:{issue:Issue}) {
  const expected = issue.systemSnapshot.expectedOccupancy, seen = issue.observedOccupancy;
  return <>
    <div className="ri-evidence">
      <div><span><Monitor size={16} aria-hidden/>Room record</span><strong>{titleCase(expected)}</strong><RoomSketch state={expected}/></div>
      <div><span><ScanEye size={16} aria-hidden/>Observed</span><strong>{titleCase(seen)}</strong><RoomSketch state={seen}/></div>
    </div>
    <div className="ri-note">
      <p>{issue.reason}</p>
      <div className="ri-meta"><UserRound size={15} aria-hidden/>{issue.reporter || "Staff"} · {formatHotelDateTime(issue.reportedAt)} PHT</div>
    </div>
    <p className="ri-impact"><LockKeyhole size={16} aria-hidden/>New check-ins and assignments are blocked for this room.</p>
  </>;
}

function Findings({issue}:{issue:Issue}) {
  const room = issue.systemSnapshot;
  return <>
    {issue.status === "investigating" && <dl className="ri-snapshot">
      <div><dt>Room status</dt><dd>{titleCase(room.roomStatus)}</dd></div>
      <div><dt>Housekeeping</dt><dd>{titleCase(room.housekeeping)}</dd></div>
      <div><dt>Reservation</dt><dd>{room.reservationStatus === null ? "None" : titleCase(room.reservationStatus)}</dd></div>
    </dl>}
    <details className="ri-trail">
      <summary><History size={16} aria-hidden/>Activity trail<ChevronRight size={15} aria-hidden/></summary>
      <ModalTimeline steps={[
        {title:"Reported by " + (issue.reporter || "Staff"), text:formatHotelDateTime(issue.reportedAt) + " PHT"},
        ...(issue.investigatedAt ? [{title:"Room record checked", text:formatHotelDateTime(issue.investigatedAt) + " PHT"}] : []),
      ]}/>
    </details>
  </>;
}

function Floors({items, rooms, selected, choose}:{
  items: Issue[]; rooms: Map<string, Room>; selected?:string; choose:(item:Issue)=>void;
}) {
  const floors = new Map<number|null, Issue[]>();
  for (const issue of items) {
    const key = rooms.get(issue.roomId)?.floor ?? null;
    const list = floors.get(key) ?? [];
    list.push(issue);
    floors.set(key,list);
  }
  return <div className="ri-floors">{[...floors.entries()].sort(([a],[b]) => a == null ? 1 : b == null ? -1 : b-a).map(([floor,rows]) =>
    <section key={floor ?? "unset"} className="ri-panel ri-floor">
      <h3><Layers size={18} aria-hidden/>{floorLabel(rooms.get(rows[0].roomId))}</h3>
      <div className="ri-tiles">{rows.sort((a,b)=>byNumber.compare(a.roomNumber,b.roomNumber)).map(issue =>
        <button type="button" key={issue.id} className="ri-tile" aria-current={selected === issue.id || undefined} data-state={issue.status}
          aria-haspopup="dialog" onClick={()=>choose(issue)}>
          <span className="ri-art"><RoomSketch state={issue.observedOccupancy}/></span>
          <span className="ri-room"><DoorOpen size={17} aria-hidden/>Room {issue.roomNumber}<ChevronRight size={16} aria-hidden/></span>
          <State issue={issue}/><Comparison issue={issue}/>
          <span className="ri-meta">{issue.reporter || "Staff"} · {stamp(issue.reportedAt)}</span>
        </button>)}</div>
    </section>)}</div>;
}

export function RoomDiscrepancyPanel(props:Props) {
  if (!["front_desk", "manager", "owner"].includes(props.role)) return null;
  return <Workspace key={props.role + ":" + (props.focusId ?? "")} {...props}/>;
}

function Workspace({role, focusId, onFollow}:Props) {
  const desk = role === "front_desk";
  const {data,error,loading,refresh} = useHotelResource<RoomDiscrepancyList>("/api/staff/room-discrepancies");
  const registry = useHotelResource<RoomDiscrepancyRooms>("/api/staff/room-discrepancies?scope=rooms");
  const [view, setView] = useState<"compare"|"floors">("compare");
  const [filter, setFilter] = useState<Filter>("all");
  const [query, search] = useState("");
  const [selected, select] = useState(focusId);
  const [opened, open] = useState(focusId);
  const [busy, setBusy] = useState(false);
  const [notice, notify] = useState("");
  const [failure, fail] = useState("");
  const [recheck, setRecheck] = useState(false);
  const [confirm, setConfirm] = useState<Issue|null>(null);
  const [drafts, update] = useState<Record<string,string>>({});
  const retries = useRef(new Map<string,{body:string;key:string}>());
  const current = useRef<HTMLElement>(null);
  const result = useRef<HTMLParagraphElement>(null);
  const locked = !!(busy || loading || error);
  const rooms = useMemo(() => new Map((registry.data?.rooms ?? []).map(room => [room.id, room])), [registry.data]);
  const available = useMemo(() => {
    if (!desk) return [];
    const held = new Set(data?.items.map(issue => issue.roomId));
    return [...rooms.values()].filter(room => room.administratively_active && !held.has(room.id))
      .sort((a,b) => byNumber.compare(a.number,b.number));
  }, [rooms,data,desk]);

  const term = query.trim().toLowerCase().replace(/^room\s+/, "");
  const matching = useMemo(() => (data?.items ?? []).filter(item => item.roomNumber.toLowerCase().includes(term)), [data,term]);
  const shown = useMemo(() => matching.filter(item => filter === "all" || item.status === filter), [matching,filter]);
  const active = shown.find(item => item.id === selected) ?? shown[0];
  const info = active && rooms.get(active.roomId);
  const issue = opened ? data?.items.find(item => item.id === opened) : undefined;
  const investigate = issue?.status === "open" || recheck;
  const draftKey = issue ? [issue.id, issue.version, investigate ? "check" : "resolve"].join("/") : "";
  const reason = drafts[draftKey] ?? "";

  function choose(item:Issue) {
    select(item.id); open(item.id);
    fail(""); notify(""); setRecheck(false);
  }

  function clearFilters() {search("");setFilter("all");}
  function follow(item:Issue) {
    return item.handoverId && onFollow && <button type="button" className="btn btn-soft" disabled={locked} onClick={()=>onFollow(item.handoverId,item.id)}>
      <Link2 size={16} aria-hidden/>Follow-up
    </button>;
  }
  async function submit(item:Issue) {
    if (!desk || locked || reason.trim().length < 3 || item !== issue) return;
    setBusy(true); fail(""); notify(""); setConfirm(null);
    const payload = {action:investigate ? "investigate" : "resolve", reason:reason.trim(), expectedVersion:item.version};
    const body = JSON.stringify(payload);
    if (retries.current.get(item.id)?.body !== body) retries.current.set(item.id,{body,key:crypto.randomUUID()});
    try {
      await hotelRequest("/api/front-desk/room-discrepancies/" + encodeURIComponent(item.id) + "/resolve", {
        ...payload, idempotencyKey:retries.current.get(item.id)!.key,
      });
      retries.current.delete(item.id);
      update(previous => ({...previous, [draftKey]:""}));
      notify("Room " + item.roomNumber + (investigate ? " record refreshed for investigation." : " resolved. The linked follow-up is closed."));
      setRecheck(false);
      if (!investigate) {open(undefined);select(undefined);}
      else if (filter === "open") setFilter("all");
      await refresh();
      if (!investigate) result.current?.focus();
    } catch (e) {
      fail(userMessage(e, "Unable to update discrepancy."));
    } finally {
      setBusy(false);
    }
  }

  return <section className="ri-root" aria-label="Room discrepancy investigation">
    <header className="ri-heading">
      <h2>Room issues</h2>
      <SlidingRail active={view} role="group" aria-label="Room issue view">
        <button type="button" aria-pressed={view==="compare"} onClick={()=>setView("compare")}><Columns2 size={16} aria-hidden/>Compare</button>
        <button type="button" aria-pressed={view==="floors"} onClick={()=>setView("floors")}><Layers size={16} aria-hidden/>Floors</button>
      </SlidingRail>
    </header>
    <div className="ri-controls">
      <SlidingRail active={filter} role="group" className="ri-filters" aria-label="Filter issues">
        {filters.map(([value,label]) => <button key={value} type="button" aria-pressed={filter===value} onClick={()=>setFilter(value)}>
          {label}{data && <b>{value==="all" ? matching.length : matching.filter(row=>row.status===value).length}</b>}
        </button>)}
      </SlidingRail>
      <div className="ri-tools">
        <HavenSearchInput value={query} onValueChange={search} label="Search rooms" placeholder="Search rooms" debounceMs={100}/>
        <button className="si-button ri-refresh" type="button" disabled={busy || loading || registry.loading} aria-label="Refresh room issues"
          title="Refresh room issues" onClick={()=>{fail("");notify("");void refresh();void registry.refresh();}}>
          <RefreshCw size={16} aria-hidden/>
        </button>
        {desk && <RoomDiscrepancyReporter rooms={available} role={role} disabled={locked || !!registry.error || registry.loading}
          onReported={(room,id)=>{
            clearFilters(); select(id); notify("Room " + room.number + " reported to Front Desk."); void refresh();
          }}/>}
      </div>
    </div>
    {registry.error && <p className="ri-feedback" role="alert">Room directory unavailable. <button type="button" className="si-link" disabled={registry.loading}
      onClick={()=>void registry.refresh()}>Retry directory</button></p>}
    {error && !issue && <p role="alert" className="ri-feedback">{error}<button className="si-link" type="button" disabled={loading} onClick={()=>void refresh()}>Try again</button></p>}
    {!issue && notice && <p role="status" className="ri-feedback" ref={result} tabIndex={-1}><CheckCheck size={18} aria-hidden/>{notice}</p>}
    {opened && data && !issue && !loading && !error && <p role="status">That issue is no longer open.</p>}
    {loading && !data && <p role="status">Loading room issues…</p>}
    {data && (!active ? !error && <div className="ri-panel ri-empty" role="status">
      {data.items.length ? <><Search size={22} aria-hidden/><h3>No matching issues</h3><button type="button" className="si-button" onClick={clearFilters}>Clear filters</button></>
        : <><CheckCheck size={23} aria-hidden/><h3>No open room discrepancies.</h3></>}
    </div> : view === "floors" ? <Floors items={shown} rooms={rooms} selected={selected} choose={choose}/> :
      <div className="ri-split">
        <div className="ri-panel ri-list">
          <div className="ri-heading">
            <h3>Occupancy reports</h3>
            {data.assessedAt && <span className="ri-meta" title={"Checked " + formatHotelDateTime(data.assessedAt) + " PHT"}>
              <Clock3 size={14} aria-hidden/>{stamp(data.assessedAt)} PHT
            </span>}
          </div>
          <div className="ri-scroll">
            {shown.map(item => <button className="ri-item" type="button" key={item.id} aria-pressed={item.id === active.id}
              onClick={()=>{
                if (current.current && getComputedStyle(current.current).display === "none") choose(item);
                else select(item.id);
              }}>
              <span><strong>Room {item.roomNumber}</strong><State issue={item}/></span>
              <span><Comparison issue={item}/><span className="ri-time">{stamp(item.reportedAt)}</span></span>
              <ChevronRight size={16} aria-hidden/>
            </button>)}
          </div>
        </div>
        <article ref={current} className="ri-panel ri-current">
          <div className="ri-heading">
            <div><h3>Room {active.roomNumber}</h3>{info && <span className="ri-meta">{[floorLabel(info), info.type].filter(Boolean).join(" · ")}</span>}</div>
            <State issue={active}/>
          </div>
          <Evidence issue={active}/>
          <div className="ri-actions">
            {follow(active)}
            <button type="button" className="si-button primary" aria-haspopup="dialog" onClick={()=>choose(active)}>
              {desk ? (active.status==="open" ? "Investigate" : "Review findings") : "View issue"}<ArrowRight size={16} aria-hidden/>
            </button>
          </div>
        </article>
      </div>)}
    {issue && !confirm && <Modal isOpen title={"Room " + issue.roomNumber + " · " + stateLabel(issue)} className="staff-task-dialog ri-dialog"
      onClose={()=>{if(!busy)open(undefined);}} confirmDiscard={false} closeOnOverlayClick={!busy} closeOnEscape={!busy} showCloseButton={!busy}
      footer={<div className="staff-task-actions">
        {follow(issue)}
        {desk ? <button className="btn btn-primary" type="button" disabled={locked || reason.trim().length < 3}
          onClick={()=>investigate ? void submit(issue) : setConfirm(issue)}>
          {busy ? "Saving…" : investigate ? "Refresh and investigate" : "Resolve discrepancy"}
        </button> : <button type="button" className="btn btn-secondary" onClick={()=>open(undefined)}>Done</button>}
      </div>}>
      <div className="modal-stack ri-form">
        <Evidence issue={issue}/>
        <Findings issue={issue}/>
        {notice && <p role="status">{notice}</p>}
        {(failure || error) && <p role="alert">{failure || error} <button type="button" disabled={busy || loading} className="btn btn-soft"
          onClick={()=>{fail("");void refresh();}}>Refresh issue</button></p>}
        {desk ? <>
          {issue.status === "investigating" && <button type="button" className="btn btn-soft" disabled={locked}
            onClick={()=>{setRecheck(!recheck);fail("");notify("");}}>
            <RefreshCw size={15} aria-hidden/>{recheck ? "Back to resolution" : "Recheck room record"}
          </button>}
          <label className="modal-field">{investigate ? "Investigation note" : "Resolution reason"}
            <textarea required minLength={3} rows={3} disabled={locked} maxLength={500} value={reason}
              onChange={event=>update({...drafts,[draftKey]:event.target.value})}/>
            <small>3–500 characters</small>
          </label>
        </> : <p className="ri-meta"><UserRound size={15} aria-hidden/>Front Desk investigates and resolves this issue.</p>}
      </div>
    </Modal>}
    {confirm && <OperationsConfirm title={"Resolve Room " + confirm.roomNumber + " discrepancy?"} action="Confirm resolution"
      cancel={()=>setConfirm(null)} confirm={()=>void submit(confirm)}>
      <ModalChange before={{label:"Room issue",value:"Investigating"}} after={{label:"After confirmation",value:"Resolved"}}/>
      <ModalNote title="Resolution reason">{reason}</ModalNote>
      <p>This closes the issue and its linked follow-up. Room status, reservation and housekeeping stay unchanged.</p>
    </OperationsConfirm>}
  </section>;
}
