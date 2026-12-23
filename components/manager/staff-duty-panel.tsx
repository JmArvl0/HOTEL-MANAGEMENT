"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { Activity, BriefcaseBusiness, ChevronRight, CircleCheck, Clock3, ConciergeBell, ReceiptText, RefreshCw,
  Sparkles, UserRoundX, Users, Wrench, type LucideIcon } from "lucide-react";
import { currentStatus, default as WorkforcePanel } from "@/components/manager/workforce-panel";
import { HavenSearchInput, HavenSkeletonCard } from "@/components/ui/haven-data-controls";
import { Modal } from "@/components/ui/Modal";
import { useRecords } from "@/components/ui/use-records";
import { formatHotelDateTime, initials } from "@/lib/format";
import { STAFF_DUTY_BASIS_NOTE, type StaffDutyMember, type StaffDutySnapshot, type StaffDutyWorkItem } from "@/lib/staff-duty";
import { WORKFORCE_STATUS_LABELS, type WorkforceSnapshot, type WorkforceStatus } from "@/lib/workforce";
import "@/components/manager/staff-inbox.css";
import "@/components/manager/staff-task-dialog.css";
import "@/components/access/access.css";
import "@/components/admin/haven-governance.css";
import "./staff-duty.css";

export type DutyQueue = "housekeeping_tasks" | "maintenance_orders" | "cash_shifts";
type Kind = "now" | "wait" | "open";
type Job = StaffDutyWorkItem & { key: string; kind: Kind; urgent: boolean; department: string; member?: StaffDutyMember; heldBy?: string | null };
type Choice = { job: string } | { person: string };

const kinds: Record<Kind, { label: string; tone: string; icon: LucideIcon }> = {
  now: { label: "In progress", tone: "green", icon: Activity },
  wait: { label: "Assigned, waiting", tone: "blue", icon: Clock3 },
  open: { label: "No one assigned", tone: "red", icon: UserRoundX },
};
const kindList = Object.keys(kinds) as Kind[];
const departments: Record<string, { icon: LucideIcon; note?: string }> = {
  Housekeeping: { icon: Sparkles }, Maintenance: { icon: Wrench },
  "Front Desk": { icon: ConciergeBell, note: "Only open cash drawers are recorded here" },
  Operations: { icon: BriefcaseBusiness, note: "Approvals and rounds are not recorded as work" },
  Accounting: { icon: ReceiptText, note: "Only open cash drawers are recorded here" },
};
const queues: Record<StaffDutyWorkItem["source"], { section: DutyQueue; label: string }> = {
  housekeeping: { section: "housekeeping_tasks", label: "Housekeeping" },
  maintenance: { section: "maintenance_orders", label: "Maintenance" },
  cash: { section: "cash_shifts", label: "Cash & Shifts" },
};
const absent: WorkforceStatus[] = ["off_duty", "on_leave", "outside_shift", "inactive"];
const plural = (count: number, noun: string) => count + " " + noun + (count === 1 ? "" : "s");
const openCount = (member: StaffDutyMember) => member.workload.inProgress + member.workload.assigned;
const urgent = (priority: string) => priority === "urgent" || priority === "critical";

function listJobs(data: StaffDutySnapshot): Job[] {
  const job = (item: StaffDutyWorkItem, rest: Pick<Job, "kind" | "department" | "member" | "heldBy">): Job =>
    ({ ...item, ...rest, key: item.source + ":" + item.id, urgent: urgent(item.priority) });
  const rank = (row: Job) => (row.kind === "now" ? 2 : 0) + (row.urgent ? 1 : 0);
  return [
    ...data.unassigned.map(item => job(item, { kind: "open", department: item.department, heldBy: item.heldBy })),
    ...data.staff.flatMap(member => member.activeWork.map(item => job(item, {
      kind: item.status === "in_progress" || item.source === "cash" ? "now" : "wait", department: member.department, member }))),
  ].sort((a, b) => rank(b) - rank(a));
}

function workLine({ workload: { inProgress, assigned }, cashShiftOpen }: StaffDutyMember) {
  return [inProgress && inProgress + " in progress", assigned && assigned + " waiting", cashShiftOpen && "Cash drawer open"].filter(Boolean).join(", ") || "No recorded work";
}

