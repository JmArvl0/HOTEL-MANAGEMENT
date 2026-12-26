"use client";

import type { LucideIcon } from "lucide-react";
import { AlertTriangle, BedDouble, Bell, CheckCircle2, ClipboardCheck, QrCode, Search, Sparkles, Wrench } from "lucide-react";
import { Cell, Pie, PieChart, ResponsiveContainer } from "recharts";
import type { Section } from "@/components/manager/manager-dashboard-client";
import { HavenActionItem, type HavenActionItemTone } from "@/components/ui/haven-action-item";
import { PageHeader } from "@/components/ui/Navigation";
import type { DashboardData, WorkItem } from "@/lib/types";
import "./workspace-overview.css";

// Housekeeping and maintenance overview, rendered by the live Overview for those roles.
// Same DashboardData, no new queries: every count is a field the payload already carries for
// that role (lib/data.ts forbiddenByRole zeroes the rest). The item lists in workItems are
// role-gated in lib/data.ts and only name the first rows behind a count. The Section import is
// type-only, so this module does not import the Overview back at runtime.

export type WorkspaceOverviewProps = {
  data: DashboardData;
  setSection: (section: Section) => void;
  allowed: Section[];
  role: "housekeeping" | "maintenance";
  onScan: () => void;
};

type Metrics = DashboardData["metrics"];

type Stage = { key: string; label: string; value: number; hint: string; icon: LucideIcon; go?: () => void };
type NextAction = { key: string; tone: HavenActionItemTone; icon: LucideIcon; title: string; detail: string; go?: () => void };
type Config = {
  eyebrow: string;
  title: string;
  subtitle: string;
  primary: { label: string; go: () => void };
  stages: Stage[];
  next: NextAction[];
  clear: { title: string; detail: string };
};

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const presentActions = (items: (NextAction | false)[]) => items.filter((item): item is NextAction => item !== false);
// Names the first rows behind a count so the card says which rooms and orders, not only how many.
// Falls back to the note alone when the payload carries no rows for this count.
const named = (items: WorkItem[] | undefined, total: number, note: string) => {
  const shown = (items ?? []).slice(0, 3).map((item) => item.label);
  if (shown.length === 0) return note;
  const rest = total - shown.length;
  return `${shown.join(", ")}${rest > 0 ? ` and ${rest} more` : ""} · ${note}`;
};

function housekeepingConfig({ data, allowed, setSection }: WorkspaceOverviewProps): Config {
  const m: Metrics = data.metrics;
  const items: NonNullable<DashboardData["workItems"]> = data.workItems ?? {};
  const tasks = () => setSection("housekeeping_tasks");
  const rooms = allowed.includes("rooms") ? () => setSection("rooms") : undefined;
  const requests = allowed.includes("guest_requests") ? () => setSection("guest_requests") : tasks;
  const departmentRequests = m.departmentRequests ?? 0;
  return {
    eyebrow: "Housekeeping operations",
    title: "Room readiness for this shift",
    subtitle: "Overdue work first, then inspections, then dirty rooms.",
    primary: { label: "Open My Tasks", go: tasks },
    stages: [
      { key: "dirty", label: "Dirty rooms", value: m.dirtyRooms, hint: count(m.openTasks, "open room-care task"), icon: BedDouble, go: tasks },
      { key: "cleaning", label: "Cleaning now", value: m.roomsCleaning, hint: "Claimed and in progress", icon: ClipboardCheck, go: tasks },
      { key: "inspection", label: "Awaiting inspection", value: m.roomsAwaitingInspection, hint: m.overdueHousekeeping > 0 ? count(m.overdueHousekeeping, "overdue task") : "None overdue", icon: Search, go: tasks },
      { key: "ready", label: "Rooms ready", value: m.availableRooms, hint: m.outOfServiceRooms > 0 ? `${count(m.outOfServiceRooms, "room")} technically blocked` : "None technically blocked", icon: Sparkles, go: rooms },
    ],
    next: presentActions([
      m.overdueHousekeeping > 0 && { key: "overdue", tone: "rose", icon: AlertTriangle, title: `Clear ${count(m.overdueHousekeeping, "overdue task")}`, detail: named(items.overdueTasks, m.overdueHousekeeping, "Overdue room-care work comes before new cleaning"), go: tasks },
      m.roomsAwaitingInspection > 0 && { key: "inspect", tone: "amber", icon: Search, title: `Inspect ${count(m.roomsAwaitingInspection, "room")}`, detail: named(items.awaitingInspection, m.roomsAwaitingInspection, "Inspection is what moves a room to Rooms ready"), go: tasks },
      m.dirtyRooms > 0 && { key: "dirty", tone: "amber", icon: BedDouble, title: `Clean ${count(m.dirtyRooms, "dirty room")}`, detail: named(items.dirtyRooms, m.dirtyRooms, `${count(m.openTasks, "open room-care task")} across the house`), go: tasks },
      m.roomsCleaning > 0 && { key: "cleaning", tone: "green", icon: ClipboardCheck, title: `${count(m.roomsCleaning, "room")} in progress`, detail: named(items.cleaningRooms, m.roomsCleaning, "Claimed and being worked now"), go: tasks },
      m.outOfServiceRooms > 0 && { key: "blocked", tone: "rose", icon: Wrench, title: `${count(m.outOfServiceRooms, "room")} technically blocked`, detail: named(items.blockedRooms, m.outOfServiceRooms, "Visible for coordination; Maintenance owns the repair"), go: rooms },
      departmentRequests > 0 && { key: "requests", tone: "info", icon: Bell, title: `${count(departmentRequests, "approved guest request")} to handle`, detail: named(items.approvedRequests, departmentRequests, "Routed to Housekeeping"), go: requests },
    ]),
    clear: { title: "No open housekeeping work", detail: `${count(m.availableRooms, "room")} ready for sale` },
  };
}

