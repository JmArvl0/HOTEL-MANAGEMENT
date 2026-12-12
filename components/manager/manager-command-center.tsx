import { useState, type ElementType } from "react";
import { ArrowUpRight, BedDouble, Bell, CalendarDays, CheckCircle2, ClipboardCheck, Clock3, Package, QrCode, RefreshCw, TrendingUp, Users, Wallet, Wrench, ShieldCheck } from "lucide-react";
import type { CommandCenterData } from "@/lib/command-center";
import type { CommandDestination } from "./hotel-command-center";
import "./manager-command-center.css";

type QueueKey = "arrivals" | "departures";
type Tone = "ok" | "warn" | "block";
type Attention = { id: string; severity: "high" | "medium" | "low"; label: string; owner: string; count: number | null; unit: string; icon: ElementType; destination: CommandDestination };

const amount = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });
const peso = (value: number | null | undefined) => value == null ? "—" : amount.format(value);
const count = (value: number | null | undefined) => value ?? "—";
const prettyDate = (date: string) => new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
const shortDate = (date: string) => new Intl.DateTimeFormat("en-PH", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
const clock = (stamp: string, zone: string) => new Intl.DateTimeFormat("en-PH", { hour: "numeric", minute: "2-digit", timeZone: zone }).format(new Date(stamp));
const percent = (part: number, whole: number) => whole > 0 ? Math.round(part / whole * 100) : 0;

// Readiness labels come from lib/command-center.ts. Occupied is normal for a departure but needs a look for an arrival.
function toneFor(readiness: string, queue: QueueKey): Tone {
  if (readiness === "Ready" || (queue === "departures" && readiness === "Occupied")) return "ok";
  if (readiness === "Blocked" || readiness === "Unavailable") return "block";
  return "warn";
}

export default function ManagerCommandCenter({ data, error, busy, onRefresh, onNavigate, onScan }: {
  data: CommandCenterData | null;
  error: boolean;
  busy: boolean;
  onRefresh: () => void;
  onNavigate: (destination: CommandDestination, id?: string) => void;
  onScan?: () => void;
}) {
  const [queue, setQueue] = useState<QueueKey>("arrivals");
  const [focus, setFocus] = useState<"all" | "high">("all");
  const board = data?.board.data;
  const work = data?.work.data;
  const stock = data?.stock.data;
  const alerts = data?.alerts.data;
  const zone = data?.zone ?? "Asia/Manila";
  const latest = data ? [data.board.at, data.work.at, data.approvals.at, data.money.at, data.stock.at, data.alerts.at].filter(Boolean).sort().at(-1) : null;
  const occupancy = board?.serviceable ? percent(board.occupied, board.serviceable) : null;

  const remaining = board ? (queue === "arrivals" ? board.arrivalRemaining : board.departureRemaining) : null;
  const total = board ? (queue === "arrivals" ? board.arrivalTotal : board.departureTotal) : null;
  const rows = board?.[queue] ?? [];

  const attention: Attention[] = [
    { id: "maintenance", severity: "high", label: "Critical maintenance", owner: "Maintenance", count: work?.criticalMaintenance ?? null, unit: "orders", icon: Wrench, destination: "maintenance" },
    { id: "requests", severity: "high", label: "Overdue guest requests", owner: "Front Desk · Housekeeping", count: work?.overdueRequests ?? null, unit: "requests", icon: Bell, destination: "requests" },
    { id: "approvals", severity: "medium", label: "Approvals waiting for you", owner: "Approvals & Escalations", count: data?.approvals.data ?? null, unit: "decisions", icon: ClipboardCheck, destination: "approvals" },
    { id: "housekeeping", severity: "medium", label: "Overdue housekeeping", owner: "Housekeeping", count: work?.overdueHousekeeping ?? null, unit: "rooms", icon: BedDouble, destination: "housekeeping" },
    { id: "stock", severity: "medium", label: "Items at or below reorder point", owner: "Hotel Supplies", count: stock?.low ?? null, unit: "items", icon: Package, destination: "stock" },
    { id: "shortage", severity: "medium", label: "Stock shortage forecast", owner: "Hotel Supplies · next 3 days", count: stock ? stock.forecast.length : null, unit: "items", icon: Package, destination: "stock" },
    { id: "forecast", severity: "low", label: "High occupancy forecast", owner: "Predictive Analytics", count: alerts ? alerts.length : null, unit: "days", icon: TrendingUp, destination: "forecast" },
  ];
  const visibleAttention = attention.filter(item => focus === "all" || item.severity === "high");
  const openItems = attention.filter(item => (item.count ?? 0) > 0).length;

  const queues = [
    { key: "housekeeping", label: "Housekeeping backlog", value: work?.housekeeping ?? null, at: work?.freshness.housekeeping ?? null, icon: BedDouble },
    { key: "maintenance", label: "Open maintenance", value: work?.maintenance ?? null, at: work?.freshness.maintenance ?? null, icon: Wrench },
    { key: "requests", label: "Pending guest requests", value: work?.requests ?? null, at: work?.freshness.requests ?? null, icon: Bell },
    { key: "transport", label: "Transportation today", value: work?.trips ?? null, at: work?.freshness.transport ?? null, icon: CalendarDays },
  ] as const;
  const queueMax = Math.max(1, ...queues.map(item => item.value ?? 0));
  const emptyQueue = !board ? "Unavailable"
    : total === 0 ? `No ${queue} scheduled today.`
      : remaining === 0 ? (queue === "arrivals" ? "All arrivals have already arrived." : "All departures have already checked out.")
        : "No stays are listed for this queue.";
  const money = (value: number | null | undefined) => data?.money.data ? peso(value) : data?.money.at ? "Not activated" : "Unavailable";

  return <div className="hcc">
    <header className="hcc-band">
      <div>
        <p className="hcc-eyebrow">Management command center</p>
        <h3>Hotel today</h3>
        <p className="hcc-sub"><Clock3 size={14} aria-hidden="true" /> {data ? `${prettyDate(data.today)} · ${zone}${latest ? ` · Updated ${clock(latest, zone)}` : ""}` : "Today’s hotel operations"}</p>
      </div>
      <div className="hcc-actions">
        <button type="button" className="hcc-btn" onClick={() => onNavigate("reports")}>View reports</button>
        {onScan && <button type="button" className="hcc-btn" onClick={onScan}><QrCode size={15} aria-hidden="true" /> Scan QR</button>}
        <button type="button" className="hcc-btn hcc-btn-primary" disabled={busy} onClick={onRefresh}><RefreshCw size={15} aria-hidden="true" /> {busy ? "Refreshing…" : "Refresh"}</button>
      </div>
    </header>

    {error && <p className="hcc-alert" role="alert">{data ? "Refresh failed. Showing the last successful snapshot." : "Hotel operations could not be loaded. Use Refresh to try again."}</p>}
    {data && !board && <p className="hcc-alert" role="status">Room and reservation data is unavailable. Use Refresh to try again.</p>}

    <section className="hcc-kpis" aria-label="Hotel snapshot">
      <article className="hcc-kpi">
        <div className="hcc-kpi-top"><span className="hcc-chip hcc-chip-ink"><BedDouble size={15} aria-hidden="true" /></span><button type="button" className="hcc-kpi-link" onClick={() => onNavigate("rooms")}>Live occupancy</button></div>
        <strong>{occupancy === null ? "—" : `${occupancy}%`}</strong>
        <div className="hcc-meter" aria-hidden="true"><i style={{ width: `${occupancy ?? 0}%` }} /></div>
        <small>{!board ? "Unavailable" : board.serviceable === 0 ? "No serviceable rooms configured" : `${board.occupied} of ${board.serviceable} serviceable rooms`}</small>
      </article>
      <article className="hcc-kpi">
        <div className="hcc-kpi-top"><span className="hcc-chip hcc-chip-ink"><CalendarDays size={15} aria-hidden="true" /></span><button type="button" className="hcc-kpi-link" onClick={() => onNavigate("arrivals")}>Arrivals today</button></div>
        <strong>{count(board?.arrivalRemaining)}<em> / {count(board?.arrivalTotal)}</em></strong>
        <div className="hcc-meter" aria-hidden="true"><i style={{ width: `${board ? percent(board.arrivalTotal - board.arrivalRemaining, board.arrivalTotal) : 0}%` }} /></div>
        <small>{!board ? "Unavailable" : board.arrivalTotal === 0 ? "No arrivals scheduled today" : `${board.arrivalTotal - board.arrivalRemaining} already arrived`}</small>
      </article>
      <article className="hcc-kpi">
        <div className="hcc-kpi-top"><span className="hcc-chip hcc-chip-ink"><Users size={15} aria-hidden="true" /></span><button type="button" className="hcc-kpi-link" onClick={() => onNavigate("departures")}>Departures today</button></div>
        <strong>{count(board?.departureRemaining)}<em> / {count(board?.departureTotal)}</em></strong>
        <div className="hcc-meter" aria-hidden="true"><i style={{ width: `${board ? percent(board.departureTotal - board.departureRemaining, board.departureTotal) : 0}%` }} /></div>
        <small>{!board ? "Unavailable" : board.departureTotal === 0 ? "No departures scheduled today" : `${board.departureTotal - board.departureRemaining} already checked out`}</small>
      </article>
      <article className="hcc-kpi hcc-kpi-rooms">
        <div className="hcc-kpi-top"><span className="hcc-chip hcc-chip-green"><CheckCircle2 size={15} aria-hidden="true" /></span><button type="button" className="hcc-kpi-link" onClick={() => onNavigate("rooms", "available")}>Rooms ready</button></div>
        <strong>{count(board?.ready)}</strong>
        {board && <div className="hcc-stack" role="img" aria-label={`${board.ready} ready, ${board.occupied} occupied, ${board.dirty} dirty, ${board.blocked} blocked`}>
          <i className="hcc-s-ready" style={{ flex: board.ready }} /><i className="hcc-s-occupied" style={{ flex: board.occupied }} /><i className="hcc-s-dirty" style={{ flex: board.dirty }} /><i className="hcc-s-blocked" style={{ flex: board.blocked }} />
        </div>}
        <small className="hcc-legend">{board ? <><span><b className="hcc-s-ready" />Ready {board.ready}</span><span><b className="hcc-s-occupied" />Occupied {board.occupied}</span><span><b className="hcc-s-dirty" />Dirty {board.dirty}</span><span><b className="hcc-s-blocked" />Blocked {board.blocked}</span></> : "Room status unavailable"}</small>
      </article>
    </section>

    <div className="hcc-grid">
      <section className="hcc-card" aria-labelledby="hcc-service-title">
        <header className="hcc-card-head">
          <div><h4 id="hcc-service-title">Arrivals and departures</h4><p>Room readiness for guests still expected today.</p></div>
        </header>
        <div className="hcc-segment" role="tablist" aria-label="Service queue">
          <button type="button" role="tab" aria-selected={queue === "arrivals"} onClick={() => setQueue("arrivals")}>Arrivals <span>{count(board?.arrivalRemaining)} left</span></button>
          <button type="button" role="tab" aria-selected={queue === "departures"} onClick={() => setQueue("departures")}>Departures <span>{count(board?.departureRemaining)} left</span></button>
        </div>
        {rows.length === 0 ? <p className="hcc-empty">{emptyQueue}</p> : <div className="hcc-table" role="table" aria-label={queue === "arrivals" ? "Arrivals" : "Departures"}>
          <div className="hcc-thead" role="row"><span role="columnheader">Booking</span><span role="columnheader">Room</span><span role="columnheader">{queue === "arrivals" ? "Expected" : "Due"}</span><span role="columnheader">Readiness</span></div>
          {rows.map(row => <div className="hcc-trow" role="row" key={row.id}>
            <span role="cell" className="hcc-ref"><button type="button" className="hcc-link" onClick={() => onNavigate(queue, row.id)}>{row.reference}</button></span>
            <span role="cell">{row.room ? `Room ${row.room}` : "No room assigned"}</span>
            <span role="cell" className="hcc-num">{queue === "arrivals" && row.time ? row.time : "—"}</span>
            <span role="cell"><b className={`hcc-tone hcc-tone-${toneFor(row.readiness, queue)}`}>{row.readiness}</b></span>
          </div>)}
        </div>}
        <footer className="hcc-card-foot">
          <span>{remaining === null || total === null ? "Unavailable" : rows.length ? `Showing ${rows.length} of ${remaining} remaining` : `${remaining} remaining`}</span>
          <button type="button" className="hcc-link" onClick={() => onNavigate(queue)}>Open {queue} queue <ArrowUpRight size={13} aria-hidden="true" /></button>
        </footer>
      </section>

      <section className="hcc-card" aria-labelledby="hcc-attention-title">
        <header className="hcc-card-head">
          <div><h4 id="hcc-attention-title">Needs attention</h4><p>{openItems} open {openItems === 1 ? "item" : "items"} ranked by guest impact.</p></div>
        </header>
        <div className="hcc-segment hcc-segment-compact" role="group" aria-label="Filter by priority">
          <button type="button" aria-pressed={focus === "all"} onClick={() => setFocus("all")}>All</button>
          <button type="button" aria-pressed={focus === "high"} onClick={() => setFocus("high")}>High priority</button>
        </div>
        <ul className="hcc-attn-list">
          {visibleAttention.map(item => {
            const Icon = item.icon;
            const clear = item.count === 0;
            return <li className={`hcc-attn hcc-attn-${item.severity}${clear ? " is-clear" : ""}`} key={item.id}>
              <span className="hcc-attn-icon"><Icon size={16} aria-hidden="true" /></span>
              <button type="button" className="hcc-attn-copy" onClick={() => onNavigate(item.destination)}>
                <strong>{item.label}</strong>
                <small>{item.owner}</small>
              </button>
              <span className="hcc-attn-value"><b className="hcc-num">{count(item.count)}</b><small>{clear ? "clear" : item.unit}</small></span>
            </li>;
          })}
        </ul>
      </section>
    </div>

    <div className="hcc-grid hcc-grid-3">
      <section className="hcc-card" aria-labelledby="hcc-queues-title">
        <header className="hcc-card-head"><div><h4 id="hcc-queues-title">Department queues</h4><p>Open work with each owning team.</p></div></header>
        <ul className="hcc-queue-list">
          {queues.map(item => {
            const Icon = item.icon;
            return <li key={item.key}>
              <span className="hcc-queue-icon"><Icon size={15} aria-hidden="true" /></span>
              <div className="hcc-queue-copy">
                <div><button type="button" className="hcc-link" onClick={() => onNavigate(item.key)}>{item.label}</button><b className="hcc-num">{count(item.value)}</b></div>
                <div className="hcc-meter hcc-meter-thin" aria-hidden="true"><i style={{ width: `${percent(item.value ?? 0, queueMax)}%` }} /></div>
                <small>{item.value === 0 && item.at ? "No open items" : item.at ? `Updated ${clock(item.at, zone)}` : "Unavailable"}</small>
              </div>
            </li>;
          })}
        </ul>
      </section>

      <section className="hcc-card" aria-labelledby="hcc-forecast-title">
        <header className="hcc-card-head"><div><h4 id="hcc-forecast-title">High-occupancy days</h4><p>From the current occupancy forecast.</p></div></header>
        {!data ? null : !alerts ? <p className="hcc-empty">Occupancy forecast unavailable</p> : alerts.length === 0 ? <p className="hcc-empty">No high-risk occupancy days in the current forecast. Nothing needs extra planning.</p> :<ul className="hcc-forecast-list">
          {alerts.map(alert => <li key={alert.date}>
            <button type="button" className="hcc-link" onClick={() => onNavigate("forecast")}>{shortDate(alert.date)}</button>
            <div className="hcc-meter hcc-meter-thin" aria-hidden="true"><i style={{ width: `${Math.min(100, alert.occupancy)}%` }} /></div>
            <b className="hcc-num">{Math.round(alert.occupancy)}%</b>
            <small>{alert.quality} data · {clock(alert.generatedAt, zone)}</small>
          </li>)}
        </ul>}
      </section>

      <section className="hcc-card" aria-labelledby="hcc-finance-title">
        <header className="hcc-card-head"><div><h4 id="hcc-finance-title">Financial snapshot</h4><p>{data?.money.data?.date ? `Operating date ${prettyDate(data.money.data.date)}` : data?.money.at ? "Operating day has not been activated." : "Financial snapshot unavailable."}</p></div><Wallet size={18} aria-hidden="true" /></header>
        <dl className="hcc-finance">
          <div><dt><button type="button" className="hcc-link" onClick={() => onNavigate("finance")}>Settled collections</button></dt><dd className="hcc-num">{money(data?.money.data?.received)}</dd></div>
          <div><dt><button type="button" className="hcc-link" onClick={() => onNavigate("finance")}>Outstanding folio balance</button></dt><dd className="hcc-num">{money(data?.money.data?.outstanding)}</dd></div>
        </dl>
        <p className="hcc-note"><ShieldCheck size={14} aria-hidden="true" /> Front Desk owns collections. Folio corrections, overpayments and drawer reconciliation are yours within the Owner&rsquo;s limit.</p>
      </section>
    </div>
  </div>;
}