/** The widest gap within one department. Three or more jobs apart is worth a look. */
function unevenTeam(staff: StaffDutyMember[]) {
  return ["Housekeeping", "Maintenance"].flatMap(name => {
    const team = staff.filter(member => member.department === name).sort((a, b) => openCount(b) - openCount(a));
    const low = team.at(-1);
    return low && openCount(team[0]) - openCount(low) >= 3 ? [{ top: team[0], low }] : [];
  }).sort((a, b) => openCount(b.top) - openCount(b.low) - openCount(a.top) + openCount(a.low))[0];
}

const Urgent = () => <b className="ht-urgent">Urgent</b>;
function Pill({ kind }: { kind: Kind }) {
  const { label, tone, icon: Icon } = kinds[kind];
  return <span className="gv-pill" data-tone={tone}><Icon size={14} aria-hidden />{label}</span>;
}

/**
 * Haven Team: read-only supervision of recorded work. Status comes from tasks, work orders and
 * open cash drawers, never from sign-in. Assigning happens in the department queues.
 */
export default function StaffDutyPanel({ onOpenWork }: { onOpenWork: (queue: DutyQueue, search?: string) => void }) {
  const [revision, setRevision] = useState(0);
  const [saved, setSaved] = useState<StaffDutySnapshot>();
  const [savedShifts, setSavedShifts] = useState<WorkforceSnapshot>();
  const [choice, setChoice] = useState<Choice>();
  const [department, setDepartment] = useState("");
  const [only, setOnly] = useState<"" | Kind>("");
  const [search, setSearch] = useState("");
  const [sheet, setSheet] = useState(false);
  const [shifts, setShifts] = useState(false);
  const duty = useRecords<StaffDutySnapshot>("/api/manager/staff-duty", revision);
  const workforce = useRecords<WorkforceSnapshot>("/api/staff/workforce", revision);
  // Keep the last checked board on screen while a new one loads.
  if (duty.data && duty.data !== saved) setSaved(duty.data);
  if (workforce.data && workforce.data !== savedShifts) setSavedShifts(workforce.data);
  useEffect(() => {
    const timer = window.setInterval(() => { if (!document.hidden) setRevision(value => value + 1); }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const data = duty.data ?? saved;
  const title = <div><small>Management</small><h1>Haven Team</h1>
    <p className="gv-muted" role={duty.failed && data ? "status" : undefined}>{data ? (duty.failed ? "Could not refresh. Showing " : "Checked ") + formatHotelDateTime(data.generatedAt)
      : duty.failed ? "The last check did not finish" : "Checking team work…"}</p></div>;
  if (!data) return <section className="si-workspace gv ht" aria-label="Haven Team">
    <header className="si-title">{title}</header>
    {duty.failed ? <div className="si-box si-empty" role="alert"><h3>Team work could not be checked</h3>
      <p>No numbers are shown because they may be wrong. This does not mean no one is working.</p>
      <button className="si-button primary gv-retry" onClick={duty.retry}><RefreshCw size={15} aria-hidden />Try again</button></div>
      : <div role="status" aria-label="Loading team work"><HavenSkeletonCard hasHeader /></div>}
  </section>;

  const jobs = listJobs(data);
  const count = (kind: Kind) => jobs.filter(job => job.kind === kind).length;
  const shiftData = workforce.failed ? undefined : workforce.data ?? savedShifts;
  const shiftOf = (id: string) => {
    const member = shiftData?.receiverConfigured ? shiftData.staff.find(row => row.userId === id) : undefined;
    return member && currentStatus(member, Date.parse(shiftData!.generatedAt));
  };
  const free = jobs.filter(job => job.kind === "open");
  const late = jobs.filter(job => job.kind === "wait" && job.urgent);
  const uneven = unevenTeam(data.staff);
  const fallback = free[0] ?? late[0] ?? jobs[0];
  const pick: Choice | undefined = choice ?? (fallback && { job: fallback.key });
  const job = pick && "job" in pick ? jobs.find(row => row.key === pick.job) : undefined;
  const person = pick && "person" in pick ? data.staff.find(row => row.id === pick.person) : undefined;
  const helpers = job && job.source !== "cash" && (job.kind === "open" || (job.kind === "wait" && job.urgent))
    ? data.staff.filter(row => row.department === job.department && row.id !== job.member?.id && !absent.includes(shiftOf(row.id)!))
      .sort((a, b) => openCount(a) - openCount(b) || a.name.localeCompare(b.name)).slice(0, 3) : [];

  function open(next: Choice) {
    setChoice(next);
    // Narrow workspaces hide the side panel, so the same detail opens in a sheet.
    const side = document.getElementById("ht-detail");
    if (side && getComputedStyle(side).display === "none") setSheet(true);
  }
  function clear() { setSearch(""); setDepartment(""); setOnly(""); }
  const refresh = () => setRevision(value => value + 1);

  const text = search.trim().toLowerCase();
  const matches = (row: Job) => (!only || row.kind === only)
    && (!text || [row.place, row.title, row.member?.name ?? ""].join(" ").toLowerCase().includes(text));
  const tile = (row: Job) => <button key={row.key} className="ht-tile" data-kind={row.kind} aria-pressed={job?.key === row.key}
    aria-label={[row.place, row.title, kinds[row.kind].label, row.urgent && "urgent"].filter(Boolean).join(", ")} onClick={() => open({ job: row.key })}>
    {row.kind === "now" && <Activity size={14} aria-hidden />}{row.place.replace(/^Room /, "")}{row.urgent && <Urgent />}</button>;
  const groups = data.departments.filter(group => !department || group.name === department).map(group => {
    const team = data.staff.filter(row => row.department === group.name);
    const mine = jobs.filter(row => row.department === group.name);
    return { name: group.name, total: mine.length, need: mine.filter(row => row.kind === "open" && matches(row)),
      busy: team.map(member => ({ member, work: mine.filter(row => row.member?.id === member.id && matches(row)) }))
        .filter(row => row.work.length).sort((a, b) => openCount(b.member) - openCount(a.member)),
      idle: only ? [] : team.filter(row => !row.activeWork.length && (!text || row.name.toLowerCase().includes(text))) };
  }).filter(group => group.need.length || group.busy.length || group.idle.length);
  // Unassigned work still needs a place on the board when its department has no active staff.
  const lost = free.filter(row => !data.departments.some(group => group.name === row.department) && matches(row) && (!department || row.department === department));

  const mate = (member: StaffDutyMember) => { const status = shiftOf(member.id); return <li key={member.id}>
    <span className="ax-avatar" aria-hidden="true">{initials(member.name)}</span>
    <span className="gv-name"><strong>{member.name}</strong><small>{workLine(member)}{status && " · " + WORKFORCE_STATUS_LABELS[status]}</small></span>
    <small className="gv-muted">{member.workload.completedToday} done today</small></li>; };
  const personQueue = person && (person.department === "Housekeeping" ? queues.housekeeping : person.department === "Maintenance" ? queues.maintenance
    : person.cashShiftOpen ? queues.cash : undefined);
  const detail = (inSheet: boolean) => {
    if (person) { const status = shiftOf(person.id); const work = jobs.filter(row => row.member?.id === person.id); return <>
      <header className="gv-subject"><span className="ax-avatar" aria-hidden="true">{initials(person.name)}</span>
        <div>{!inSheet && <h2 id="ht-subject">{person.name}</h2>}<p className="gv-muted">{person.department}{status && " · " + WORKFORCE_STATUS_LABELS[status]}</p></div></header>
      <dl className="ht-facts"><div><dt>In progress</dt><dd>{work.filter(row => row.kind === "now").length}</dd></div>
        <div><dt>Waiting</dt><dd>{work.filter(row => row.kind === "wait").length}</dd></div><div><dt>Done today</dt><dd>{person.workload.completedToday}</dd></div></dl>
      {work.length ? <ul className="ht-work gv-line">{work.map(row => <li key={row.key}><span className="gv-name"><strong>{row.place}</strong>
        <small>{row.title}{row.urgent && <> · <Urgent /></>}</small></span><Pill kind={row.kind} /></li>)}</ul>
        : <p className="gv-why"><strong>No recorded work right now.</strong> This does not mean off duty. {departments[person.department]?.note}</p>}
      {personQueue && <footer className="gv-foot"><button className="si-button primary" onClick={() => onOpenWork(personQueue.section)}>Open {personQueue.label}<ChevronRight size={15} aria-hidden /></button></footer>}
    </>; }
    if (!job) return <div className="si-empty"><h3>{choice ? "This is no longer open" : "No open work"}</h3>
      <p>{choice ? "It was finished or changed since the last check." : "Finished work leaves this board."}</p></div>;
    const Icon = departments[job.department]?.icon ?? Users; const queue = queues[job.source];
    return <>
      <header className="gv-subject"><span className="gv-chip" data-tone={kinds[job.kind].tone}><Icon size={24} aria-hidden /></span>
        <div>{!inSheet && <h2 id="ht-subject">{job.place}</h2>}<p className="gv-muted">{job.title}{job.urgent && <> · <Urgent /></>}</p></div></header>
      <div className="ht-state"><Pill kind={job.kind} /></div>
      <p className="gv-why">{job.kind === "open" ? <><strong>No one on the active team has this.</strong> {job.heldBy && "The record still names " + job.heldBy + ". "}{helpers.length > 0 && "These teammates have the least recorded work."}</>
        : job.source === "cash" ? <><strong>{job.member?.name}</strong> has this drawer open.</>
        : job.kind === "now" ? <><strong>{job.member?.name}</strong> is working on this now.</>
        : <><strong>{job.member?.name}</strong> has this but has not started.{job.status === "waiting_parts" ? " It is waiting for parts." : job.status === "deferred" ? " It was deferred." : job.urgent && " Check with them, or move it to someone below."}</>}</p>
      {helpers.length > 0 ? <section className="ht-help gv-line"><h3>Least open work</h3>
        <p className="gv-muted">{shiftData?.receiverConfigured ? "Shift status is shown when it has been received" : "Confirm they are on shift first"}</p><ul>{helpers.map(mate)}</ul></section>
        : job.member && job.kind !== "open" && <section className="ht-help gv-line"><ul>{mate(job.member)}</ul></section>}
      <footer className="gv-foot"><button className="si-button primary" onClick={() => onOpenWork(queue.section, job.source === "maintenance" ? job.id : job.source === "housekeeping" ? job.place.replace(/^Room /, "") : undefined)}>
        {job.kind === "open" ? "Assign in " : "Open in "}{queue.label}<ChevronRight size={15} aria-hidden /></button></footer>
    </>;
  };

  const next = [
    ...free.slice(0, 2).map(row => ({ key: row.key, choice: { job: row.key }, tone: "red", icon: UserRoundX, name: row.place + " needs someone", hint: <>{row.title}{row.urgent && <> · <Urgent /></>}</> })),
    ...late.slice(0, 1).map(row => ({ key: row.key, choice: { job: row.key }, tone: "amber", icon: Clock3, name: row.place + " has not started", hint: <>{row.member?.name} · {row.title} · <Urgent /></> })),
    ...(uneven ? [{ key: uneven.top.id, choice: { person: uneven.top.id }, tone: "blue", icon: Users, name: uneven.top.name + " has the most work",
      hint: <>{openCount(uneven.top)} open, {uneven.low.name} has {openCount(uneven.low) || "none"}</> }] : []),
  ];
  const working = data.summary.working;
  const lane = (need: Job[]) => <div className="ht-lane ht-need"><span className="ht-who"><span className="ax-avatar" aria-hidden="true"><UserRoundX size={18} /></span>
    <span className="gv-name"><strong>No one assigned</strong><small>{plural(need.length, "job")}</small></span></span><span className="ht-tiles">{need.map(tile)}</span></div>;

  return <section className="si-workspace gv ht" aria-label="Haven Team">
    <header className="si-title">{title}<div className="si-options">
      <button className="si-button" onClick={() => setShifts(true)}><Clock3 size={15} aria-hidden />{shiftData && !shiftData.receiverConfigured ? "Shift updates not connected" : "Shift updates"}</button>
      <button className="si-button" onClick={refresh}><RefreshCw size={15} aria-hidden />Refresh</button></div></header>
    <div className="gv-lead">
      <section className="gv-hero" aria-labelledby="ht-today"><h2 id="ht-today">Work today</h2>
        <p className="gv-total">{data.summary.completedToday}<span>finished, {jobs.length} still open</span></p>
        <p className="gv-split"><span>{working} of {data.staff.length} staff {working === 1 ? "has" : "have"} work in progress</span></p>
        <span className="gv-meter" aria-hidden="true">{data.summary.completedToday > 0 && <i className="ht-done" style={{ "--n": data.summary.completedToday } as CSSProperties} />}
          {kindList.filter(count).map(kind => <i key={kind} data-tone={kinds[kind].tone} style={{ "--n": count(kind) } as CSSProperties} />)}</span>
        <div className="gv-keys" role="group" aria-label="Show only">{kindList.map(kind => <button key={kind} data-tone={kinds[kind].tone} aria-pressed={only === kind}
          onClick={() => { clear(); setOnly(only === kind ? "" : kind); }}><b>{count(kind)}</b><small>{kinds[kind].label}</small></button>)}</div>
      </section>
      <section className="si-box" aria-labelledby="ht-next"><header className="si-heading"><h2 id="ht-next">Do next</h2><small>{next.length ? "Most urgent on top" : "All clear"}</small></header>
        <ul className="gv-checks">{next.length ? next.map(({ key, choice: target, tone, icon: Icon, name, hint }) => <li key={key}>
          <button aria-pressed={job?.key === key || person?.id === key} onClick={() => open(target)}><span className="gv-chip" data-tone={tone}><Icon size={18} aria-hidden /></span>
            <span className="gv-name"><strong>{name}</strong><small>{hint}</small></span><ChevronRight size={16} aria-hidden /></button></li>)
          : <li><div><span className="gv-chip" data-tone="green"><CircleCheck size={18} aria-hidden /></span>
            <span className="gv-name"><strong>Nothing is waiting on you</strong><small>Every job has someone, and no urgent job is waiting</small></span></div></li>}</ul>
      </section>
    </div>
    <div className="gv-main">
      <section className="si-box" aria-labelledby="ht-board"><header className="si-heading ht-tools"><h2 id="ht-board">Team board</h2>
        <HavenSearchInput value={search} onValueChange={setSearch} label="Find a name or room" placeholder="Name or room" /></header>
        <div className="gv-pills" role="group" aria-label="Department">{["", ...data.departments.map(group => group.name)].map(name =>
          <button key={name} aria-pressed={department === name} onClick={() => setDepartment(name)}>{name || "All"}</button>)}</div>
        {only && <div className="ht-only"><span>Showing: <strong>{kinds[only].label}</strong></span><button className="si-button" onClick={clear}>Clear</button></div>}
        <div className="ht-board">
          {lost.length > 0 && <section>{lane(lost)}</section>}
          {groups.map(group => { const Icon = departments[group.name]?.icon ?? Users; const note = departments[group.name]?.note; return <section key={group.name} aria-label={group.name}>
            <header><span className="gv-chip"><Icon size={16} aria-hidden /></span><span className="gv-name"><h3>{group.name}</h3>{note && <small>{note}</small>}</span>{group.total > 0 && <small>{group.total} open</small>}</header>
            {group.need.length > 0 && lane(group.need)}
            {group.busy.map(({ member, work }) => <div className="ht-lane" key={member.id}><button className="ht-who" aria-pressed={person?.id === member.id} onClick={() => open({ person: member.id })}>
              <span className="ax-avatar" aria-hidden="true">{initials(member.name)}</span><span className="gv-name"><strong>{member.name}</strong><small>{workLine(member)}</small></span></button>
              <span className="ht-tiles">{work.map(tile)}</span></div>)}
            {group.idle.length > 0 && <div className="ht-lane"><small className="gv-muted">No recorded work</small><span className="ht-tiles">{group.idle.map(member => <button key={member.id} className="ht-mate"
              data-help={helpers.slice(0, 2).includes(member) || undefined} aria-pressed={person?.id === member.id} onClick={() => open({ person: member.id })}><span className="ax-avatar" aria-hidden="true">{initials(member.name)}</span>{member.name}</button>)}</span></div>}
          </section>; })}
          {!groups.length && !lost.length && <div className="si-empty"><h3>{data.staff.length ? "Nothing matches" : "No active staff accounts"}</h3>
            <p>{data.staff.length ? "Try another name, room or filter." : "An administrator adds staff in Users & Staff."}</p>
            {data.staff.length > 0 && <button className="si-button gv-retry" onClick={clear}>Clear filters</button>}</div>}
        </div>
        <details className="ht-basis"><summary>How work is counted</summary><p>{STAFF_DUTY_BASIS_NOTE}</p></details>
      </section>
      <section className="si-box gv-detail" id="ht-detail" aria-label={person?.name ?? job?.place ?? "Details"}>{detail(false)}</section>
    </div>
    {sheet && <Modal isOpen onClose={() => setSheet(false)} title={person?.name ?? job?.place ?? "Details"} headerVariant="plain" className="staff-task-dialog ax-dialog gv-sheet">
      <div className="si-workspace gv ht">{detail(true)}</div></Modal>}
    {shifts && <Modal isOpen size="lg" onClose={() => { setShifts(false); refresh(); }} title="Shift updates" description="Attendance from Workforce Management, kept apart from recorded work" headerVariant="plain" className="staff-task-dialog ax-dialog ht-shifts">
      <WorkforcePanel /></Modal>}
  </section>;
}
