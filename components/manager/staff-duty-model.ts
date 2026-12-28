import type { StaffDutyMember, StaffDutySnapshot, StaffDutyWorkItem } from "@/lib/staff-duty";
import { HOTEL_TIME_ZONE } from "@/lib/format";
import { WORKFORCE_STATUS_LABELS, type WorkforceMember, type WorkforceSnapshot, type WorkforceStatus } from "@/lib/workforce";

export type Kind = "now" | "wait" | "open";
export type Job = StaffDutyWorkItem & {
  key: string; kind: Kind; urgent: boolean; department: string;
  member?: StaffDutyMember; heldBy?: string | null;
};
export type Shift = {
  row?: WorkforceMember;
  status?: WorkforceStatus;
  label: string;
  start?: number;
  end?: number;
  ending: boolean;
};
export type Person = { member: StaffDutyMember; jobs: Job[]; shift: Shift };
export type Group = { name: string; people: Person[]; free: Job[]; total: number };

const hour = 3_600_000;
const time = new Intl.DateTimeFormat("en-US", { timeZone: HOTEL_TIME_ZONE, hour: "numeric", minute: "2-digit" });
export const clock = (timestamp: number) => time.format(timestamp).replace(":00 ", " ");
export const hours = ({ start, end }: Shift) =>
  start !== undefined && end !== undefined ? clock(start) + " – " + clock(end) : "";

function shiftOf(row: WorkforceMember | undefined, connected: boolean, now: number): Shift {
  if (!row || !connected) return { row, ending: false, label: connected ? "No shift received" : "Shift unverified" };
  const start = Date.parse(row.shiftStartsAt ?? ""), end = Date.parse(row.shiftEndsAt ?? "");
  const window = Number.isFinite(start) && end > start && Number.isFinite(end) ? { start, end } : {};
  let status = row.status;
  // A linked account or a shift window alone cannot verify physical presence.
  if (row.validUntil && !(Date.parse(row.validUntil) > now)) status = "stale";
  if (status === "on_duty") {
    if (!row.validUntil) status = "stale";
    else if (!(start <= now && now < end)) status = "outside_shift";
  }
  return { row, ...window, status, label: WORKFORCE_STATUS_LABELS[status],
    ending: status === "on_duty" && end > now && end <= now + hour };
}

export function shiftWindow(now: number) {
  const start = Math.floor(now / hour) * hour - 8 * hour;
  const percent = (value: number) => Math.max(0, Math.min(100, (value - start) / (16 * hour) * 100));
  return {
    ticks: [0, 4, 8, 12, 16].map(offset => clock(start + offset * hour)),
    marker: percent(now),
    bar(shift: Shift) {
      if (shift.start === undefined || shift.end === undefined) return;
      const left = percent(shift.start), right = percent(shift.end);
      return right > left ? { left: left + "%", width: (right - left) + "%" } : undefined;
    },
  };
}

function makeJob(item: StaffDutyWorkItem, department: string, member?: StaffDutyMember, heldBy?: string | null): Job {
  return { ...item, department, member, heldBy, key: item.source + ":" + item.id,
    urgent: item.priority === "urgent" || item.priority === "critical",
    kind: !member ? "open" : item.status === "in_progress" || item.source === "cash" ? "now" : "wait" };
}
const urgentFirst = (a: Job, b: Job) => Number(b.urgent) - Number(a.urgent);
const workload = (a: Person, b: Person) => b.jobs.length - a.jobs.length || a.member.name.localeCompare(b.member.name);
const order = ["Housekeeping", "Maintenance", "Front Desk", "Operations"];
const away: WorkforceStatus[] = ["off_duty", "on_leave", "outside_shift", "inactive", "on_break", "department_mismatch"];
export function helpersFor(job: Job, people: Person[]) {
  return people.filter(({ member, shift }) => member.department === job.department && member.id !== job.member?.id &&
    (!shift.status || !away.includes(shift.status)))
    .sort((a, b) => Number(b.shift.status === "on_duty") - Number(a.shift.status === "on_duty")
      || a.jobs.length - b.jobs.length || a.member.name.localeCompare(b.member.name)).slice(0, 3);
}

export function teamSnapshot(data: StaffDutySnapshot, workforce: WorkforceSnapshot | undefined, now: number) {
  const updates = new Map(workforce?.staff.map(row => [row.userId, row]));
  const connected = !!workforce?.receiverConfigured;
  const shift = (userId: string) => shiftOf(updates.get(userId), connected, now);
  const people = data.staff.map(member => ({
    member, shift: shift(member.id),
    jobs: member.activeWork.map(item => makeJob(item, member.department, member))
      .sort((a, b) => Number(b.kind === "now") - Number(a.kind === "now") || urgentFirst(a, b)),
  })).sort(workload);
  const byId = new Map(people.map(person => [person.member.id, person]));
  const free = data.unassigned.map(item => makeJob(item, item.department, undefined, item.heldBy)).sort(urgentFirst);
  const jobs = [...free, ...people.flatMap(person => person.jobs)];
  // Preserve a department's unassigned work even without an active member.
  const names = [...new Set([...data.departments.map(d => d.name), ...free.map(job => job.department)])]
    .sort((a, b) => (order.indexOf(a) < 0 ? order.length : order.indexOf(a)) - (order.indexOf(b) < 0 ? order.length : order.indexOf(b)));
  const uneven = names.filter(name => name === "Housekeeping" || name === "Maintenance").flatMap(name => {
    const team = people.filter(p => p.member.department === name);
    const high = team[0], low = team.at(-1);
    return low && high.jobs.length - low.jobs.length >= 3 ? [{ name, high, low }] : [];
  }).sort((a, b) => (b.high.jobs.length - b.low.jobs.length) - (a.high.jobs.length - a.low.jobs.length));
  const attention = jobs.filter(job => job.kind === "open" || (job.urgent && job.kind === "wait"));
  return { people, byId, jobs, names, attention, uneven, workforce, shift, now };
}
export type Team = ReturnType<typeof teamSnapshot>;

export function filterTeam(team: Team, department: string, search: string, kind: "" | Kind) {
  const text = search.trim().toLowerCase();
  const matches = (...terms: (string | undefined)[]) => terms.join(" ").toLowerCase().includes(text);
  const jobs = team.jobs.filter(j => (!department || department === j.department) &&
    matches(j.place, j.title, j.department, j.member?.name, j.urgent ? "urgent" : "", j.status.replaceAll("_", " ")));
  const visible = new Set(jobs.filter(job => !kind || kind === job.kind));
  const groups: Group[] = team.names.filter(name => !department || name === department).map(name => {
    const people = team.people.filter(p => p.member.department === name).map(person => ({
      ...person, jobs: person.jobs.filter(job => visible.has(job)),
    })).filter(p => p.jobs.length || (!kind && matches(p.member.name, p.member.department)));
    const free = [...visible].filter(j => j.department === name && j.kind === "open");
    return { name, free, people, total: people.reduce((n, p) => n + p.jobs.length, free.length) };
  }).filter(g => g.total || g.people.length);
  return { groups, jobs, attention: team.attention.filter(job => visible.has(job)) };
}
