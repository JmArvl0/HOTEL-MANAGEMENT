import { useState } from "react";
import { ArrowUpRight, BedDouble, Bell, CalendarDays, CheckCircle2, CircleDollarSign, ClipboardCheck, Clock3, Package, RefreshCw, ShieldCheck, TrendingUp, Users, Wallet, Wrench, Activity } from "lucide-react";
import type { CommandCenterData } from "@/lib/command-center";
import type { CommandDestination } from "@/components/manager/hotel-command-center";
import "./owner-command-center.css";

type Severity = "high" | "medium";

const amount = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });
const peso = (value: number | null | undefined) => value == null ? "—" : amount.format(value);
const count = (value: number | null | undefined) => value ?? "—";
const prettyDate = (date: string) => new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
const shortDate = (date: string) => new Intl.DateTimeFormat("en-PH", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
const clock = (stamp: string, zone: string) => new Intl.DateTimeFormat("en-PH", { hour: "numeric", minute: "2-digit", timeZone: zone }).format(new Date(stamp));
const percent = (part: number, whole: number) => whole > 0 ? Math.round(part / whole * 100) : 0;

// Executive overview for the Owner / Super Admin home. Same payload as the Manager home; the layout puts
// Owner-level decisions and supply risk first. Read-only: every action routes to the owning module.
export default function OwnerCommandCenter({ data, error, busy, onRefresh, onNavigate }: {
  data: CommandCenterData | null;
  error: boolean;
  busy: boolean;
  onRefresh: () => void;
  onNavigate: (destination: CommandDestination, id?: string) => void;
}) {
  const [focus, setFocus] = useState<"all" | "high">("all");
  const board = data?.board.data;
  const work = data?.work.data;
  const stock = data?.stock.data;
  const alerts = data?.alerts.data;
  const money = data?.money.data;
  const zone = data?.zone ?? "Asia/Manila";
  const latest = data ? [data.board.at, data.work.at, data.approvals.at, data.money.at, data.stock.at, data.alerts.at].filter(Boolean).sort().at(-1) : null;
  const occupancy = board?.serviceable ? percent(board.occupied, board.serviceable) : null;
  const moneyText = (value: number | null | undefined) => money ? peso(value) : data?.money.at ? "Not activated" : "Unavailable";

  const decisions: { id: string; count: number | null; label: string; detail: string; severity: Severity; destination: CommandDestination; action: string }[] = [
    { id: "approvals", count: data?.approvals.data ?? null, label: "Owner exceptions awaiting authorization", detail: "Manager escalations that need an Owner decision", severity: "high", destination: "approvals", action: "Review exceptions" },
    { id: "maintenance", count: work?.criticalMaintenance ?? null, label: "Critical maintenance", detail: "Repairs that may block rooms", severity: "high", destination: "maintenance", action: "Open operations" },
    { id: "forecast", count: alerts ? alerts.length : null, label: "High occupancy forecast", detail: "Days that may need an alternate room plan", severity: "medium", destination: "forecast", action: "Open reports" },
  ];
  const visibleDecisions = decisions.filter(item => focus === "all" || item.severity === "high");
  const openDecisions = decisions.reduce((sum, item) => sum + (item.count ?? 0), 0);

  const health: { key: string; label: string; value: number | null | undefined; unit: string; icon: typeof Wrench; chip?: { value: number | null | undefined; label: string }; at?: string | null; destination: CommandDestination }[] = [
    { key: "housekeeping", label: "Housekeeping backlog", value: work?.housekeeping, unit: "rooms", icon: BedDouble, chip: { value: work?.overdueHousekeeping, label: "overdue" }, at: work?.freshness.housekeeping, destination: "housekeeping" },
    { key: "maintenance", label: "Open maintenance", value: work?.maintenance, unit: "orders", icon: Wrench, chip: { value: work?.criticalMaintenance, label: "critical" }, at: work?.freshness.maintenance, destination: "maintenance" },
    { key: "requests", label: "Pending guest requests", value: work?.requests, unit: "requests", icon: Bell, chip: { value: work?.overdueRequests, label: "overdue" }, at: work?.freshness.requests, destination: "requests" },
    { key: "transport", label: "Transportation today", value: work?.trips, unit: "trips", icon: CalendarDays, at: work?.freshness.transport, destination: "transport" },
  ];

  return <div className="ocd">
    <header className="ocd-band">
      <div>
        <p className="ocd-eyebrow">Owner · Executive overview</p>
        <h3>Operations today</h3>
        <p className="ocd-sub"><Clock3 size={14} aria-hidden="true" /> {data ? `${prettyDate(data.today)} · ${zone}${latest ? ` · Updated ${clock(latest, zone)}` : ""} · Read-only` : "Today’s hotel operations · Read-only"}</p>
      </div>
      <div className="ocd-actions">
        <button type="button" className="ocd-btn" onClick={() => onNavigate("reports")}><Activity size={15} aria-hidden="true" /> Executive reports</button>
        <button type="button" className="ocd-btn ocd-btn-primary" disabled={busy} onClick={onRefresh}><RefreshCw size={15} aria-hidden="true" /> {busy ? "Refreshing…" : "Refresh"}</button>
      </div>
    </header>

    {error && <p className="ocd-alert" role="alert">{data ? "Refresh failed. Showing the last successful snapshot." : "Hotel operations could not be loaded. Use Refresh to try again."}</p>}
    {data && !board && <p className="ocd-alert" role="status">Room and reservation data is unavailable. Use Refresh to try again.</p>}

    <section className="ocd-kpis" aria-label="Hotel snapshot">
      <article className="ocd-kpi">
        <div className="ocd-kpi-top"><span className="ocd-chip ocd-chip-ink"><BedDouble size={15} aria-hidden="true" /></span><span>Guests in house now</span></div>
        <strong>{occupancy === null ? "—" : `${occupancy}%`}</strong>
        <div className="ocd-meter" aria-hidden="true"><i style={{ width: `${occupancy ?? 0}%` }} /></div>
        <small>{!board ? "Unavailable" : board.serviceable === 0 ? "No serviceable rooms configured" : `${board.occupied} of ${board.serviceable} rooms occupied right now`}</small>
      </article>
      <article className="ocd-kpi">
        <div className="ocd-kpi-top"><span className="ocd-chip ocd-chip-green"><CircleDollarSign size={15} aria-hidden="true" /></span><span>Settled collections</span></div>
        <strong className="ocd-money">{moneyText(money?.received)}</strong>
        <small>Outstanding folio balance {moneyText(money?.outstanding)}</small>
      </article>
      <article className="ocd-kpi">
        <div className="ocd-kpi-top"><span className="ocd-chip ocd-chip-amber"><Users size={15} aria-hidden="true" /></span><span>Arrivals remaining</span></div>
        <strong>{count(board?.arrivalRemaining)}<em> / {count(board?.arrivalTotal)}</em></strong>
        <div className="ocd-meter" aria-hidden="true"><i className="ocd-meter-amber" style={{ width: `${board?.arrivalTotal ? percent(board.arrivalTotal - board.arrivalRemaining, board.arrivalTotal) : 0}%` }} /></div>
        <small>{!board ? "Unavailable" : board.arrivalTotal === 0 ? "No arrivals scheduled today" : `${board.arrivalTotal - board.arrivalRemaining} already arrived`}</small>
      </article>
      <article className="ocd-kpi">
        <div className="ocd-kpi-top"><span className="ocd-chip ocd-chip-green"><CheckCircle2 size={15} aria-hidden="true" /></span><span>Rooms ready</span></div>
        <strong>{count(board?.ready)}</strong>
        {board && <div className="ocd-stack" role="img" aria-label={`${board.ready} ready, ${board.occupied} occupied, ${board.dirty} dirty, ${board.blocked} blocked`}>
          <i className="ocd-s-ready" style={{ flex: board.ready }} /><i className="ocd-s-occupied" style={{ flex: board.occupied }} /><i className="ocd-s-dirty" style={{ flex: board.dirty }} /><i className="ocd-s-blocked" style={{ flex: board.blocked }} />
        </div>}
        <small className="ocd-legend">{board ? <><span><b className="ocd-s-ready" />Ready {board.ready}</span><span><b className="ocd-s-occupied" />Occupied {board.occupied}</span><span><b className="ocd-s-dirty" />Dirty {board.dirty}</span><span><b className="ocd-s-blocked" />Blocked {board.blocked}</span></> : "Room status unavailable"}</small>
      </article>
    </section>

    <div className="ocd-grid">
      <section className="ocd-card" aria-labelledby="ocd-health-title">
        <header className="ocd-card-head"><div><h4 id="ocd-health-title">Department health</h4><p>Open work and overdue items per owning team.</p></div></header>
        <ul className="ocd-health">
          {health.map(item => {
            const Icon = item.icon;
            const chip = item.chip && item.chip.value != null ? (item.chip.value > 0 ? { text: `${item.chip.value} ${item.chip.label}`, tone: "warn" } : { text: "On track", tone: "ok" }) : null;
            return <li key={item.key}>
              <span className="ocd-health-icon"><Icon size={15} aria-hidden="true" /></span>
              <div className="ocd-health-copy">
                <button type="button" className="ocd-link" onClick={() => onNavigate(item.destination)}>{item.label}</button>
                <small>{item.at ? `Updated ${clock(item.at, zone)}` : "Unavailable"}</small>
              </div>
              <span className="ocd-health-value"><b className="ocd-num">{count(item.value)}</b><small>open {item.unit}</small></span>
              {chip && <b className={`ocd-tone ocd-tone-${chip.tone}`}>{chip.text}</b>}
            </li>;
          })}
        </ul>
      </section>

      <section className="ocd-card" aria-labelledby="ocd-stock-title">
        <header className="ocd-card-head"><div><h4 id="ocd-stock-title">Low-stock supplies</h4><p>{stock ? `${stock.low} at or below reorder point · Hotel Supplies owns replenishment.` : "Supply levels unavailable."}</p></div><Package size={18} aria-hidden="true" /></header>
        {!stock ? <p className="ocd-empty">Unavailable</p> : stock.lowStock.length === 0 ? <p className="ocd-empty">No supplies at or below reorder point.</p> : <ul className="ocd-stock">
          {stock.lowStock.map(item => <li key={item.id}>
            <div className="ocd-stock-copy"><strong>{item.name}</strong><small>Reorder point {item.reorderPoint} {item.unit}</small></div>
            <div className="ocd-meter ocd-meter-thin" aria-hidden="true"><i className="ocd-meter-warn" style={{ width: `${item.reorderPoint > 0 ? percent(item.quantity, item.reorderPoint) : 0}%` }} /></div>
            <b className="ocd-num">{item.quantity} {item.unit}</b>
          </li>)}
          {stock.low > stock.lowStock.length && <li className="ocd-more">Showing the first {stock.lowStock.length} of {stock.low} supplies.</li>}
        </ul>}
      </section>
    </div>

    <section className="ocd-decisions" aria-labelledby="ocd-decisions-title">
      <header className="ocd-card-head">
        <div><h4 id="ocd-decisions-title">Requires your decision</h4><p>{openDecisions} Owner-level items. Department teams keep execution.</p></div>
        <div className="ocd-segment" role="group" aria-label="Filter decisions">
          <button type="button" aria-pressed={focus === "all"} onClick={() => setFocus("all")}>All</button>
          <button type="button" aria-pressed={focus === "high"} onClick={() => setFocus("high")}>High priority</button>
        </div>
      </header>
      <ul className="ocd-decision-list">
        {visibleDecisions.map(item => <li className={`ocd-decision ocd-decision-${item.severity}${item.count === 0 ? " is-clear" : ""}`} key={item.id}>
          <span className="ocd-decision-icon">{item.id === "approvals" ? <ClipboardCheck size={16} aria-hidden="true" /> : item.id === "maintenance" ? <Wrench size={16} aria-hidden="true" /> : <TrendingUp size={16} aria-hidden="true" />}</span>
          <div className="ocd-decision-copy"><strong>{item.label}</strong><small>{item.detail}</small></div>
          <b className="ocd-num">{count(item.count)}</b>
          <button type="button" className="ocd-link" onClick={() => onNavigate(item.destination)}>{item.action} <ArrowUpRight size={13} aria-hidden="true" /></button>
        </li>)}
      </ul>
    </section>

    <div className="ocd-grid ocd-grid-3">
      <section className="ocd-card" aria-labelledby="ocd-forecast-title">
        <header className="ocd-card-head"><div><h4 id="ocd-forecast-title">High-occupancy days</h4><p>From the current occupancy forecast.</p></div><TrendingUp size={18} aria-hidden="true" /></header>
        {!data ? null : !alerts ? <p className="ocd-empty">Occupancy forecast unavailable</p> : alerts.length === 0 ? <p className="ocd-empty">No high-risk occupancy days in the current forecast. Nothing needs extra planning.</p> : <ul className="ocd-alerts">
          {alerts.map(alert => <li key={alert.date}>
            <button type="button" className="ocd-link" onClick={() => onNavigate("forecast")}>{shortDate(alert.date)}</button>
            <div className="ocd-meter ocd-meter-thin" aria-hidden="true"><i style={{ width: `${Math.min(100, alert.occupancy)}%` }} /></div>
            <b className="ocd-num">{Math.round(alert.occupancy)}%</b>
            <small>{alert.quality} data · {clock(alert.generatedAt, zone)}</small>
          </li>)}
        </ul>}
      </section>

      <section className="ocd-card" aria-labelledby="ocd-service-title">
        <header className="ocd-card-head"><div><h4 id="ocd-service-title">Arrivals and departures</h4><p>Remaining today; readiness is owned by Front Desk.</p></div><CalendarDays size={18} aria-hidden="true" /></header>
        {!board ? <p className="ocd-empty">Unavailable</p> : <dl className="ocd-service">
          <div><dt><button type="button" className="ocd-link" onClick={() => onNavigate("arrivals")}>Arrivals</button></dt><dd className="ocd-num">{board.arrivalRemaining} <em>of {board.arrivalTotal}</em></dd><small>{board.arrivalTotal - board.arrivalRemaining} already arrived</small></div>
          <div><dt><button type="button" className="ocd-link" onClick={() => onNavigate("departures")}>Departures</button></dt><dd className="ocd-num">{board.departureRemaining} <em>of {board.departureTotal}</em></dd><small>{board.departureTotal - board.departureRemaining} already checked out</small></div>
        </dl>}
      </section>

      <section className="ocd-card" aria-labelledby="ocd-finance-title">
        <header className="ocd-card-head"><div><h4 id="ocd-finance-title">Financial position</h4><p>{money?.date ? `Operating date ${prettyDate(money.date)}` : data?.money.at ? "Operating day has not been activated." : "Financial snapshot unavailable."}</p></div><Wallet size={18} aria-hidden="true" /></header>
        <dl className="ocd-finance">
          <div><dt><button type="button" className="ocd-link" onClick={() => onNavigate("finance")}>Settled collections</button></dt><dd>{moneyText(money?.received)}</dd></div>
          <div><dt><button type="button" className="ocd-link" onClick={() => onNavigate("finance")}>Outstanding folio balance</button></dt><dd>{moneyText(money?.outstanding)}</dd></div>
        </dl>
        <p className="ocd-note"><ShieldCheck size={14} aria-hidden="true" /> Read-only here. Front Desk collects payments; the day-close Manager corrects folios within your limit and reconciles drawers; Finance pays refunds.</p>
      </section>
    </div>
  </div>;
}
