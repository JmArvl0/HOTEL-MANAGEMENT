import { useState, type CSSProperties } from "react";
import { Activity, AlarmClock, BriefcaseBusiness, Brush, CalendarClock, Check, ChevronRight, CircleCheck,
  CircleDashed, ClipboardList, Clock3, Coffee, ConciergeBell, Flag, Info, UserRoundX, Users, Wrench, type LucideIcon } from "lucide-react";
import { ProfilePhoto } from "@/components/ui/profile-photo";
import { HavenSearchInput } from "@/components/ui/haven-data-controls";
import { formatHotelDateTime } from "@/lib/format";
import { clock, helpersFor, hours, shiftWindow, type Group, type Job, type Kind, type Person, type Shift, type Team } from "./staff-duty-model";

export type Choice = { page: "job" | "person" | "evidence"; id: string } | { page: "attention" | "updates" | "basis" };
type Open = (choice: Choice) => void;
type PeopleView = { groups: Group[]; open: Open };
type Details = { team: Team; open: Open };

const departments: Record<string, LucideIcon> = {
  Housekeeping: Brush, Maintenance: Wrench, "Front Desk": ConciergeBell, Operations: BriefcaseBusiness,
};
export const kinds = { open: "Unassigned", wait: "Waiting", now: "In progress" };
const icons = { open: UserRoundX, wait: Clock3, now: Activity };
const states: (Kind | "")[] = ["", "open", "wait", "now"];

export function WorkCounts({ jobs, only, select, done }: {
  jobs: Job[]; only: Kind | ""; select: (value: Kind | "") => void; done?: number;
}) {
  return <div className="duty-counts" role="group" aria-label="Work status">{states.map(key => {
    const Icon = key ? icons[key] : ClipboardList;
    const visible = key ? jobs.filter(j => j.kind === key) : jobs;
    const urgent = visible.filter(j => j.urgent).length;
    const hint = key === "now" ? new Set(visible.map(j => j.member?.id)).size + " staff"
      : !key && done !== undefined ? done + " done today" : urgent ? urgent + " urgent" : "";
    return <button key={key} data-kind={key} aria-pressed={only === key} onClick={() => select(only === key ? "" : key)}>
      <span>{key ? kinds[key] : "All open work"}<Icon size={18} aria-hidden /></span>
      <strong>{visible.length}</strong>{hint && <small>{hint}</small>}
    </button>;
  })}</div>;
}

function ShiftState({ shift }: { shift: Shift }) {
  const known = shift.status === "on_duty";
  const Icon = known ? CircleCheck : shift.status === "on_break" ? Coffee : shift.status === "stale" ? AlarmClock : CircleDashed;
  return <span className="duty-shift" data-status={shift.status}><Icon size={14} aria-hidden />{shift.label}</span>;
}

function PersonLine({ person, open, count = false }: { person: Person; open: Open; count?: boolean }) {
  const { member, shift, jobs } = person;
  return <button className="duty-line" onClick={() => open({ page: "person", id: member.id })}>
    <ProfilePhoto userId={member.id} size={40} />
    <span className="duty-name"><strong>{member.name}</strong><ShiftState shift={shift} /></span>
    <small>{count ? jobs.length + " open" : hours(shift)}</small><ChevronRight size={16} aria-hidden />
  </button>;
}

function Urgent() {
  return <span className="duty-urgent"><Flag size={12} fill="currentColor" aria-hidden />Urgent</span>;
}
function WorkState({ job }: { job: Job }) {
  const Icon = icons[job.kind];
  return <span className="duty-status" data-kind={job.kind}><Icon size={14} aria-hidden />{kinds[job.kind]}</span>;
}
function Work({ job, open, loose = false, showOwner = true }: { job: Job; open: Open; loose?: boolean; showOwner?: boolean }) {
  return <button className={loose ? "duty-line duty-free" : "duty-line"} data-job={job.kind} onClick={() => open({ page: "job", id: job.key })}>
    {loose && <UserRoundX size={18} aria-hidden />}
    <span className="duty-name"><strong>{job.place}{job.urgent && <Urgent />}</strong>
      <small>{job.title}{loose ? " · Unassigned" : showOwner && job.member && " · " + job.member.name}</small></span>
    {!loose && <WorkState job={job} />}<ChevronRight size={16} aria-hidden />
  </button>;
}
function Tile({ job, open }: { job: Job; open: Open }) {
  const Icon = icons[job.kind];
  const label = [job.place, job.title, kinds[job.kind], job.urgent && "Urgent"].filter(Boolean).join(", ");
  return <button className="duty-tile" data-kind={job.kind} data-job={job.kind} aria-label={label} title={label} onClick={() => open({ page: "job", id: job.key })}>
    <Icon size={14} aria-hidden />{job.place.replace(/^Room /, "")}{job.urgent && <Flag size={13} fill="currentColor" className="duty-urgent" aria-hidden />}
  </button>;
}

