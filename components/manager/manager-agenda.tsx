import { useState, type ReactNode } from "react";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { CalendarDays } from "lucide-react";
import { deskTime, flagNames, tripNames } from "@/lib/haven-today";
import type { CommandCenterData } from "@/lib/command-center";
import type { FrontDeskToday } from "@/lib/front-desk-today";
import type { Navigate } from "./manager-command-center";

type Board = CommandCenterData["board"]["data"];
const tabs = ["Arrivals", "Departures", "Transfers", "Room readiness"] as const;

function Entry({ when, name, detail, status, risk, children, action, open }: {
  when: string; name: string; detail: string; status: string; risk?: boolean;
  children?: ReactNode; action: string; open: () => void;
}) {
  return <div className="hb-entry">
    <b>{when}</b><div className="hb-copy"><strong>{name}</strong><small>{detail}</small>{children}</div>
    <span className="hb-status" data-tone={risk ? "risk" : undefined}>{status}</span>
    <button type="button" className="si-button" aria-label={action + " · " + name} onClick={open}>{action}</button>
  </div>;
}

export function ManagerAgenda({ today, board, navigate }: {
  today: FrontDeskToday | null; board?: Board; navigate: Navigate;
}) {
  const [tab, setTab] = useState<typeof tabs[number]>("Arrivals");
  const [expanded, setExpanded] = useState(false);
  const departures = tab === "Departures";
  const queue = departures ? "departures" : "arrivals";
  const due = today?.departures.filter(d => !d.overdue).length;
  const overdue = today ? today.departures.length - (due ?? 0) : 0;
  const gaps = today?.roomTypes.reduce((sum, row) => sum + Math.max(0, row.arrivals - row.ready), 0);
  const remaining = departures ? board?.departureRemaining : board?.arrivalRemaining;
  const counts = [today?.arrivals.length ?? board?.arrivalRemaining, due ?? board?.departureRemaining, today?.transfers?.length];
  const limit = expanded ? Infinity : 5;
  const total = departures ? today?.departures.length : tab === "Arrivals" ? today?.arrivals.length : tab === "Transfers" ? today?.transfers?.length : today?.roomTypes.length;
  const fallback = board?.[queue] ?? [];
  const roomStatus = new Map(board?.arrivals.map(row => [row.id, row.readiness]));
  const target = tab === "Transfers" ? "transport" : tab === "Room readiness" ? "rooms" : queue;
  const label = tab === "Transfers" ? "Open dispatch" : tab === "Room readiness" ? "Open room rack" : "Open " + queue;
  const unavailable = tab === "Transfers" ? !today?.transfers : tab === "Room readiness" ? !today : !board && !today;
  return <section className="si-box hb-agenda" aria-label="Today’s operations">
    <div className="si-heading"><h2><CalendarDays size={18} />Today’s operations</h2>
      {today && <small>{new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(today.today))} · Updated {deskTime(today.now)}</small>}
    </div>
    <div className="hb-filter"><SlidingRail active={tab} scrollControls role="group" aria-label="Agenda view">
      {tabs.map((item, i) => <button key={item} type="button" aria-pressed={item === tab} onClick={() => { setTab(item); setExpanded(false); }}>
        {item} {item === "Room readiness" ? !!gaps && <b className="hb-risk"> · {gaps} short</b> : counts[i] ?? "—"}
        {item === "Departures" && !!overdue && <b className="hb-risk"> + {overdue} overdue</b>}
      </button>)}
    </SlidingRail></div>
    {unavailable ? <p className="hb-note">{tab} unavailable.</p> : tab === "Room readiness" ? <>
      {today?.roomTypes.slice(0, limit).map(row => {
        const gap = row.arrivals - row.ready;
        return <div className="hb-row" key={row.type}>
          <div className="hb-copy"><strong>{row.type}</strong><small>{row.arrivals} expected · {row.ready} ready · {row.preparing} preparing</small></div>
          <span className="hb-status" data-tone={gap > 0 ? "risk" : "good"}>{gap > 0 ? "Short by " + gap : "Covered"}</span>
        </div>;
      })}
      <p className="hb-note">{total ? "Ready includes clean rooms already assigned to arrivals." : "No more arrivals expected today."}</p>
    </> : tab === "Transfers" ? <>
      {today?.transfers?.slice(0, limit).map(trip =>
        <Entry key={trip.id} when={trip.time ? deskTime(trip.time) : "No time"} name={trip.guestName} detail={tripNames[trip.kind] + " · " + trip.from + " to " + trip.to}
          status={trip.driver || "No driver yet"} action="Review trip" open={() => navigate("transport", trip.id)}>
          <small>{trip.passengers} {trip.passengers === 1 ? "passenger" : "passengers"} · {trip.status.toLowerCase().replaceAll("_", " ")}</small>
        </Entry>)}
      {!total && <p className="hb-note">No transfers scheduled today.</p>}
    </> : <>
      {!today ? fallback.map(row =>
        <Entry key={row.id} when={!departures && row.time ? deskTime(row.time) : departures ? "Due today" : "No time"} name={row.reference}
          detail={row.room ? "Room " + row.room : "No room assigned"} status={row.readiness} action="Open booking" open={() => navigate(queue, row.id)} />)
        : departures ? today.departures.slice(0, limit).map(row =>
          <Entry key={row.id} when={row.roomNumber ? "Room " + row.roomNumber : "No room"} name={row.guestName} detail={row.reference}
            risk={row.overdue} status={row.overdue ? "Checkout overdue" : "Due today"} action="Open booking" open={() => navigate(queue, row.id)} />)
        : today.arrivals.slice(0, limit).map(row => {
          const notes = [...row.flags.map(flag => flag.instructions), row.notes, ...row.requests].filter(Boolean);
          const flags = row.flags.map(flag => flagNames[flag.type]);
          const status = !row.hasRoom ? "Unassigned" : row.roomReady ? "Ready" : row.roomBlocked ? "Replace room" : roomStatus.get(row.id) === "Blocked" ? "Blocked" : "Room not ready";
          return <Entry key={row.id} when={row.expectedArrival ? deskTime(row.expectedArrival) : "No time"} name={row.guestName}
            detail={[row.reference, row.roomNumber && "Room " + row.roomNumber, row.roomType].filter(Boolean).join(" · ")}
            status={status} risk={status !== "Ready"} action="Open booking" open={() => navigate(queue, row.id)}>
            {!!row.minutesLate && <small className="hb-risk">{row.minutesLate} min late</small>}
            {row.pending && <small>Pending confirmation</small>}
            {!!flags.length && <strong className={row.flags.some(f => f.type === "do_not_rent" || f.type === "security_alert") ? "hb-risk" : ""}>{flags.join(" · ")}</strong>}
            {!!notes.length && <details><summary>Guest notes ({notes.length})</summary>{notes.map((note, i) => <p key={i}>{note}</p>)}</details>}
          </Entry>;
        })}
      {(total ?? remaining) === 0 && <p className="hb-note">{departures ? board?.departureTotal ? "All scheduled departures checked out." : "No departures scheduled today."
        : board?.arrivalTotal ? "All scheduled arrivals checked in." : "No arrivals scheduled today."}</p>}
    </>}
    <footer className="hb-foot">
      {!today && !!fallback.length && target === queue && <small>Showing {fallback.length} of {remaining} remaining</small>}
      {total != null && total > 5 && <button type="button" className="si-button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? "Show fewer" : "Show all (" + total + ")"}</button>}
      <button type="button" className="si-button" onClick={() => navigate(target)}>{label}</button>
    </footer>
  </section>;
}
