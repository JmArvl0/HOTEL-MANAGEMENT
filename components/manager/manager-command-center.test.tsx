// @vitest-environment jsdom
// Live Manager command center: the payload maps to the approved layout, and
// every action goes through the navigation callback. Unavailable sources show
// as unavailable instead of zero.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within, waitFor } from "@testing-library/react";
import type { CommandCenterData } from "@/lib/command-center";
import HotelCommandCenter from "./hotel-command-center";
import type { FrontDeskToday } from "@/lib/front-desk-today";
import ManagerCommandCenter from "./manager-command-center";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const board = {
  occupied: 39, serviceable: 50, ready: 8, dirty: 3, blocked: 2, toInspect: 0,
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
      housekeeping: 14, maintenance: 6, requests: 5, requestItems: 8, trips: 9, overdueHousekeeping: 3, overdueRequests: 2, criticalMaintenance: 1,
      freshness: { housekeeping: now, maintenance: now, requests: now, transport: now },
    },
    at: now,
  },
  approvals: { data: 2, at: now },
  money: { data: { date: "2026-12-08", received: 184500, outstanding: 42150 }, at: now },
  stock: { data: { low: 1, shortageCount: 6, unknownCount: 2, lowStock: [], forecast: [], through: "2026-12-11" }, at: now },
  alerts: { data: [{ date: "2026-12-12", generatedAt: now, quality: "good", occupancy: 93, issuedOn: "2026-12-08" }], at: now },
} as unknown as CommandCenterData;

function renderCenter(overrides: Partial<Parameters<typeof ManagerCommandCenter>[0]> = {}) {
  const empty = { data: null, busy: false, error: false, at: null };
  const props = { agenda: empty, outlook: empty, data, error: false, busy: false, onRefresh: vi.fn(), onNavigate: vi.fn(), ...overrides };
  render(<ManagerCommandCenter {...props} />);
  return props;
}

