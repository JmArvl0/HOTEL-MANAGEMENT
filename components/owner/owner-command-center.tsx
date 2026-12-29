import { useState } from "react";
import { BedDouble, Bell, Car, ClipboardCheck, DoorOpen, FileText, LogIn, LogOut, RefreshCw, UserX, Wrench } from "lucide-react";
import type { CommandCenterData } from "@/lib/command-center";
import type { CommandDestination, Snapshot } from "@/components/manager/hotel-command-center";
import type { BusinessPerformance } from "@/lib/analytics/performance";
import { DashboardLead, DashboardSwitch, DashboardTimeline, type DashboardView } from "@/components/shared/dashboard-views";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { boardEvents } from "@/components/manager/dashboard-schedule";
import { ModuleSummaryCards } from "@/components/manager/module-summary-cards";
import { BusinessPerformanceView } from "./business-performance";
import { hotelDate, localTime, pesos, shortDate } from "./executive-display";
import "@/components/manager/staff-inbox.css";
import "./owner-command-center.css";

type Navigate = (destination: CommandDestination, detail?: string) => void;
type SectionProps = { data: CommandCenterData; navigate: Navigate };

function Authorization({ data, navigate }: SectionProps) {
  const count = data.approvals.data;
  return <DashboardLead label="Owner decisions" icon={ClipboardCheck} title={
    count == null ? "Owner approvals unavailable" : count === 0 ? "No pending authorizations"
      : count + (count === 1 ? " exception needs" : " exceptions need") + " your authorization"
    } action="Review exceptions" onOpen={() => navigate("approvals")}>
    {count == null ? "Refresh to check for escalations." : count ? "Review the Manager’s request. The department carries out your decision." : "Review previous decisions and their outcomes."}
  </DashboardLead>;
}

/** Says so when a day-close Manager was removed, turned off or moved, before the day needs closing. */
function DayCloseCover({ data, navigate }: SectionProps) {
  const cover = data.dayClose?.data;
  if (!cover || cover.active === 2) return null;
  return <section className="si-box he-authorization" aria-label="Day-close Managers">
    <span className="he-seal" data-tone="warn"><UserX size={21} aria-hidden /></span>
    <div>
      <h2>{cover.active ? "Only one day-close Manager is left" : cover.assigned ? "No assigned Manager can close the day" : "No day-close Manager is assigned"}</h2>
      <small>{cover.active ? "The other account was turned off or moved to another role." : "Until you assign two, only you can close the day, review cash drawers and correct bills."}</small>
    </div>
    <button type="button" className="si-button" onClick={() => navigate("rules")}>Assign Managers</button>
  </section>;
}

function Rooms({ data, navigate }: SectionProps) {
  const b = data.board.data;
  return <>
    <div className="he-title"><h2>Operations today</h2><small>
      {data.board.at ? "Room status · " + localTime(data.board.at, data.zone) : "Room status unavailable"}</small></div>
    {!b && <p className="he-message" role="status">Room and reservation data is unavailable. Refresh to retry.</p>}
    <ModuleSummaryCards ariaLabel="Hotel snapshot" layout="workload" onSelect={key => {
      if (key === "ready") navigate("rooms", "ready");
      else if (key === "rooms" || key === "arrivals" || key === "departures") navigate(key);
    }} cards={[
      { label: "Current room occupancy", icon: BedDouble, tone: "active", queue: "rooms",
        value: b?.serviceable ? Math.round(b.occupied / b.serviceable * 100) + "%" : "—",
        hint: !b ? "Unavailable" : b.serviceable ? b.occupied + " of " + b.serviceable + " rooms occupied right now" : "No serviceable rooms" },
      { label: "Arrivals left", icon: LogIn, tone: "today", queue: "arrivals", value: b?.arrivalRemaining ?? "—",
        hint: !b ? "Unavailable" : b.arrivalTotal ? b.arrivalTotal - b.arrivalRemaining + " of " + b.arrivalTotal + " arrived" : "None scheduled" },
      { label: "Departures left", icon: LogOut, tone: "today", queue: "departures", value: b?.departureRemaining ?? "—",
        hint: !b ? "Unavailable" : b.departureTotal ? b.departureTotal - b.departureRemaining + " of " + b.departureTotal + " checked out" : "None scheduled" },
      { label: "Rooms ready", icon: DoorOpen, tone: "done", queue: "ready", value: b?.ready ?? "—",
        hint: b ? b.dirty + " need cleaning · " + b.blocked + " blocked" : "Unavailable" },
    ]} />
  </>;
}

