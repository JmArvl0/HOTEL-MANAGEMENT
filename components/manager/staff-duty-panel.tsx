"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowUpRight, CalendarClock, ChartNoAxesGantt, ChevronRight, Flag, Info, PanelsTopLeft, RefreshCw } from "lucide-react";
import { HavenSearchInput, HavenSkeletonCard } from "@/components/ui/haven-data-controls";
import { HavenSelect } from "@/components/ui/haven-select";
import { Modal } from "@/components/ui/Modal";
import { useRecords } from "@/components/ui/use-records";
import { useVisibleRefresh } from "@/hooks/use-visible-refresh";
import { formatHotelDateTime } from "@/lib/format";
import type { StaffDutySnapshot } from "@/lib/staff-duty";
import type { WorkforceSnapshot } from "@/lib/workforce";
import { filterTeam, teamSnapshot, type Kind, type Team } from "./staff-duty-model";
import { Attention, Coverage, JobDetails, PersonDetails, ShiftDetails, ShiftUpdates, TeamBoard, WorkCounts, kinds, type Choice } from "./staff-duty-views";
import "./staff-inbox.css";
import "./staff-task-dialog.css";
import "./staff-duty.css";

export type DutyQueue = "housekeeping_tasks" | "maintenance_orders" | "cash_shifts";
type Navigate = (queue: DutyQueue, search?: string) => void;
const queues = {
  housekeeping: { section: "housekeeping_tasks", label: "Housekeeping" },
  maintenance: { section: "maintenance_orders", label: "Maintenance" },
  cash: { section: "cash_shifts", label: "Cash & Shifts" },
} as const;
const titles = {
  attention: "Needs attention", basis: "How work is counted", updates: "Shift updates",
  person: "Staff details", evidence: "Shift details", job: "Work details",
};
const filters = [{ value: "", label: "All work states" }, ...Object.entries(kinds).map(([value, label]) => ({ value, label }))];

function DutyDialog({ team, trail, open, back, close, refresh, refreshing, onOpenWork, basis }: {
  team: Team; trail: Choice[]; open: (c: Choice) => void; back: () => void; close: () => void;
  refresh: () => void; refreshing: boolean; onOpenWork: Navigate; basis: string;
}) {
  const [query, setQuery] = useState("");
  const choice = trail.at(-1)!;
  const job = choice.page === "job" && team.jobs.find(j => j.key === choice.id);
  const person = (choice.page === "person" || choice.page === "evidence") && team.byId.get(choice.id);
  const shift = choice.page === "evidence" && team.shift(choice.id);
  const queue = job ? queues[job.source] : choice.page === "person" && person ?
    (person.member.department === "Housekeeping" ? queues.housekeeping : person.member.department === "Maintenance" ? queues.maintenance
      : person.member.cashShiftOpen ? queues.cash : undefined) : undefined;
  const goto = () => {
    if (!queue) return;
    const target = job && job.source === "maintenance" ? job.id : job && job.source === "housekeeping" ? job.place.replace(/^Room /, "") : undefined;
    close();
    onOpenWork(queue.section, target);
  };
  const actions = <div className="staff-task-actions">
    {trail.length > 1 && <button className="btn btn-soft" onClick={back}><ArrowLeft size={16} aria-hidden />Back</button>}
    {queue && <button className="btn btn-primary" onClick={goto}>
      {job ? job.kind === "open" ? "Assign in " : "Open in " : "Open "}{queue.label}<ArrowUpRight size={16} aria-hidden />
    </button>}
    {shift && person && <button className="btn btn-primary" onClick={() => open({ page: "person", id: person.member.id })}>
      Open profile<ChevronRight size={16} aria-hidden /></button>}
    {choice.page === "updates" && <button className="btn btn-soft" onClick={refresh} disabled={refreshing}>
      <RefreshCw size={16} aria-hidden />{refreshing ? "Refreshing…" : "Refresh"}</button>}
    {!queue && !(shift && person) && choice.page !== "updates" && trail.length === 1 &&
      <button className="btn btn-soft" onClick={close}>Done</button>}
  </div>;
  return <Modal key={choice.page} isOpen className="staff-task-dialog duty-dialog" title={job ? job.place : titles[choice.page]}
    size={choice.page === "updates" ? "lg" : "md"} onClose={close} footer={actions}>
    <div className="si-workspace duty duty-details">
      {choice.page === "updates" && <ShiftUpdates team={team} open={open} value={query} setValue={setQuery} />}
      {choice.page === "attention" && <Attention team={team} open={open} />}
      {choice.page === "person" && person && <PersonDetails person={person} open={open} />}
      {shift && <ShiftDetails shift={shift} person={person || undefined} />}
      {job && <JobDetails team={team} job={job} open={open} />}
      {((choice.page === "job" && !job) || (choice.page === "person" && !person)) &&
        <p className="duty-note" role="status">This record changed since the last check. Return to the board for current work.</p>}
      {choice.page === "basis" && <>
        <p>Each open task, repair or drawer counts once. One person can have several jobs.</p>
        <p>Unassigned work includes records without an active owner. Completed work counts from midnight in Manila.</p>
        <p>{basis}</p>
      </>}
    </div>
  </Modal>;
}

