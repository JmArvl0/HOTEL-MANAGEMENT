"use client";

import { useEffect, useState } from "react";
import { AlarmClock, BedDouble, CalendarClock, CheckCircle2, ChevronRight, ClipboardList, Hourglass, LogIn, RefreshCw, Repeat2, ShieldAlert, Wrench } from "lucide-react";
import type { HomeOrder, MaintenanceHome } from "@/lib/maintenance-home";
import styles from "./maintenance-home-panel.module.css";

const STATUS_LABEL: Record<HomeOrder["status"], string> = { open: "Not started", assigned: "Assigned", in_progress: "In progress", waiting_parts: "Waiting for parts", deferred: "Deferred" };
const PRIORITY_TONE: Record<string, string> = { critical: styles.danger, urgent: styles.danger, high: styles.warning, normal: styles.neutral, low: styles.neutral };
const days = (count: number) => count === 0 ? "today" : count === 1 ? "1 day" : `${count} days`;
const LIST_LIMIT = 5;

export type MaintenanceHomeActions = { onOpenOrder: (id: string) => void; onOpenOrders: () => void };

function Chip({ tone, icon: Icon, children }: { tone: string; icon?: typeof Wrench; children: React.ReactNode }) {
  return <span className={`${styles.chip} ${tone}`}>{Icon && <Icon size={12} aria-hidden="true" />}{children}</span>;
}

function OrderRow({ order, onOpen }: { order: HomeOrder; onOpen: (id: string) => void }) {
  return <li>
    <button type="button" className={styles.row} onClick={() => onOpen(order.id)} aria-label={`Open work order ${order.id}${order.room ? `, room ${order.room}` : ""}: ${order.issue}`}>
      <span className={styles.room} aria-hidden="true">{order.room ?? "—"}</span>
      <span className={styles.rowCopy}>
        <strong>{order.issue}</strong>
        <span className={styles.meta}>{order.category} · {STATUS_LABEL[order.status]} · open {days(order.ageDays)}{order.mine ? " · yours" : order.unassigned ? " · unassigned" : ""}</span>
        <span className={styles.chips}>
          {order.arrivalToday && <Chip tone={styles.danger} icon={LogIn}>Guest arrives today</Chip>}
          {order.occupied && <Chip tone={styles.warning} icon={BedDouble}>Guest in room</Chip>}
          {order.blocksRoom && <Chip tone={styles.danger} icon={ShieldAlert}>Room blocked</Chip>}
          {order.priority !== "normal" && <Chip tone={PRIORITY_TONE[order.priority]}>{order.priority}</Chip>}
        </span>
      </span>
      <ChevronRight className={styles.go} size={18} aria-hidden="true" />
    </button>
  </li>;
}

function Section({ icon: Icon, tone, title, hint, count, children }: { icon: typeof Wrench; tone: string; title: string; hint?: string; count?: number; children: React.ReactNode }) {
  const id = `mh-${title.toLowerCase().replace(/[^a-z]+/g, "-")}`;
  return <section className={styles.card} aria-labelledby={id}>
    <header className={styles.cardHead}>
      <span className={`${styles.cardIcon} ${tone}`} aria-hidden="true"><Icon size={16} /></span>
      <div><h3 id={id}>{title}</h3>{hint && <p>{hint}</p>}</div>
      {count !== undefined && <span className={styles.count}>{count}</span>}
    </header>
    {children}
  </section>;
}

