// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import HotelCommandCenter from "@/components/manager/hotel-command-center";
import { BusinessPerformanceView } from "./business-performance";
import { businessPerformance, type PerformanceStay } from "@/lib/analytics/performance";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const stay = (check_in: string, check_out: string, over: Partial<PerformanceStay> = {}): PerformanceStay => ({
  id: check_in, status: "checked_out", source: "Website", created_at: `${check_in}T02:00:00Z`, room_type: "Deluxe", check_in, check_out, nightly_rates: null, total: 2000, ...over,
});
const data = businessPerformance({
  today: "2026-12-15", rooms: 10, earliest: "2026-12-01",
  stays: [stay("2026-12-15", "2026-12-16", { status: "checked_in", total: 4000 }), stay("2026-12-08", "2026-12-09"), stay("2026-12-05", "2026-12-06", { status: "cancelled" })],
});

describe("Owner business performance", () => {
  it("shows tonight's figures with change chips that never rely on color", () => {
    render(<BusinessPerformanceView data={data} onOpen={vi.fn()} />);
    expect(screen.getAllByText("10%").length).toBeGreaterThan(0);
    expect(screen.getAllByText("+100%").length).toBe(3);
    fireEvent.click(screen.getByRole("button", { name: "Comparison period" }));
    fireEvent.click(screen.getByRole("option", { name: "Same night last month" }));
    expect(screen.getAllByText(/No data vs last month/).length).toBeGreaterThan(0);
  });

  it("switches to this month and shows not enough history for last year", () => {
    render(<BusinessPerformanceView data={data} onOpen={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "This month" }));
    expect(screen.getByRole("button", { name: "This month" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Comparison period" }));
    fireEvent.click(screen.getByRole("option", { name: "Same days last year" }));
    expect(screen.getAllByText(/No data vs last year/).length).toBe(4);
  });

  it("links to the Revenue Forecast and the cancellation forecast", () => {
    const onOpen = vi.fn();
    render(<BusinessPerformanceView data={data} onOpen={onOpen} />);
    fireEvent.click(screen.getByRole("button", { name: /Revenue Forecast/ }));
    fireEvent.click(screen.getByRole("button", { name: /Cancellation forecast/ }));
    expect(onOpen.mock.calls).toEqual([["revenue"], ["occupancy"]]);
  });

  it("shows sources, cancellations and a table view of the trend", () => {
    render(<BusinessPerformanceView data={data} onOpen={vi.fn()} />);
    expect(screen.getByText("Website")).toBeTruthy();
    expect(screen.getByText(/Online travel agencies are not recorded/)).toBeTruthy();
    expect(screen.getByText("1 of 2 bookings")).toBeTruthy();
    expect(screen.getByText("View as table")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Last 90 days" }));
    expect(screen.getByText(/last 90 nights/)).toBeTruthy();
  });

  it("loads from the Owner route and offers a retry on error", async () => {
    let fails = true;
    const fetchMock = vi.fn(async (url: string) => {
      if (url === "/api/staff/command-center") return Response.json({}, { status: 503 });
      return fails ? Response.json({}, { status: 503 }) : Response.json({ data });
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<HotelCommandCenter role="owner" onNavigate={vi.fn()} />);
    expect(screen.getByLabelText("Loading business performance")).toBeTruthy();
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("temporarily unavailable"));
    fails = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByRole("button", { name: "Room revenue details" });
    expect(fetchMock).toHaveBeenCalledWith("/api/owner/performance", expect.objectContaining({ cache: "no-store" }));
    fireEvent.click(screen.getByRole("button", { name: "This month" }));
    fails = true;
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    await screen.findByText(/last successful figures/);
    expect(screen.getByRole("button", { name: "This month" }).getAttribute("aria-pressed")).toBe("true");
    for (const url of ["/api/owner/performance", "/api/staff/command-center"]) {
      expect(fetchMock.mock.calls.filter(([u]) => u === url)).toHaveLength(3);
    }
  });

  it("keeps the selected date across views, separates zero from pre-history and resets on period change", () => {
    render(<BusinessPerformanceView data={data} onOpen={vi.fn()} />);
    const slider = screen.getByRole("slider", { name: "Revenue night" });
    fireEvent.change(slider, { target: { value: "0" } });
    expect(slider.getAttribute("aria-valuetext")).toContain("No data");
    fireEvent.change(slider, { target: { value: "23" } });
    expect(slider.getAttribute("aria-valuetext")).toContain("Dec 8, 2026");
    fireEvent.click(screen.getByRole("button", { name: "Calendar" }));
    expect(screen.getByRole("button", { name: /^Dec 8, 2026/ }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: /^Dec 7, 2026/ }));
    fireEvent.click(screen.getByRole("button", { name: "Trend" }));
    expect(screen.getByRole("slider").getAttribute("aria-valuetext")).toContain("₱0 compared");
    fireEvent.click(screen.getByRole("button", { name: "Last 90 days" }));
    expect(screen.getByRole("slider").getAttribute("aria-valuenow") ?? screen.getByRole("slider").getAttribute("value")).toBe("89");
  });

  it("keeps empty history honest", () => {
    const empty = businessPerformance({ today: data.today, rooms: 0, stays: [], earliest: null });
    render(<BusinessPerformanceView data={empty} onOpen={vi.fn()} />);
    expect(screen.getByText("No recorded history for the last 30 nights.")).toBeTruthy();
    expect(screen.queryByRole("slider")).toBeNull();
  });
});
