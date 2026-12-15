// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import BusinessPerformancePanel, { BusinessPerformanceView } from "./business-performance";
import { businessPerformance, type PerformanceStay } from "@/lib/analytics/performance";

vi.mock("recharts", async importOriginal => {
  const actual = await importOriginal<typeof import("recharts")>();
  return { ...actual, ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div style={{ width: 600, height: 220 }}>{children}</div> };
});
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
    expect(screen.getByText("10%")).toBeTruthy();
    expect(screen.getAllByText(/\+100% vs last week/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/No data vs last month/).length).toBeGreaterThan(0);
  });

  it("switches to this month and shows not enough history for last year", () => {
    render(<BusinessPerformanceView data={data} onOpen={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "This month" }));
    expect(screen.getByRole("button", { name: "This month" }).getAttribute("aria-pressed")).toBe("true");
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
    const fetchMock = vi.fn().mockResolvedValueOnce({ ok: false, json: async () => ({ error: "Business performance is temporarily unavailable." }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ data }) });
    vi.stubGlobal("fetch", fetchMock);
    render(<BusinessPerformancePanel onOpen={vi.fn()} />);
    expect(screen.getByLabelText("Loading business performance")).toBeTruthy();
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("temporarily unavailable"));
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.getByText("10%")).toBeTruthy());
    expect(fetchMock).toHaveBeenCalledWith("/api/owner/performance", { cache: "no-store" });
  });
});
