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
    expect(screen.getByRole("heading", { name: "Dispatch queue" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Trip list" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Itinerary" })).toBeTruthy();
    expect(within(screen.getByRole("region", { name: "Next operational step" })).getByText("Review request")).toBeTruthy();
    const allChip = screen.getByRole("button", { name: /All/ });
    expect(allChip.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: /Needs planning/ }).getAttribute("aria-pressed")).toBe("false");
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
    fireEvent.click(screen.getAllByRole("button", { name: /Clear filters/ })[0]);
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