function Department({ group, open }: { group: Group; open: Open }) {
  const Icon = departments[group.name] ?? Users;
  const idle = group.people.filter(p => !p.jobs.length);
  return <section className="duty-card duty-dept" data-dept={group.name} aria-label={group.name}>
    <header><span><Icon size={18} aria-hidden /></span><h2>{group.name}</h2>{group.total > 0 && <small>{group.total} open</small>}</header>
    {group.free.map(job => <Work key={job.key} job={job} open={open} loose />)}
    {group.people.filter(p => p.jobs.length).map(p => <div className="duty-lane" key={p.member.id}>
      <PersonLine person={p} open={open} />
      <div className="duty-tiles">{p.jobs.map(job => <Tile key={job.key} job={job} open={open} />)}</div>
    </div>)}
    {idle.length > 0 && <div className="duty-lane">
      <small>{group.name === "Operations" ? "Rounds and approvals are tracked separately" : group.name === "Front Desk" ? "No open drawer" : "No recorded work"}</small>
      <div className="duty-idle">{idle.map(({ member }) => <button key={member.id} onClick={() => open({ page: "person", id: member.id })}>
        <ProfilePhoto userId={member.id} size={28} />{member.name}<ChevronRight size={14} aria-hidden />
      </button>)}</div>
    </div>}
  </section>;
}

export function TeamBoard({ groups, open }: PeopleView) {
  return <section className="duty-board" aria-label="Team Board" data-count={groups.length}>
    {groups.slice(0, 2).map(group => <Department key={group.name} group={group} open={open} />)}
    {groups.length > 2 && <div className="duty-stack">{groups.slice(2).map(group => <Department key={group.name} group={group} open={open} />)}</div>}
  </section>;
}

function CoverageCount({ group, open }: { group: Group; open: Open }) {
  const staff = group.people;
  const onDuty = staff.filter(p => p.shift.status === "on_duty").length;
  const confirmed = staff.some(p => p.shift.status && ["on_duty", "on_break", "off_duty", "outside_shift", "on_leave"].includes(p.shift.status));
  return <div className="duty-metric">
    <strong>{group.name}</strong>
    <div>{staff.map(({ member, shift }) => {
      const Icon = shift.status === "on_duty" ? Check : shift.status === "on_break" ? Coffee : CircleDashed;
      const label = member.name + " · " + shift.label;
      return <button key={member.id} title={label} aria-label={label} data-status={shift.status} onClick={() => open({ page: "person", id: member.id })}>
        <Icon size={14} aria-hidden /></button>;
    })}</div>
    <small>{confirmed ? onDuty + " on duty" : "Unverified"}</small>
  </div>;
}

