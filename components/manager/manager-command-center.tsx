import { useState, type ReactNode } from "react";
import {
  BedDouble, Bell, Boxes, Car, ChartNoAxesColumn, ClipboardCheck, DoorOpen, FileText,
  ListChecks, LogIn, LogOut, Package, QrCode, RefreshCw, TrendingUp, Wallet, Wrench, type LucideIcon,
} from "lucide-react";
import type { CommandCenterData } from "@/lib/command-center";
import type { FrontDeskToday } from "@/lib/front-desk-today";
import type { ManagerOutlook } from "@/lib/manager-outlook";
import type { CommandDestination, Snapshot } from "./hotel-command-center";
import { DashboardLead, DashboardSwitch, DashboardTimeline, type DashboardView } from "@/components/shared/dashboard-views";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { managerEvents, boardEvents } from "./dashboard-schedule";
import { ModuleSummaryCards } from "./module-summary-cards";
import { ManagerAgenda } from "./manager-agenda";
import { ManagerOutlookView, Week } from "./manager-outlook-panel";
import "./staff-inbox.css";
import "./manager-command-center.css";

export type Navigate = (destination: CommandDestination, id?: string) => void;
type Props = {
  data: CommandCenterData | null; error: boolean; busy: boolean;
  agenda: Snapshot<FrontDeskToday>; outlook: Snapshot<ManagerOutlook>;
  onRefresh: () => void; onNavigate: Navigate; onScan?: () => void; onHandover?: () => void;
};

const amount = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });
const monthDay = new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", timeZone: "UTC" });
const date = (value: string) => new Intl.DateTimeFormat("en-PH", { dateStyle: "full", timeZone: "UTC" }).format(new Date(value + "T00:00:00Z"));
const time = (value: string | number, zone: string) => new Intl.DateTimeFormat("en-PH", { hour: "numeric", minute: "2-digit", timeZone: zone }).format(new Date(value));

function Summary({ data, today, navigate }: { data: CommandCenterData; today: FrontDeskToday | null; navigate: Navigate }) {
  const board = data.board.data;
  const short = today?.roomTypes.find(row => row.ready < row.arrivals);
  const occupancy = board?.serviceable ? Math.round(board.occupied / board.serviceable * 100) + "%" : "—";
  return <ModuleSummaryCards layout="workload" ariaLabel="Hotel snapshot" onSelect={target => {
    if (target === "available") navigate("rooms", "available");
    else if (target === "rooms" || target === "arrivals" || target === "departures") navigate(target);
  }} cards={[
    { label: "Occupancy", value: occupancy, icon: BedDouble, queue: "rooms", tone: "active",
      hint: !board ? "Unavailable" : !board.serviceable ? "No serviceable rooms" : board.occupied + " of " + board.serviceable + " serviceable rooms" },
    { label: "Arrivals left", value: board?.arrivalRemaining ?? "—", icon: LogIn, queue: "arrivals", tone: "today",
      hint: !board ? "Unavailable" : board.arrivalTotal ? (board.arrivalTotal - board.arrivalRemaining) + " of " + board.arrivalTotal + " arrived" : "No arrivals scheduled" },
    { label: "Departures left", value: board?.departureRemaining ?? "—", icon: LogOut, queue: "departures", tone: "today",
      hint: !board ? "Unavailable" : board.departureTotal ? (board.departureTotal - board.departureRemaining) + " of " + board.departureTotal + " checked out today" : "No departures scheduled" },
    { label: "Available now", value: board?.ready ?? "—", icon: DoorOpen, queue: "available", tone: short ? "attention" : "done",
      hint: !board ? "Unavailable" : short ? short.type + " · " + (short.arrivals - short.ready) + " short for arrivals" : board.dirty + " need cleaning · " + board.blocked + " blocked" },
  ]} />;
}

const filters = ["All", "Urgent", "Decisions", "Follow-ups"] as const;
type Priority = {
  label: string; group: Exclude<typeof filters[number], "All">; count: number | null | undefined;
  icon: LucideIcon; context: string; action: string; target: CommandDestination;
};

