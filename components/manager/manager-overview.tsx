"use client";
import { HavenToday } from "@/components/front-desk/haven-today";
import type { DeskControls } from "@/components/front-desk/haven-desk";
import type { ReservationQueue } from "@/lib/reservation-workspace";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis } from "recharts";
import { Activity, BedDouble, CalendarDays, ChevronDown, CircleDollarSign, ClipboardCheck, FileText, LogIn, LogOut, Plus, QrCode, ReceiptText, Scale, TrendingUp, Wrench } from "lucide-react";
import { HavenActionItem } from "@/components/ui/haven-action-item";
import { CHART_GRID, CHART_OCCUPANCY } from "@/lib/chart-tokens";
import type { DashboardData, Role } from "@/lib/types";
import { canOpenSection } from "@/config/role-navigation";
import { PageHeader } from "@/components/ui/Navigation";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { type Section, label, peso } from "./manager-dashboard-shared";
 // Role-based Overview composition (exported for the jsdom composition test;
// the dashboard itself uses it internally).
export function Overview({ data, setSection, allowed, role, onScan, onOpenRack, onNewReservation, onReport, desk }: { onReport?: () => void; desk?: DeskControls; data: DashboardData; setSection: (s: Section) => void; allowed: Section[]; role: Role; onScan: () => void; onOpenRack?: (view: "board" | ReservationQueue, tab: ReservationQueue) => void; onNewReservation?: () => void; }) {
  const m = data.metrics;
  if (role === "front_desk") {
    return <HavenToday data={data} desk={desk} allowed={allowed} navigate={setSection} scan={onScan} report={onReport}
      create={onNewReservation ?? (() => setSection("reservations"))}
      queue={tab => onOpenRack ? onOpenRack(tab, tab) : setSection("reservations")}
      rack={() => onOpenRack ? onOpenRack("board", "arrivals") : setSection("room_rack")} />;
  }
  const canUseRack = allowed.includes("reservations") && allowed.includes("rooms"); const openRooms = () => ((canUseRack && onOpenRack) ? onOpenRack("board", "arrivals") : setSection("rooms")); const trend = data.occupancyTrend; const delta = trend.length > 1 ? trend[trend.length - 1].occupancy - trend[0].occupancy : 0; const cards: { label: string; value: string | number; hint: string; icon: typeof CalendarDays; action?: () => void }[] = role === "manager" ? [{ label: "Occupancy today", value: `${m.occupancy}%`, hint: `Live room rack · ${m.inHouse} in-house guests`, icon: BedDouble }, { label: "Arrivals / departures", value: `${m.arrivals} / ${m.departures}`, hint: `${m.unassignedArrivals} arrivals unassigned`, icon: CalendarDays }, { label: "Rooms ready", value: m.availableRooms, hint: `${m.dirtyRooms} dirty · ${m.outOfServiceRooms} out of service`, icon: BedDouble }, { label: "Pending approvals", value: m.pendingApprovals, hint: `${m.escalatedIssues} escalated guest issues`, icon: ClipboardCheck }, { label: "Critical Maintenance", value: m.criticalMaintenance, hint: `${m.openMaintenance} open work orders`, icon: Wrench }, { label: "Overdue workload", value: m.overdueHousekeeping + m.overdueRequests, hint: `${m.overdueHousekeeping} Housekeeping · ${m.overdueRequests} requests`, icon: Activity }, { label: "Collections today", value: peso(m.collectionsToday), hint: `${peso(m.depositsReceived)} deposits`, icon: CircleDollarSign }, { label: "Outstanding balances", value: peso(m.outstandingBalances), hint: `${peso(m.refundSummary)} refunds today`, icon: ReceiptText }] : [{ label: "Occupancy", value: `${m.occupancy}%`, hint: "Live room status across all rooms", icon: BedDouble }, { label: "Arrivals today", value: m.arrivals, hint: "Expected check-ins", icon: CalendarDays }, { label: "Departures", value: m.departures, hint: "Due to check out", icon: LogOut }, { label: "Payments applied to folios", value: peso(m.revenue), hint: "Current folio balances", icon: CircleDollarSign }]; return <>
    <PageHeader
      variant="default"
      eyebrow={role === "manager" ? "Management command center" : "Operations overview"}
      title={role === "manager" ? "What is at risk right now?" : "Here's what's happening today."}
      subtitle={role === "manager" ? "Cross-department exceptions, readiness, workload, and authorized summaries." : "Everything your team needs for a smooth shift."}
      actions={<>
        <button className="btn btn-soft" onClick={onScan}>
          <QrCode size={17} /> <span>Scan QR</span>
        </button>
        {role === "manager" && <Link className="btn btn-soft" href="/breakfast-service">Breakfast service</Link>}
        {allowed.includes("reservations") && <button className="btn btn-accent" onClick={() => (onNewReservation ? onNewReservation() : setSection("reservations"))}>
          <Plus size={17} /> <span>New reservation</span>
        </button>}
      </>}
    />
    <div className="metric-grid">
      {cards.map(({ label: txt, value, hint, icon: Icon, action }) => {
        const className = "metric-card";
        const content = <><div><span>{txt}</span><b>{value}</b><small>{hint}</small></div><i><Icon size={21} aria-hidden="true" /></i></>;
        return action
          ? <button type="button" key={txt} className={`${className} metric-queue-action`} onClick={action}>{content}</button>
          : <article key={txt} className={className}>{content}</article>;
      })}
    </div>
    <div className={`dashboard-grid overview-role-${role}`}>
      {role === "manager" ? <article className="panel chart-panel">
        <div className="panel-heading">
          <div>
            <h3>Booked occupancy this week</h3>
            <p>Rooms with a stay covering each night, from reservation stay dates</p>
          </div>
          <span className="trend">
            {delta >= 0 ? "+" : ""}
            {delta}%
          </span>
        </div>
        <ResponsiveContainer width="100%" height={240}>
          <AreaChart data={data.occupancyTrend}>
            <defs>
              <linearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={CHART_OCCUPANCY} stopOpacity={0.28} />
                <stop offset="95%" stopColor={CHART_OCCUPANCY} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={CHART_GRID} />
            <XAxis dataKey="day" axisLine={false} tickLine={false} />
            <Tooltip />
            <Area type="monotone" dataKey="occupancy" stroke={CHART_OCCUPANCY} strokeWidth={2.5} fill="url(#fill)" />
          </AreaChart>
        </ResponsiveContainer>
      </article> : null}
      <article className="panel room-mix">
        <div className="panel-heading">
          <div>
            <h3>Room status</h3>
            <p>Live inventory at a glance</p>
          </div>
        </div>
        <div className="donut-wrap">
          <ResponsiveContainer width="52%" height={190}>
            <PieChart>
              <Pie data={data.roomMix} innerRadius={58} outerRadius={78} paddingAngle={3} dataKey="value">
                {data.roomMix.map(x => <Cell key={x.name} fill={x.color} />)}
              </Pie>
            </PieChart>
          </ResponsiveContainer>
          <div>
            {data.roomMix.map(x => <p key={x.name}>
              <i style={{ background: x.color }} />
              <span>{x.name}</span>
              <b>{x.value}</b>
            </p>)}
          </div>
        </div>
      </article>
      {allowed.includes("reservations") ? <article className="panel arrivals">
        <div className="panel-heading">
          <div>
            <h3>Recent reservations</h3>
            <p>Latest guest activity</p>
          </div>
          <button type="button" onClick={() => (onOpenRack && canOpenSection(allowed, "room_rack") ? onOpenRack("all", "all") : setSection("reservations"))}>
            View all
          </button>
        </div>
        {data.recentReservations.map(r => <div className="arrival-row" key={r.id}>
          <span className="avatar">
            {String(r.guest_name).split(" ").map(x => x[0]).join("")}
          </span>
          <div>
            <b>{r.guest_name}</b>
            <small>
              {r.room_type} {r.check_in}
            </small>
          </div>
          <StatusBadge status={String(r.status)} label={label(r.status)} />
        </div>)}
      </article> : <article className="panel room-activity-panel">
        <div className="panel-heading">
          <div>
            <h3>Room readiness activity</h3>
            <p>
              Live room states requiring attention
            </p>
          </div>
          <button onClick={openRooms}>View rooms</button>
        </div>
        {<div className="haven-action-list">{data.roomMix.filter(item => item.name !== "Available").map(item => <HavenActionItem key={item.name} icon={BedDouble} tone="amber" title={<>{item.value} {item.name.toLowerCase()} rooms</>} description="Open the room inventory for details" quiet={item.value === 0} onAction={openRooms} />)}</div>}</article>}
      <article className="panel panel-needs-attention">
        <div className="panel-heading">
          <div>
            <h3>{role === "manager" ? "Decisions & exceptions" : "Needs attention"}</h3>
            <p>{role === "manager" ? "Items waiting on management authority" : "Priority actions for this shift"}</p>
          </div>
        </div>
        <div className="haven-action-list">
          {allowed.includes("housekeeping_tasks") && <HavenActionItem icon={ClipboardCheck} tone="amber" title={<>{m.openTasks} housekeeping tasks</>} description="Open room-care work" quiet={m.openTasks === 0} onAction={() => setSection("housekeeping_tasks")} />}
          {allowed.includes("rooms") && <HavenActionItem icon={BedDouble} tone="green" title={<>{m.availableRooms} rooms ready</>} description="Available for assignment now" quiet={m.availableRooms === 0} onAction={openRooms} />}
          {allowed.includes("maintenance_orders") && <HavenActionItem icon={Wrench} tone="rose" title="Maintenance work orders" description="Review open repair priorities" onAction={() => setSection("maintenance_orders")} />}
          {allowed.includes("approvals") && <HavenActionItem icon={ClipboardCheck} tone="rose" title={<>{m.pendingApprovals} pending approvals</>} description={<>{m.escalatedIssues} escalated guest issue{m.escalatedIssues === 1 ? "" : "s"}</>} quiet={m.pendingApprovals === 0} onAction={() => setSection("approvals")} />}
          {allowed.includes("insights") && <HavenActionItem icon={TrendingUp} tone="info" title="Predictive Analytics" description="Demand, staffing, and maintenance forecasts" onAction={() => setSection("insights")} />}
          {allowed.includes("reconciliation") && <HavenActionItem icon={Scale} tone="neutral" title="Drawer & refund review" description="Cash drawer variances and refunds sent to Finance" onAction={() => setSection("reconciliation")} />}
          {allowed.includes("documents") && <HavenActionItem icon={FileText} tone="neutral" title="Financial documents" description="Issued receipts and folio statements" onAction={() => setSection("documents")} />}
        </div>
      </article>
    </div>
  </>;
}
export function NewReservationMenu({ onNew, onWalkIn }: { onNew: () => void; onWalkIn: () => void; }) {
  const [open, setOpen] = useState(false); const ref = useRef<HTMLDivElement>(null); const triggerRef = useRef<HTMLButtonElement>(null); const itemRefs = useRef<Array<HTMLButtonElement | null>>([]); const openMenu = (itemIndex: number) => { setOpen(true); requestAnimationFrame(() => itemRefs.current[itemIndex]?.focus()); }; const closeMenu = (restoreFocus = false) => { setOpen(false); if (restoreFocus) requestAnimationFrame(() => triggerRef.current?.focus()); }; const handleTriggerKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => { if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); openMenu(event.key === "ArrowDown" ? 0 : 1); } else if (event.key === "Escape" && open) { event.preventDefault(); closeMenu(true); } }; const handleMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => { const currentIndex = itemRefs.current.indexOf(document.activeElement as HTMLButtonElement); if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); const direction = event.key === "ArrowDown" ? 1 : -1; const nextIndex = (currentIndex + direction + itemRefs.current.length) % itemRefs.current.length; itemRefs.current[nextIndex]?.focus(); } else if (event.key === "Home" || event.key === "End") { event.preventDefault(); itemRefs.current[event.key === "Home" ? 0 : itemRefs.current.length - 1]?.focus(); } else if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); closeMenu(true); } else if (event.key === "Tab") setOpen(false); }; useEffect(() => { if (!open) return; const outside = (event: PointerEvent) => { if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false); }; document.addEventListener("pointerdown", outside); return () => document.removeEventListener("pointerdown", outside); }, [open]); return <div className="new-reservation-menu" ref={ref}>
    <button ref={triggerRef} type="button" className="btn btn-accent" aria-haspopup="menu" aria-expanded={open} aria-controls="new-reservation-actions" onKeyDown={handleTriggerKeyDown} onClick={() => setOpen(value => !value)}>
      <Plus size={17} /> New reservation{" "}
      <ChevronDown size={15} className="menu-chevron" />
    </button>
    {open && <div className="popover-gap">
      <div id="new-reservation-actions" className="new-reservation-popover" role="menu" aria-label="Create a reservation" onKeyDown={handleMenuKeyDown}>
        <button ref={node => { itemRefs.current[0] = node; }} type="button" role="menuitem" onClick={() => { setOpen(false); onNew(); }}>
          <CalendarDays size={16} />
          <span>
            <b>New reservation</b>
            <small>Front desk or phone booking for future dates</small>
          </span>
        </button>
        <button ref={node => { itemRefs.current[1] = node; }} type="button" role="menuitem" onClick={() => { setOpen(false); onWalkIn(); }}>
          <LogIn size={16} />
          <span>
            <b>Walk-in guest</b>
            <small>Guest at the desk, checking in today</small>
          </span>
        </button>
      </div>
    </div>}
  </div>;
}