describe("ManagerCommandCenter", () => {
  it("starts in Brief and keeps the board usable when the detailed agenda is unavailable", () => {
    const { onNavigate } = renderCenter();
    const brief = screen.getByRole("button", { name: "Brief", pressed: true });
    fireEvent.keyDown(brief, { key: "ArrowRight" });
    const schedule = within(screen.getByRole("region", { name: "Next arrivals and departures" }));
    expect(schedule.getByRole("button", { name: /HVN-2847.+2:30 PM/ })).toBeTruthy();
    fireEvent.click(schedule.getByRole("button", { name: /HVN-2788/ }));
    expect(schedule.getByRole("complementary").textContent).not.toMatch(/AM|PM/);
    fireEvent.click(schedule.getByRole("button", { name: "View departures" }));
    expect(onNavigate).toHaveBeenCalledWith("departures");
    fireEvent.click(brief);
    expect(screen.queryByRole("region", { name: "Next arrivals and departures" })).toBeNull();
  });

  it("shows occupancy, the arrivals queue and the readiness state from the live payload", () => {
    renderCenter();
    expect(screen.getByText("78%")).toBeTruthy();
    expect(screen.getByText("39 of 50 serviceable rooms")).toBeTruthy();
    expect(screen.getByText("Showing 2 of 7 remaining")).toBeTruthy();
    expect(screen.getByText("Room care needed")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Open booking · HVN-2847" })).toBeTruthy();
  });

  it("lists bookings that need another room and opens the booking", () => {
    const today = { today: "2026-12-08", now: "10:42", money: false, arrivals: [], departures: [], transfers: [], roomTypes: [],
      replaceRooms: [{ id: "z", reference: "HVN-Z", guestName: "Rosa", roomNumber: "412", checkIn: "2026-12-10" }] } as FrontDeskToday;
    const props = renderCenter({ agenda: { data: today, busy: false, error: false, at: now } as never });
    const list = within(screen.getByRole("region", { name: "Rooms to replace" }));
    expect(list.getByText("Arrives Dec 10")).toBeTruthy();
    fireEvent.click(list.getByRole("button", { name: "Open booking · Rosa" }));
    expect(props.onNavigate).toHaveBeenCalledWith("arrivals", "z");
  });

  it("ranks attention items with live counts and routes each row to its module", () => {
    const props = renderCenter();
    const list = screen.getByRole("heading", { name: "Manager priorities" }).closest("section") as HTMLElement;
    const maintenance = within(list).getByRole("button", { name: /Review orders/ });
    fireEvent.click(maintenance);
    expect(props.onNavigate).toHaveBeenCalledWith("maintenance");
    fireEvent.click(screen.getByRole("button", { name: /Show all priorities/ }));
    expect(within(list).getByText("High occupancy forecast · 1")).toBeTruthy();
  });

  it("hides medium items when the high-priority filter is selected", () => {
    renderCenter();
    fireEvent.click(screen.getByRole("button", { name: "Urgent" }));
    expect(screen.queryByText(/Overdue housekeeping/)).toBeNull();
    expect(screen.getByText("Overdue guest requests · 2")).toBeTruthy();
  });

  it("switches the service table between arrivals and departures", () => {
    renderCenter();
    fireEvent.click(screen.getByRole("button", { name: /^Departures 0|^Departures 4/ }));
    expect(screen.getByRole("button", { name: "Open booking · HVN-2788" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Open booking · HVN-2847" })).toBeNull();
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
    fireEvent.click(screen.getByRole("button", { name: /^Departures 0|^Departures 4/ }));
    expect(screen.getByText("No departures scheduled today.")).toBeTruthy();
    expect(screen.getAllByText("No arrivals scheduled").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Not activated").length).toBe(2);
  });

  it("says when the occupancy forecast has no high-risk days", () => {
    renderCenter({ data: { ...data, alerts: { data: [], at: now } } as unknown as CommandCenterData });
    fireEvent.click(screen.getByRole("button", { name: /Show cleared/ }));
    expect(screen.getByText("High occupancy forecast · 0").parentElement?.textContent).toContain("Clear");
  });

  it("labels missing room data as unavailable rather than zero", () => {
    renderCenter({ data: { ...data, board: { data: null, at: null } } as unknown as CommandCenterData });
    expect(screen.getByText(/Room and reservation data/).textContent).toContain("Room and reservation data is unavailable");
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
  });
});

const today: FrontDeskToday = {
  today: "2026-12-08", now: "15:00", money: false,
  arrivals: [{ id: "r1", reference: "HVN-2847", guestName: "Sample arrival", roomType: "Twin", roomNumber: "506", hasRoom: true,
    expectedArrival: "14:30", minutesLate: 30, balance: null, depositDue: false, flags: [{ type: "security_alert", instructions: "Review ID" }],
    notes: "Quiet room", requests: [] }],
  departures: [{ id: "d1", reference: "HVN-3", guestName: "Sample departure", roomNumber: "101", balance: null, overdue: true }],
  roomTypes: [{ type: "Twin", ready: 0, preparing: 1, arrivals: 1 }],
  transfers: [{ id: "t1:return", reservationId: "r1", guestName: "Sample arrival", kind: "return", time: "16:00", from: "A", to: "B", passengers: 2, driver: null, status: "REQUESTED" }],
};

it("keeps security alerts above readiness, orders timed events and opens the exact transfer leg", () => {
  const { onNavigate } = renderCenter({ agenda: { data: today, error: false, busy: false, at: 1 } });
  fireEvent.click(screen.getByRole("button", { name: "Timeline" }));
  const timeline = within(screen.getByRole("region", { name: "Today’s schedule" }));
  const [arrival, trip, departure] = timeline.getAllByRole("button");
  expect(arrival.textContent).toContain("Security alert");
  expect(trip.textContent).toContain("4:00 PM");
  expect(departure.textContent).toContain("Overdue checkout");
  fireEvent.click(trip);
  fireEvent.click(timeline.getByRole("button", { name: "Review trip" }));
  expect(onNavigate).toHaveBeenCalledWith("transport", "t1:return");
});

it("groups a stay's flags and timing, separates overdue checkouts, opens the precise trip and room rack", () => {
  const onNavigate = vi.fn();
  renderCenter({ onNavigate, agenda: { data: today, error: false, busy: false, at: 1 } });
  expect(screen.getAllByText("Sample arrival")).toHaveLength(1);
  expect(screen.getByText("Security alert")).toBeTruthy();
  expect(screen.getByText("30 min late")).toBeTruthy();
  expect(screen.queryByText(/Take payment|Balance settled/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /Open booking/ }));
  fireEvent.click(screen.getByRole("button", { name: /Departures 0.*1 overdue/ }));
  expect(screen.getByText("Checkout overdue")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /Transfers 1/ }));
  fireEvent.click(screen.getByRole("button", { name: /Review trip/ }));
  fireEvent.click(screen.getByRole("button", { name: /Room readiness/ }));
  expect(screen.getByText("Short by 1")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /Available now/ }));
  expect(onNavigate.mock.calls).toEqual([["arrivals", "r1"], ["transport", "t1:return"], ["rooms", "available"]]);
});

