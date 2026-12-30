// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { DashboardData } from "@/lib/types";
import type { FrontDeskToday, TodayArrival, TodayDeparture } from "@/lib/front-desk-today";
import { deskPlan } from "@/lib/haven-today";
import { CommandPalette } from "@/components/ui/command-palette";
import { deskCommands, type DeskControls } from "./haven-desk";
import { HavenToday } from "./haven-today";

const arrival: TodayArrival = {
  id: "a", reference: "HVN-A", guestName: "Ana", roomType: "Twin", roomNumber: null, hasRoom: false,
  expectedArrival: "14:00", minutesLate: 90, balance: 1200.5, depositDue: false,
  notes: "Quiet room", flags: [{ type: "vip", instructions: "Confirm floor" }], requests: ["Extra pillows"],
};
const departure: TodayDeparture = { id: "d", reference: "HVN-D", guestName: "Luis", roomNumber: "308", balance: 0, overdue: false };
const today: FrontDeskToday = {
  today: "2026-12-20", now: "15:30", money: true, arrivals: [arrival], departures: [departure],
  transfers: [{ id: "t", reservationId: "a", guestName: "Ana", time: "15:55", kind: "pickup", from: "Airport",
    to: "Hotel", driver: null, passengers: 2, status: "SCHEDULED" }],
  roomTypes: [{ type: "Twin", arrivals: 1, ready: 0, preparing: 1 }],
  followUp: { approvals: [], handovers: 1 },
};
const data = {
  metrics: { inHouse: 4, openRequests: 2, availableRooms: 3, shiftOpen: true, cashThisShift: 8100.5, shiftFloat: 4000, shiftRefunds: 180.25, shiftExpected: 11920.25 },
  recentReservations: [], notifications: [],
} as unknown as DashboardData;

function show(options: Partial<DeskControls> = {}, dashboard = data) {
  const navigate = vi.fn();
  const desk: DeskControls = { name: "Sam Yu", today, refresh: vi.fn(), search: vi.fn(), actions: {
    onCheckIn: vi.fn(), onOpenReservation: vi.fn(), onCheckOut: vi.fn(), onPayment: vi.fn(),
    onAssignRoom: vi.fn(), onOpenTransportation: vi.fn(),
  }, ...options };
  render(<HavenToday data={dashboard} desk={desk} navigate={navigate} rack={vi.fn()} queue={vi.fn()} scan={vi.fn()} create={vi.fn()}
    allowed={["reservations", "guest_requests", "approvals", "team_operations", "cash_shifts"]} />);
  return { desk, navigate };
}
afterEach(cleanup);

