"use client";

import { useCallback, useId, useRef, useState, type FormEvent } from "react";
import { userMessage } from "@/lib/errors";
import { CalendarClock, ChevronRight, ClipboardList, Link2, Plus } from "lucide-react";
import { HavenEmptyState, HavenFilterBadges, HavenSearchInput } from "@/components/ui/haven-data-controls";
import { HavenSelect } from "@/components/ui/haven-select";
import { ProfilePhoto } from "@/components/ui/profile-photo";
import { Modal } from "@/components/ui/Modal";
import { ModalChips, SideTicket } from "@/components/ui/modal-parts";
import { shiftDate } from "@/lib/analytics/types";
import { useActionDialogs } from "@/components/ui/action-dialogs";
import { formatHotelDateTime, HOTEL_TIME_ZONE } from "@/lib/format";
import { canViewGuestContact } from "@/lib/permissions";
import type { Handover } from "@/lib/hotel-operations";
import type { Role } from "@/lib/types";
import { hotelRequest, useHotelResource } from "./hotel-operations-client";
import { useVisibleRefresh } from "@/hooks/use-visible-refresh";

type HandoverList = { items: Handover[] };
type Assignee = { id: string; name: string; role: string };
type References = {
  rooms: {id:string;number:string}[];
  reservations: {id:string;confirmation_number:string|null}[];
  tasks: {id:string;room_number:string|null;task_type:string}[];
  guests: {id:string;name:string}[];
};
type HistoryEntry = { created_at: string; actor: string; text: string; status: string; version: string };
const departments: Record<string,string> = {
  front_desk:"Front Desk", housekeeping:"Housekeeping", maintenance:"Maintenance", accounting:"Accounting", manager:"Manager",
};
const filters = [
  {value:"active",label:"Active"}, {value:"overdue",label:"Overdue"}, {value:"resolved",label:"Resolved"}, {value:"archived",label:"Archived"},
];
const statusLabels = { open:"Open", in_progress:"In progress", resolved:"Resolved" };
const departmentName = (role: string) => departments[role] ?? role.replaceAll("_"," ");
const dueTime = (item: Handover) => item.due_at && Number.isFinite(Date.parse(item.due_at)) ? Date.parse(item.due_at) : Infinity;
const overdue = (item: Handover, now: number) => !item.archived && item.status !== "resolved" && dueTime(item) < now;
const timeFormat = new Intl.DateTimeFormat("en-PH",{hour:"numeric",minute:"2-digit",timeZone:HOTEL_TIME_ZONE});
const dateFormat = new Intl.DateTimeFormat("en-GB",{day:"numeric",month:"short",timeZone:HOTEL_TIME_ZONE});
const inputDateTime = new Intl.DateTimeFormat("sv-SE",{year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",timeZone:HOTEL_TIME_ZONE});
const dayFormat = new Intl.DateTimeFormat("en-CA",{timeZone:HOTEL_TIME_ZONE});
const contactDepartment = (role: string) => role === "front_desk" || role === "manager";

function matches(item: Handover, filter: string, now: number) {
  if (filter === "archived") return item.archived;
  if (filter === "overdue") return overdue(item,now);
  return !item.archived && (filter === "resolved" ? item.status === "resolved" : item.status !== "resolved");
}

function HandoverHistory({id}: {id:string}) {
  const {data,error,loading,refresh} = useHotelResource<HistoryEntry[]>("/api/staff/handover/" + id);
  if (error) return <div role="alert">{error} <button type="button" className="btn btn-soft btn-sm" onClick={()=>void refresh()}>Retry history</button></div>;
  if (loading) return <p role="status">Loading handover history…</p>;
  if (!data?.length) return <p>No recorded activity.</p>;
  return <ol className="hotel-handover-history">{data.map((entry,index)=><li key={entry.created_at+"-"+index}>
    <strong>{entry.actor} · Version {entry.version}</strong><small>{formatHotelDateTime(entry.created_at)} · {entry.status.replaceAll("_"," ")}</small><p>{entry.text}</p>
  </li>)}</ol>;
}

const dueText = (value: string) => new Date(value+":00+08:00").toLocaleString("en-PH",{timeZone:"Asia/Manila",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"});

function HandoverEditor({item,role,assignees,references,referenceError,busy,error,onClose,onSave}: {
  item: Handover | null;
  role: Role;
  assignees: Assignee[];
  references: References | null;
  referenceError: string;
  busy: boolean;
  error: string;
  onClose: () => void;
  onSave: (changes: Record<string,unknown>) => void;
}) {
  const [department,setDepartment] = useState(item?.assigned_role ?? (departments[role] ? role : "front_desk"));
  const formId = useId();
  const [invalid,setInvalid] = useState("");
  const firstField = useRef<HTMLTextAreaElement>(null);
  const [dueAt,setDueAt] = useState(() => item && Number.isFinite(dueTime(item)) ? inputDateTime.format(dueTime(item)).replace(" ","T") : "");
  const [draft,setDraft] = useState(item?.text ?? "");
  const [picking,setPicking] = useState(!!dueAt);
  const [dueChoices] = useState(() => {
    const now=inputDateTime.format(Date.now()).replace(" ","T"),today=now.slice(0,10);
    return [
      {value:today+"T18:00",label:"Today, 6 PM"},{value:today+"T22:00",label:"Tonight, 10 PM"},{value:shiftDate(today,1)+"T09:00",label:"Tomorrow, 9 AM"},
    ].filter(choice=>choice.value>now);
  });
  const staff = assignees.filter(person=>person.role===department);
  const refFields = [
    {name:"reservationId",label:"Reservation",options:references?.reservations.map(record=>[record.id,record.confirmation_number||record.id])},
    {name:"roomId",label:"Room",options:references?.rooms.map(record=>[record.id,"Room "+record.number])},
    {name:"taskId",label:"Housekeeping task",options:references?.tasks.map(record=>[record.id,(record.room_number?"Room "+record.room_number+" · ":"")+record.task_type.replaceAll("_"," ")])},
    ...(canViewGuestContact(role) && contactDepartment(department) ? [{name:"guestId",label:"Guest",options:references?.guests.map(record=>[record.id,record.name])}] : []),
  ].filter(field=>field.options?.length);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const field = (name:string) => String(form.get(name) ?? "").trim() || undefined;
    const text = field("text");
    if (!text || text.length<3) {
      setInvalid("Enter at least three characters for the note.");
      firstField.current?.focus();
      return;
    }
    setInvalid("");
    onSave({text,assignedRole:department,assignedUser:field("assignedUser"),dueAt:dueAt ? dueAt+":00+08:00" : undefined,
      ...(!item && Object.fromEntries(refFields.map(({name})=>[name,field(name)])))});
  }

  return <Modal isOpen className="staff-task-dialog" title={item?"Edit follow-up":"New follow-up"}
    aside={<>
      <h3>Preview</h3>
      <SideTicket to={departments[department] ?? "The team"} level={dueAt ? "Due" : "No due time"} tone={dueAt ? "warn" : "ok"} text={draft.trim()} empty="Your note shows here"
        from={dueAt ? dueChoices.find(choice=>choice.value===dueAt)?.label ?? dueText(dueAt) : "Any time"} />
    </>}
    onClose={onClose} initialFocusRef={firstField} closeOnOverlayClick={!busy} closeOnEscape={!busy} showCloseButton={!busy}
    footer={<div className="btn-row"><button type="button" className="btn btn-soft" disabled={busy} onClick={onClose}>Cancel</button><button type="submit" form={formId} className="btn btn-accent" disabled={busy}>{busy?"Saving…":item?"Save changes":"Create follow-up"}</button></div>}>
    <form id={formId} className="modal-stack" onSubmit={submit}>
      <div className="modal-memo"><textarea ref={firstField} name="text" aria-label="Note" defaultValue={item?.text} onChange={event=>setDraft(event.target.value)} required minLength={3} maxLength={2000} rows={4}
        placeholder="Start with what needs to be done, then add any details." /></div>
      <ModalChips label="Who should do it?" value={department} disabled={busy} onChange={setDepartment}
        options={Object.entries(departments).filter(([value])=>!item?.guest_id||contactDepartment(value)).map(([value,label])=>({value,label}))}/>
      <label className="modal-field">Person<select name="assignedUser" key={department} defaultValue={department===item?.assigned_role ? item.assigned_user??"" : ""}>
        <option value="">Anyone in {departments[department]??"the department"}</option>
        {department===item?.assigned_role && item.assigned_user && !staff.some(person=>person.id===item.assigned_user) && <option value={item.assigned_user}>Current assignee</option>}
        {staff.map(person=><option key={person.id} value={person.id}>{person.name}</option>)}
      </select></label>
      <ModalChips label="By when?" value={picking?"pick":dueAt} disabled={busy} options={[...dueChoices,{value:"pick",label:"Pick a time"},{value:"",label:"No due time"}]}
        onChange={value=>{setPicking(value==="pick");if(value!=="pick")setDueAt(value);}}/>
      {picking&&<label className="modal-field">Due time (Manila)<input type="datetime-local" required value={dueAt} onChange={event=>setDueAt(event.target.value)}/></label>}
      {!item && refFields.length>0 && <details><summary>Link records</summary><div className="modal-stack">
        {refFields.map(field=><label className="modal-field" key={field.name}>{field.label}<select name={field.name}><option value="">None</option>
          {field.options?.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>)}
      </div></details>}
      {!item && referenceError && <p role="alert">{referenceError}</p>}
      {(invalid||error)&&<p role="alert">{invalid||error}</p>}
    </form>
  </Modal>;
}

export default function HandoverPanel({actorId,focusId="",createOnOpen=false,role,onReservation,onTasks,onRoom,onGuest}: {
  actorId?:string; focusId?:string; createOnOpen?:boolean;
  role: Role;
  onReservation?: (id:string)=>void;
  onTasks?: ()=>void;
  onRoom?: (id:string)=>void;
  onGuest?: (id:string)=>void;
}) {
  const current = useHotelResource<HandoverList>("/api/staff/handover?archived=false");
  const [now,setNow] = useState(() => Date.now());
  const {refresh:refreshCurrent} = current;
  useVisibleRefresh(useCallback(()=>{setNow(Date.now());return refreshCurrent();},[refreshCurrent]));
  const [filter,setFilter] = useState("active");
  const [department,setDepartment] = useState("");
  const [search,setSearch] = useState("");
  const [expandedId,setExpandedId] = useState(focusId);
  const [person,setPerson]=useState("");
  const [historyId,setHistoryId] = useState("");
  const [editor,setEditor] = useState<{item:Handover|null}|null>(createOnOpen?{item:null}:null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const archived = useHotelResource<HandoverList>("/api/staff/handover?archived=true");
  const {refresh:refreshArchive} = archived;
  useVisibleRefresh(refreshArchive,30_000,filter==="archived");
  const {data:assignees} = useHotelResource<Assignee[]>("/api/staff/handover/assignees");
  const {data:references,error:referenceError} = useHotelResource<References>("/api/staff/handover/references");
  const dialogs = useActionDialogs();
  const retry = useRef<{signature:string;key:string}|null>(null);
  const saving = useRef(false);
  const resource = filter === "archived" ? archived : current;
  const assigneeById = new Map(assignees?.map(person=>[person.id,person.name]));
  const roomById = new Map(references?.rooms.map(room=>[room.id,"Room "+room.number]));
  const bookingById = new Map(references?.reservations.map(booking=>[booking.id,booking.confirmation_number||""]));
  const canLinkGuest = canViewGuestContact(role);
  const term = search.trim().toLowerCase();
  const matchesSearch = (item:Handover) => (!person||(person==="unassigned"?!item.assigned_user:person===item.assigned_user)) && (!department||department===item.assigned_role) && (!term||[
    item.text,departmentName(item.assigned_role),assigneeById.get(item.assigned_user??""),roomById.get(item.room_id??""),bookingById.get(item.reservation_id??""),
  ].some(value=>value?.toLowerCase().includes(term)));
  const currentScope = current.data?.items.filter(matchesSearch);
  const archivedScope = archived.data?.items.filter(matchesSearch);
  const visible = ((filter==="archived"?archivedScope:currentScope)??[]).filter(item=>matches(item,filter,now)).sort((a,b)=>dueTime(a)-dueTime(b));
  const groups = new Map<string,Handover[]>();
  for (const item of visible) {
    const key=item.id===focusId?"Selected follow-up":item.archived?"Archived":item.status==="resolved"?"Resolved":
      overdue(item,now)?"Overdue":!Number.isFinite(dueTime(item))?"No due date":
      dayFormat.format(dueTime(item))===dayFormat.format(now)?"Due today":"Upcoming";
    const group=groups.get(key);
    if(group)group.push(item);
    else groups.set(key,[item]);
  }

  function changeFilter(value:string) {
    setFilter(value);
    setExpandedId("");
    setHistoryId("");
    setError("");
    setNotice("");
  }
  function toggleNote(item:Handover) {
    setExpandedId(expandedId===item.id?"":item.id);
    setHistoryId("");
    setError("");
    setNotice("");
  }
  function openEditor(item:Handover|null) {
    setError("");
    setNotice("");
    setEditor({item});
  }
  async function write(item:Handover|null,changes:Record<string,unknown>,message:string) {
    if(saving.current || (item?.guest_id&&!canLinkGuest))return;
    saving.current=true;
    setBusy(true);
    setError("");
    setNotice("");
    const body={
      text:item?.text,assignedRole:item?.assigned_role,assignedUser:item?.assigned_user??undefined,dueAt:item?.due_at??undefined,
      reservationId:item?.reservation_id??undefined,roomId:item?.room_id??undefined,guestId:item?.guest_id??undefined,taskId:item?.task_id??undefined,
      status:item?.status??"open",archived:item?.archived??false,expectedVersion:item?.version??0,...changes,
    };
    const signature=JSON.stringify([item?.id,body]);
    if(retry.current?.signature!==signature)retry.current={signature,key:crypto.randomUUID()};
    try {
      const saved=await hotelRequest<Handover>("/api/staff/handover"+(item?"/"+item.id:""),{...body,idempotencyKey:retry.current.key},item?"PATCH":"POST");
      retry.current=null;
      setEditor(null);
      if(!matches(saved,filter,now))setFilter(saved.archived?"archived":saved.status==="resolved"?"resolved":"active");
      if(!matchesSearch(saved)){setDepartment("");setSearch("");setPerson("");}
      setExpandedId(saved.id);
      setNotice(message);
      await Promise.all([current.refresh(),archived.refresh()]);
    } catch(cause) {
      setError(userMessage(cause,"Unable to save the handover."));
    } finally {
      saving.current=false;
      setBusy(false);
    }
  }
  async function archiveNote(item:Handover) {
    const confirmed=await dialogs.askConfirm({title:"Archive follow-up?",message:"Move this note to Archived. Its activity history stays available.",confirmText:"Archive note"});
    if(confirmed)await write(item,{archived:true},"Follow-up archived.");
  }

  return <section className="hotel-handover" aria-labelledby="department-handover-title">
    <header className="hotel-brief-section-heading">
      <div><h2 id="department-handover-title">Department follow-ups</h2><p>Due times in Manila</p></div>
      <button type="button" className="si-button primary" disabled={busy} onClick={()=>openEditor(null)}><Plus size={16} aria-hidden="true"/> New follow-up</button>
    </header>
    <div className="hotel-handover-toolbar">
      <HavenFilterBadges label="Follow-up status" value={filter} allValue="" onChange={changeFilter} options={filters.map(option=>({
        ...option,count:(option.value==="archived"?archivedScope:currentScope)?.filter(item=>matches(item,option.value,now)).length,
      }))}/>
      <div className="hotel-handover-search">
        <HavenSearchInput value={search} onValueChange={setSearch} label="Search follow-ups" placeholder="Note, room or assignee"/>
        <HavenSelect ariaLabel="Filter by assignee" value={person} onChange={setPerson} options={[
          {value:"",label:"All assignees"},...(actorId?[{value:actorId,label:"My follow-ups"}]:[]),
          {value:"unassigned",label:"Unassigned"},...(assignees??[]).filter(p=>p.id!==actorId).map(p=>({value:p.id,label:p.name}))]}/>
        <HavenSelect value={department} onChange={setDepartment} ariaLabel="Filter by department" options={[{value:"",label:"All departments"},...Object.entries(departments).map(([value,label])=>({value,label}))]}/>
      </div>
    </div>
    {notice&&<p className="hotel-handover-feedback" role="status">{notice}</p>}
    {((error&&!editor)||resource.error)&&<p className="hotel-handover-feedback" role="alert">{error&&!editor?error:resource.error}</p>}
    {focusId&&current.data&&!current.data.items.some(t=>t.id===focusId&&!t.archived&&t.status!=="resolved")&&!notice&&<p role="status">This follow-up is no longer active. Check Resolved or Archived.</p>}
    {resource.loading&&!resource.data ? <p className="hotel-handover-feedback" role="status">Loading follow-ups…</p> : visible.length ?
      Array.from(groups).sort(([a],[b])=>Number(b==="Selected follow-up")-Number(a==="Selected follow-up")).map(([key,items])=><section className="hotel-handover-lane si-box" key={key} aria-label={key}>
        <header><h3><CalendarClock size={16} aria-hidden="true"/>{key}</h3><small>{items.length} {items.length===1?"follow-up":"follow-ups"}</small></header>
        <ul>{items.map(item=>{
          const expanded = expandedId===item.id;
          const [title,...description] = item.text.trim().split(/\r?\n/);
          const hasDue = Number.isFinite(dueTime(item));
          const late = overdue(item,now);
          const assignee = item.assigned_user ? assigneeById.get(item.assigned_user) || "Assigned staff member" : "Department queue";
          const room = roomById.get(item.room_id??"");
          const booking = bookingById.get(item.reservation_id??"");
          const guest = canLinkGuest ? references?.guests.find(record=>record.id===item.guest_id)?.name : undefined;
          const task = references?.tasks.find(record=>record.id===item.task_id);
          const links = [
            {key:"room",label:room||"View room",run:item.room_id&&onRoom?()=>onRoom(item.room_id!):undefined,text:room},
            {key:"booking",label:booking||"View reservation",run:item.reservation_id&&onReservation?()=>onReservation(item.reservation_id!):undefined,text:booking},
            {key:"guest",label:guest||"View guest",run:canLinkGuest&&item.guest_id&&onGuest?()=>onGuest(item.guest_id!):undefined,text:guest},
            {key:"task",label:"Housekeeping task",run:item.task_id&&onTasks?onTasks:undefined,text:task?task.task_type.replaceAll("_"," "):undefined},
          ].filter(link=>link.run||link.text);
          const canAct = !item.guest_id||canLinkGuest;
          return <li key={item.id}>
            <button type="button" className="hotel-handover-row" aria-haspopup="dialog" onClick={()=>toggleNote(item)}>
              <span className="hotel-handover-summary"><strong>{title||"Handover note"}</strong><small>{[departmentName(item.assigned_role),assignee,room||booking].filter(Boolean).join(" · ")}</small></span>
              <span className="hotel-handover-due"><strong>{hasDue?timeFormat.format(dueTime(item)):"No due time"}</strong>
                {hasDue&&<small className={late?"hotel-overdue":undefined}>{late?"Overdue":dayFormat.format(dueTime(item))===dayFormat.format(now)?"Today":dateFormat.format(dueTime(item))}</small>}</span>
              <span className="ops-state" data-status={late?"overdue":item.archived?"archived":item.status}>{item.archived?"Archived":statusLabels[item.status]}</span>
              <ChevronRight size={16} aria-hidden="true"/>
            </button>
            {expanded&&!editor&&<Modal isOpen title="Department follow-up" className="staff-task-dialog ob-modal"
              description={departmentName(item.assigned_role)+" · "+(item.archived?"Archived":statusLabels[item.status])}
              onClose={()=>{if(!busy)setExpandedId("");}} showCloseButton={!busy} closeOnEscape={!busy} closeOnOverlayClick={!busy}>
              <div className="hotel-handover-detail">
              <h3>{title||"Follow-up"}</h3>
              {description.join("").trim()&&<p>{description.join("\n").trim()}</p>}
              {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
              <dl><div><dt>Responsible person</dt><dd><ProfilePhoto userId={item.assigned_user} size={30}/>{assignee}</dd></div><div><dt>Due time</dt><dd>{hasDue?formatHotelDateTime(item.due_at)+" PHT":"No due time"}</dd></div></dl>
              {links.length>0&&<div className="hotel-handover-wide"><h4>Linked records</h4><div className="btn-row">{links.map(link=>link.run?
                <button type="button" className="btn btn-soft btn-sm" key={link.key} onClick={()=>{setExpandedId("");link.run?.();}}><Link2 size={14} aria-hidden="true"/>{link.label}</button>:<span key={link.key}>{link.text}</span>)}</div></div>}
              <div className="hotel-handover-wide hotel-handover-activity">
                <button type="button" className="btn btn-soft btn-sm" aria-expanded={historyId===item.id} onClick={()=>setHistoryId(historyId===item.id?"":item.id)}>Activity history</button>
                {historyId===item.id&&<HandoverHistory id={item.id} key={item.id+":"+item.version}/>}
              </div>
              {canAct&&<div className="hotel-handover-wide hotel-handover-actions btn-row">
                {item.archived?<button type="button" className="btn btn-accent btn-sm" disabled={busy} onClick={()=>void write(item,{archived:false},"Follow-up restored.")}>Restore</button>:<>
                  <button type="button" className="btn btn-soft btn-sm" disabled={busy} onClick={()=>openEditor(item)}>Edit note</button>
                  <button type="button" className="btn btn-soft btn-sm" disabled={busy} onClick={()=>void archiveNote(item)}>Archive</button>
                  {item.status==="open"&&<button type="button" className="btn btn-soft btn-sm" disabled={busy} onClick={()=>void write(item,{status:"in_progress"},"Follow-up in progress.")}>Start work</button>}
                  {item.status==="resolved"?<button type="button" className="btn btn-accent btn-sm" disabled={busy} onClick={()=>void write(item,{status:"open"},"Follow-up reopened.")}>Reopen</button>:
                    <button type="button" className="btn btn-accent btn-sm" disabled={busy} onClick={()=>void write(item,{status:"resolved"},"Follow-up resolved.")}>Resolve</button>}
                </>}
              </div>}
              </div>
            </Modal>}
          </li>;
        })}</ul>
      </section>) : !resource.error&&<HavenEmptyState icon={<ClipboardList size={22} aria-hidden="true"/>} title="No follow-ups in this view" body="Choose another status or clear the search and department filters."/>}
    <footer className="hotel-handover-footer">
      <span aria-live="polite">{resource.data&&<>{visible.length} {visible.length===1?"note":"notes"} across {groups.size} {groups.size===1?"group":"groups"}</>}</span>
      <div className="btn-row">
        {(search||person||department||filter!=="active")&&<button type="button" className="btn btn-soft btn-sm" onClick={()=>{changeFilter("active");setSearch("");setDepartment("");setPerson("");}}>Clear filters</button>}
        <button type="button" className="btn btn-soft btn-sm" disabled={resource.loading||busy} onClick={()=>void resource.refresh()}>{resource.error?"Retry follow-ups":"Refresh follow-ups"}</button>
      </div>
    </footer>
    {editor&&<HandoverEditor item={editor.item} role={role} assignees={assignees??[]} references={references} referenceError={referenceError}
      busy={busy} error={error} onClose={()=>{if(!busy){setEditor(null);setError("");}}}
      onSave={changes=>void write(editor.item,changes,editor.item?"Follow-up updated.":"Follow-up added.")}/>}
    {dialogs.view}
  </section>;
}
