// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import TransportationPanel from "./transportation-panel";

// The connected dispatch screen retains real Front Desk actions while using
// the approved queue, itinerary, and next-step design.
const trip = (overrides: Record<string, unknown> = {}) => ({
  id: "t1", reservation_id: "r1", service_type: "PICKUP",
  pickup_location: "NAIA Terminal 3", dropoff_location: "Haven Hotel",
  pickup_date: "2026-09-07", pickup_time: "20:30",
  return_location: null, return_date: null, return_time: null,
  passenger_count: 2, special_instructions: null, status: "REQUESTED",
  driver_name: null, fare_amount: null, staff_notes: null, customer_visible_notes: null,
  cancellation_reason: null, completed_at: null, version: 1, created_at: "2026-09-01",
  reservations: { confirmation_number: "HVN-260907-ABCD", guest_name: "Mark Cruz", guest_email: null, check_in: "2026-09-07", check_out: "2026-09-09" },
  ...overrides,
});

function mockFetch(trips: unknown[]) {
  const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data: trips, vehicleTypes: [] }) } as Response);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

// The queue and selected detail both show the guest name.
async function loaded() {
  await waitFor(() => expect(screen.getAllByText("Mark Cruz").length).toBeGreaterThan(0));
}

describe("TransportationPanel render layer", () => {
  it("shows the approved dispatch queue and a live next step", async () => {
    mockFetch([trip()]);
    render(<TransportationPanel role="front_desk" />);
    await loaded();
    expect(screen.getByRole("heading", { name: "Transportation requests" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Trip list" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Itinerary" })).toBeTruthy();
    expect(within(screen.getByRole("region", { name: "Next operational step" })).getByText("Review request")).toBeTruthy();
    const allChip = screen.getByRole("button", { name: /All/ });
    expect(allChip.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: /Awaiting confirmation/ }).getAttribute("aria-pressed")).toBe("false");
    const detail = screen.getByRole("complementary", { name: "Trip details" });
    for (const field of ["Driver", "Vehicle", "Folio fare"]) {
      expect(within(detail).getByText(field).nextElementSibling?.getAttribute("data-state")).toBe("pending");
    }
  });

  it("marks assigned transport and a confirmed no-charge fare as ready", async () => {
    mockFetch([trip({ status: "ASSIGNED", driver_name: "Jordan Ramos", transport_vehicle_types: { name: "Executive sedan" }, fare_amount: 0 })]);
    render(<TransportationPanel role="front_desk" />);
    await loaded();
    const detail = screen.getByRole("complementary", { name: "Trip details" });
    for (const field of ["Driver", "Vehicle", "Folio fare"]) {
      expect(within(detail).getByText(field).nextElementSibling?.getAttribute("data-state")).toBe("ready");
    }
    expect(within(detail).getByText("No charge due")).toBeTruthy();
  });

  it("selects a ride and keeps its operational detail available", async () => {
    mockFetch([trip(), trip({ id: "t2", reservations: { confirmation_number: "HVN-260907-ZZZZ", guest_name: "Ana Reyes", guest_email: null, check_in: "2026-09-07", check_out: "2026-09-09" } })]);
    render(<TransportationPanel role="front_desk" />);
    await loaded();
    const list = screen.getByRole("region", { name: "Trip list" });
    fireEvent.click(within(list).getByRole("button", { name: /Ana Reyes/ }));
    const detail = screen.getByRole("complementary", { name: "Trip details" });
    expect(within(detail).getByRole("heading", { name: "Ana Reyes" })).toBeTruthy();
    expect(within(detail).getByRole("button", { name: "Review request" })).toBeTruthy();
  });

  it("clicking History filters the dated dispatch queue", async () => {
    mockFetch([trip(), trip({ id: "t2", status: "COMPLETED", completed_at: new Date().toISOString(), reservations: { confirmation_number: "HVN-260907-ZZZZ", guest_name: "Ana Reyes", guest_email: null, check_in: "2026-09-07", check_out: "2026-09-09" } })]);
    render(<TransportationPanel role="front_desk" />);
    await loaded();
    fireEvent.click(screen.getByRole("button", { name: /History/ }));
    await waitFor(() => expect(screen.queryAllByText("HVN-260907-ABCD").length).toBe(0));
  });

  it("keeps open work ahead of old history in the All queue", async () => {
    mockFetch([trip({ id: "old", status: "COMPLETED", pickup_date: "2025-01-01" }), trip({ id: "open", pickup_date: "2026-09-07", reservations: { confirmation_number: "HVN-260907-ZZZZ", guest_name: "Ana Reyes", guest_email: null, check_in: "2026-09-07", check_out: "2026-09-09" } })]);
    render(<TransportationPanel role="front_desk" />);
    await loaded();
    const rows = within(screen.getByRole("region", { name: "Trip list" })).getAllByRole("button");
    expect(rows[0].textContent).toContain("Ana Reyes");
  });

  it("shows a return leg due today in the Today queue", async () => {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
    mockFetch([trip({ service_type: "ROUND_TRIP", pickup_date: "2026-01-01", return_date: today, return_time: "18:00", return_location: "Haven Hotel" })]);
    render(<TransportationPanel role="front_desk" initialQueue="today" />);
    await loaded();
    const list = screen.getByRole("region", { name: "Trip list" });
    expect(within(list).getByText("Return")).toBeTruthy();
    expect(within(list).getByText("6:00 PM")).toBeTruthy();
  });

  it("directs Fleet-managed rides to Pickup & Fleet without a local assignment action", async () => {
    mockFetch([trip({ status: "SCHEDULED", fleetManaged: true, fleetDispatched: true, fleetAttention: true })]);
    render(<TransportationPanel role="front_desk" />);
    await loaded();
    expect(within(screen.getByRole("region", { name: "Next operational step" })).getByText("Fleet needs attention")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Assign driver & vehicle" })).not.toBeTruthy();
    expect(screen.getByRole("button", { name: /Pickup & Fleet/ })).toBeTruthy();
    const detail = screen.getByRole("complementary", { name: "Trip details" });
    expect(within(detail).getByText("Driver").nextElementSibling?.getAttribute("data-state")).toBe("info");
    expect(within(detail).getByText("Vehicle").nextElementSibling?.getAttribute("data-state")).toBe("pending");
    expect(within(detail).getByText("Folio fare").nextElementSibling?.getAttribute("data-state")).toBe("info");
  });

  it("opens the precise return leg past page one even with identical stay references", async () => {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
    const earlier = Array.from({ length: 7 }, (_, i) => trip({ id: "a" + i, pickup_date: today, pickup_time: "00:00", fleetAttention: true }));
    mockFetch([...earlier, trip({ service_type: "ROUND_TRIP", pickup_date: today, pickup_time: "00:01",
      return_date: today, return_time: "23:59", return_location: "Terminal 1" })]);
    render(<TransportationPanel role="front_desk" initialQueue="today" initialLegId="t1:return" />);
    const list = await screen.findByRole("region", { name: "Trip list" });
    expect(within(list).getByRole("button", { current: true }).textContent).toContain("Haven Hotel → Terminal 1");
    const itinerary = screen.getByRole("region", { name: "Itinerary" });
    expect(within(itinerary).getByText("Terminal 1").closest("[data-current]")?.getAttribute("data-current")).toBe("true");
  });

  it("does not offer actions on a different guest if the dashboard target has gone away", async () => {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
    mockFetch([trip({ pickup_date: today })]);
    render(<TransportationPanel role="front_desk" initialQueue="today" initialLegId="missing:out" />);
    expect(await screen.findByText(/no longer on today’s schedule/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Review request" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Browse all trips" }));
    await loaded();
  });

  it("keeps the last good itinerary visible and locks actions after a failed refresh", async () => {
    const requests = mockFetch([trip()]);
    render(<TransportationPanel role="front_desk" />);
    await loaded();
    requests.mockResolvedValueOnce({ ok: false, json: async () => ({ error: "Unavailable" }) });
    fireEvent.click(screen.getByRole("button", { name: "Refresh trips" }));
    expect(await screen.findByText(/Refresh before taking action/)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Mark Cruz" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Review request" }).hasAttribute("disabled")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Review request" }).hasAttribute("disabled")).toBe(false));
  });

  it("checks pickup against the return and prevents an invalid schedule", async () => {
    mockFetch([trip({ status: "REVIEWED", service_type: "ROUND_TRIP", return_date: "2026-09-07", return_time: "21:15" })]);
    render(<TransportationPanel role="front_desk" />);
    fireEvent.click(await screen.findByRole("button", { name: "Schedule trip" }));
    const dialog = within(await screen.findByRole("dialog"));
    fireEvent.change(dialog.getByLabelText(/Pickup time/), { target: { value: "21:15" } });
    expect(dialog.getByRole("alert").textContent).toContain("before the return");
    expect(dialog.getByRole("button", { name: "Schedule trip" }).hasAttribute("disabled")).toBe(true);
  });

  it("only offers sufficient seats and sends the reviewed round trip fare and version", async () => {
    const data = [trip({ status: "SCHEDULED", service_type: "ROUND_TRIP", return_date: "2026-09-09", return_time: "09:00", return_location: "Terminal 1" })];
    const van = { id: "v1", name: "Van", seats: 6, base_fare: 700, booking_fee: 50 };
    const requests = mockFetch(data).mockResolvedValueOnce({ ok: true, json: async () => ({
      data, vehicleTypes: [van, { ...van, id: "v2", seats: 1, name: "Too small" }],
    }) });
    render(<TransportationPanel role="front_desk" />);
    fireEvent.click(await screen.findByRole("button", { name: "Assign driver & vehicle" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.queryByRole("option", { name: /Too small/ })).toBeNull();
    fireEvent.change(dialog.getByLabelText("Driver name"), { target: { value: "Test Driver" } });
    fireEvent.change(dialog.getByLabelText(/Vehicle type/), { target: { value: "v1" } });
    expect(dialog.getByRole("status").textContent).toContain("1,500");
    fireEvent.click(dialog.getByRole("button", { name: "Assign driver & vehicle" }));
    await waitFor(() => expect(requests.mock.calls[1][0]).toBe("/api/transportation/t1/transition"));
    expect(JSON.parse(requests.mock.calls[1][1].body)).toMatchObject({
      action: "ASSIGN", expectedVersion: 1, details: { expectedFareMinor: 150000, vehicleTypeId: "v1" },
    });
  });

  it("shows the no-requests empty state without a ride list when nothing exists", async () => {
    mockFetch([]);
    render(<TransportationPanel role="front_desk" />);
    await waitFor(() => expect(screen.getByText("No transportation requests")).toBeTruthy());
    expect(screen.getByText(/appear here as soon as they are submitted/i)).toBeTruthy();
  });

  it("differentiates a filtered empty state and recovers via Clear filters", async () => {
    mockFetch([trip()]);
    render(<TransportationPanel role="front_desk" />);
    await loaded();
    fireEvent.change(screen.getByLabelText("Search transportation requests"), { target: { value: "nowhere" } });
    expect(await screen.findByText("No requests match the current filters or search.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Clear filters/ }));
    await loaded();
  });

  it("hides Front Desk action buttons from the read-only Owner view", async () => {
    mockFetch([trip()]);
    render(<TransportationPanel role="owner" />);
    await loaded();
    expect(screen.queryByRole("button", { name: "Review request" })).not.toBeTruthy();
    expect(screen.getByText("Owner view · Read only")).toBeTruthy();
  });
});

describe("manual Fleet coordination", () => {
  const latest = { event_id: "e1", action: "ESCALATED", recorded_at: "2026-09-07T08:00:00Z", next_follow_up_at: "2026-09-07T08:30:00Z" };
  const ride = trip({ fleetManaged: true, fleetLegs: [
    { leg: "OUTBOUND", delivery: "received", reference: "117", linked: true, latest },
  ] });
  it("records resolution against the selected leg without a Fleet command", async () => {
    const fetchMock = mockFetch([ride]);
    render(<TransportationPanel role="front_desk" />);
    await loaded();
    fireEvent.click(screen.getByRole("button", { name: /Open follow-ups/ }));
    fireEvent.click(screen.getByRole("button", { name: "Record follow-up" }));
    fireEvent.change(screen.getByLabelText("Action"), { target: { value: "RESOLVED" } });
    expect(screen.queryByLabelText(/Next follow-up/)).toBeNull();
    fireEvent.change(screen.getByLabelText("Staff note"), { target: { value: "Driver called back" } });
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ saved: true }) });
    fireEvent.click(screen.getByRole("button", { name: "Save entry" }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([url, init]) => url === "/api/transportation/t1/follow-ups" &&
      init.method === "POST" && JSON.parse(init.body).previousId === "e1")).toBe(true));
    const posts = fetchMock.mock.calls.filter(([, init]) => init?.method === "POST");
    expect(posts).toHaveLength(1);
    expect(JSON.parse(posts[0][1].body)).toMatchObject({ action: "RESOLVED", note: "Driver called back", nextAt: null, leg: "OUTBOUND" });
  });

  it("keeps the same secure fallback ID on retry when randomUUID is unavailable", async () => {
    const fetchMock = mockFetch([ride]);
    render(<TransportationPanel role="front_desk" />);
    await loaded();
    vi.stubGlobal("crypto", { getRandomValues: crypto.getRandomValues.bind(crypto) });
    fireEvent.click(screen.getByText("Record follow-up"));
    fireEvent.change(screen.getByLabelText("Staff note"), { target: { value: "Retry check" } });
    fetchMock.mockResolvedValueOnce(Response.json({}, { status: 503 }));
    fireEvent.click(screen.getByText("Save entry"));
    await screen.findByText(/Save unconfirmed/);
    fetchMock.mockResolvedValueOnce(Response.json({ saved: true }));
    fireEvent.click(screen.getByText("Save entry"));
    await screen.findByText("Follow-up saved");
    const ids = fetchMock.mock.calls.filter(([, init]) => init?.method === "POST").map(([, init]) => JSON.parse(init.body).eventId);
    expect(ids[0]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(ids).toEqual([ids[0], ids[0]]);
  });

  it("preserves the note and does not send without a secure randomness source", async () => {
    const fetchMock = mockFetch([ride]);
    render(<TransportationPanel role="front_desk" />);
    await loaded();
    vi.stubGlobal("crypto", {});
    fireEvent.click(screen.getByText("Record follow-up"));
    fireEvent.change(screen.getByLabelText("Staff note"), { target: { value: "Keep this draft" } });
    fireEvent.click(screen.getByText("Save entry"));
    expect(await screen.findByText(/Unable to create a secure entry ID/)).toBeTruthy();
    expect(screen.getByDisplayValue("Keep this draft")).toBeTruthy();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
  });

  it.each(["owner", "manager"] as const)("shows history without write access for %s", async role => {
    const fetchMock = mockFetch([ride]);
    render(<TransportationPanel role={role} />);
    await loaded();
    expect(screen.queryByText("Record follow-up")).toBeNull();
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ data: [{ ...latest, staff: "Desk", note: "Called dispatch" }] }) });
    fireEvent.click(screen.getByRole("button", { name: "View history" }));
    expect(await screen.findByText("Called dispatch")).toBeTruthy();
  });
});

it("preserves the draft when another Front Desk entry arrives and blocks stale writes", async () => {
  const leg = { leg: "RETURN", delivery: "received", linked: true };
  const ride = trip({ fleetManaged: true, service_type: "ROUND_TRIP", return_date: "2026-09-09",
    return_time: "09:00", return_location: "Airport", fleetLegs: [leg] });
  const fetchMock = mockFetch([ride]);
  render(<TransportationPanel role="front_desk" />);
  await loaded();
  fireEvent.click(screen.getByRole("button", { name: "Record follow-up" }));
  fireEvent.change(screen.getByLabelText("Staff note"), { target: { value: "Guest waiting" } });
  const latest = { event_id: "another", recorded_at: "2026-09-07T09:00:00Z", action: "CONTACT_REACHED" };
  fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ data: [{ ...ride, fleetLegs: [{ ...leg, latest }] }] }) });
  fireEvent.click(screen.getByRole("button", { name: "Refresh trips" }));
  expect(await screen.findByText(/Another entry was saved/)).toBeTruthy();
  expect(screen.getByDisplayValue("Guest waiting")).toBeTruthy();
  expect((screen.getByRole("button", { name: "Save entry" }) as HTMLButtonElement).disabled).toBe(true);
});