export function MaintenanceHomeView({ data, actions }: { data: MaintenanceHome; actions: MaintenanceHomeActions }) {
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? data.orders : data.orders.slice(0, LIST_LIMIT);
  const preventive = data.preventive && [...data.preventive.overdue, ...data.preventive.dueSoon];
  const urgent = data.byPriority.critical + data.byPriority.urgent;
  const waiting = data.byStatus.waiting_parts + data.byStatus.deferred;
  const kpis = [
    { label: "Open work orders", value: data.total, hint: `${data.byStatus.open} not started · ${data.byStatus.assigned + data.byStatus.in_progress} being worked`, icon: ClipboardList, tone: styles.neutral },
    { label: "Guest arriving today", value: data.arrivalsAffected, hint: data.arrivalsAffected ? "Fix these before check-in" : "No arriving room has open work", icon: LogIn, tone: data.arrivalsAffected ? styles.danger : styles.success },
    { label: "Critical or urgent", value: urgent, hint: `${data.byPriority.high} high · ${waiting} waiting or deferred`, icon: AlarmClock, tone: urgent ? styles.warning : styles.success },
    { label: "Oldest open", value: data.oldest ? days(data.oldest.days) : "—", hint: data.oldest ? `${data.oldest.id}${data.oldest.room ? ` · Room ${data.oldest.room}` : ""}` : "Nothing open", icon: Hourglass, tone: data.oldest && data.oldest.days >= 7 ? styles.warning : styles.neutral },
  ];
  const allClear = data.total === 0 && !preventive?.length && data.repeats.length === 0;
  return <div className={styles.body}>
    <div className={styles.kpis}>
      {kpis.map(({ label, value, hint, icon: Icon, tone }) => <article key={label} className={styles.kpi}>
        <div className={styles.kpiTop}><span className={`${styles.kpiIcon} ${tone}`} aria-hidden="true"><Icon size={16} /></span><span>{label}</span></div>
        <strong className={styles.kpiValue}>{value}</strong>
        <small className={styles.kpiHint}>{hint}</small>
      </article>)}
    </div>

    {allClear ? <p className={styles.allClear} role="status"><CheckCircle2 size={18} aria-hidden="true" />All clear. No open work orders, no service due and no repeat problems.</p> : <div className={styles.grid}>
      {data.total > 0 && <Section icon={Wrench} tone={data.arrivalsAffected ? styles.danger : styles.neutral} title="Fix first" count={data.total}
        hint="Rooms with a guest arriving today come first, then occupied and blocked rooms, then by priority and age.">
        <ul className={styles.list}>{shown.map(order => <OrderRow key={order.id} order={order} onOpen={actions.onOpenOrder} />)}</ul>
        <div className={styles.foot}>
          {data.orders.length > LIST_LIMIT && <button type="button" className={styles.more} onClick={() => setShowAll(value => !value)} aria-expanded={showAll}>
            {showAll ? "Show fewer" : `Show all ${data.orders.length}`}
          </button>}
          <button type="button" className={styles.link} onClick={actions.onOpenOrders}>All work orders <ChevronRight size={14} aria-hidden="true" /></button>
        </div>
      </Section>}

      {((preventive && preventive.length > 0) || data.repeats.length > 0) && <div className={styles.side}>
      {preventive && preventive.length > 0 && <Section icon={CalendarClock} tone={data.preventive!.overdue.length ? styles.warning : styles.info} title="Preventive service due" count={preventive.length}
        hint="From the equipment register. A due service never blocks a room.">
        <ul className={styles.list}>{preventive.map(item => <li key={item.id} className={styles.plain}>
          <span className={styles.rowCopy}><strong>{item.name}</strong><span className={styles.meta}>{item.place ?? "No place recorded"} · due {item.dueDate}</span></span>
          {item.days < 0 ? <Chip tone={styles.warning} icon={AlarmClock}>{`${-item.days} ${item.days === -1 ? "day" : "days"} overdue`}</Chip> : <Chip tone={styles.info}>{item.days === 0 ? "Due today" : `In ${days(item.days)}`}</Chip>}
        </li>)}</ul>
      </Section>}

      {data.repeats.length > 0 && <Section icon={Repeat2} tone={styles.warning} title="Repeat problems" count={data.repeats.length}
        hint="Same room, same kind of problem, two or more times in the last 90 days. Worth a root-cause check.">
        <ul className={styles.list}>{data.repeats.map(item => <li key={`${item.room}-${item.category}`} className={styles.plain}>
          <span className={styles.room} aria-hidden="true">{item.room}</span>
          <span className={styles.rowCopy}><strong>{item.category}</strong><span className={styles.meta}>{item.orders} work orders · last {item.lastAt.slice(0, 10)}{item.open ? ` · ${item.open} still open` : ""}</span></span>
          <Chip tone={styles.warning}>{`${item.orders}×`}</Chip>
        </li>)}</ul>
      </Section>}
      </div>}
    </div>}
  </div>;
}

async function fetchHome(): Promise<{ data: MaintenanceHome } | { error: string }> {
  try {
    const response = await fetch("/api/maintenance/home", { cache: "no-store" });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || !body.data) return { error: body.error || "The maintenance overview could not be loaded." };
    return { data: body.data as MaintenanceHome };
  } catch { return { error: "The maintenance overview could not be loaded. Check the connection and try again." }; }
}

export default function MaintenanceHomePanel({ actions, title = "What to fix first" }: { actions: MaintenanceHomeActions; title?: string }) {
  const [data, setData] = useState<MaintenanceHome | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    void fetchHome().then(result => {
      if (!live) return;
      if ("data" in result) { setData(result.data); setError(""); } else setError(result.error);
    });
    return () => { live = false; };
  }, [attempt]);
  return <section className={styles.panel} aria-labelledby="mh-title" aria-busy={!data && !error}>
    <header className={styles.band}>
      <div><h2 id="mh-title">{title}</h2><p>Open repairs by urgency, preventive service and repeat problems.</p></div>
      <button type="button" className={styles.refresh} onClick={() => { setData(null); setError(""); setAttempt(value => value + 1); }} disabled={!data && !error}>
        <RefreshCw size={15} aria-hidden="true" />Refresh
      </button>
    </header>
    {error && !data ? <div className={styles.error} role="alert"><span>{error}</span><button type="button" className={styles.refresh} onClick={() => { setError(""); setAttempt(value => value + 1); }}>Try again</button></div>
      : !data ? <div className={styles.skeleton} aria-label="Loading the maintenance overview"><i /><i /><i /><i /><b /></div>
        : <MaintenanceHomeView data={data} actions={actions} />}
  </section>;
}
