// @vitest-environment jsdom
// Live Owner command center: the decisions panel routes Owner-level items, the
// high-priority filter narrows it, and missing data reads as unavailable.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { CommandCenterData } from "@/lib/command-center";
import OwnerCommandCenter from "./owner-command-center";

afterEach(cleanup);

const board = {
  occupied: 39, serviceable: 50, ready: 8, dirty: 3, blocked: 2, toInspect: 0,
  arrivalTotal: 12, arrivalRemaining: 7, departureTotal: 9, departureRemaining: 4,
  arrivals: [],
  departures: [],
};
const now = "2026-12-08T02:42:00.000Z";
const data = {
  today: "2026-12-08", zone: "Asia/Manila",
  board: { data: board, at: now },
  work: {
    data: {
      housekeeping: 14, maintenance: 6, requests: 5, requestItems: 8, trips: 9, overdueHousekeeping: 3, overdueRequests: 2, criticalMaintenance: 1,
      freshness: { housekeeping: now, maintenance: now, requests: now, transport: now },
    },
    at: now,
  },
  approvals: { data: 2, at: now },
  money: { data: { date: "2026-12-08", received: 184500, outstanding: 42150 }, at: now },
  stock: { data: { low: 1, lowStock: [{ id: "s1", name: "Bath towels", quantity: 4, unit: "pcs", reorderPoint: 10 }], forecast: [], through: "2026-12-11" }, at: now },
  alerts: { data: [{ date: "2026-12-12", generatedAt: now, quality: "good", occupancy: 93, issuedOn: "2026-12-08" }], at: now },
} as unknown as CommandCenterData;

function renderCenter(overrides: Partial<Parameters<typeof OwnerCommandCenter>[0]> = {}) {
  const props = { data, performance: { data: null, error: false, busy: true, at: null }, error: false, busy: false, onRefresh: vi.fn(), onNavigate: vi.fn(), ...overrides };
  render(<OwnerCommandCenter {...props} />);
  return props;
}

describe("OwnerCommandCenter", () => {
  it("uses only the owner room projection and links the timeline to the read-only queue", () => {
    const arrival = { id: "a1", reference: "HVN-101", room: "106", time: "16:00", readiness: "Ready", status: "confirmed", guestName: "Private guest" };
    const projection = { ...board, arrivals: [arrival], arrivalsNotReady: 0, arrivalsNoRoom: 0, firstNotReady: null };
    const { onNavigate } = renderCenter({ data: { ...data, board: { at: now, data: projection } } });
    fireEvent.click(screen.getByRole("button", { name: "Timeline" }));
    const schedule = screen.getByRole("region", { name: "Next arrivals and departures" });
    expect(schedule.textContent).toContain("Room 106");
    expect(schedule.textContent).not.toContain("Private guest");
    fireEvent.click(within(schedule).getByRole("button", { name: "View arrivals" }));
    expect(onNavigate).toHaveBeenCalledWith("arrivals");
  });

  it("shows occupancy and the Owner decision count from the live payload", () => {
    renderCenter();
    expect(screen.getByText("78%")).toBeTruthy();
    expect(screen.getByText("39 of 50 rooms occupied right now")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Haven Executive" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "2 exceptions need your authorization" })).toBeTruthy();
    expect(screen.getByText("14 tasks")).toBeTruthy();
  });

  it("routes each decision to its owning module", () => {
    const props = renderCenter();
    fireEvent.click(screen.getByRole("button", { name: "Review exceptions" }));
    expect(props.onNavigate).toHaveBeenCalledWith("approvals");
    fireEvent.click(screen.getByRole("button", { name: "Open operations" }));
    expect(props.onNavigate).toHaveBeenCalledWith("maintenance", "critical");
  });

  it("warns when a day-close Manager was lost and opens the rule", () => {
    const withCover = (cover: object | null) => ({ ...data, dayClose: cover && { data: cover, at: now } }) as unknown as CommandCenterData;
    const props = renderCenter({ data: withCover({ active: 1, assigned: true }) });
    expect(screen.getByRole("heading", { name: "Only one day-close Manager is left" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Assign Managers" }));
    expect(props.onNavigate).toHaveBeenCalledWith("rules");
    cleanup(); renderCenter({ data: withCover({ active: 0, assigned: false }) });
    expect(screen.getByRole("heading", { name: "No day-close Manager is assigned" })).toBeTruthy();
    for (const cover of [{ active: 2, assigned: true }, null]) { cleanup(); renderCenter({ data: withCover(cover) }); expect(screen.queryByRole("button", { name: "Assign Managers" })).toBeNull(); }
  });

  it("filters watch items independently of owner authorizations", () => {
    renderCenter();
    expect(screen.getByText("High occupancy forecast")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "High priority" }));
    expect(screen.queryByText("High occupancy forecast")).toBeNull();
    expect(screen.getByText("2 exceptions need your authorization")).toBeTruthy();
  });

  it("flags overdue department work and routes department rows", () => {
    const props = renderCenter();
    const health = screen.getByRole("heading", { name: "Department health" }).closest("section") as HTMLElement;
    expect(within(health).getByText("3 overdue")).toBeTruthy();
    fireEvent.click(within(health).getByRole("button", { name: "Review Housekeeping" }));
    expect(props.onNavigate).toHaveBeenCalledWith("housekeeping");
  });

  it("lists low-stock supplies against their reorder point", () => {
    renderCenter();
    expect(screen.getByText("Bath towels")).toBeTruthy();
    expect(screen.getByText("Reorder point 10 pcs")).toBeTruthy();
  });

  it("refreshes through the parent callback and reports a failed refresh with the last snapshot", () => {
    const props = renderCenter({ error: true });
    fireEvent.click(screen.getByRole("button", { name: /Refresh/ }));
    expect(props.onRefresh).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert").textContent).toContain("Showing the last successful snapshot");
  });

  it("says when there are no high-occupancy days and marks finance as not activated", () => {
    renderCenter({ data: { ...data, alerts: { data: [], at: now }, money: { data: null, at: now } } as unknown as CommandCenterData });
    expect(screen.getByText(/No high-risk occupancy days/)).toBeTruthy();
    const summary = within(screen.getByRole("region", { name: "Financial position" }));
    expect(screen.getAllByText("Settled collections")).toHaveLength(1);
    expect(summary.getByText("Settled collections").parentElement?.textContent).toContain("Not activated");
    expect(summary.getByText("Outstanding folio balance").parentElement?.textContent).toContain("Not activated");
    expect(summary.getByText("No active operating day")).toBeTruthy();
  });

  it("never marks an absent forecast as safe or counts monitoring as owner decisions", () => {
    const { onNavigate } = renderCenter({ data: { ...data, alerts: { data: null, at: now }, approvals: { data: 0, at: now } } });
    expect(screen.getByText("No usable forecast available")).toBeTruthy();
    expect(screen.queryByText(/No high-risk occupancy/)).toBeNull();
    expect(screen.getByText("No pending authorizations")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "View forecast" }));
    expect(onNavigate).toHaveBeenCalledWith("forecast", "occupancy");
    fireEvent.click(screen.getByRole("button", { name: "Executive reports" }));
    expect(onNavigate).toHaveBeenCalledWith("reports");
  });

  it("labels missing room data as unavailable rather than zero", () => {
    renderCenter({ data: { ...data, board: { data: null, at: null } } as unknown as CommandCenterData });
    expect(screen.getByRole("status").textContent).toContain("Room and reservation data is unavailable");
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
  });
});
