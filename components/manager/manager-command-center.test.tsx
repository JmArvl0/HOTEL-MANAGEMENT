// @vitest-environment jsdom
// Live Manager command center: the payload maps to the approved layout, and
// every action goes through the navigation callback. Unavailable sources show
// as unavailable instead of zero.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { CommandCenterData } from "@/lib/command-center";
import ManagerCommandCenter from "./manager-command-center";

afterEach(cleanup);

const board = {
  occupied: 39, serviceable: 50, ready: 8, dirty: 3, blocked: 2,
  arrivalTotal: 12, arrivalRemaining: 7, departureTotal: 9, departureRemaining: 4,
  arrivals: [
    { id: "r1", reference: "HVN-2847", time: "14:30", room: "506", readiness: "Room care needed", status: "confirmed" },
    { id: "r2", reference: "HVN-2859", time: "17:15", room: "320", readiness: "Ready", status: "confirmed" },
  ],
  departures: [{ id: "r3", reference: "HVN-2788", time: null, room: "318", readiness: "Occupied", status: "checked_in" }],
};
const now = "2026-12-08T02:42:00.000Z";
const data = {
  today: "2026-12-08", zone: "Asia/Manila",
  board: { data: board, at: now },
  work: {
    data: {
      housekeeping: 14, maintenance: 6, requests: 5, trips: 9, overdueHousekeeping: 3, overdueRequests: 2, criticalMaintenance: 1,
      freshness: { housekeeping: now, maintenance: now, requests: now, transport: now },
    },
    at: now,
  },
  approvals: { data: 2, at: now },
  money: { data: { date: "2026-12-08", received: 184500, outstanding: 42150 }, at: now },
  stock: { data: { low: 1, lowStock: [], forecast: [], through: "2026-12-11" }, at: now },
  alerts: { data: [{ date: "2026-12-12", generatedAt: now, quality: "good", occupancy: 93, issuedOn: "2026-12-08" }], at: now },
} as unknown as CommandCenterData;

function renderCenter(overrides: Partial<Parameters<typeof ManagerCommandCenter>[0]> = {}) {
  const props = { data, error: false, busy: false, onRefresh: vi.fn(), onNavigate: vi.fn(), ...overrides };
  render(<ManagerCommandCenter {...props} />);
  return props;
}

describe("ManagerCommandCenter", () => {
  it("shows occupancy, the arrivals queue and the readiness state from the live payload", () => {
    renderCenter();
    expect(screen.getByText("78%")).toBeTruthy();
    expect(screen.getByText("39 of 50 serviceable rooms")).toBeTruthy();
    expect(screen.getByText("Showing 2 of 7 remaining")).toBeTruthy();
    expect(screen.getByText("Room care needed")).toBeTruthy();
    expect(screen.getByRole("button", { name: "HVN-2847" })).toBeTruthy();
  });

  it("ranks attention items with live counts and routes each row to its module", () => {
    const props = renderCenter();
    const list = screen.getByRole("heading", { name: "Needs attention" }).closest("section") as HTMLElement;
    const maintenance = within(list).getByRole("button", { name: /Critical maintenance/ });
    fireEvent.click(maintenance);
    expect(props.onNavigate).toHaveBeenCalledWith("maintenance");
    expect(within(list).getByText("High occupancy forecast")).toBeTruthy();
  });

  it("hides medium items when the high-priority filter is selected", () => {
    renderCenter();
    fireEvent.click(screen.getByRole("button", { name: "High priority" }));
    expect(screen.queryByText("Overdue housekeeping")).toBeNull();
    expect(screen.getByText("Overdue guest requests")).toBeTruthy();
  });

  it("switches the service table between arrivals and departures", () => {
    renderCenter();
    fireEvent.click(screen.getByRole("tab", { name: /Departures/ }));
    expect(screen.getByRole("button", { name: "HVN-2788" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "HVN-2847" })).toBeNull();
  });

  it("refreshes through the parent callback and reports a failed refresh with the last snapshot", () => {
    const props = renderCenter({ error: true });
    fireEvent.click(screen.getByRole("button", { name: /Refresh/ }));
    expect(props.onRefresh).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert").textContent).toContain("Showing the last successful snapshot");
  });

  it("explains empty queues and money instead of showing blank cards", () => {
    const quiet = { ...board, arrivalTotal: 0, arrivalRemaining: 0, arrivals: [], departureTotal: 0, departureRemaining: 0, departures: [] };
    renderCenter({ data: { ...data, board: { data: quiet, at: now }, money: { data: null, at: now } } as unknown as CommandCenterData });
    expect(screen.getAllByText("No arrivals scheduled today.").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("tab", { name: /Departures/ }));
    expect(screen.getByText("No departures scheduled today.")).toBeTruthy();
    expect(screen.getAllByText("No arrivals scheduled today").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Not activated").length).toBe(2);
  });

  it("says when the occupancy forecast has no high-risk days", () => {
    renderCenter({ data: { ...data, alerts: { data: [], at: now } } as unknown as CommandCenterData });
    expect(screen.getByText("No high-risk occupancy days in the current forecast. Nothing needs extra planning.")).toBeTruthy();
  });

  it("labels missing room data as unavailable rather than zero", () => {
    renderCenter({ data: { ...data, board: { data: null, at: null } } as unknown as CommandCenterData });
    expect(screen.getByRole("status").textContent).toContain("Room and reservation data is unavailable");
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
  });
});
