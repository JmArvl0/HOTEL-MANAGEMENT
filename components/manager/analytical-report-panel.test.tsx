// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { summarizePeriod } from "@/lib/analytics/report-period";
import { scoreForecasts } from "@/lib/analytics/evaluation";
import { shiftDate } from "@/lib/analytics/types";
import { HotelReports } from "./analytical-report-panel";
import { change, type Snapshot } from "./report-display";
import { reportCsv } from "./report-export";

function snapshot(from = "2026-01-01", through = "2026-01-30"): Snapshot {
  const count = (Date.parse(through) - Date.parse(from)) / 86400000 + 1;
  const days = (offset: number) => Array.from({ length: count }, (_, i) => ({
    date: shiftDate(from, i + offset), closed: true, booked: 2, supply: 10, roomAccrual: i === 1 ? null : 150,
    collections: 100, refunds: 0, actualOccupancy: null,
  }));
  const trend = days(0), previousTrend = days(-count);
  return {
    trend, previousTrend, current: summarizePeriod(trend), prior: summarizePeriod(previousTrend),
    range: { from, through }, previous: { from: previousTrend[0].date, through: shiftDate(from, -1) },
    calendarToday: "2026-01-31", generatedAt: "2026-01-31T00:00:00Z", zone: "Asia/Manila",
    choices: { types: ["Twin"], sources: ["Direct"] }, byRoomType: [], recurring: [],
    booking: { count: 0, cancelled: 0, arrivalCount: 0, noShows: 0, leadDays: null, stayNights: null, stayCount: 0, sources: [] },
    service: { turnaround: null, readyCount: 0, firstResponse: null, responseCount: 0, completion: null, completionCount: 0, requestsOpened: 0 },
    forecast: { model: null, ...scoreForecasts([]) },
  };
}

function setup(role: "owner" | "manager" = "owner") {
  const state = { code: 200 };
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    calls.push(url);
    const params = new URL(url, "http://localhost").searchParams;
    if (url.includes("analytical-report")) return Response.json(state.code === 200 ? {
      data: snapshot(params.get("from") ?? undefined, params.get("through") ?? undefined),
    } : { error: "Unavailable" }, { status: state.code });
    if (params.has("record")) return Response.json({ data: { id: "r", version: 2, snapshot: {} } });
    return Response.json({ data: { rows: [{ report_date: "2026-01-30", submitted_at: "2026-01-30T04:00:00Z", id: "r", version: 1, status: "submitted" }] } });
  });
  const maintenance = vi.fn();
  render(<HotelReports role={role} onMaintenance={maintenance} />);
  return { state, calls, maintenance };
}