describe("Haven Today", () => {
  it("keeps the next task after switching and opens each schedule entry in its own workflow", () => {
    const { desk } = show();
    expect(screen.getByRole("button", { name: "Brief" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    fireEvent.click(screen.getByRole("button", { name: "Timeline" }));
    const schedule = within(screen.getByRole("region", { name: "Today’s schedule" }));
    fireEvent.click(schedule.getByRole("button", { name: /Pickup.*Ana.*3:55 PM/ }));
    fireEvent.click(schedule.getByRole("button", { name: "View transport" }));
    expect(desk.actions.onOpenTransportation).toHaveBeenCalledWith("t");
    fireEvent.click(schedule.getByRole("button", { name: /Departure.*Luis/ }));
    fireEvent.click(schedule.getByRole("button", { name: "View booking" }));
    expect(desk.actions.onOpenReservation).toHaveBeenCalledWith("d");
    fireEvent.click(screen.getByRole("button", { name: "Brief" }));
    expect(screen.getByRole("article", { name: "Do this next" }).textContent).toContain("Luis");
  });

  it("highlights a shortage first and keeps every room type available for comparison", () => {
    show({ today: { ...today, roomTypes: [{ type: "Suite", arrivals: 1, ready: 2, preparing: 3 }, ...today.roomTypes] } });
    const chart = within(screen.getByRole("group", { name: "Compare ready and needed rooms" }));
    expect(chart.getByRole("button", { name: /Twin/ }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(chart.getByRole("button", { name: /Suite/ }));
    expect(screen.getByText("2 ready · 1 needed · 3 preparing")).toBeTruthy();
    expect(screen.getByText("Covered")).toBeTruthy();
  });

  it("keeps a security alert visible even when a room is ready", () => {
    show({ today: { ...today, arrivals: [{ ...arrival, flags: [{ type: "security_alert", instructions: null }], hasRoom: true, roomReady: true }] } });
    fireEvent.click(screen.getByRole("button", { name: "Timeline" }));
    const timeline = within(screen.getByRole("region", { name: "Today’s schedule" }));
    expect(timeline.getByRole("button", { name: /Arrival.*Security alert/ })).toBeTruthy();
    expect(timeline.queryByText("Room ready")).toBeNull();
  });

  it("consolidates arrival blockers and trips, with details and the guided next action", () => {
    const { desk } = show();
    const next = within(screen.getByRole("article", { name: "Do this next" }));
    expect(next.getAllByText("Ana")).toHaveLength(1);
    expect(next.getByText("90 min late")).toBeTruthy();
    expect(next.getByText("Pickup 3:55 PM")).toBeTruthy();
    fireEvent.click(next.getByText(/Trip & stay details/));
    fireEvent.click(next.getByText("View transport"));
    expect(desk.actions.onOpenTransportation).toHaveBeenCalledWith("t");
    fireEvent.click(screen.getByRole("button", { name: /3:55 PM.*Ana.*Airport/ }));
    expect(desk.actions.onOpenTransportation).toHaveBeenNthCalledWith(2, "t");
    fireEvent.click(next.getByRole("button", { name: /Review arrival/ }));
    expect(desk.actions.onCheckIn).toHaveBeenCalledWith(expect.objectContaining({ id: "a", balance: 1200.5 }));
    const then = within(screen.getByRole("region", { name: /^Then/ }));
    expect(then.queryByText("Ana")).toBeNull();
    fireEvent.click(then.getByRole("button", { name: "Transfers" }));
    expect(then.queryByText("Luis")).toBeNull();
    fireEvent.click(then.getByRole("button", { name: "Departures" }));
    fireEvent.click(then.getByRole("button", { name: /Check out/ }));
    expect(desk.actions.onCheckOut).toHaveBeenCalledWith(expect.objectContaining({ id: "d" }));
  });

  it("moves a skipped task to the end of the line and keeps it there", () => {
    show();
    const next = () => screen.getByRole("article", { name: "Do this next" }).textContent;
    expect(next()).toContain("Ana");
    fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    expect(next()).toContain("Luis");
    expect(within(screen.getByRole("region", { name: /^Then/ })).getByText("Ana")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    expect(next()).toContain("Ana");
    cleanup(); show({ today: { ...today, departures: [] } });
    expect(screen.queryByRole("button", { name: "Skip for now" })).toBeNull();
    expect(screen.queryByRole("region", { name: /^Then/ })).toBeNull();
  });

  it("lists the bookings whose assigned room Maintenance blocked, and opens them", () => {
    const replaceRooms = [{ id: "z", reference: "HVN-Z", guestName: "Rosa", roomNumber: "412", checkIn: "2026-12-24" }];
    const { desk } = show({ today: { ...today, arrivals: [{ ...arrival, hasRoom: true, roomReady: false, roomBlocked: true }], replaceRooms } });
    expect(screen.getByText("Room blocked by Maintenance. Choose another room")).toBeTruthy();
    fireEvent.click(within(screen.getByRole("region", { name: "Rooms to replace" })).getByRole("button", { name: /Rosa.*Room 412/ }));
    expect(desk.actions.onOpenReservation).toHaveBeenCalledWith("z");
    cleanup(); show();
    expect(screen.queryByRole("region", { name: "Rooms to replace" })).toBeNull();
  });

  it("routes overdue balances separately and never guesses a missing balance", () => {
    const { desk } = show({ today: { ...today, departures: [
      { ...departure, balance: null }, { ...departure, id: "y", guestName: "Mara", overdue: true, balance: 235.75 },
    ] } });
    const card = within(screen.getByRole("button", { name: /^Departures today/ }));
    expect(card.getByText("1")).toBeTruthy();
    expect(card.getByText("Check balances · +1 overdue")).toBeTruthy();
    expect(screen.getByText("Balance unavailable")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Check out/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Take payment/ }));
    expect(desk.actions.onPayment).toHaveBeenCalledWith(expect.objectContaining({ id: "y", balance: 235.75 }));
    fireEvent.click(screen.getByRole("button", { name: /Review booking/ }));
    expect(desk.actions.onOpenReservation).toHaveBeenCalledWith("d");
  });

  it("uses hotel time, separates unspecified times and puts restricted stays before overdue ones", () => {
    const plan = deskPlan({ ...today, arrivals: [
      { ...arrival, expectedArrival: null, minutesLate: 0, flags: [{ type: "do_not_rent", instructions: null }] },
      { ...arrival, id: "b", expectedArrival: "16:30", minutesLate: 0 },
      { ...arrival, id: "c", expectedArrival: "16:31", minutesLate: 0 },
    ], departures: [{ ...departure, overdue: true }] });
    expect(plan.ordered[0]).toMatchObject({ action: "Review booking", id: "a" });
    expect(plan.untimed.map(row => row.id)).toEqual(["a"]);
    expect(plan.next.map(row => row.id)).toEqual(["t", "b"]);
    expect(plan.later.map(row => row.id)).toEqual(["c"]);
    expect(plan.earlier).toHaveLength(0);
  });

  it("opens the correct linked modules, keeps approved and pending work distinct and preserves centavos", () => {
    const { navigate, desk } = show({ today: { ...today, followUp: { handovers: 1, approvals: [
      { reservationId: "a", step: "Awaiting Manager", actionable: false },
      { reservationId: "d", step: "Ready to execute", actionable: true },
    ] } } });
    expect(screen.getByText("₱8,100.50")).toBeTruthy();
    expect(screen.getByText("₱11,920.25")).toBeTruthy();
    expect(screen.getByText("1 short")).toBeTruthy();
    expect(screen.getByText("Awaiting Manager")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /View approvals · Luis/ }));
    fireEvent.click(screen.getByText("Handovers"));
    fireEvent.click(screen.getByText("Guest requests"));
    fireEvent.click(screen.getByText("Cash & Shifts"));
    fireEvent.click(screen.getByText("Rooms ready"));
    expect(navigate.mock.calls.flat()).toEqual(["approvals", "team_operations", "guest_requests", "cash_shifts"]);
    expect(desk.actions.onAssignRoom).toHaveBeenCalledOnce();
  });

  it("offers assignment, room readiness review and exact payment actions without bypassing pending status", () => {
    const action = (patch: Partial<TodayArrival>) => deskPlan({
      ...today, arrivals: [{ ...arrival, flags: [], balance: 0, ...patch }], departures: [], transfers: [],
    }).ordered[0].action;
    expect(action({})).toBe("Assign room");
    expect(action({ hasRoom: true, roomReady: false })).toBe("Review arrival");
    expect(action({ hasRoom: true, roomReady: true, balance: 0.01 })).toBe("Take payment");
    expect(action({ hasRoom: true, roomReady: true, pending: true })).toBe("Review booking");
    expect(action({ hasRoom: true, roomReady: true, balance: null })).toBe("Review booking");
  });

  it("flags stale data, blocks outdated shortcuts and offers retry without a false zero", () => {
    const { desk } = show({ stale: true }, { ...data, metrics: { ...data.metrics, shiftUnavailable: true } });
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Check out/ }).hasAttribute("disabled")).toBe(true);
    expect(screen.queryByText("₱0.00")).toBeNull();
    expect(screen.queryByText("₱8,100.50")).toBeNull();
    fireEvent.click(screen.getByText("Try again"));
    expect(desk.refresh).toHaveBeenCalledOnce();
  });

  it("keeps reservation matches private until typing and searches in-house room numbers", () => {
    const open = vi.fn();
    const items = deskCommands({ ...today, inHouse: [departure] }, [{ id: "d", guest_name: "Luis" }], vi.fn(), vi.fn(), vi.fn());
    render(<CommandPalette isOpen pinScope="front_desk:test" onClose={vi.fn()} items={items.map(item =>
      "onSelect" in item ? item : { ...item, onSelect: () => open(item.stayId) })} />);
    expect(screen.queryByText("Luis")).toBeNull();
    const input = screen.getByRole("combobox", { name: "Search workspace" });
    fireEvent.change(input, { target: { value: "308" } });
    expect(screen.getAllByRole("option", { name: /Luis/ })).toHaveLength(1);
    expect(screen.getByRole("complementary", { name: "Preview" }).textContent).toContain("Balance due");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(open).toHaveBeenCalledWith("d");
  });
});
