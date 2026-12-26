"use client";

import { useEffect, useState } from "react";
import { HavenLogo } from "@/components/ui/haven-logo";
import { Overview } from "@/components/manager/manager-dashboard-client";
import type { DashboardData } from "@/lib/types";
import "./workspace-dashboards-prototype.css";

// Dev-only preview: the real staff shell around the live Overview, with synthetic data.
// The live Overview routes housekeeping and maintenance to the workspace overview.
// Nothing here signs in or reads a real account.

type Props = Parameters<typeof Overview>[0];
type RoleKey = "housekeeping" | "maintenance";

// Zeroed fields mirror lib/data.ts forbiddenByRole, so the preview receives what these
// accounts actually receive.
const ZERO_METRICS: DashboardData["metrics"] = {
  occupancy: 0, arrivals: 0, departures: 0, revenue: 0, openTasks: 0, availableRooms: 0,
  onlineBookings: 0, inHouse: 0, unassignedArrivals: 0, dirtyRooms: 0, outOfServiceRooms: 0,
  openRequests: 0, balancesAttention: 0, roomsCleaning: 0, roomsAwaitingInspection: 0,
  overdueHousekeeping: 0, openMaintenance: 0, criticalMaintenance: 0, overdueRequests: 0,
  escalatedIssues: 0, pendingApprovals: 0, collectionsToday: 0, depositsReceived: 0,
  refundSummary: 0, outstandingBalances: 0, departmentRequests: 0,
};

const ROOM_MIX: DashboardData["roomMix"] = [
  { name: "Occupied", value: 14, color: "#084b55" },
  { name: "Available", value: 30, color: "#85cbd0" },
  { name: "Reserved", value: 5, color: "#dfa062" },
  { name: "Service", value: 5, color: "#d7d4cb" },
];

const FIXTURES: Record<RoleKey, { data: DashboardData; allowed: Props["allowed"] }> = {
  housekeeping: {
    data: {
      metrics: { ...ZERO_METRICS, openTasks: 4, dirtyRooms: 3, roomsCleaning: 1, roomsAwaitingInspection: 2, overdueHousekeeping: 1, availableRooms: 30, outOfServiceRooms: 2, departmentRequests: 2 },
      occupancyTrend: [{ day: "Mon", occupancy: 55 }, { day: "Tue", occupancy: 62 }],
      roomMix: ROOM_MIX,
      workItems: {
        dirtyRooms: [{ id: "204", label: "Room 204" }, { id: "210", label: "Room 210" }, { id: "305", label: "Room 305" }],
        cleaningRooms: [{ id: "118", label: "Room 118" }],
        awaitingInspection: [{ id: "201", label: "Room 201" }, { id: "412", label: "Room 412" }],
        overdueTasks: [{ id: "HKT-501", label: "Checkout clean (Room 201)" }],
        blockedRooms: [{ id: "512", label: "Room 512" }, { id: "610", label: "Room 610" }],
        approvedRequests: [{ id: "GREQ-1", label: "Extra towels" }, { id: "GREQ-2", label: "Late checkout cleaning" }],
      },
      recentReservations: [],
      notifications: [],
    },
    allowed: ["overview", "rooms", "housekeeping_tasks", "guest_requests", "approvals", "insights", "inventory", "team_operations", "lost_found"] as Props["allowed"],
  },
  maintenance: {
    data: {
      metrics: { ...ZERO_METRICS, openMaintenance: 3, criticalMaintenance: 1, outOfServiceRooms: 2, availableRooms: 30, departmentRequests: 2 },
      occupancyTrend: [{ day: "Mon", occupancy: 55 }, { day: "Tue", occupancy: 62 }],
      roomMix: ROOM_MIX,
      workItems: {
        urgentOrders: [{ id: "MWO-1", label: "Water leak under sink (Room 512)" }],
        otherOrders: [{ id: "MWO-2", label: "Door closer loose (Room 301)" }, { id: "MWO-3", label: "Bulb replacement (Room 118)" }],
        blockedRooms: [{ id: "512", label: "Room 512" }, { id: "610", label: "Room 610" }],
        approvedRequests: [{ id: "GREQ-3", label: "Repair bedside lamp" }, { id: "GREQ-4", label: "Shower head" }],
      },
      recentReservations: [],
      notifications: [],
    },
    allowed: ["overview", "rooms", "maintenance_orders", "approvals", "insights", "inventory", "team_operations"] as Props["allowed"],
  },
};

function Toggle<T extends string>({ label, value, options, onChange }: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="wdp-toggle" role="group" aria-label={label}>
      <span>{label}</span>
      {options.map(option => (
        <button
          key={option.value}
          type="button"
          className={`btn ${option.value === value ? "btn-accent" : "btn-soft"}`}
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export default function WorkspaceDashboardsPrototype() {
  const [role, setRole] = useState<RoleKey>("housekeeping");
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [target, setTarget] = useState<string | null>(null);

  // The staff theme is set on <html>, so the Dark/Light choice has to live there too.
  // Restore whatever the page had when this preview unmounts.
  useEffect(() => {
    const root = document.documentElement;
    const original = root.classList.contains("theme-light");
    return () => {
      root.classList.toggle("theme-light", original);
    };
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle("theme-light", theme === "light");
  }, [theme]);

  const fixture = FIXTURES[role];
  const overviewProps: Props = {
    data: fixture.data,
    allowed: fixture.allowed,
    role,
    setSection: section => setTarget(String(section)),
    onScan: () => setTarget("QR scanner"),
    onOpenRack: (rackView, tab) => setTarget(`room rack · ${rackView} · ${tab}`),
    onNewReservation: () => setTarget("new reservation"),
  };

  return (
    <div>
      <div className="app-shell">
        <aside className="sidebar">
          <div className="sidebar-top">
            <div className="brand">
              <span className="brand-mark"><HavenLogo size={48} small /></span>
              <span className="brand-copy">HAVEN<small>HOTEL MANAGEMENT</small></span>
            </div>
          </div>
          <nav aria-label="Preview navigation">
            {fixture.allowed.map(section => (
              <button key={section} type="button" className={section === "overview" ? "active" : undefined} onClick={() => setTarget(String(section))}>
                {String(section).replaceAll("_", " ")}
              </button>
            ))}
          </nav>
        </aside>
        <main className="workspace">
          <header className="app-header">
            <div className="wdp-devbar">
              <p className="wdp-note">
                Dev preview · synthetic data · {target ? <>Would open <b>{target}</b></> : "click a card or action to see where it would go"}
              </p>
              <div className="wdp-toggles">
                <Toggle
                  label="Role"
                  value={role}
                  onChange={setRole}
                  options={[{ value: "housekeeping", label: "Housekeeping" }, { value: "maintenance", label: "Maintenance" }]}
                />
                <Toggle
                  label="Theme"
                  value={theme}
                  onChange={setTheme}
                  options={[{ value: "dark", label: "Dark" }, { value: "light", label: "Light" }]}
                />
              </div>
            </div>
          </header>
          <div className="workspace-body">
            <Overview {...overviewProps} />
          </div>
        </main>
      </div>
    </div>
  );
}
