"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, BedDouble, Car, CheckCircle2, Clock, LogOut, Star, Wallet } from "lucide-react";
import type { FrontDeskToday, TodayArrival, TodayDeparture, TodayFlag } from "@/lib/front-desk-today";
import { useVisibleRefresh } from "@/hooks/use-visible-refresh";
import styles from "./front-desk-today-panel.module.css";

type Item = { id: string; guest_name: string; confirmation_number: string; balance?: number | null };
export type FrontDeskTodayActions = {
  onCheckIn?: (item: Item) => void;
  onPayment?: (item: Item) => void;
  onCheckOut?: (item: Item) => void;
  onOpenReservation: (id: string) => void;
  onAssignRoom: () => void;
  onOpenTransportation?: (legId: string) => void;
};

const peso = (value: number) => new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(value);
const late = (minutes: number) => minutes >= 60 ? `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ""} late` : `${minutes} min late`;
const flagText: Record<TodayFlag["type"], { label: string; tone: "danger" | "warning" | "info" }> = {
  do_not_rent: { label: "Do Not Rent: Manager decision needed", tone: "danger" },
  security_alert: { label: "Security alert", tone: "danger" },
  vip: { label: "VIP", tone: "warning" },
  accessibility: { label: "Accessibility", tone: "info" },
  special_handling: { label: "Special handling", tone: "info" },
};
const tripLabel = { pickup: "Pickup", dropoff: "Drop-off", return: "Return trip" } as const;
const item = (row: TodayArrival | TodayDeparture): Item => ({ id: row.id, guest_name: row.guestName, confirmation_number: row.reference, balance: row.balance });
const roomText = (row: TodayArrival) => row.hasRoom ? `Room ${row.roomNumber ?? "assigned"}` : `${row.roomType} · no room yet`;

function Chip({ tone, children }: { tone: "danger" | "warning" | "info" | "success"; children: ReactNode }) {
  return <span className={`${styles.chip} ${styles[tone]}`}>{children}</span>;
}

function Section({ id, icon: Icon, title, count, tone, children, rows }: { id: string; icon: typeof Clock; title: string; count: number; tone: "danger" | "warning" | "info"; children: ReactNode[]; rows?: number }) {
  const [open, setOpen] = useState(false);
  const limit = rows ?? 4;
  const shown = open ? children : children.slice(0, limit);
  return <section className={styles.section} aria-labelledby={`${id}-title`}>
    <h4 id={`${id}-title`} className={styles.sectionTitle}>
      <span className={`${styles.sectionIcon} ${styles[tone]}`} aria-hidden="true"><Icon size={16} /></span>
      {title}<span className={styles.count} aria-label={`${count} ${count === 1 ? "item" : "items"}`}>{count}</span>
    </h4>
    <ul className={styles.list}>{shown}</ul>
    {children.length > limit && <button type="button" className={styles.more} aria-expanded={open} onClick={() => setOpen(value => !value)}>
      {open ? "Show fewer" : `Show all ${children.length}`}
    </button>}
  </section>;
}

function Row({ title, meta, detail, children }: { title: ReactNode; meta: ReactNode; detail?: ReactNode; children: ReactNode }) {
  return <li className={styles.row}>
    <div className={styles.rowCopy}><strong>{title}</strong><span className={styles.meta}>{meta}</span>{detail}</div>
    <div className={styles.actions}>{children}</div>
  </li>;
}

function Action({ primary, label, onClick, children }: { primary?: boolean; label: string; onClick: () => void; children: ReactNode }) {
  return <button type="button" className={`btn ${primary ? "btn-accent" : "btn-soft"} ${styles.action}`} aria-label={label} onClick={onClick}>{children}</button>;
}

