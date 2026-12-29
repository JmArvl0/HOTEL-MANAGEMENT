// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TransportationRequestList } from "./transportation-request-list";
import { ReservationRides } from "./reservation-rides";
import type { CustomerTransportationRequest } from "@/lib/transportation-display";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const trip: CustomerTransportationRequest = {
  id: "outbound", reservation_id: "stay", passenger_count: 2, pickup_location: "Haven Hotel",
  dropoff_location: "NAIA Terminal 3", pickup_date: "2031-04-17", pickup_time: "09:25:00",
  return_date: null, return_time: null, return_location: null, service_type: "DROPOFF", status: "REQUESTED",
  version: 8, created_at: "2031-04-16T09:00:00Z", special_instructions: "Two bags",
  driver_name: "Former assignment", vehicle_type: "Old van", cancellation_reason: null,
  customer_visible_notes: "Meet at the main entrance", fare_amount: 680, fleetDispatched: true,
  rideUpdates: [{ leg: "OUTBOUND", status: "IN_TRANSIT" }],
  reservation: { confirmation_number: "STAY-45", room_type: "Deluxe", check_in: "2031-04-14", check_out: "2031-04-18" },
};
const round: CustomerTransportationRequest = {
  ...trip, id: "return", pickup_location: "Terminal 2", dropoff_location: "Haven Hotel",
  service_type: "ROUND_TRIP", return_date: "2031-04-18", return_time: "15:30:00", return_location: "Port",
  rideUpdates: [{ leg: "OUTBOUND", status: "COMPLETED" }, { leg: "RETURN", status: "SCHEDULED" }],
};
const button = (name: string) => screen.getByRole("button", { name });
const ride = () => within(screen.getByRole("region", { name: "Selected ride" }).querySelector<HTMLElement>(".rp-ticket")!);
const history = () => within(screen.getByRole("region", { name: "Your rides" }));
const snapshot = {
  rides: [{ leg: "OUTBOUND", driverName: "Current driver", plateNumber: "XYZ 123", vehicleDescription: "Silver car",
    trackingUrl: "https://tracker.example.test", trackingExpiresAt: "2000-01-01T00:00:00Z" }],
};

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("fetch", vi.fn(async () => Response.json(snapshot)));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("opens the matching ride from a stay and only offers planning on eligible stays", () => {
  const { rerender } = render(<ReservationRides id="stay" trips={[round]} canArrange />);
  expect(screen.getByRole("link", { name: /View ride/ }).getAttribute("href")).toBe("/account/transportation?reservation=stay&ride=return");
  expect(screen.getByText("Completed")).toBeTruthy();
  expect(screen.getByText("Return · Waiting for a driver")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Plan a ride" }).getAttribute("href")).toBe("/account/transportation?reservation=stay&arrange=1");
  rerender(<ReservationRides id="stay" trips={[{ ...trip, status: "CANCELLED" }]} />);
  expect(screen.getByText("Cancelled")).toBeTruthy();
  expect(screen.queryByText("Driver on the way")).toBeNull();
  rerender(<ReservationRides id="stay" trips={[]} canArrange={false} />);
  expect(screen.queryByRole("link", { name: "Plan a ride" })).toBeNull();
  expect(screen.getByText("No rides for this stay.")).toBeTruthy();
});

it("keeps the planned map unmounted until requested and separates the confirmed time from driver status", async () => {
  render(<TransportationRequestList requests={[trip]} progress={{ [trip.id]: {
    signature: "v1", travelerName: null, legs: [{ leg: "OUTBOUND", times: {}, confirmedPickup: "2031-04-17T02:15:00Z" }],
  } }} />);
  expect(await ride().findByText("Current driver")).toBeTruthy();
  expect(ride().getByText("XYZ 123")).toBeTruthy();
  expect(ride().getByText("Confirmed pickup")).toBeTruthy();
  expect(ride().getByText(/10:15/)).toBeTruthy();
  expect(screen.queryByText("Former assignment")).toBeNull();
  expect(screen.queryByRole("link", { name: /Track with Fleet/ })).toBeNull();
  expect(document.querySelector(".rt-map")).toBeNull();
  fireEvent.click(button("Route map"));
  const map = screen.getByRole("dialog", { name: "Route map" });
  expect(map.querySelector(".rt-map")).toBeTruthy();
  expect(within(map).getByText(trip.dropoff_location)).toBeTruthy();
  fireEvent.click(button("Close dialog"));
  expect(document.querySelector(".rt-map")).toBeNull();
  fireEvent.click(button("Ride details"));
  const details = within(screen.getByRole("dialog", { name: "Ride details" }));
  expect(details.getByText("Two bags")).toBeTruthy();
  expect(details.getByText("Meet at the main entrance")).toBeTruthy();
  expect(details.getByText(/680/)).toBeTruthy();
  expect(details.queryByText(/added to your stay folio/i)).toBeNull();
  expect(details.queryByRole("button", { name: "Cancel ride" })).toBeNull();
});

it("uses the unfinished leg in history and honors direct ride selection and keyboard switching", async () => {
  render(<TransportationRequestList requests={[trip, round]} initialRide={round.id} />);
  expect(ride().getByText("Port")).toBeTruthy();
  expect(ride().getByText(/3:30/)).toBeTruthy();
  expect(history().getByText("Port")).toBeTruthy();
  fireEvent.keyDown(button("Return ride"), { key: "ArrowLeft" });
  expect(ride().getByText("Terminal 2")).toBeTruthy();
  expect(ride().queryByText("Port")).toBeNull();
  fireEvent.click(button("Completed"));
  expect(screen.getByText("No rides match this filter.")).toBeTruthy();
  fireEvent.click(button("Show all rides"));
  fireEvent.click(history().getByText("NAIA Terminal 3"));
  expect(await ride().findByText("Current driver")).toBeTruthy();
  expect(ride().getByText("NAIA Terminal 3")).toBeTruthy();
});

it("keeps a failed cancellation in the dialog and only sends the reviewed request version", async () => {
  const request = { ...round, fleetDispatched: false, rideUpdates: [] };
  const send = vi.fn(async (url: string) => String(url).endsWith("/cancel")
    ? Response.json({ error: "Ride changed" }, { status: 409 }) : Response.json({ rides: [] }));
  vi.stubGlobal("fetch", send);
  render(<TransportationRequestList requests={[request]} />);
  fireEvent.click(button("Ride details"));
  fireEvent.click(button("Cancel ride"));
  const dialog = within(screen.getByRole("dialog", { name: "Cancel this ride?" }));
  expect(dialog.getByText(/both rides/)).toBeTruthy();
  expect(dialog.getByText(/Port/)).toBeTruthy();
  fireEvent.click(dialog.getByRole("button", { name: "Cancel ride" }));
  expect(await dialog.findByText("Cancellation needs attention")).toBeTruthy();
  expect(send).toHaveBeenCalledWith("/api/account/transportation/return/cancel", expect.objectContaining({
    method: "POST", body: JSON.stringify({ expectedVersion: request.version }),
  }));
  expect(refresh).not.toHaveBeenCalled();
  fireEvent.click(dialog.getByRole("button", { name: "Keep ride" }));
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Cancel this ride?" })).toBeNull());
});

it("distinguishes a previously posted hotel fare from a quote", async () => {
  render(<TransportationRequestList requests={[{ ...trip, fare_posted_at: "2031-04-16T10:30:00Z" }]} />);
  await ride().findByText("Current driver");
  fireEvent.click(button("Ride details"));
  const details = within(screen.getByRole("dialog", { name: "Ride details" }));
  expect(details.getByText("added to your stay folio")).toBeTruthy();
});

it("hides assignment details after cancellation and offers reservations when no stay is eligible", () => {
  const { rerender } = render(<TransportationRequestList requests={[{ ...trip, status: "CANCELLED" }]} />);
  expect(ride().queryByText("Former assignment")).toBeNull();
  expect(screen.queryByRole("button", { name: "Route map" })).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
  rerender(<TransportationRequestList requests={[]} canRequest={false} />);
  expect(screen.getByRole("link", { name: "My reservations" }).getAttribute("href")).toBe("/my-reservations");
});