it("shows the full shortage count, missing estimates and manager decision filter", () => {
  const { onNavigate } = renderCenter({ data: { ...data, alerts: { data: null, at: now } } });
  fireEvent.click(screen.getByRole("button", { name: /Show all priorities/ }));
  expect(screen.getByText("Predicted shortages · 6")).toBeTruthy();
  expect(screen.getByText("No consumption estimate for 2 items.")).toBeTruthy();
  expect(screen.getByText(/Unavailable · High occupancy/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Decisions" }));
  expect(screen.queryByText(/Predicted shortages/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Review approvals" }));
  expect(onNavigate).toHaveBeenCalledWith("approvals");
});

it("refreshes all three sources, retries failure and retains the last good agenda", async () => {
  let failing = true;
  const request = vi.fn(async (url: string) => {
    if (url.includes("outlook")) return failing ? Response.json({}, { status: 503 }) :
      Response.json({ data: { today: today.today, nights: [], cleaning: [], reviews: { items: [], days: 30, average: null } } });
    if (url.includes("front-desk")) return failing ? Response.json({ data: today }) : Response.json({}, { status: 503 });
    return Response.json({ data });
  });
  vi.stubGlobal("fetch", request);
  render(<HotelCommandCenter role="manager" onNavigate={vi.fn()} />);
  await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("temporarily unavailable"));
  expect(screen.getByText("Sample arrival")).toBeTruthy();
  failing = false;
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await screen.findByText("No nights available.");
  expect(screen.getByRole("alert").textContent).toContain("last successful agenda");
  expect(screen.getByText("Sample arrival")).toBeTruthy();
  expect(request.mock.calls.map(([url]) => url).sort()).toEqual(["/api/front-desk/today", "/api/front-desk/today",
    "/api/manager/outlook", "/api/manager/outlook", "/api/staff/command-center", "/api/staff/command-center"]);
});

it("keeps the Owner overview independent of both Manager detail feeds", async () => {
  const request = vi.fn<(url: string, options: RequestInit) => Promise<Response>>(async url => url.includes("performance") ? Response.json({}, { status: 503 }) : Response.json({ data }));
  vi.stubGlobal("fetch", request);
  render(<HotelCommandCenter role="owner" onNavigate={vi.fn()} />);
  await screen.findByText("78%");
  expect(screen.getByRole("heading", { name: "Operations today" })).toBeTruthy();
  expect(screen.queryByText("Haven Brief")).toBeNull();
  expect(request.mock.calls.map(call => call[0]).sort()).toEqual(["/api/owner/performance", "/api/staff/command-center"]);
  expect(request).toHaveBeenCalledWith("/api/staff/command-center", expect.objectContaining({ cache: "no-store" }));
});

it("does not mark incomplete inventory coverage as clear when no known item runs short", () => {
  renderCenter({ data: { ...data, stock: { data: { ...data.stock.data!, shortageCount: 0 }, at: now } } });
  fireEvent.click(screen.getByRole("button", { name: "Follow-ups" }));
  expect(screen.getByText("Unavailable · Predicted shortages")).toBeTruthy();
  expect(screen.queryByText("Predicted shortages · 0")).toBeNull();
});
