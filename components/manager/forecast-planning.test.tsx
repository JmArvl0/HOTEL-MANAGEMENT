// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { HotelEvent } from "@/lib/analytics/events";
import type { OutlookDay } from "@/lib/analytics/long-range";
import ForecastArrivalsCard from "./forecast-arrivals-card";
import HotelEventsCard from "./hotel-events-card";
import RevenueForecastPanel from "./revenue-forecast-panel";

globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const TODAY = "2026-12-13";
const answer = (body: unknown, ok = true) => ({ ok, status: ok ? 200 : 409, json: async () => body }) as Response;
const event = (over: Partial<HotelEvent> = {}): HotelEvent =>
  ({ id: "e1", name: "Christmas Day", type: "national_holiday", startDate: "2026-12-25", endDate: "2026-12-25", confirmed: true, note: "Regular holiday", ...over });

describe("HotelEventsCard", () => {
  const setup = (events: HotelEvent[], over = {}) => {
    const onChanged = vi.fn();
    render(<HotelEventsCard today={TODAY} onChanged={onChanged} list={{ events, loading: false, failed: false, reload: vi.fn(), ...over }} />);
    return onChanged;
  };

  it("shows upcoming dates and marks the ones still to confirm", () => {
    setup([event({ id: "old", name: "Bonifacio Day", startDate: "2026-11-30", endDate: "2026-11-30" }), event(), event({ id: "e2", name: "Eid’l Fitr", confirmed: false })]);
    expect(screen.queryByText("Bonifacio Day")).toBeNull();
    expect(screen.getAllByText("To confirm")).toHaveLength(1);
  });

  it("says so when the list can't load", () => {
    setup([], { failed: true });
    expect(screen.getByText(/The forecast still works/)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("adds a local event and refreshes the forecast", async () => {
    const fetchMock = vi.fn(async (...request: [RequestInfo | URL, RequestInit?]) => { void request; return answer({ data: { id: "new" } }); });
    vi.stubGlobal("fetch", fetchMock);
    const onChanged = setup([event()]);
    fireEvent.click(screen.getByRole("button", { name: "Edit holidays and events" }));
    fireEvent.click(screen.getByRole("button", { name: "Add a date" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText("Enter a name.")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: "City fiesta" } });
    expect(screen.queryByText("Enter a name.")).toBeNull();
    fireEvent.change(screen.getByLabelText(/^First day/), { target: { value: "2027-01-20" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("City fiesta was saved.")).toBeTruthy();
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ name: "City fiesta", type: "local_event", startDate: "2027-01-20", endDate: "2027-01-20", confirmed: true, note: "" });
  });

  it("opens the day that was tapped, to edit its entry or add one", () => {
    setup([event()]);
    fireEvent.click(screen.getByRole("button", { name: "Edit holidays and events" }));
    fireEvent.click(screen.getByRole("button", { name: /December 25, 2026, Christmas Day/ }));
    expect((screen.getByLabelText(/^Name/) as HTMLInputElement).value).toBe("Christmas Day");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: /December 28, 2026/ }));
    expect((screen.getByLabelText(/^First day/) as HTMLInputElement).value).toBe("2026-12-28");
  });

  it("asks before removing and keeps the entry when the server refuses", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => answer({ error: "That entry was already removed. Reload the list." }, false)));
    const onChanged = setup([event()]);
    fireEvent.click(screen.getByRole("button", { name: "Edit holidays and events" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove Christmas Day, Dec 25" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect((await screen.findByRole("alert")).textContent).toContain("already removed");
    expect(onChanged).not.toHaveBeenCalled();
  });
});

describe("ForecastArrivalsCard", () => {
  const day: OutlookDay = { date: "2026-12-20", totalRooms: 12, serviceableRooms: 12, roomsAvailableToSell: 0, overbookedRooms: 0, knownOccupied: 12, knownOccupancyPct: 100,
    riskLevel: "high", dataQuality: "limited", basisObservations: 20, confidence: "standard", arrivals: { booked: 12, expected: 11, low: 10, high: 12 } };
  const summary = { bookings: 100, cancelled: 12, noShow: 4, ranges: [{ label: "Up to 7 days ahead", weekday: 5, weekend: null }] };

  it("says how many booked rooms should arrive, and only notes a room may open", () => {
    render(<ForecastArrivalsCard day={day} summary={summary} loading={false} />);
    expect(screen.getByText("Booked 12, expected to arrive about 11")).toBeTruthy();
    expect(screen.getByText(/about 1 room may open up. HAVEN does not overbook/)).toBeTruthy();
    expect(screen.getByText(/12 were cancelled and 4 did not arrive \(16% together\)/)).toBeTruthy();
    expect(screen.getByText("Not enough history")).toBeTruthy();
  });

  it("says when there is too little history", () => {
    render(<ForecastArrivalsCard day={{ ...day, arrivals: undefined }} summary={{ bookings: 3, cancelled: 0, noShow: 0, ranges: [{ label: "Up to 7 days ahead", weekday: null, weekend: null }] }} loading={false} />);
    expect(screen.getByText("Not enough history.")).toBeTruthy();
    expect(screen.queryByText("Usual rates")).toBeNull();
  });
});

describe("RevenueForecastPanel", () => {
  const period = (days: number, expected: object | null) => ({ days, from: TODAY, through: "2027-01-11", booked: { revenue: 250000, rooms: 90, adr: 2777.78, revpar: 416.67 }, expected });
  const data = (expected: object | null) => ({ data: { today: TODAY, generatedAt: "2026-12-13T00:00:00Z", withoutNightlyPrice: 1, periods: [period(7, expected), period(30, expected)],
    nights: [{ date: TODAY, bookedRooms: 3, bookedRevenue: 9000, estimate: expected && { rooms: 5, revenue: 14000, low: 9000, high: 20000 } }] } });

  it("shows booked and expected revenue with the basis", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => answer(data({ revenue: 900000, low: 700000, high: 1100000, rooms: 320, adr: 2812.5, revpar: 1500 }))));
    render(<RevenueForecastPanel refreshKey="a" animated={false} />);
    expect((await screen.findByText("Already booked", { selector: "dt" })).nextSibling?.textContent).toBe("₱250,000");
    expect(screen.getByText("Expected revenue", { selector: "dt" }).nextSibling?.textContent).toBe("₱900,000");
    expect(screen.getByText(/^Likely ₱700K–₱1.1M$/)).toBeTruthy();
    expect(screen.getByText("Room revenue for the next 30 nights")).toBeTruthy();
    expect(screen.getByText(/Prices include VAT and service charge/)).toBeTruthy();
    expect(screen.getByText(/1 booking has no saved nightly price/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "7 days" }));
    expect(screen.getByText("Room revenue for the next 7 nights")).toBeTruthy();
  });

  it("shows bookings only without enough history, and lets people retry a failure", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => answer(data(null))));
    render(<RevenueForecastPanel refreshKey="a" animated={false} />);
    expect(await screen.findByText("Not enough history.")).toBeTruthy();
    cleanup();
    const failing = vi.fn(async () => answer({ error: "x" }, false));
    vi.stubGlobal("fetch", failing);
    render(<RevenueForecastPanel refreshKey="a" animated={false} />);
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    await waitFor(() => expect(failing).toHaveBeenCalledTimes(2));
  });
});