function priorities(data: CommandCenterData) {
  const work = data.work.data, stock = data.stock.data, alerts = data.alerts.data;
  const shortageCount = stock && !stock.shortageCount && stock.unknownCount > 0 ? null : stock?.shortageCount;
  const highNights = alerts?.map(a => monthDay.format(new Date(a.date)) + " · " + Math.round(a.occupancy) + "% (" + a.quality + " data)");
  const items: Priority[] = [
    { label: "Critical maintenance", group: "Urgent", count: work?.criticalMaintenance, icon: Wrench, context: "Maintenance · Work orders", action: "Review orders", target: "maintenance" },
    { label: "Overdue guest requests", group: "Urgent", count: work?.overdueRequests, icon: Bell, context: "Front Desk · Housekeeping", action: "Review requests", target: "requests" },
    { label: "Awaiting your approval", group: "Decisions", count: data.approvals.data, icon: ClipboardCheck, context: "Manager decisions", action: "Review approvals", target: "approvals" },
    { label: "Rooms to inspect", group: "Decisions", count: data.board.data?.toInspect, icon: ClipboardCheck, context: "Housekeeping · Not ready until you inspect", action: "Inspect rooms", target: "housekeeping" },
    { label: "Overdue housekeeping", group: "Follow-ups", count: work?.overdueHousekeeping, icon: BedDouble, context: "Housekeeping · Turnover tasks", action: "Review tasks", target: "housekeeping" },
    { label: "At or below reorder point", group: "Follow-ups", count: stock?.low, icon: Boxes, context: "Hotel supplies · Current stock", action: "Review stock", target: "stock" },
    { label: "Predicted shortages", group: "Follow-ups", count: shortageCount, icon: Package, context: "Next 3 days · Based on average use", action: "Review stock", target: "stock" },
    { label: "High occupancy forecast", group: "Follow-ups", count: alerts?.length, icon: TrendingUp,
      context: alerts?.length ? "Saved " + monthDay.format(new Date(alerts[0].issuedOn)) + " · " + time(alerts[0].generatedAt, data.zone) + " · " + highNights?.join(", ") : "Saved forecast", action: "Open forecast", target: "forecast" },
  ];
  return items;
}