function Health({ data, navigate }: SectionProps) {
  const work = data.work.data;
  const rows = [
    { key: "housekeeping", name: "Housekeeping", value: work?.housekeeping, unit: "task", issues: work?.overdueHousekeeping, status: "overdue", icon: BedDouble },
    { key: "maintenance", name: "Maintenance", value: work?.maintenance, unit: "order", issues: work?.criticalMaintenance, status: "critical", icon: Wrench },
    { key: "requests", name: "Guest services", value: work?.requests, unit: "request", issues: work?.overdueRequests, status: "overdue", icon: Bell },
    { key: "transport", name: "Transportation", value: work?.trips, unit: "pickup request", issues: null, status: "", icon: Car },
  ] as const;
  return <section className="si-box">
    <header className="si-heading"><h2>Department health</h2><small>Open workload</small></header>
    <table className="he-table" aria-label="Department health">
      <thead><tr><th>Department</th><th>Open</th><th>Needs attention</th><th>Action</th></tr></thead>
      <tbody>{rows.map(({ key, name, value, unit, issues, status, icon: Icon }) => {
        const stamp = work?.freshness[key];
        return <tr key={key}>
          <th scope="row"><span><Icon aria-hidden size={17} />{name}</span><small>{stamp ? "Updated " + localTime(stamp, data.zone) : "Unavailable"}</small></th>
          <td>{value == null ? "—" : value + " " + unit + (value === 1 ? "" : "s")}</td>
          <td><span className={issues ? "he-risk" : ""}>{key === "transport" ? "—" : issues == null ? "Unavailable" : issues + " " + status}</span></td>
          <td><button type="button" className="si-button" aria-label={"Review " + name} onClick={() => navigate(key)}>Review</button></td>
        </tr>;
      })}</tbody>
    </table>
  </section>;
}

function Watch({ data, navigate }: SectionProps) {
  const [urgent, setUrgent] = useState(false);
  const orders = data.work.data?.criticalMaintenance, stock = data.stock.data, alerts = data.alerts.data;
  return <section className="si-box" aria-label="Operational watch">
    <header className="si-heading"><h2>Operational watch</h2>
      <SlidingRail active={urgent ? "urgent" : "all"} role="group" aria-label="Risk filter">
        <button type="button" aria-pressed={!urgent} onClick={() => setUrgent(false)}>All</button>
        <button type="button" aria-pressed={urgent} onClick={() => setUrgent(true)}>High priority</button>
      </SlidingRail>
    </header>
    <div className="he-watch">
      <div><strong>Critical maintenance</strong><small>{orders == null ? "Unavailable" : orders + " critical or urgent " + (orders === 1 ? "order" : "orders")}</small></div>
      <button type="button" className="si-button" onClick={() => navigate("maintenance", "critical")}>Open operations</button>
    </div>
    {!urgent && <>
      <div className="he-watch">
        <div><strong>Low-stock supplies</strong><small>{stock ? stock.low + " at or below reorder point" : "Supply levels unavailable"}</small></div>
        <button type="button" className="si-button" onClick={() => navigate("stock")}>Review supplies</button>
        {!!stock?.lowStock.length && <details><summary>Compare stock ({stock.lowStock.length} of {stock.low})</summary>
          {stock.lowStock.map(item => <div className="he-pair" key={item.id}>
            <div>{item.name}<small>Reorder point {item.reorderPoint} {item.unit}</small></div><b>{item.quantity} {item.unit}</b>
          </div>)}
        </details>}
      </div>
      <div className="he-watch">
        <div><strong>High occupancy forecast</strong><small>{!alerts ? "No usable forecast available" : alerts.length
          ? "Saved " + hotelDate(alerts[0].issuedOn) + " · " + localTime(alerts[0].generatedAt, data.zone)
          : "No high-risk occupancy days in saved estimates"}</small></div>
        <button type="button" className="si-button" onClick={() => navigate("forecast", "occupancy")}>View forecast</button>
        {!!alerts?.length && <div className="he-nights">{alerts.map(a => <span key={a.date}>{shortDate(a.date)} · <b>{Math.round(a.occupancy)}%</b> · {a.quality} data</span>)}</div>}
      </div>
    </>}
  </section>;
}