export function FrontDeskTodayView({ data, actions }: { data: FrontDeskToday; actions: FrontDeskTodayActions }) {
  const frontDesk = Boolean(actions.onCheckIn);
  const lateRows = data.arrivals.filter(row => row.minutesLate > 0);
  const owing = data.money ? data.arrivals.filter(row => (row.balance ?? 0) > 0 || row.depositDue).sort((a, b) => Number(b.depositDue) - Number(a.depositDue) || (b.balance ?? 0) - (a.balance ?? 0)) : [];
  const noted = data.arrivals.filter(row => row.flags.length || row.notes || row.requests.length)
    .sort((a, b) => Number(b.flags.some(flag => flagText[flag.type].tone === "danger")) - Number(a.flags.some(flag => flagText[flag.type].tone === "danger")) || b.flags.length - a.flags.length);
  const short = data.roomTypes.filter(row => row.ready < row.arrivals);
  const transfers = data.transfers ?? [];
  const arrivalActions = (row: TodayArrival, primary: "check_in" | "payment" | "open") => frontDesk ? <>
    {primary === "payment" ? <Action primary label={`Take payment from ${row.guestName}`} onClick={() => actions.onPayment?.(item(row))}><Wallet size={16} aria-hidden="true" />Take payment</Action>
      : primary === "check_in" ? <Action primary label={`Check in ${row.guestName}`} onClick={() => actions.onCheckIn?.(item(row))}>Check in</Action>
        : <Action label={`Open booking for ${row.guestName}`} onClick={() => actions.onOpenReservation(row.id)}>Open booking</Action>}
    {!row.hasRoom && primary !== "open" && <Action label={`Assign a room to ${row.guestName}`} onClick={actions.onAssignRoom}><BedDouble size={16} aria-hidden="true" />Assign room</Action>}
  </> : <Action label={`Open booking for ${row.guestName}`} onClick={() => actions.onOpenReservation(row.id)}>Open booking</Action>;

  const empty = !lateRows.length && !owing.length && !noted.length && !short.length && !transfers.length && !data.departures.length && !data.roomTypes.length;
  if (empty) return <p className={styles.clear}><CheckCircle2 size={18} aria-hidden="true" />All clear. No late arrivals, payments, notes, transfers or check-outs waiting.</p>;

  return <div className={styles.sections}>
    {short.length > 0 && <div className={styles.alert} role="alert">
      <AlertTriangle size={18} aria-hidden="true" />
      <div><strong>Not enough ready rooms</strong>
        <ul>{short.map(row => <li key={row.type}>{row.type}: {row.arrivals} {row.arrivals === 1 ? "arrival" : "arrivals"}, {row.ready} ready{row.preparing ? `, ${row.preparing} being prepared` : ""}</li>)}</ul>
      </div>
      <Action label="Open the room rack to assign rooms" onClick={actions.onAssignRoom}>Open room rack</Action>
    </div>}

    {lateRows.length > 0 && <Section id="fdt-late" icon={Clock} tone="danger" title="Late arrivals" count={lateRows.length}>
      {lateRows.map(row => <Row key={row.id} title={row.guestName} meta={<>Expected {row.expectedArrival} · <b className={styles.urgent}>{late(row.minutesLate)}</b> · {roomText(row)}</>}>{arrivalActions(row, "check_in")}</Row>)}
    </Section>}

    {owing.length > 0 && <Section id="fdt-owing" icon={Wallet} tone="warning" title="Payment due on arrival" count={owing.length}>
      {owing.map(row => <Row key={row.id} title={row.guestName} meta={<>{(row.balance ?? 0) > 0 ? `${peso(row.balance ?? 0)} due` : "Balance settled"}{row.depositDue ? " · deposit not paid" : ""} · {row.reference}</>}>{arrivalActions(row, "payment")}</Row>)}
    </Section>}

    {noted.length > 0 && <Section id="fdt-notes" icon={Star} tone="info" title="VIP and guest notes" count={noted.length}>
      {noted.map(row => <Row key={row.id} title={row.guestName} meta={<>{row.expectedArrival ? `Expected ${row.expectedArrival}` : "Arrival time not given"} · {roomText(row)}</>}
        detail={<>
          {row.flags.length > 0 && <span className={styles.chips}>{row.flags.map((flag, index) => <Chip key={`${flag.type}-${index}`} tone={flagText[flag.type].tone}>{flagText[flag.type].label}</Chip>)}</span>}
          {row.flags.filter(flag => flag.instructions).map((flag, index) => <span key={index} className={styles.note}>{flag.instructions}</span>)}
          {row.notes && <span className={styles.note}>Guest note: {row.notes}</span>}
          {row.requests.length > 0 && <span className={styles.note}>Requests: {row.requests.join(", ")}</span>}
        </>}>{arrivalActions(row, "open")}</Row>)}
    </Section>}

    {transfers.length > 0 && <Section id="fdt-transfers" icon={Car} tone="info" title="Transfers today" count={transfers.length}>
      {transfers.map(trip => <Row key={trip.id} title={<>{trip.time} · {tripLabel[trip.kind]} · {trip.guestName}</>}
        meta={<>{trip.from} → {trip.to} · {trip.passengers} {trip.passengers === 1 ? "guest" : "guests"} · {trip.driver ? `Driver ${trip.driver}` : "No driver yet"}</>}
        detail={<span className={styles.chips}><Chip tone={["REQUESTED", "REVIEWED"].includes(trip.status) ? "warning" : "info"}>{trip.status.replaceAll("_", " ").toLowerCase()}</Chip></span>}>
        {actions.onOpenTransportation ? <Action label={`Open transportation for ${trip.guestName}`} onClick={() => actions.onOpenTransportation?.(trip.id)}>Open trip</Action> : <Action label={`Open booking for ${trip.guestName}`} onClick={() => actions.onOpenReservation(trip.reservationId)}>Open booking</Action>}
      </Row>)}
    </Section>}

    {data.roomTypes.length > 0 && <section className={styles.section} aria-labelledby="fdt-rooms-title">
      <h4 id="fdt-rooms-title" className={styles.sectionTitle}>
        <span className={`${styles.sectionIcon} ${short.length ? styles.danger : styles.success}`} aria-hidden="true"><BedDouble size={16} /></span>
        Ready rooms for today&apos;s arrivals
      </h4>
      <table className={styles.table}>
        <thead><tr><th scope="col">Room type</th><th scope="col">Arrivals</th><th scope="col">Ready</th><th scope="col">Status</th></tr></thead>
        <tbody>{data.roomTypes.map(row => <tr key={row.type}>
          <th scope="row">{row.type}</th><td>{row.arrivals}</td><td>{row.ready}</td>
          <td>{row.ready < row.arrivals ? <Chip tone="danger">Short by {row.arrivals - row.ready}</Chip> : <Chip tone="success">Enough</Chip>}</td>
        </tr>)}</tbody>
      </table>
    </section>}

    {data.departures.length > 0 && <Section id="fdt-departures" icon={LogOut} tone="warning" title="Still to check out" count={data.departures.length}>
      {data.departures.map(row => <Row key={row.id} title={row.guestName}
        meta={<>{row.roomNumber ? `Room ${row.roomNumber}` : row.reference}{row.overdue ? <> · <b className={styles.urgent}>past check-out date</b></> : ""}{(row.balance ?? 0) > 0 ? ` · ${peso(row.balance ?? 0)} due` : data.money ? " · nothing due" : ""}</>}>
        {!frontDesk ? <Action label={`Open booking for ${row.guestName}`} onClick={() => actions.onOpenReservation(row.id)}>Open booking</Action>
          : (row.balance ?? 0) > 0 ? <Action primary label={`Take payment from ${row.guestName}`} onClick={() => actions.onPayment?.(item(row))}><Wallet size={16} aria-hidden="true" />Take payment</Action>
            : <Action primary label={`Check out ${row.guestName}`} onClick={() => actions.onCheckOut?.(item(row))}>Check out</Action>}
      </Row>)}
    </Section>}
  </div>;
}

