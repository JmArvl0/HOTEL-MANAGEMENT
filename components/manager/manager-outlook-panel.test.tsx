// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import ManagerOutlookPanel, { ManagerOutlookView } from "./manager-outlook-panel";
import type { ManagerOutlook } from "@/lib/manager-outlook";

vi.mock("recharts", async importOriginal => {
  const actual = await importOriginal<typeof import("recharts")>();
  return { ...actual, ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div> };
});

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const dates = ["2026-12-19", "2026-12-20", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25"];
const outlook = (over: Partial<ManagerOutlook> = {}): ManagerOutlook => ({
  today: dates[0],
  nights: dates.map((date, index) => ({ date, rooms: 10, booked: index, bookedPct: index * 10, predictedPct: null })),
  forecastReady: false,
  cleaning: dates.map((date, index) => ({ date, tasks: index ? 3 : 0, hours: index === 1 ? 9 : index === 2 ? 3 : null, staffHours: index === 3 ? 0 : 8, staff: index === 3 ? 0 : 1,
    cover: index === 0 ? "quiet" : index === 1 ? "short" : index === 2 ? "covered" : index === 3 ? "no_staff" : "unknown" })),
  cleaningNote: "Some days show tasks only.",
  reviews: { items: [{ id: "v1", rating: 2, comment: "Aircon was loud all night.", guestName: "Maria S.", roomType: "Deluxe", createdAt: "2026-12-18T02:00:00Z" }], average: 3.7, count: 3, days: 30 },
  ...over,
});

describe("Manager week ahead", () => {
  it("shows the busiest booked night and explains that the forecast line needs history", () => {
    render(<ManagerOutlookView data={outlook()} onOpen={vi.fn()} />);
    expect(screen.getByText("60%")).toBeTruthy();
    expect(screen.getByText(/booked rooms only/)).toBeTruthy();
    expect(screen.getByText(/expected line appears once/)).toBeTruthy();
    expect(screen.queryByText("Expected by the night")).toBeNull();
  });

  it("labels each cleaning day in words, never by colour alone", () => {
    render(<ManagerOutlookView data={outlook()} onOpen={vi.fn()} />);
    for (const label of ["Short", "Covered", "No shifts", "No cleaning"]) expect(screen.getByText(label)).toBeTruthy();
    expect(screen.getByRole("img", { name: /9 h of cleaning, 8 h scheduled · 1 person. Short/ })).toBeTruthy();
    expect(screen.getByRole("img", { name: /No housekeeping shift scheduled. No shifts/ })).toBeTruthy();
  });

  it("shows masked reviews with the rating in words and links to the forecast and schedule", () => {
    const onOpen = vi.fn();
    render(<ManagerOutlookView data={outlook()} onOpen={onOpen} />);
    expect(screen.getByRole("img", { name: "2 out of 5 stars" })).toBeTruthy();
    expect(screen.getByText(/Maria S. · Deluxe/)).toBeTruthy();
    expect(screen.getByText("3.7")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Forecast/ }));
    fireEvent.click(screen.getByRole("button", { name: /Schedule/ }));
    expect(onOpen.mock.calls).toEqual([["forecast"], ["roster"]]);
  });

  it("says plainly when there are no reviews yet", () => {
    render(<ManagerOutlookView data={outlook({ reviews: { items: [], average: null, count: 0, days: 30 } })} onOpen={vi.fn()} />);
    expect(screen.getByText(/No guest reviews yet/)).toBeTruthy();
  });

  it("offers a retry when the week ahead cannot load", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "The week ahead is temporarily unavailable." }), { status: 503 })));
    render(<ManagerOutlookPanel onOpen={vi.fn()} />);
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("temporarily unavailable"));
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });
});