function Financial({ data, navigate }: SectionProps) {
  const { data: money, at } = data.money;
  const display = (value?: number | null) => money ? pesos(value, true) : at ? "Not activated" : "Unavailable";
  return <section className="si-box he-financial" aria-label="Financial position">
    <div><h2>Financial position</h2><small>{money?.date ? "Operating date · " + hotelDate(money.date) : at ? "No active operating day" : "Operating date unavailable"}</small></div>
    <div><small>Settled collections</small><strong>{display(money?.received)}</strong></div>
    <div><small>Outstanding folio balance</small><strong>{display(money?.outstanding)}</strong></div>
    <button type="button" className="si-button" onClick={() => navigate("finance")}>Open Haven Money</button>
  </section>;
}

export default function OwnerCommandCenter({ data, performance, error, busy, onRefresh, onNavigate }: {
  data: CommandCenterData | null; performance: Snapshot<BusinessPerformance>;
  error: boolean; busy: boolean; onRefresh: () => void; onNavigate: Navigate;
}) {
  const [view, setView] = useState<DashboardView>("brief");
  const business = performance.data;
  const rooms = data && <Rooms data={data} navigate={onNavigate} />;
  const lead = view === "brief" && data && <div className="dash-overview">
    <Authorization data={data} navigate={onNavigate} />
    {rooms}
  </div>;
  const today = data?.today ?? business?.today;
  const zone = data?.zone ?? "Asia/Manila";
  return <div className="si-workspace he" aria-busy={busy}>
    <header className="si-title">
      <h1 className="sr-only">Haven Executive</h1><DashboardSwitch value={view} onChange={setView}/><small>{today ? hotelDate(today) + " · " + zone : "Owner overview"} · Read-only</small>
      <div className="si-actions">
        {view === "timeline" && <button type="button" className="si-button" onClick={() => onNavigate("approvals")}><ClipboardCheck size={16}/>Review exceptions</button>}
        <button type="button" className="si-button" onClick={() => onNavigate("reports")}><FileText size={16} />Executive reports</button>
        <button type="button" className="si-button" onClick={onRefresh} disabled={busy}><RefreshCw size={16} />{busy ? "Refreshing…" : "Refresh"}</button>
      </div>
    </header>
    {(error || performance.error) && <div className="si-box he-feedback" role="alert">
      <div>{error && <p>Operations unavailable. {data && "Showing the last successful snapshot."}</p>}
        {performance.error && <p>Business performance is temporarily unavailable. {business && "Showing the last successful figures."}</p>}</div>
      <button type="button" className="si-button" disabled={busy} onClick={onRefresh}>Try again</button>
    </div>}
    {view === "timeline" && data && <DashboardTimeline title="Next arrivals and departures" items={boardEvents(data.board.data, onNavigate)}
      empty={data.board.data ? "No remaining arrivals or departures." : "Room schedule unavailable."}/>}
    {data ? <DayCloseCover data={data} navigate={onNavigate} /> : !error && <div className="si-box he-message">Checking owner authorizations…</div>}
    {business && business.today !== today && <p className="he-message" role="alert">The performance and operations dates differ. Refresh to align them.</p>}
    {!business && lead}
    {business ? <BusinessPerformanceView lead={lead} data={business} updated={performance.at ? localTime(performance.at, zone) : undefined}
      onOpen={tab => onNavigate("forecast", tab)} /> : !performance.error && <div className="he-loading" aria-label="Loading business performance">Loading business performance…</div>}
    {data && <>
      {view === "timeline" && rooms}
      <div className="he-split"><Health data={data} navigate={onNavigate} /><Watch data={data} navigate={onNavigate} /></div>
      <Financial data={data} navigate={onNavigate} />
    </>}
  </div>;
}