async function fetchToday(): Promise<{ data: FrontDeskToday } | { error: string }> {
  try {
    const response = await fetch("/api/front-desk/today", { cache: "no-store" });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || !body.data) return { error: body.error || "Today's list could not be loaded." };
    return { data: body.data as FrontDeskToday };
  } catch { return { error: "Today's list could not be loaded. Check the connection and try again." }; }
}

export default function FrontDeskTodayPanel({ refreshKey = 0, actions }: { refreshKey?: number; actions: FrontDeskTodayActions }) {
  const [data, setData] = useState<FrontDeskToday | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const reload = useCallback(() => setRetry(value => value + 1), []);
  // Reload after an action (refreshKey), on retry, and every two minutes so late arrivals stay current.
  useEffect(() => {
    let live = true;
    const apply = (result: Awaited<ReturnType<typeof fetchToday>>) => {
      if (!live) return;
      if ("data" in result) { setData(result.data); setError(""); } else setError(result.error);
    };
    void fetchToday().then(apply);
    return () => { live = false; };
  }, [refreshKey, retry]);
  useVisibleRefresh(reload, 120_000);
  return <article className={`panel ${styles.panel}`} aria-labelledby="fdt-title" aria-busy={!data && !error}>
    <div className="panel-heading">
      <div><h3 id="fdt-title">Today</h3><p>{data ? `What still needs doing · updated ${data.now}` : "What still needs doing"}</p></div>
    </div>
    {error && !data ? <div className={styles.error} role="alert"><span>{error}</span><button type="button" className={`btn btn-soft ${styles.action}`} onClick={reload}>Try again</button></div>
      : !data ? <div className={styles.skeleton} aria-label="Loading today's list" />
        : <FrontDeskTodayView data={data} actions={actions} />}
  </article>;
}
