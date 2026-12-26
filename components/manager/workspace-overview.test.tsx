// @vitest-environment jsdom
// Pins the housekeeping and maintenance overview: the two live cards that used to read
// zeroed fields, the Next-up ordering, and the primary header action. Other roles are
// covered by overview-composition.test.tsx.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { WorkspaceOverview } from "./workspace-overview";
import type { DashboardData } from "@/lib/types";

// Same jsdom stubs as overview-composition.test.tsx (recharts needs layout).
class ResizeObserverStub { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
Element.prototype.getBoundingClientRect = function () {
  return { width: 800, height: 300, top: 0, left: 0, bottom: 300, right: 800, x: 0, y: 0 } as DOMRect;
};
if (!window.matchMedia) {
  Object.assign(window, {
    matchMedia: (query: string) => ({
      matches: false, media: query, onchange: null,
      addListener: () => {}, removeListener: () => {},
      addEventListener: () => {}, removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}

const ZERO = {
  occupancy: 0, arrivals: 0, departures: 0, revenue: 0, openTasks: 0, availableRooms: 0,
  onlineBookings: 0, inHouse: 0, unassignedArrivals: 0, dirtyRooms: 0, outOfServiceRooms: 0,
  openRequests: 0, balancesAttention: 0, roomsCleaning: 0, roomsAwaitingInspection: 0,
  overdueHousekeeping: 0, openMaintenance: 0, criticalMaintenance: 0, overdueRequests: 0,
  escalatedIssues: 0, pendingApprovals: 0, collectionsToday: 0, depositsReceived: 0,
  refundSummary: 0, outstandingBalances: 0, departmentRequests: 0,
};

function dataFor(metrics: Partial<typeof ZERO>): DashboardData {
  return {
    metrics: { ...ZERO, ...metrics },
    occupancyTrend: [],
    roomMix: [{ name: "Available", value: 30, color: "#85cbd0" }],
    recentReservations: [],
    notifications: [],
  } as unknown as DashboardData;
}

// Mirrors lib/data.ts forbiddenByRole: openMaintenance and openRequests are zeroed
// for housekeeping; openRequests is zeroed for maintenance. departmentRequests is not.
const housekeeping = dataFor({ openTasks: 4, dirtyRooms: 3, roomsCleaning: 1, roomsAwaitingInspection: 2, overdueHousekeeping: 1, availableRooms: 30, outOfServiceRooms: 2, departmentRequests: 2 });
const maintenance = dataFor({ openMaintenance: 3, criticalMaintenance: 1, outOfServiceRooms: 2, availableRooms: 30, departmentRequests: 2 });

const renderOverview = (role: "housekeeping" | "maintenance", data: DashboardData, setSection = vi.fn()) => render(
  <WorkspaceOverview
    data={data}
    setSection={setSection}
    allowed={["overview", "rooms", "housekeeping_tasks", "maintenance_orders", "guest_requests"] as never}
    role={role}
    onScan={() => {}}
  />
);

afterEach(cleanup);

describe("housekeeping and maintenance overview", () => {
  it("housekeeping states blocked rooms from outOfServiceRooms, not the zeroed maintenance count", () => {
    renderOverview("housekeeping", housekeeping);
    expect(screen.getAllByText("2 rooms technically blocked").length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(/maintenance blocks/);
  });

  it("housekeeping Next up leads with overdue work, then inspections", () => {
    renderOverview("housekeeping", housekeeping);
    const text = document.body.textContent ?? "";
    const overdue = text.indexOf("Clear 1 overdue task");
    const inspect = text.indexOf("Inspect 2 rooms");
    expect(overdue).toBeGreaterThan(-1);
    expect(inspect).toBeGreaterThan(overdue);
  });

  it("maintenance guest-request card reads departmentRequests, not the zeroed openRequests", () => {
    renderOverview("maintenance", maintenance);
    const card = screen.getByRole("button", { name: /Guest requests to convert/ });
    expect(within(card).getByText("2")).toBeTruthy();
  });

  it("the primary header action opens work orders for maintenance", () => {
    const setSection = vi.fn();
    renderOverview("maintenance", maintenance, setSection);
    fireEvent.click(screen.getByRole("button", { name: "Open work orders" }));
    expect(setSection).toHaveBeenCalledWith("maintenance_orders");
  });

  it("names the first rooms and tasks behind each housekeeping count", () => {
    renderOverview("housekeeping", {
      ...housekeeping,
      workItems: {
        dirtyRooms: [{ id: "204", label: "Room 204" }, { id: "210", label: "Room 210" }, { id: "305", label: "Room 305" }],
        awaitingInspection: [{ id: "201", label: "Room 201" }, { id: "412", label: "Room 412" }],
        overdueTasks: [{ id: "HKT-501", label: "Checkout clean (Room 201)" }],
      },
    });
    expect(screen.getByRole("button", { name: /^Clean 3 dirty rooms/ }).textContent)
      .toContain("Room 204, Room 210, Room 305 · 4 open room-care tasks across the house");
    expect(screen.getByRole("button", { name: /^Inspect 2 rooms/ }).textContent)
      .toContain("Room 201, Room 412 · Inspection is what moves a room to Rooms ready");
    expect(screen.getByRole("button", { name: /^Clear 1 overdue task/ }).textContent)
      .toContain("Checkout clean (Room 201) · Overdue room-care work comes before new cleaning");
  });

  it("names the urgent order and the blocked rooms for Maintenance, keeping the note when a list is absent", () => {
    renderOverview("maintenance", {
      ...maintenance,
      workItems: {
        urgentOrders: [{ id: "MWO-1", label: "Water leak under sink (Room 512)" }],
        blockedRooms: [{ id: "512", label: "Room 512" }, { id: "610", label: "Room 610" }],
      },
    });
    expect(screen.getByRole("button", { name: /^1 urgent or critical work order/ }).textContent)
      .toContain("Water leak under sink (Room 512) · Safety and guest impact come first");
    expect(screen.getByRole("button", { name: /^2 rooms technically blocked/ }).textContent)
      .toContain("Room 512, Room 610 · Based on Maintenance diagnosis");
    expect(screen.getByRole("button", { name: /^2 approved guest requests to convert/ }).textContent)
      .toContain("Approved guest needs that still need a work order");
  });
});