function maintenanceConfig({ data, allowed, setSection }: WorkspaceOverviewProps): Config {
  const m: Metrics = data.metrics;
  const items: NonNullable<DashboardData["workItems"]> = data.workItems ?? {};
  const orders = () => setSection("maintenance_orders");
  const rooms = allowed.includes("rooms") ? () => setSection("rooms") : undefined;
  const requested = m.departmentRequests ?? 0;
  const otherActive = Math.max(m.openMaintenance - m.criticalMaintenance, 0);
  return {
    eyebrow: "Maintenance operations",
    title: "Technical serviceability for this shift",
    subtitle: "Urgent safety and guest-impact repairs first, then approved guest requests.",
    primary: { label: "Open work orders", go: orders },
    stages: [
      { key: "active", label: "Active work orders", value: m.openMaintenance, hint: m.criticalMaintenance > 0 ? count(m.criticalMaintenance, "urgent or critical work order") : "None urgent or critical", icon: Wrench, go: orders },
      { key: "blocked", label: "Rooms technically blocked", value: m.outOfServiceRooms, hint: "Based on Maintenance diagnosis", icon: BedDouble, go: rooms },
      { key: "requests", label: "Guest requests to convert", value: requested, hint: "Approved, routed to Maintenance", icon: Bell, go: orders },
      { key: "ready", label: "Rooms ready", value: m.availableRooms, hint: "Clean and technically serviceable", icon: Sparkles, go: rooms },
    ],
    next: presentActions([
      m.criticalMaintenance > 0 && { key: "critical", tone: "rose", icon: AlertTriangle, title: count(m.criticalMaintenance, "urgent or critical work order"), detail: named(items.urgentOrders, m.criticalMaintenance, "Safety and guest impact come first"), go: orders },
      requested > 0 && { key: "requests", tone: "info", icon: Bell, title: `${count(requested, "approved guest request")} to convert`, detail: named(items.approvedRequests, requested, "Approved guest needs that still need a work order"), go: orders },
      otherActive > 0 && { key: "active", tone: "amber", icon: Wrench, title: count(otherActive, "other active work order"), detail: named(items.otherOrders, otherActive, "Claim, diagnose, repair, restore"), go: orders },
      m.outOfServiceRooms > 0 && { key: "blocked", tone: "rose", icon: BedDouble, title: `${count(m.outOfServiceRooms, "room")} technically blocked`, detail: named(items.blockedRooms, m.outOfServiceRooms, "Based on Maintenance diagnosis"), go: rooms },
    ]),
    clear: { title: "No open work orders", detail: `${count(m.availableRooms, "room")} ready` },
  };
}

function Panels({ config, props }: { config: Config; props: WorkspaceOverviewProps }) {
  const { data, role, onScan } = props;
  return <>
    <PageHeader
      variant="default"
      className={role === "housekeeping" ? "hk-dashboard-header" : undefined}
      eyebrow={config.eyebrow}
      title={config.title}
      subtitle={config.subtitle}
      actions={<>
        <button type="button" className="btn btn-soft" onClick={onScan}>
          <QrCode size={17} /> Scan QR
        </button>
        <button type="button" className="btn btn-accent" onClick={config.primary.go}>
          {config.primary.label}
        </button>
      </>}
    />
    <div className="metric-grid wo-stages">
      {config.stages.map(({ key, label, value, hint, icon: Icon, go }) => {
        const content = <><div><span>{label}</span><b>{value}</b><small>{hint}</small></div><i><Icon size={21} aria-hidden="true" /></i></>;
        return go
          ? <button type="button" key={key} className="metric-card metric-queue-action" onClick={go}>{content}</button>
          : <article key={key} className="metric-card">{content}</article>;
      })}
    </div>
    <div className={`dashboard-grid wo-grid overview-role-${role}`}>
      <article className="panel wo-next">
        <div className="panel-heading">
          <div>
            <h3>Next up</h3>
            <p>Ordered by what unblocks the shift</p>
          </div>
        </div>
        <div className="haven-action-list">
          {config.next.length === 0
            ? <HavenActionItem icon={CheckCircle2} tone="green" title={config.clear.title} description={config.clear.detail} quiet />
            : config.next.map(({ key, tone, icon, title, detail, go }) => (
              <HavenActionItem key={key} icon={icon} tone={tone} title={title} description={detail} onAction={go} />
            ))}
        </div>
      </article>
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
    </div>
  </>;
}

export function WorkspaceOverview(props: WorkspaceOverviewProps) {
  const config = props.role === "housekeeping" ? housekeepingConfig(props) : maintenanceConfig(props);
  return <Panels config={config} props={props} />;
}
