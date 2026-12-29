// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { analyticsDay, shiftDate } from "@/lib/analytics/types";
import RoomCatalogPanel from "./room-catalog-panel";

const room = { id: "garden", name: "Garden Twin", active: true, version: 1, beds: "Twin", description: "Garden view",
  amenities: ["Desk"], base_rate: 5000, max_guests: 2, photo_urls: [], badge_color_key: "sage" };
const firstNight = shiftDate(analyticsDay(new Date()), 2);
const lastNight = shiftDate(firstNight, 1);
const plan = { start_date: firstNight, end_date: lastNight, days_of_week: 127, status: "active" };

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

async function showEstimate(response: Response) {
  const request = vi.fn().mockResolvedValueOnce(Response.json({ data: [room] })).mockResolvedValueOnce(response);
  vi.stubGlobal("fetch", request);
  render(<RoomCatalogPanel role="manager"/>);
  fireEvent.click(await screen.findByRole("button", { name: "Preview" }));
  const estimate = await screen.findByRole("button", { name: "Preview stay price" });
  expect(request).toHaveBeenCalledTimes(1);
  fireEvent.click(estimate);
  fireEvent.change(screen.getByLabelText("Check-in"), { target: { value: firstNight } });
  fireEvent.change(screen.getByLabelText("Check-out"), { target: { value: shiftDate(lastNight, 1) } });
  return request;
}

it("estimates each night using the narrowest active rate and never writes a booking", async () => {
  const request = await showEstimate(Response.json({ data: [
    { ...plan, id: "weekend", nightly_rate: 6000 },
    { ...plan, id: "one-day", start_date: lastNight, nightly_rate: 7200.32 },
    { ...plan, id: "proposal", start_date: firstNight, end_date: firstNight, nightly_rate: 500, status: "pending" },
  ] }));
  await screen.findByText("2 nights · ₱13,200.32");
  fireEvent.change(screen.getByLabelText("Check-out"), { target: { value: lastNight } });
  expect(screen.getByText("1 night · ₱6,000")).toBeTruthy();
  expect(request).toHaveBeenCalledTimes(2);
  expect(request.mock.calls[1][0]).toBe("/api/catalog/room-types/garden/rate-plans");
  expect(request.mock.calls.every(([, options]) => !options?.method || options.method === "GET")).toBe(true);
});

it("withholds the total when plans fail and preserves dates for retry", async () => {
  const request = await showEstimate(Response.json({ error: "Unavailable" }, { status: 503 }));
  await screen.findByText("Unable to verify nightly rates.");
  expect(screen.queryByText(/2 nights ·/)).toBeNull();
  request.mockResolvedValueOnce(Response.json({ data: [] }));
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await screen.findByText("2 nights · ₱10,000");
  expect(request).toHaveBeenCalledTimes(3);
});