/** Read-only supervision. The source queue owns assignment, reversal and financial actions. */
export default function StaffDutyPanel({ onOpenWork }: { onOpenWork: Navigate }) {
  const [revision, setRevision] = useState(0);
  const duty = useRecords<StaffDutySnapshot>("/api/manager/staff-duty", revision);
  const workforce = useRecords<WorkforceSnapshot>("/api/staff/workforce", revision);
  const [saved, setSaved] = useState<StaffDutySnapshot>();
  const [savedShifts, setSavedShifts] = useState<WorkforceSnapshot>();
  const [now, setNow] = useState(() => Date.now());
  const [coverage, setCoverage] = useState(false);
  const [department, setDepartment] = useState("");
  const [only, setOnly] = useState<"" | Kind>("");
  const [search, setSearch] = useState("");
  const [trail, setTrail] = useState<Choice[]>([]);
  const refresh = useCallback(() => { setNow(Date.now()); setRevision(r => r + 1); }, []);
  useVisibleRefresh(refresh, 60_000);

  // Work can remain visible after a failed check. Never reuse failed attendance as proof of availability.
  if (duty.data && duty.data !== saved) setSaved(duty.data);
  if (workforce.data && workforce.data !== savedShifts) setSavedShifts(workforce.data);
  if (workforce.failed && savedShifts) setSavedShifts(undefined);
  const data = duty.data ?? saved;
  const shifts = workforce.failed ? undefined : workforce.data ?? savedShifts;
  const time = Math.max(now, Date.parse(shifts?.generatedAt ?? "") || 0);
  const team = useMemo(() => data && teamSnapshot(data, shifts, time), [data, shifts, time]);
  const view = useMemo(() => team && filterTeam(team, department, search, only), [team, department, search, only]);
  // Expire a shift locally at its precise deadline even between minute refreshes.
  useEffect(() => {
    if (!shifts?.receiverConfigured) return;
    let next = Infinity;
    for (const row of shifts.staff) {
      for (const timestamp of [row.validUntil, row.shiftEndsAt]) {
        const ms = Date.parse(timestamp ?? "");
        if (ms > time && ms < next) next = ms;
      }
    }
    if (next - time > 60_000) return;
    const timer = window.setTimeout(() => setNow(Math.max(Date.now(), next)), next - time);
    return () => window.clearTimeout(timer);
  }, [shifts, time]);

  const title = <div><h1>Staff &amp; Duty</h1>
    {data && !duty.failed && <small>Checked {formatHotelDateTime(data.generatedAt)} · Manila</small>}</div>;
  if (!data || !team || !view) return <section className="si-workspace duty" aria-label="Staff & Duty">
    <header className="si-title">{title}</header>
    {duty.failed ? <div className="si-box si-empty" role="alert"><h3>Team work could not be checked</h3>
      <p>Work counts are unavailable.</p><button className="si-button primary" onClick={duty.retry}><RefreshCw size={16} aria-hidden />Try again</button></div>
      : <div role="status" aria-label="Loading team work"><HavenSkeletonCard hasHeader /></div>}
  </section>;

  function open(next: Choice) {
    setTrail(previous => {
      const index = previous.findIndex(item => item.page === next.page && (!("id" in item) || ("id" in next && item.id === next.id)));
      return index < 0 ? [...previous, next] : previous.slice(0, index + 1);
    });
  }
  const filtered = !!(department || only || search.trim());
  const clear = () => { setSearch(""); setDepartment(""); setOnly(""); };
  const refreshing = !duty.data && !duty.failed || !workforce.data && !workforce.failed;
  const status = duty.failed ? "Could not refresh. Showing work checked " + formatHotelDateTime(data.generatedAt) + "."
    : workforce.failed ? "Shift updates unavailable. Attendance is unverified." : undefined;
  return <section className="si-workspace duty" aria-label="Staff & Duty">
    <header className="si-title">
      {title}
      <div className="duty-toggle" role="group" aria-label="View">
        <button aria-pressed={!coverage} onClick={() => setCoverage(false)}><PanelsTopLeft size={16} aria-hidden />Team Board</button>
        <button aria-pressed={coverage} onClick={() => setCoverage(true)}><ChartNoAxesGantt size={16} aria-hidden />Coverage</button>
      </div>
      <div className="si-options">
        <HavenSearchInput value={search} onValueChange={setSearch} label="Find a name, room or task" placeholder="Name, room or task" debounceMs={140} />
        <button className="si-button" aria-label="Refresh" title="Refresh" onClick={refresh} disabled={refreshing}><RefreshCw size={17} aria-hidden /></button>
        <button className="si-button" onClick={() => open({ page: "updates" })}><CalendarClock size={17} aria-hidden />Shift updates</button>
        <button className="si-button primary" onClick={() => open({ page: "attention" })}><Flag size={16} aria-hidden />Needs attention</button>
      </div>
    </header>
    {status && <p role="status" className="duty-note">{status}</p>}
    {!coverage && <WorkCounts jobs={view.jobs} only={only} select={setOnly} done={department || search.trim() ? undefined : data.summary.completedToday} />}
    <div className="duty-toolbar">
      <div className="duty-toggle" role="group" aria-label="Department">{["", ...team.names].map(name =>
        <button key={name} aria-pressed={department === name} onClick={() => setDepartment(name)}>{name || "All teams"}</button>)}</div>
      {coverage && <HavenSelect ariaLabel="Work status" value={only} options={filters} onChange={v => setOnly(v as Kind | "")} />}
      {filtered && <button className="duty-link" onClick={clear}>Clear filters</button>}
      {!filtered && !coverage && <button className="duty-link" onClick={() => open({ page: "basis" })}><Info size={16} aria-hidden />How it’s counted</button>}
    </div>
    {!view.groups.length ? <div className="si-box si-empty"><h3>{filtered ? "Nothing matches" : "No active staff accounts"}</h3>
      <p>{filtered ? "Try another name, room or filter." : "An administrator adds staff in Users & Staff."}</p></div>
      : coverage ? <Coverage groups={view.groups} attention={view.attention} open={open} now={time} />
        : <TeamBoard groups={view.groups} open={open} />}
    {(coverage || filtered) && <button className="duty-link" onClick={() => open({ page: "basis" })}><Info size={16} aria-hidden />How it’s counted</button>}
    {!!trail.length && <DutyDialog trail={trail} team={team} open={open} back={() => setTrail(pages => pages.slice(0, -1))} close={() => setTrail([])}
      refresh={refresh} refreshing={refreshing} onOpenWork={onOpenWork} basis={data.basisNote} />}
  </section>;
}
