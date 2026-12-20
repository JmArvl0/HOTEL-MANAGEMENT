"use client";
import type { ReservationQueue } from "@/lib/reservation-workspace";
import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis } from "recharts";
import { Activity, AlertTriangle, BedDouble, Bell, CalendarDays, ChevronDown, ChevronRight, CircleDollarSign, ClipboardCheck, FileText, LogIn, LogOut, Plus, QrCode, ReceiptText, Scale, Search, Sparkles, TrendingUp, Users, Wrench } from "lucide-react";
import { HavenActionItem } from "@/components/ui/haven-action-item";
import { CHART_GRID, CHART_OCCUPANCY } from "@/lib/chart-tokens";
import type { DashboardData, Role } from "@/lib/types";
import { canOpenSection } from "@/config/role-navigation";
import { PageHeader } from "@/components/ui/Navigation";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { type Section, label, peso } from "./manager-dashboard-shared";
 // Role-based Overview composition (exported for the jsdom composition test;
// the dashboard itself uses it internally).
export function Overview({ data, setSection, allowed, role, onScan, onOpenRack, onNewReservation, today }: { today?: ReactNode; data: DashboardData; setSection: (s: Section) => void; allowed: Section[]; role: Role; onScan: () => void; onOpenRack?: (view: "board" | ReservationQueue, tab: ReservationQueue) => void; onNewReservation?: () => void; }) {
  const m = data.metrics;
  const openQueue = (queue: ReservationQueue) => onOpenRack ? onOpenRack(queue, queue) : setSection("room_rack");
  const departureBalances = m.departureBalancesAttention ?? 0;
  const departureHint = departureBalances === 1 ? "1 departure balance due" : `${departureBalances} departure balances due`;
  const canUseRack = allowed.includes("reservations") && allowed.includes("rooms"); const openRooms = () => ((canUseRack && onOpenRack) ? onOpenRack("board", "arrivals") : setSection("rooms")); const trend = data.occupancyTrend; const delta = trend.length > 1 ? trend[trend.length - 1].occupancy - trend[0].occupancy : 0; const cards: { label: string; value: string | number; hint: string; icon: typeof CalendarDays; action?: () => void }[] = role === "manager" ? [{ label: "Occupancy today", value: `${m.occupancy}%`, hint: `Live room rack · ${m.inHouse} in-house guests`, icon: BedDouble }, { label: "Arrivals / departures", value: `${m.arrivals} / ${m.departures}`, hint: `${m.unassignedArrivals} arrivals unassigned`, icon: CalendarDays }, { label: "Rooms ready", value: m.availableRooms, hint: `${m.dirtyRooms} dirty · ${m.outOfServiceRooms} out of service`, icon: BedDouble }, { label: "Pending approvals", value: m.pendingApprovals, hint: `${m.escalatedIssues} escalated guest issues`, icon: ClipboardCheck }, { label: "Critical Maintenance", value: m.criticalMaintenance, hint: `${m.openMaintenance} open work orders`, icon: Wrench }, { label: "Overdue workload", value: m.overdueHousekeeping + m.overdueRequests, hint: `${m.overdueHousekeeping} Housekeeping · ${m.overdueRequests} requests`, icon: Activity }, { label: "Collections today", value: peso(m.collectionsToday), hint: `${peso(m.depositsReceived)} deposits`, icon: CircleDollarSign }, { label: "Outstanding balances", value: peso(m.outstandingBalances), hint: `${peso(m.refundSummary)} refunds today`, icon: ReceiptText }] : role === "front_desk" ? [{ label: "Arrivals today", value: m.arrivals, hint: `${m.unassignedArrivals} need room assignment`, icon: CalendarDays, action: () => openQueue("arrivals") }, { label: "Departures today", value: m.departures, hint: departureHint, icon: LogOut, action: () => openQueue("departures") }, { label: "In-house guests", value: m.inHouse, hint: `${m.openRequests} open guest requests`, icon: Users, action: () => openQueue("in_house") }, { label: "Rooms ready", value: m.availableRooms, hint: `${m.dirtyRooms} awaiting readiness`, icon: BedDouble }, { label: "Cash this shift", value: peso(m.cashThisShift ?? 0), hint: m.shiftOpen ? `Open shift · float ${peso(m.shiftFloat ?? 0)} · closes into expected cash` : "Shift closed · Open in Cash & Shifts", icon: CircleDollarSign }] : role === "housekeeping" ? [{ label: "Dirty rooms", value: m.dirtyRooms, hint: `${m.openTasks} open room-care tasks`, icon: BedDouble }, { label: "Cleaning now", value: m.roomsCleaning, hint: "Exclusive active tasks", icon: ClipboardCheck }, { label: "Awaiting inspection", value: m.roomsAwaitingInspection, hint: `${m.overdueHousekeeping} overdue task${m.overdueHousekeeping === 1 ? "" : "s"}`, icon: Search }, { label: "Rooms ready", value: m.availableRooms, hint: `${m.openMaintenance} maintenance blocks`, icon: Sparkles }] : role === "maintenance" ? [{ label: "Active work orders", value: m.openMaintenance, hint: `${m.criticalMaintenance} urgent or critical`, icon: Wrench }, { label: "Rooms technically blocked", value: m.outOfServiceRooms, hint: "Based on Maintenance diagnosis", icon: BedDouble }, { label: "Maintenance guest requests", value: m.openRequests, hint: "Routed operational requests", icon: Bell }, { label: "Rooms ready", value: m.availableRooms, hint: "Clean and technically serviceable", icon: Sparkles }] : [{ label: "Occupancy", value: `${m.occupancy}%`, hint: "Live room status across all rooms", icon: BedDouble }, { label: "Arrivals today", value: m.arrivals, hint: "Expected check-ins", icon: CalendarDays }, { label: "Departures", value: m.departures, hint: "Due to check out", icon: LogOut }, { label: "Payments applied to folios", value: peso(m.revenue), hint: "Current folio balances", icon: CircleDollarSign }]; return <>
    <PageHeader
      variant="default"
      className={role === "housekeeping" ? "hk-dashboard-header" : undefined}
      eyebrow={role === "manager" ? "Management command center" : role === "housekeeping" ? "Housekeeping operations" : role === "maintenance" ? "Maintenance operations" : "Operations overview"}
      title={role === "manager" ? "What is at risk right now?" : role === "housekeeping" ? "Room readiness for this shift" : role === "maintenance" ? "Technical serviceability for this shift" : "Here's what's happening today."}
      subtitle={role === "manager" ? "Cross-department exceptions, readiness, workload, and authorized summaries." : role === "maintenance" ? "Claim, diagnose, repair, and restore assets through an auditable workflow." : "Everything your team needs for a smooth shift."}
      actions={<>
        <button className="btn btn-soft" onClick={onScan}>
          <QrCode size={17} /> Scan QR
        </button>
        {["front_desk", "manager"].includes(role) && <Link className="btn btn-soft" href="/breakfast-service">Breakfast service</Link>}
        {allowed.includes("reservations") && <button className="btn btn-accent" onClick={() => (onNewReservation ? onNewReservation() : setSection("reservations"))}>
          <Plus size={17} /> New reservation
        </button>}
      </>}
    />
    <div className={`metric-grid${role === "front_desk" ? " front-desk-metrics" : ""}`}>
      {cards.map(({ label: txt, value, hint, icon: Icon, action }) => {
        const className = `metric-card${role === "front_desk" && ((txt === "In-house guests" && m.openRequests > 0) || (txt === "Cash this shift" && !m.shiftOpen)) ? " metric-needs-attention" : ""}`;
        const content = <><div><span>{txt}</span><b>{value}</b><small>{hint}</small></div><i><Icon size={21} aria-hidden="true" /></i></>;
        return action
          ? <button type="button" key={txt} className={`${className} metric-queue-action`} onClick={action}>{content}</button>
          : <article key={txt} className={className}>{content}</article>;
      })}
    </div>
    {today}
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
      </article> : <article className="panel ops-queue-panel">
        <div className="panel-heading">
          <div>
            <h3>{role === "front_desk" ? "Today's arrivals & departures" : role === "housekeeping" ? "Priority tasks this shift" : "Work orders needing attention"}</h3>
            <p>{role === "front_desk" ? "Guests moving today, and the rooms they need" : role === "housekeeping" ? "Rooms that need your hands first" : "Repairs ranked by guest and safety impact"}</p>
          </div>
        </div>
        {role === "front_desk" ? <div className="haven-action-list">
          <HavenActionItem icon={CalendarDays} tone="amber" title={<>{m.unassignedArrivals} arrivals need rooms</>} description="Confirmed arrivals without a room assignment" quiet={m.unassignedArrivals === 0} onAction={() => (onOpenRack ? onOpenRack("board", "arrivals") : setSection("room_rack"))} />
          <HavenActionItem icon={LogIn} tone="green" title={<>{m.arrivals} arrivals today</>} description="Expected check-ins" quiet={m.arrivals === 0} onAction={() => openQueue("arrivals")} />
          <HavenActionItem icon={LogOut} tone="neutral" title={<>{m.departures} departures today</>} description={departureHint} quiet={m.departures === 0} onAction={() => openQueue("departures")} />
          <HavenActionItem icon={Users} tone="amber" title={<>{m.openRequests} open guest requests</>} description="Across all departments" quiet={m.openRequests === 0} onAction={() => setSection("guest_requests")} />
        </div> : role === "housekeeping" ? <div className="haven-action-list">
          <HavenActionItem icon={BedDouble} tone="amber" title={<>{m.dirtyRooms} dirty rooms</>} description={`${m.openTasks} open room-care tasks`} quiet={m.dirtyRooms === 0} onAction={() => setSection("housekeeping_tasks")} />
          <HavenActionItem icon={ClipboardCheck} tone="green" title={<>{m.roomsCleaning} cleaning in progress</>} description="Claimed and being worked now" quiet={m.roomsCleaning === 0} onAction={() => setSection("housekeeping_tasks")} />
          <HavenActionItem icon={Search} tone="amber" title={<>{m.roomsAwaitingInspection} awaiting inspection</>} description={<>{m.overdueHousekeeping} overdue task{m.overdueHousekeeping === 1 ? "" : "s"}</>} quiet={m.roomsAwaitingInspection === 0} onAction={() => setSection("housekeeping_tasks")} />
          <HavenActionItem icon={Wrench} tone="rose" title={<>{m.outOfServiceRooms} technically blocked room{m.outOfServiceRooms === 1 ? "" : "s"}</>} description="Visible for coordination; Maintenance owns repair" quiet={m.outOfServiceRooms === 0} onAction={openRooms} />
        </div> : <div className="haven-action-list">
          <HavenActionItem icon={AlertTriangle} tone="rose" title={<>{m.criticalMaintenance} urgent or critical</>} description="Safety and guest-impact first" quiet={m.criticalMaintenance === 0} onAction={() => setSection("maintenance_orders")} />
          <HavenActionItem icon={Wrench} tone="amber" title={<>{m.openMaintenance} active work orders</>} description="Claim, diagnose, repair, restore" quiet={m.openMaintenance === 0} onAction={() => setSection("maintenance_orders")} />
          <HavenActionItem icon={BedDouble} tone="rose" title={<>{m.outOfServiceRooms} room{m.outOfServiceRooms === 1 ? "" : "s"} technically blocked</>} description="Based on Maintenance diagnosis" quiet={m.outOfServiceRooms === 0} onAction={openRooms} />
          <HavenActionItem icon={Bell} tone="info" title={<>{m.departmentRequests ?? 0} routed guest requests</>} description="Approved guest needs — file a work order from Maintenance" quiet={(m.departmentRequests ?? 0) === 0} onAction={() => setSection("maintenance_orders")} />
        </div>}
      </article>}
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
<button type="button" className={role === "front_desk" ? "btn recent-reservations-view-all" : undefined} onClick={() => (onOpenRack && canOpenSection(allowed, "room_rack") ? onOpenRack("all", "all") : setSection("reservations"))}>
            View all
            {role === "front_desk" && <ChevronRight size={16} aria-hidden="true" />}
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
      </article> : role === "housekeeping" || role === "maintenance" ? null : <article className="panel room-activity-panel">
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
          {allowed.includes("housekeeping_tasks") && role !== "housekeeping" && <HavenActionItem icon={ClipboardCheck} tone="amber" title={<>{m.openTasks} housekeeping tasks</>} description="Open room-care work" quiet={m.openTasks === 0} onAction={() => setSection("housekeeping_tasks")} />}
          {allowed.includes("rooms") && role !== "housekeeping" && role !== "maintenance" && <HavenActionItem icon={BedDouble} tone="green" title={<>{m.availableRooms} rooms ready</>} description="Available for assignment now" quiet={m.availableRooms === 0} onAction={openRooms} />}
          {allowed.includes("maintenance_orders") && role !== "maintenance" && <HavenActionItem icon={Wrench} tone="rose" title="Maintenance work orders" description="Review open repair priorities" onAction={() => setSection("maintenance_orders")} />}
          {allowed.includes("approvals") && <HavenActionItem icon={ClipboardCheck} tone="rose" title={<>{m.pendingApprovals} pending approvals</>} description={<>{m.escalatedIssues} escalated guest issue{m.escalatedIssues === 1 ? "" : "s"}</>} quiet={m.pendingApprovals === 0} onAction={() => setSection("approvals")} />}
          {allowed.includes("insights") && <HavenActionItem icon={TrendingUp} tone="info" title="Predictive Analytics" description="Demand, staffing, and maintenance forecasts" onAction={() => setSection("insights")} />}
          {allowed.includes("reconciliation") && <HavenActionItem icon={Scale} tone="neutral" title="Drawer & refund review" description="Cash drawer variances and refunds sent to Finance" onAction={() => setSection("reconciliation")} />}
          {allowed.includes("documents") && <HavenActionItem icon={FileText} tone="neutral" title="Financial documents" description="Issued receipts and folio statements" onAction={() => setSection("documents")} />}
        </div>
      </article>
    </div>
  </>;
} // Header split action for reservations: one compact control, two authorized creation
// channels. "New reservation" covers front-desk/phone bookings for future dates;
// "Walk-in guest" opens the staged same-day flow. Source is set by the chosen
// workflow, never typed. Closes on outside pointer, Escape, and selection.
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
