import { Car, LogIn, LogOut } from "lucide-react";
import { deskTime, flagNames, tripNames } from "@/lib/haven-today";
import type { FrontDeskToday } from "@/lib/front-desk-today";
import type { CommandCenterData } from "@/lib/command-center";
import type { DashboardEvent } from "@/components/shared/dashboard-views";
import type { Navigate } from "./manager-command-center";

// The Owner receives only the room board projection. Keep desk notes, names and payment data out of this path.
export function boardEvents(board: CommandCenterData["board"]["data"], navigate: Navigate): DashboardEvent[] {
  if (!board) return [];
  const events: DashboardEvent[] = [];
  for (const kind of ["arrivals", "departures"] as const) {
    const arrival = kind === "arrivals";
    for (const row of board[kind]) {
      events.push({
        id: kind + row.id, title: row.reference, time: arrival && row.time ? deskTime(row.time) : undefined,
        detail: [row.room ? "Room " + row.room : "No assigned room", row.readiness].filter(Boolean).join(" · "),
        icon: arrival ? LogIn : LogOut, status: arrival ? "Arrival" : "Departure",
        tone: row.readiness === "Blocked" ? "bad" : "info",
        action: arrival ? "View arrivals" : "View departures", onOpen: () => navigate(kind),
      });
    }
  }
  return events;
}

export function managerEvents(today: FrontDeskToday, navigate: Navigate): DashboardEvent[] {
  const timed: (DashboardEvent & { at?: string | null })[] = [];
  for (const stay of today.arrivals) {
    const restriction = stay.flags.find(flag => flag.type === "do_not_rent" || flag.type === "security_alert");
    const readiness = stay.roomBlocked ? "Replace room" : !stay.hasRoom ? "Unassigned" : stay.roomReady ? "Ready" : "Room not ready";
    const status = restriction ? flagNames[restriction.type] : readiness;
    timed.push({ id: "a" + stay.id, title: stay.guestName, at: stay.expectedArrival, status, icon: LogIn,
      detail: ["Arrival", stay.reference, stay.roomNumber && "Room " + stay.roomNumber, stay.roomType,
        restriction && readiness, stay.minutesLate && stay.minutesLate + " min late", stay.pending && "Pending confirmation",
        ...stay.flags.filter(flag => flag !== restriction).map(flag => flagNames[flag.type])].filter(Boolean).join(" · "),
      tone: restriction || stay.roomBlocked ? "bad" : status === "Ready" ? "good" : "warn",
      action: "Review arrival", onOpen: () => navigate("arrivals", stay.id) });
  }
  for (const trip of today.transfers ?? []) timed.push({
    id: "t" + trip.id, title: trip.guestName, at: trip.time, icon: Car, status: tripNames[trip.kind],
    detail: [trip.from + " → " + trip.to, trip.driver || "No driver yet", trip.status.replaceAll("_", " ")].join(" · "),
    tone: trip.driver ? "info" : "warn", action: "Review trip", onOpen: () => navigate("transport", trip.id),
  });
  for (const stay of today.departures) timed.push({ id: "d" + stay.id, title: stay.guestName, icon: LogOut,
    detail: [stay.reference, stay.roomNumber && "Room " + stay.roomNumber].filter(Boolean).join(" · "),
    status: stay.overdue ? "Overdue checkout" : "Departure", tone: stay.overdue ? "bad" : "neutral",
    action: "Review departure", onOpen: () => navigate("departures", stay.id) });
  return timed.sort((a,b) => (a.at || "99").localeCompare(b.at || "99"))
    .map(({ at, ...event }) => ({ ...event, time: at ? deskTime(at) : undefined }));
}