const click = async (name: string | RegExp) => fireEvent.click(await screen.findByRole("button", { name }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("Haven Reports", () => {
  it("preserves the period, selected metric and day across daily history, and rejects a changed snapshot", async () => {
    const { calls } = setup();
    await click(/Booked occupancy/);
    await click("7 days");
    await screen.findByText(/7 completed days/);
    const chart = screen.getByRole("slider");
    fireEvent.keyDown(chart, { key: "Home" });
    expect(chart.getAttribute("aria-valuenow")).toBe("1");
    await click("Day details");
    expect(screen.queryByText("View saved report")).toBeNull();
    await click("Close dialog");
    fireEvent.keyDown(chart, { key: "End" });
    await click("Day details");
    await click("View saved report");
    await screen.findByText(/This report changed/);
    expect(calls.some(url => url.includes("?record=r"))).toBe(true);
    expect(calls.some(url => url.includes("?date="))).toBe(false);
    await click("Performance");
    expect(screen.getByRole("slider").getAttribute("aria-label")).toContain("Booked occupancy");
    expect(screen.getByRole("slider").getAttribute("aria-valuenow")).toBe("7");
    expect(calls.filter(path => path.includes("analytical-report"))).toHaveLength(2);
  });

  it("keeps failed requests separate from the displayed filters and clears data on denial", async () => {
    const { state } = setup("manager");
    await screen.findByRole("slider");
    state.code = 503;
    await click("7 days");
    await screen.findByText(/last successful report/);
    expect(screen.getByText(/30 completed days/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Export" }).hasAttribute("disabled")).toBe(true);
    state.code = 403;
    await click("Try again");
    await screen.findByText("Report access is unavailable.");
    expect(screen.queryByRole("slider")).toBeNull();
  });

  it("compares partial weeks, keeps missing evidence clear and opens the same dates in accuracy", async () => {
    const { calls, maintenance } = setup();
    await click("Weekly");
    expect(screen.getByRole("slider").getAttribute("aria-valuemax")).toBe("5");
    await click("Maintenance");
    await click("Review current maintenance");
    expect(maintenance).toHaveBeenCalledOnce();
    await click("Forecast accuracy");
    expect(screen.getByText(/Comparison unavailable/)).toBeTruthy();
    await click("View forecast accuracy");
    await waitFor(() => expect(calls.some(url => url.includes("evaluation") && url.includes("from=2026-01-01&through=2026-01-30"))).toBe(true));
    await click("Back to performance");
    expect(screen.getByRole("slider").getAttribute("aria-valuemax")).toBe("5");
  });

  it("inspects a partial week and its individual days without reloading the report", async () => {
    const { calls } = setup("manager");
    await click(/Collections/);
    await click("Bar chart");
    await click("Weekly");
    const chart = screen.getByRole("slider");
    expect(chart.getAttribute("aria-valuetext")).toContain("200.00");
    expect(chart.getAttribute("aria-valuetext")).toContain("Previous");
    await click(/Compare with/);
    expect(chart.getAttribute("aria-valuetext")).not.toContain("Previous");
    fireEvent.keyDown(chart, { key: "Enter" });
    const week = within(screen.getByRole("dialog", { name: "Week details" }));
    expect(week.getAllByRole("button", { name: /Collections/ })).toHaveLength(2);
    fireEvent.click(week.getByRole("button", { name: /Jan 29/ }));
    const date = screen.getByRole("combobox", { name: "Inspect day" }) as HTMLSelectElement;
    expect(date.value).toBe("2026-01-29");
    expect(screen.queryByText("View saved report")).toBeNull();
    fireEvent.change(date, { target: { value: "2026-01-30" } });
    expect(screen.getByText("View saved report")).toBeTruthy();
    await click("Back to week");
    await click("Close dialog");
    await click("Line chart");
    expect(calls.filter(url => url.includes("analytical-report"))).toHaveLength(1);
  });

  it("keeps gaps, opens scoped filters and only renders full tables for details or print", async () => {
    const { calls } = setup();
    const chart = await screen.findByRole("slider");
    fireEvent.keyDown(chart, { key: "Home" });
    fireEvent.keyDown(chart, { key: "ArrowRight" });
    expect(chart.getAttribute("aria-valuetext")).toContain("Missing room prices");
    await click("Bookings & rooms");
    await click("Change filters");
    fireEvent.change(screen.getByRole("combobox", { name: "Room type" }), { target: { value: "Twin" } });
    await click("Show 30 days");
    await screen.findByRole("button", { name: "Filters applied" });
    expect(calls.some(url => url.includes("roomType=Twin"))).toBe(true);
    expect(screen.queryByRole("table")).toBeNull();
    await click("Daily figures");
    expect(within(screen.getByRole("dialog")).getAllByRole("table")).toHaveLength(2);
    await click("Close dialog");
    expect(screen.queryByRole("table")).toBeNull();
    act(() => { window.dispatchEvent(new Event("beforeprint")); });
    expect(document.querySelectorAll(".hr-print .hr-table")).toHaveLength(2);
    expect(document.querySelectorAll(".hr-print .hr-piece")).toHaveLength(4);
    act(() => { window.dispatchEvent(new Event("afterprint")); });
    expect(document.querySelector(".hr-print")).toBeNull();
  });

  it("provides an accessible booked occupancy table and hands off the selected chart to print or save as PDF", async () => {
    const print = vi.spyOn(window, "print").mockImplementation(() => undefined);
    setup("manager");
    await click(/Booked occupancy/);
    expect(screen.getByRole("slider", { name: "Inspect Booked occupancy" }).getAttribute("aria-valuetext")).toContain("20%");
    await click("Daily figures");
    const current = within(screen.getByRole("table", { name: /Selected/ }));
    expect(current.getByRole("columnheader", { name: "Booked occupancy" })).toBeTruthy();
    const first = within(current.getAllByRole("row")[1]);
    expect(first.getByRole("rowheader", { name: /Jan 1, 2026/ })).toBeTruthy();
    expect(first.getByRole("cell", { name: "20%" })).toBeTruthy();
    await click("Close dialog");
    await click("Export");
    await click(/Print or save as PDF/);
    await waitFor(() => expect(print).toHaveBeenCalledOnce());
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("does not mount performance controls for Front Desk", () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    render(<HotelReports role="front_desk" onMaintenance={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Performance" })).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("exports both periods and escapes formula-like source names without inventing prior ratios", () => {
    const data = snapshot();
    const csv = reportCsv(data, { roomType: "", source: " =SUM(1)" });
    expect(csv).toContain("' =SUM(1)");
    expect(csv).toContain('"Previous daily trend","bookedOccupancy","2025-12-02","20"');
    expect(csv).toContain('"Daily trend","roomAccrual","2026-01-02",""');
    expect(change("bookedOccupancy", 30, 0)).toBe("+30 pp");
    expect(change("adr", 30, null)).toBeNull();
  });
});