export function Coverage({ groups, attention, open, now }: PeopleView & { attention: Job[]; now: number }) {
  const [ending, setEnding] = useState(false);
  const chart = shiftWindow(now);
  const rows = groups.map(group => ({ ...group, people: group.people.filter(p => !ending || p.shift.ending) })).filter(g => g.people.length);
  const soon = groups.flatMap(group => group.people.filter(p => p.jobs.length && p.shift.ending));
  return <section className="duty-split" aria-label="Coverage">
    <section className="duty-card duty-schedule">
      <div className="si-heading"><h2>Shift windows</h2><button className="si-button" aria-pressed={ending} onClick={() => setEnding(!ending)}>
        <Clock3 size={16} aria-hidden />Ending within 1 hr</button></div>
      {rows.length > 0 ? <div className="duty-chart" style={{ "--marker": chart.marker / 100 } as CSSProperties}>
        <div className="duty-axis"><small>Manila time</small><div>{chart.ticks.map((tick, i) =>
          i === 2 ? <strong key={tick}>{clock(now)}</strong> : <span key={tick} style={{ left: i * 25 + "%" }}>{tick}</span>)}</div></div>
        {rows.map(group => <section key={group.name} data-dept={group.name}><h3>{group.name}</h3>
          {group.people.map(({ member, shift }) => {
            const bar = chart.bar(shift);
            const label = [member.name, hours(shift), shift.label].filter(Boolean).join(" · ");
            return <button key={member.id} className="duty-bar" aria-label={label} title={label} onClick={() => open({ page: "evidence", id: member.id })}>
              <span><ProfilePhoto userId={member.id} size={28} /><strong>{member.name}</strong></span>
              <span className="duty-track" data-active={shift.status === "on_duty"}>
                {[0, 25, 50, 75, 100].map(left => <i key={left} style={{ left: left + "%" }} />)}
                {bar && <span style={bar} />}
                <b style={bar ? { "--offset": (parseFloat(bar.left) + parseFloat(bar.width) / 2) / 100 - .5 } as CSSProperties : undefined}>{bar && shift.status === "on_duty" ? hours(shift) : shift.label}</b>
              </span>
            </button>;
          })}
        </section>)}
      </div> : <p className="duty-note">{ending ? "No verified shifts ending in the next hour." : "No staff match these filters."}</p>}
      <button className="duty-link" onClick={() => open({ page: "updates" })}><CalendarClock size={16} aria-hidden />View shift evidence</button>
    </section>
    <div className="duty-stack">
      <section className="duty-card duty-summary"><h2>Coverage now</h2>
        {groups.some(g => g.people.length) ? groups.filter(g => g.people.length).map(group => <CoverageCount key={group.name} group={group} open={open} />)
          : <small>No matching staff</small>}
      </section>
      <section className="duty-card duty-summary"><h2>Needs attention</h2>
        {attention.map(job => <Work key={job.key} job={job} open={open} />)}
        {!attention.length && <small>No urgent or unassigned work in this view.</small>}
        {soon.length > 0 && <><h3>Work near shift end</h3>{soon.map(p => <PersonLine key={p.member.id} person={p} open={open} count />)}</>}
      </section>
    </div>
  </section>;
}

export function Attention({ team, open }: Details) {
  return <>
    {team.attention.map(job => <Work job={job} key={job.key} open={open} />)}
    {team.uneven.map(({ high, low, name }) => <section key={name}><h3>Uneven workload · {name}</h3>
      <PersonLine person={high} open={open} count /><PersonLine person={low} open={open} count /></section>)}
    {!team.attention.length && !team.uneven.length && <p className="duty-note">No unassigned work, urgent delays or uneven workloads.</p>}
  </>;
}

export function JobDetails({ job, team, open }: Details & { job: Job }) {
  const assigned = job.member && team.byId.get(job.member.id);
  const suggest = job.source !== "cash" && (job.kind === "open" || (job.kind === "wait" && job.urgent));
  const helpers = suggest ? helpersFor(job, team.people) : [];
  return <>
    <div className="si-heading"><span className="duty-name"><strong>{job.title}{job.urgent && <Urgent />}</strong><small>{job.department}</small></span><WorkState job={job} /></div>
    {assigned ? <PersonLine person={assigned} open={open} count />
      : <p className="duty-note">No active staff member owns this job.{job.heldBy && " Still assigned to " + job.heldBy + "."}</p>}
    {job.status === "waiting_parts" && <p className="duty-note">Waiting for parts.</p>}
    {job.status === "deferred" && <p className="duty-note">Work was deferred.</p>}
    {suggest && <section><h3>Least open work</h3>
      {!helpers.length ? <p className="duty-note">No available teammates in {job.department}.</p>
        : <>{helpers.some(p => p.shift.status !== "on_duty") && <p className="duty-note">Confirm unverified shifts before assigning.</p>}
          {helpers.map(p => <PersonLine key={p.member.id} person={p} open={open} count />)}</>}
    </section>}
  </>;
}

export function PersonDetails({ person: { member, jobs, shift }, open }: { person: Person; open: Open }) {
  const active = jobs.filter(job => job.kind === "now").length;
  return <>
    <div className="duty-identity"><ProfilePhoto userId={member.id} size={62} />
      <span className="duty-name"><strong>{member.name}</strong><small>{member.department}</small></span>
      <span><ShiftState shift={shift} /><small>{hours(shift)}</small></span>
    </div>
    <dl className="duty-stats">{[[active, "In progress"], [jobs.length - active, "Waiting"], [member.workload.completedToday, "Done today"]].map(([n, label]) =>
      <div key={label}><dt>{label}</dt><dd>{n}</dd></div>)}</dl>
    {jobs.length ? <div>{jobs.map(job => <Work key={job.key} job={job} open={open} showOwner={false} />)}</div>
      : <p className="duty-note">No active work recorded. Check shift details for attendance.</p>}
    <button className="duty-link" onClick={() => open({ page: "evidence", id: member.id })}>Shift details<ChevronRight size={16} aria-hidden /></button>
  </>;
}