function Priorities({ data, items, navigate }: { data: CommandCenterData; items: Priority[]; navigate: Navigate }) {
  const [filter, setFilter] = useState<typeof filters[number]>("All");
  const [expanded, setExpanded] = useState(false);
  const [cleared, setCleared] = useState(false);
  const stock = data.stock.data;
  const scoped = items.filter(item => filter === "All" || filter === item.group);
  const active = scoped.filter(item => item.count);
  const canExpand = filter === "All" && active.length > 3;
  const visible = canExpand && !expanded ? active.slice(0, 3) : active;
  const unavailable = scoped.filter(item => item.count == null);
  const clear = scoped.filter(item => item.count === 0);
  const unknown = filter === "All" || filter === "Follow-ups" ? stock?.unknownCount : 0;
  return <section className="si-box" aria-label="Manager priorities">
    <div className="si-heading"><h2><ListChecks size={19} />Manager priorities</h2>
      <span className="hb-caption" role="status">{active.length} {active.length === 1 ? "area needs" : "areas need"} attention</span>
    </div>
    <div className="hb-filter"><SlidingRail active={filter} scrollControls role="group" aria-label="Filter by priority">
      {filters.map(item => <button type="button" key={item} aria-pressed={filter === item} onClick={() => { setFilter(item); setCleared(false); setExpanded(false); }}>{item}</button>)}
    </SlidingRail></div>
    {!active.length && <p className="hb-note">{unavailable.length || unknown ? "No issues confirmed in available data." : "All clear for this view."}</p>}
    {[...visible, ...(cleared ? clear : [])].map(({ icon: Icon, label, count, context, target, action, group }, index) =>
      <div className="hb-row" key={label}>
        <span className="hb-icon" data-tone={!count ? "good" : group === "Urgent" ? "risk" : undefined}><Icon size={18} aria-hidden /></span>
        <div className="hb-copy"><strong>{label} · {count}</strong>
          <small>{!count ? "Clear" : group === "Urgent" ? <b className="hb-risk">Urgent · </b> : null}{count ? context : ""}</small></div>
        <button className={"si-button" + (!index && count ? " primary" : "")} type="button" onClick={() => navigate(target)}>{action}</button>
      </div>)}
    {unavailable.length > 0 && <p className="hb-note">Unavailable · {unavailable.map(item => item.label).join(", ")}</p>}
    {!!unknown && <p className="hb-note">No consumption estimate for {unknown} {unknown === 1 ? "item" : "items"}.</p>}
    {(canExpand || clear.length > 0) && <footer className="hb-foot">
      {canExpand && <button type="button" className="si-button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? "Show top 3" : "Show all priorities (" + active.length + ")"}</button>}
      {clear.length > 0 && <button type="button" className="si-button" aria-expanded={cleared} onClick={() => setCleared(!cleared)}>{cleared ? "Hide" : "Show"} cleared ({clear.length})</button>}
    </footer>}
  </section>;
}

const requestUnit = (items?: number | null) => items == null ? "Open requests" : `Open requests · ${items} ${items === 1 ? "item" : "items"}`;

function Departments({ data, navigate }: { data: CommandCenterData; navigate: Navigate }) {
  const work = data.work.data;
  const rows = [
    { key: "housekeeping", label: "Housekeeping", count: work?.housekeeping, icon: BedDouble, unit: "Open tasks" },
    { key: "maintenance", label: "Maintenance", count: work?.maintenance, icon: Wrench, unit: "Open orders" },
    { key: "requests", label: "Guest services", count: work?.requests, icon: Bell, unit: requestUnit(work?.requestItems) },
    { key: "transport", label: "Transportation", count: work?.trips, icon: Car, unit: "Pickup requests today" },
  ] as const;
  return <section className="si-box" aria-label="Department queues">
    <div className="si-heading"><h2><ChartNoAxesColumn size={18} />Department queues</h2></div>
    {rows.map(({ key, label, count, icon: Icon, unit }) => {
      const at = work?.freshness[key];
      return <button type="button" key={key} className="hb-team" onClick={() => navigate(key)}>
        <Icon size={18} aria-hidden /><span className="hb-copy"><strong>{label}</strong>
          <small>{count == null ? "Unavailable" : unit + (at ? " · " + time(at, data.zone) : "")}</small>
        </span><b>{count ?? "—"}</b></button>;
    })}
  </section>;
}

function Financial({ money, navigate }: { money: CommandCenterData["money"]; navigate: Navigate }) {
  const value = (n: number | null | undefined) => n != null ? amount.format(n) : money.at && !money.data ? "Not activated" : "Unavailable";
  return <section className="si-box" aria-label="Financial snapshot">
    <div className="si-heading"><h2><Wallet size={18} />Financial snapshot</h2></div>
    <div className="hb-money">
      <small>{money.data?.date ? "Operating day · " + date(money.data.date) : money.at ? "No active operating day" : "Operating day unavailable"}</small>
      <span>Settled collections<strong>{value(money.data?.received)}</strong></span>
      <span>Outstanding folio balance<strong>{value(money.data?.outstanding)}</strong></span>
      <button type="button" className="si-button" onClick={() => navigate("finance")}>Review night audit</button>
    </div>
  </section>;
}

function Notice({ children, retry }: { children: ReactNode; retry?: () => void }) {
  return <div className="si-box hb-notice" role="alert">{children}
    {retry && <button className="si-button" type="button" onClick={retry}>Try again</button>}
  </div>;
}

export default function ManagerCommandCenter({ data, error, busy, agenda, outlook, onRefresh, onNavigate, onScan, onHandover }: Props) {
  const [view, setView] = useState<DashboardView>("brief");
  const zone = data?.zone ?? "Asia/Manila";
  const today = agenda.data;
  const week = outlook.data;
  const day = data?.today ?? today?.today ?? week?.today;
  const boardAt = data?.board.at;
  const retry = busy ? undefined : onRefresh;
  const finance = data && <Financial money={data.money} navigate={onNavigate} />;
  const items = data ? priorities(data) : [];
  const first = items.find(item => item.count);
  const lead = first ? <DashboardLead label={first.group + " · " + first.count} title={first.label} icon={first.icon}
    action={first.action} onOpen={() => onNavigate(first.target)}>{first.context}</DashboardLead>
    : <DashboardLead label="Shift overview" title={items.some(i => i.count == null) ? "Some checks unavailable" : "No outstanding priorities"}
      icon={ClipboardCheck} action="Review rooms" onOpen={() => onNavigate("rooms")}>Check room readiness for the next arrivals.</DashboardLead>;
  const openPlan = (target: "forecast" | "handover") => target === "forecast" ? onNavigate("forecast") : onHandover?.();
  const updated = outlook.at ? time(outlook.at, zone) : undefined;
  const summary = data && <Summary data={data} today={!error && !agenda.error && today?.today === day ? today : null} navigate={onNavigate} />;
  return <div className="si-workspace hb" aria-busy={busy}>
    <header className="si-title">
      <h1 className="sr-only">Manager dashboard</h1>
      <DashboardSwitch value={view} onChange={setView}/><small>{day ? date(day) + " · " + zone : "Manager dashboard"}{boardAt && " · Rooms updated " + time(boardAt, zone)}</small>
      <div className="si-actions">
        <button type="button" className="si-button" onClick={() => onNavigate("reports")}><FileText size={16} />Reports</button>
        {onScan && <button type="button" className="si-button" onClick={onScan}><QrCode size={16} />Scan QR</button>}
        <button type="button" className="si-button" disabled={busy} onClick={onRefresh}><RefreshCw size={16} />{busy ? "Refreshing…" : "Refresh"}</button>
      </div>
    </header>
    {error && <Notice retry={retry}>{data ? "Refresh failed. Showing the last successful snapshot." : "Hotel operations could not be loaded."}</Notice>}
    {data && !data.board.data && <p className="hb-note" role="status">Room and reservation data is unavailable. Refresh to retry.</p>}
    {agenda.error && <Notice retry={retry}>Today’s agenda could not be updated.{today && " Showing the last successful agenda."}</Notice>}
    {today && today.today !== day && <Notice retry={retry}>The agenda and hotel snapshot cover different dates. Refresh to align them.</Notice>}
    {outlook.error && <Notice retry={retry}>The week ahead is temporarily unavailable.{week && " Showing the last successful plan."}</Notice>}
    {week && week.today !== day && <Notice retry={retry}>The weekly plan starts on a different hotel date. Refresh to align the dates.</Notice>}
    {view === "timeline" && (today || data) && <DashboardTimeline
      title={today?.today === day ? "Today’s schedule" : "Next arrivals and departures"}
      items={today && today.today === day ? managerEvents(today, onNavigate) : boardEvents(data?.board.data ?? null, onNavigate)}
      empty={today?.today === day ? "No scheduled arrivals, departures or transfers."
        : data?.board.data ? "No remaining arrivals or departures." : "Agenda unavailable."} />}
    {view === "brief" && data && (week ? <div className="dash-pair hb-lead">
      <div className="dash-overview">{lead}{summary}</div>
      <Week data={week} updated={updated} onOpen={openPlan}/>
    </div> : lead)}
    {data ? <>
      {(!week || view === "timeline") && summary}
      <div className="hb-split"><Priorities data={data} items={items} navigate={onNavigate} /><Departments data={data} navigate={onNavigate} /></div>
    </> : busy && <p className="si-box hb-note">Loading hotel operations…</p>}
    {today?.replaceRooms?.length ? <section className="si-box" aria-label="Rooms to replace">
      <div className="si-heading"><h2>Rooms to replace ({today.replaceRooms.length})</h2></div>
      <p className="hb-note">Maintenance blocked these rooms after they were assigned. Front Desk must choose another room.</p>
      {today.replaceRooms.map(row => <div className="hb-row" key={row.id}>
        <div className="hb-copy"><strong>{row.guestName}</strong><small>Room {row.roomNumber} · {row.reference}</small></div>
        <span className="hb-status" data-tone="risk">{row.checkIn === today.today ? "Arrives today" : "Arrives " + monthDay.format(new Date(row.checkIn))}</span>
        <button type="button" className="si-button" aria-label={"Open booking · " + row.guestName} onClick={() => onNavigate("arrivals", row.id)}>Open booking</button>
      </div>)}
    </section> : null}
    {today || data?.board.data ? <ManagerAgenda today={today} board={today && today.today !== day ? null : data?.board.data} navigate={onNavigate} />
      : agenda.busy && <p className="si-box hb-note">Loading today’s agenda…</p>}
    {week ? <ManagerOutlookView data={week} finance={finance} showWeek={!data || view === "timeline"} updated={updated} onOpen={openPlan} />
      : <>{outlook.busy && <p className="si-box hb-note">Loading the week ahead…</p>}{finance}</>}
  </div>;
}
