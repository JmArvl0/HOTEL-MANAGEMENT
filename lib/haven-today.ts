import type { FrontDeskToday, TodayArrival, TodayDeparture, TodayTransfer } from "./front-desk-today";

import { cashMoney } from "./cash-shift-display";
export const tripNames = { pickup: "Pickup", dropoff: "Drop-off", return: "Return" };
export const flagNames = {
  do_not_rent: "Do not rent · Manager decision needed", security_alert: "Security alert",
  special_handling: "Special handling", vip: "VIP", accessibility: "Accessibility",
};
const minute = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
export function deskTime(value: string) {
  const h = Number(value.slice(0, 2));
  return `${h % 12 || 12}:${value.slice(3, 5)} ${h >= 12 ? "PM" : "AM"}`;
}

export type DeskAction = "Review booking" | "Review arrival" | "Assign room" | "Check in" | "Take payment" | "Check out" | "View approvals" | "View transport";
export type DeskTask = {
  id: string; name: string; stay?: TodayArrival | TodayDeparture; trips: TodayTransfer[];
  group: "Arrival" | "Departure" | "Transport";
  action: DeskAction; reasons: string[]; details: string[]; rank: number; time: number;
};

function stayTask(stay: TodayArrival | TodayDeparture, data: FrontDeskToday): DeskTask {
  const arrival = "hasRoom" in stay;
  const task: DeskTask = {
    id: stay.id, name: stay.guestName, stay, trips: [], group: arrival ? "Arrival" : "Departure",
    action: "Review booking", reasons: [], details: [], rank: 5,
    time: arrival && stay.expectedArrival ? minute(stay.expectedArrival) : Infinity,
  };
  const unknown = !data.money || stay.balance == null;
  const due = !unknown && Number(stay.balance) > 0;
  const balance = unknown ? "Balance unavailable" : due ? cashMoney(stay.balance) + " due" : "";
  if (!arrival) {
    if (stay.overdue) task.reasons.push("Checkout overdue");
    task.reasons.push(balance || "Balance settled");
    task.rank = stay.overdue ? 1 : balance ? 3 : 5;
    task.action = unknown ? "Review booking" : due ? "Take payment" : "Check out";
    return task;
  }
  const restricted = stay.flags.some(flag => flag.type === "do_not_rent" || flag.type === "security_alert");
  const roomIssue = !stay.hasRoom || !stay.roomReady;
  for (const flag of stay.flags) {
    task.reasons.push(flagNames[flag.type]);
    if (flag.instructions) task.details.push(flag.instructions);
  }
  if (stay.minutesLate) task.reasons.push(`${stay.minutesLate} min late`);
  if (stay.pending) task.reasons.push("Pending confirmation");
  if (roomIssue) task.reasons.push(!stay.hasRoom ? "No room assigned" : stay.roomBlocked ? "Room blocked by Maintenance. Choose another room" : "Room not ready");
  if (data.money && stay.depositDue) task.reasons.push("Deposit pending");
  if (balance) task.reasons.push(balance);
  if (stay.notes) task.details.push(stay.notes);
  task.details.push(...stay.requests);
  if (!task.reasons.length) task.reasons.push("Ready for arrival review");

  // Only launch existing workflows. The server still checks all eligibility and charges.
  const blocked = roomIssue || unknown || due || stay.depositDue || stay.pending;
  const soon = task.time <= minute(data.now) + 60;
  task.rank = restricted ? 0 : stay.minutesLate || (soon && blocked) ? 2 : soon ? 3
    : blocked || task.details.length || stay.flags.length ? 4 : 6;
  if (!restricted && !stay.pending) {
    task.action = unknown ? "Review booking" : stay.depositDue || (roomIssue && due) ? "Review arrival"
      : roomIssue ? stay.hasRoom ? "Review arrival" : "Assign room" : due ? "Take payment" : "Check in";
  }
  return task;
}

export type ScheduleEntry = { id: string; name: string; time: string | null; arrival?: TodayArrival; trip?: TodayTransfer };

export function deskPlan(data: FrontDeskToday) {
  const tasks = new Map<string, DeskTask>();
  const schedule: ScheduleEntry[] = [];
  for (const row of [...data.arrivals, ...data.departures]) {
    tasks.set(row.id, stayTask(row, data));
    if ("expectedArrival" in row) schedule.push({ id: row.id, name: row.guestName, time: row.expectedArrival, arrival: row });
  }
  for (const trip of data.transfers ?? []) {
    const task: DeskTask = tasks.get(trip.reservationId) ?? {
      id: trip.reservationId, name: trip.guestName, group: "Transport", action: "View transport",
      reasons: [], details: [], trips: [], rank: 6, time: Infinity,
    };
    const time = minute(trip.time);
    const label = tripNames[trip.kind] + " " + deskTime(trip.time);
    task.time = Math.min(task.time, time);
    task.rank = Math.min(task.rank, time <= minute(data.now) + 60 ? 2 : 5);
    task.trips.push(trip);
    task.reasons.push(label);
    task.details.push(`${label} · ${trip.from} to ${trip.to} · ${trip.passengers} pax · ${trip.status.replaceAll("_", " ").toLowerCase()} · ${trip.driver || "No driver listed"}`);
    tasks.set(task.id, task);
    schedule.push({ id: trip.id, name: trip.guestName, time: trip.time, trip });
  }
  for (const approval of data.followUp?.approvals ?? []) {
    const task = approval.reservationId && tasks.get(approval.reservationId);
    if (!task) continue;
    task.reasons.push(approval.step);
    if (task.rank !== 0 && approval.actionable) task.action = "View approvals";
    else if (task.action !== "View approvals" && task.stay) task.action = "Review booking";
    task.rank = Math.min(task.rank, approval.actionable ? 2 : 4);
  }
  const ordered = [...tasks.values()].sort((a, b) => a.rank - b.rank || a.time - b.time || a.id.localeCompare(b.id));
  const earlier: ScheduleEntry[] = [], next: ScheduleEntry[] = [], later: ScheduleEntry[] = [], untimed: ScheduleEntry[] = [];
  for (const row of schedule.sort((a, b) => (a.time ?? "99").localeCompare(b.time ?? "99"))) {
    if (!row.time) untimed.push(row);
    else {
      const delta = minute(row.time) - minute(data.now);
      (delta < 0 ? earlier : delta <= 60 ? next : later).push(row);
    }
  }
  return { ordered, earlier, next, later, untimed, urgent: ordered.filter(row => row.rank <= 2).length };
}