export function ShiftDetails({ shift, person }: { shift: Shift; person?: Person }) {
  const { row } = shift;
  const name = person?.member.name || row?.name;
  const userId = person?.member.id || row?.userId;
  return <>
    <div className="duty-identity">{userId && <ProfilePhoto userId={userId} size={46} />}
      <span className="duty-name"><strong>{name}</strong><ShiftState shift={shift} /></span>
    </div>
    {row ? <dl className="duty-facts">
      <div><dt>Department</dt><dd>{person?.member.department ?? row.role.replaceAll("_", " ")}</dd></div>
      <div><dt>Employee</dt><dd>{row.employeeId || "Not linked"}</dd></div>
      <div><dt>Shift · Manila</dt><dd>{row.shiftStartsAt && row.shiftEndsAt ? formatHotelDateTime(row.shiftStartsAt) + " – " + formatHotelDateTime(row.shiftEndsAt) : "No shift received"}</dd></div>
      {row.observedAt && <div><dt>Last update</dt><dd>{formatHotelDateTime(row.observedAt)}</dd></div>}
      {row.validUntil && <div><dt>Valid until</dt><dd>{formatHotelDateTime(row.validUntil)}</dd></div>}
      {row.receivedAt && row.receivedAt !== row.observedAt && <div><dt>Received</dt><dd>{formatHotelDateTime(row.receivedAt)}</dd></div>}
      {row.role === "housekeeping" && <div><dt>Open cleaning tasks</dt><dd>{row.openTasks}</dd></div>}
    </dl> : <p className="duty-note">No Workforce update available.</p>}
    {shift.status === "stale" && <p className="duty-note">Confirm attendance with the department. Workforce updates expire after 15 minutes.</p>}
  </>;
}

export function ShiftUpdates({ team, open, value, setValue }: Details & { value: string; setValue: (v: string) => void }) {
  const { workforce } = team;
  if (!workforce) return <p className="duty-note">Shift updates unavailable. Check again or confirm with the department.</p>;
  const { settings, unassignedCheckoutTasks: tasks } = workforce;
  const rows = workforce.staff.filter(row => [row.name, row.employeeId, row.role.replaceAll("_", " "), team.shift(row.userId).label]
    .join(" ").toLowerCase().includes(value.trim().toLowerCase()));
  const verified = workforce.staff.filter(row => row.role === "housekeeping" && team.shift(row.userId).status === "on_duty").length;
  return <>
    <div className="si-heading"><strong>{workforce.receiverConfigured ? "Workforce connected" : "Workforce not connected"}</strong>
      {settings && <small>Auto-assignment {settings.autoAssignCheckout ? "on" : "off"}</small>}</div>
    <p className="duty-note"><Info size={16} aria-hidden />{workforce.receiverConfigured ? verified + " Housekeeping staff verified on duty" : "Attendance cannot be verified"}
      {!!tasks && " · " + tasks + " checkout cleaning " + (tasks === 1 ? "task" : "tasks") + " awaiting assignment"}</p>
    <HavenSearchInput value={value} onValueChange={setValue} label="Search shift updates" placeholder="Name, employee ID or status" debounceMs={120} />
    <div>{rows.map(row => {
      const shift = team.shift(row.userId);
      return <button className="duty-line" key={row.userId} onClick={() => open({ page: "evidence", id: row.userId })}>
        <ProfilePhoto userId={row.userId} size={36} />
        <span className="duty-name"><strong>{row.name}</strong><small>{team.byId.get(row.userId)?.member.department || row.role.replaceAll("_", " ")}</small></span>
        <ShiftState shift={shift} /><ChevronRight size={16} aria-hidden />
      </button>;
    })}
      {!rows.length && <p className="duty-note">{value.trim() ? "No matching updates." : "No updates received."}</p>}
    </div>
    <small>Automatic assignment uses verified Housekeeping staff with the fewest open cleaning tasks. Ties are randomized. Updates expire after 15 minutes.</small>
  </>;
}
