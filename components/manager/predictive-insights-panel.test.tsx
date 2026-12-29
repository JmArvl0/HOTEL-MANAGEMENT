// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { assessMaintenanceRisk } from "@/lib/analytics/maintenance";
import { forecastOccupancy } from "@/lib/analytics/occupancy";
import PredictiveInsightsPanel from "./predictive-insights-panel";
import ForecastEvaluationPanel from "./forecast-evaluation-panel";

// jsdom has no ResizeObserver and no layout; recharts' ResponsiveContainer needs both.
// Direct globalThis assignments (not vi.stubGlobal) so afterEach's vi.unstubAllGlobals
// can't strip them between tests.
class ResizeObserverStub { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
Element.prototype.getBoundingClientRect = function () {
  return { width: 800, height: 300, top: 0, left: 0, bottom: 300, right: 800, x: 0, y: 0 } as DOMRect;
};

// Render-layer tests for the Predictive Insights storefront: the analytics
// engine's figures arrive from /api/analytics/insights, [Refresh predictions]
// drives the snapshot endpoint, and [Explain with AI] surfaces the zod-validated
// Gemini interpretation. No Gemini call is made live — fetch is stubbed.

const insights = {
  generatedAt: "2026-09-08T02:00:00Z",
  lastSnapshotAt: "2026-09-08T02:35:00Z",
  snapshotCount: 3,
  databaseMode: "supabase",
  occupancy: {
    today: "2026-09-08",
    days: [
      { date: "2026-09-08", totalRooms: 20, knownOccupied: 12, knownOccupancyPct: 60, riskLevel: "medium", dataQuality: "high", basisObservations: 0 },
      { date: "2026-09-09", totalRooms: 20, knownOccupied: 15, knownOccupancyPct: 75, predictedOccupancyPct: 80, predictedOccupied: 16, roomsAvailableToSell: 5, riskLevel: "high", dataQuality: "medium", basisObservations: 14 }
    ],
    method: "Known booked occupancy + average historical pickup",
    notes: []
  },
  housekeeping: {
    today: "2026-09-08",
    days: [
      { date: "2026-09-08", checkoutCleans: 4, stayoverServices: 6, guestRequestTasks: 1.2, inspections: 4, totalTasks: 15.2, workload: "medium", estimatedLaborHours: 7.6, dataQuality: "medium", basisNote: "12 days of history" },
      { date: "2026-09-09", checkoutCleans: 7, stayoverServices: 5, guestRequestTasks: 1.2, inspections: 7, totalTasks: 20.2, workload: "high", estimatedLaborHours: 10.1, dataQuality: "medium", basisNote: "12 days of history" }
    ],
    method: "Expected departures/stayovers + historical durations",
    notes: []
  },
  inventory: {
    today: "2026-09-08",
    items: [
      { itemId: "i1", name: "Bath towels", category: "linen", unit: "pcs", currentStock: 40, reorderPoint: 60, predictedConsumption: 66, projectedShortage: 26, recommendedReorder: 86, risk: "high", riskBasis: "predicted-shortage", dataQuality: "medium", movementDays: 12 },
      { itemId: "i2", name: "Shampoo 40ml", category: "amenities", unit: "bottles", currentStock: 50, reorderPoint: 60, predictedConsumption: null, projectedShortage: null, recommendedReorder: null, risk: "medium", riskBasis: "current-low-stock", belowReorderPoint: true, dataQuality: "limited", movementDays: 3 }
    ],
    shortageCount: 1,
    method: "Mean daily consumption from movements × 3-day horizon",
    notes: []
  },
  maintenance: {
    today: "2026-09-08",
    risks: [
      { roomId: "rm1", roomNumber: "305", category: "air_conditioning", incidents90Days: 4, openIncidents: 1, daysSinceLast: 6, risk: "high", reason: "Room 305: 4 air conditioning work orders in 90 days.", suggestedAction: "Schedule a full inspection", dataQuality: "medium" }
    ],
    elevatedCount: 1,
    method: "Repeat-incidence grouping per room and category, 90-day window",
    notes: []
  }
};

const explanation = {
  explanation: "Occupancy is 75% booked for tomorrow and HAVEN predicts a final 82% based on 14 observations of late pickup.",
  key_factors: ["15 rooms already booked", "Late pickup pattern from the last two weeks"],
  data_quality_note: "Medium history — treat as indicative."
};

function mockFetch(responses: Record<string, unknown>) {
  const fetchMock = vi.fn((input: RequestInfo | URL) => {
    const url = String(input);
    const body = responses[url] ?? (responses[url.split("?")[0]] ?? { data: null });
    return Promise.resolve({ ok: true, json: async () => body } as Response);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("PredictiveInsightsPanel", () => {
  it("shows the approved Owner header and a selectable seven-night capacity scale", async () => {
    mockFetch({ "/api/analytics/insights": { data: { ...insights, occupancy: { ...insights.occupancy, days: [
      insights.occupancy.days[0],
      ...Array.from({ length: 7 }, (_, index) => ({
        ...insights.occupancy.days[1],
        date: `2026-09-${String(index + 9).padStart(2, "0")}`,
        knownOccupancyPct: index * 10,
        predictedOccupancyPct: index === 2 ? undefined : 30 + index * 10,
        predictedOccupied: index === 2 ? undefined : 6 + index * 2,
      }))
    ] } } } });
    const { container } = render(<PredictiveInsightsPanel role="owner" />);
    expect(await screen.findByRole("heading", { name: "Predictive Analytics" })).toBeTruthy();
    const header = screen.getByRole("banner", { name: "Predictive Analytics overview" });
    expect(within(header).getByText("Executive analytics")).toBeTruthy();
    expect(within(header).getByText("Current outlook")).toBeTruthy();
    expect(within(header).getByText("Sep 9 – Sep 15")).toBeTruthy();
    expect(container.querySelector(".insights-title")).toBeNull();
    const outlook = screen.getByRole("region", { name: "Seven-night outlook" });
    expect(within(outlook).getByText("Each bar uses the full 0–100% room capacity scale.")).toBeTruthy();
    expect(within(outlook).getAllByRole("button")).toHaveLength(7);
    expect(within(outlook).getByText("100%")).toBeTruthy();
    expect(within(outlook).getByRole("button", { name: /Sep 11.*No estimate/ })).toBeTruthy();
    const sep10 = within(outlook).getByRole("button", { name: /Sep 10/ });
    expect((sep10.querySelectorAll("i")[0] as HTMLElement).style.width).toBe("40%");
    expect((sep10.querySelectorAll("i")[1] as HTMLElement).style.width).toBe("10%");
    fireEvent.click(sep10);
    expect(sep10.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("heading", { name: /Sep 10 ·/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Housekeeping Workload" }));
    expect(screen.getByRole("heading", { name: "Housekeeping Workload Forecast" })).toBeTruthy();
  });

  it("opens the seasonal outlook and requests a specific date with an earlier reference year", async () => {
    const coldStart = {
      today: "2026-09-08", activeRooms: 20, databaseMode: "supabase",
      days: [{ date: "2026-10-01", referenceDate: "2025-10-01", reference: null, actual: null, bookedRooms: 0, bookedPercent: 0, projectedPercent: null, projectedRooms: null }],
      summary: { comparisonDays: 0, targetDays: 1, hasOpenDates: true, bookedRoomNights: 0, baselinePercent: null, periodOccupancy: null }
    };
    const requests = mockFetch({ "/api/analytics/insights": { data: insights }, "/api/analytics/seasonal-occupancy": { data: coldStart } });
    render(<PredictiveInsightsPanel role="manager" />);
    fireEvent.click(await screen.findByRole("tab", { name: "Seasonal Outlook" }));
    expect(await screen.findByText("No occupancy records for the matching dates yet.")).toBeTruthy();
    expect(screen.queryByText("How this outlook works")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Specific date" }));
    await waitFor(() => expect((screen.getByRole("button", { name: "Show outlook" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.change(screen.getByLabelText("Target date"), { target: { value: "2027-01-21" } });
    fireEvent.click(screen.getByRole("button", { name: "Show outlook" }));
    await waitFor(() => expect(requests).toHaveBeenCalledWith("/api/analytics/seasonal-occupancy?view=date&target=2027-01-21&referenceYear=2026&match=calendar", expect.anything()));
  });

  it("leads with tomorrow’s booked rooms and expected occupancy", async () => {
    mockFetch({ "/api/analytics/insights": { data: insights } });
    render(<PredictiveInsightsPanel role="manager" />);
    expect(await screen.findByText(/15 of 20 rooms are already booked/)).toBeTruthy();
    expect(screen.getByText(/expects 16 rooms to be occupied \(80%\)/)).toBeTruthy();
    expect(screen.queryByText(/housekeeping tasks tomorrow/)).toBeNull();
    expect(screen.getByText("Already booked")).toBeTruthy();
  });

  it("shows a longer outlook with its range and certainty, and can return to the inclusive eight-night range", async () => {
    const day = (date: string, confidence: string, over = {}) => ({
      date, totalRooms: 20, serviceableRooms: 20, roomsAvailableToSell: 16, overbookedRooms: 0, knownOccupied: 4, knownOccupancyPct: 20, predictedOccupied: 11, predictedOccupancyPct: 55,
      lowPct: 40, highPct: 70, pickupRooms: 7, riskLevel: "low", dataQuality: "limited", basisObservations: 24, confidence, ...over
    });
    const requests = mockFetch({ "/api/analytics/insights": { data: insights }, "/api/analytics/long-range": { data: { today: "2026-09-08", usesLastYear: false,
      days: [day("2026-09-09", "standard", { predictedOccupancyPct: 10, predictedOccupied: 2 }), day("2026-09-20", "less_certain"), day("2026-10-20", "rough")] } } });
    render(<PredictiveInsightsPanel role="owner" />);
    fireEvent.click(await screen.findByRole("button", { name: "61 nights" }));
    await waitFor(() => expect(requests).toHaveBeenCalledWith("/api/analytics/long-range?days=60", expect.anything()));
    expect(await screen.findByText(/no records from last year yet/)).toBeTruthy();
    expect(screen.getByText(/expects 16 rooms to be occupied \(80%\)/)).toBeTruthy(); // Tomorrow keeps the standard estimate.
    fireEvent.change(screen.getByLabelText("View a hotel night"), { target: { value: "2026-10-20" } });
    expect(screen.getByText(/Likely between 40% and 70%/).textContent).toContain("Rough guide only.");
    expect(screen.queryByRole("button", { name: /Explain with Gemini/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "8 nights" }));
    expect(screen.getByText("Occupancy outlook · 2 nights")).toBeTruthy();
    expect(screen.queryByText(/Rough guide only/)).toBeNull();
  });

  it("keeps the 7-day outlook when the longer one fails, and hides the choice from Front Desk", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => String(input).includes("long-range")
      ? { ok: false, json: async () => ({ error: "Unavailable" }) } as Response : { ok: true, json: async () => ({ data: String(input).includes("insights") ? insights : null }) } as Response));
    render(<PredictiveInsightsPanel role="manager" />);
    fireEvent.click(await screen.findByRole("button", { name: "91 nights" }));
    expect(await screen.findByText(/90-day outlook couldn’t load/)).toBeTruthy();
    expect(screen.getByText("Occupancy outlook · 2 nights")).toBeTruthy();
    cleanup();
    render(<PredictiveInsightsPanel role="front_desk" />);
    await screen.findByText("Occupancy outlook · 2 nights");
    expect(screen.queryByRole("button", { name: "91 nights" })).toBeNull();
  });

  it("renders inventory risk and maintenance risk detail with honest data-quality notes", async () => {
    mockFetch({ "/api/analytics/insights": { data: insights } });
    render(<PredictiveInsightsPanel role="manager" />);
    await waitFor(() => expect(screen.getByText("Occupancy outlook · 2 nights")).toBeTruthy());
    fireEvent.click(screen.getByRole("tab", { name: "Inventory Consumption" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Bath towels" })).toBeTruthy());
    expect(screen.getByText("26")).toBeTruthy(); // projected shortage
    // Items without movement history are labeled, never guessed.
    expect(screen.getByText(/3 recorded days · more history needed/)).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Recurring Maintenance Risk" }));
    await waitFor(() => expect(screen.getByText(/Room 305: 4 air conditioning work orders/)).toBeTruthy());
    expect(screen.getByText(/Weekly counts unavailable/)).toBeTruthy();
    expect(screen.getByText("Trend unavailable")).toBeTruthy();
    expect(screen.queryByText(/increasing/i)).toBeNull();
    expect(screen.queryByText("Weekly work-order counts")).toBeNull();
  });

  it.each([undefined, {}, { recent: 3, windowDays: 30 }, { previous: 0, recent: null, windowDays: 30 }])(
    "suppresses stale maintenance claims when comparison counts are missing (%j)", async frequency => {
      const issue = { ...insights.maintenance.risks[0], frequency, trend: "increasing",
        reason: "Room 305: 4 air conditioning work orders in 90 days with increasing frequency." };
      const maintenance = { ...insights.maintenance, risks: [issue] };
      mockFetch({ "/api/analytics/insights": { data: { ...insights, maintenance } } });
      render(<PredictiveInsightsPanel role="manager" view="maintenance" onOpenWork={vi.fn()} />);
      expect(await screen.findByText("Trend unavailable")).toBeTruthy();
      const panel = within(screen.getByRole("tabpanel"));
      fireEvent.click(panel.getByText("Data quality"));
      expect(panel.getByText(/90-day total alone cannot establish a trend/)).toBeTruthy();
      expect(panel.queryByText(/increasing|steady|undefined work orders/i)).toBeNull();
      expect(panel.getByText("Last reported", { selector: "dt" }).nextSibling?.textContent).toBe("6 days ago");
      expect(panel.getByRole("button", { name: "Review maintenance work orders" })).toBeTruthy();
    }
  );

  it("shows the actual week-ending buckets from dated repeat orders, including zero weeks", async () => {
    const maintenance = assessMaintenanceRisk({
      today: insights.maintenance.today,
      orders: ["2026-09-02", "2026-09-01"].map(date => ({
        id: date, room_id: "rm1", room_number: "305", category: "air_conditioning", status: "resolved",
        created_at: date + "T09:00:00Z"
      }))
    });
    mockFetch({ "/api/analytics/insights": { data: { ...insights, maintenance } } });
    render(<PredictiveInsightsPanel role="maintenance" view="maintenance" />);
    fireEvent.click(await screen.findByText("Weekly work-order counts"));
    const counts = within(screen.getByRole("region", { name: "Weekly work-order counts" }));
    expect(counts.getByText("Week ending")).toBeTruthy();
    expect(screen.getByText("Increasing")).toBeTruthy();
    expect(screen.getByText("Aug 9 – Sep 7").nextSibling?.textContent).toBe("2 work orders");
    expect(screen.getByText("Jul 10 – Aug 8").nextSibling?.textContent).toBe("0 work orders");
    expect(counts.getByText("Sep 8").nextSibling?.textContent).toBe("1");
    expect(counts.getByText("Sep 1").nextSibling?.textContent).toBe("1");
    expect(counts.getByText("Aug 25").nextSibling?.textContent).toBe("0");
    expect(screen.queryByText(/Weekly counts unavailable/)).toBeNull();
  });

  it("opens Forecast Accuracy and shows empty evidence without implying zero error", async () => {
    const requests = mockFetch({
      "/api/analytics/insights": { data: insights },
      "/api/analytics/evaluation": { data: { from: "2026-08-09", through: "2026-09-07", rows: [], databaseMode: "supabase" } }
    });
    render(<PredictiveInsightsPanel role="manager" />);
    fireEvent.click(await screen.findByRole("tab", { name: "Forecast Accuracy" }));
    expect(await screen.findByText("No saved forecasts for this selection")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Forecast summary" })).toBeNull();
    expect((screen.getByRole("button", { name: "Export CSV" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Forecast"), { target: { value: "inventory" } });
    await waitFor(() => expect(requests).toHaveBeenCalledWith("/api/analytics/evaluation?metric=inventory&days=30", expect.anything()));
  });
  it("does not treat illustrative demo outcomes as measured model accuracy", async () => {
    const rows = Array.from({ length: 14 }, (_, i) => ({
      targetDate: `2026-08-${10 + i}`, actual: 70, baseline: 70, predicted: 60, unit: "%",
      modelVersion: "demo", leadDays: 1, actualSnapshotAt: null, exclusion: null
    }));
    mockFetch({
      "/api/analytics/insights": { data: { ...insights, databaseMode: "demo", lastSnapshotAt: null } },
      "/api/analytics/evaluation": { data: { from: "2026-08-09", through: "2026-09-07", rows, databaseMode: "demo" } }
    });
    render(<PredictiveInsightsPanel role="manager" view="evaluation" />);
    expect(await screen.findByText("No saved comparisons in this demo")).toBeTruthy();
    expect(screen.getByText(/no saved forecast batches or timestamped actuals/)).toBeTruthy();
    expect(screen.queryByText(/0 pp|Last saved forecast batch|forecast was closer/)).toBeNull();
    expect((screen.getByRole("button", { name: "Export CSV" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("states which forecast was closer and keeps the technical metric in the accuracy details", async () => {
    const rows = Array.from({ length: 7 }, (_, i) => {
      const targetDate = `2026-09-0${i + 1}`;
      return { id: targetDate, targetDate, windowStart: targetDate, generatedAt: `${targetDate}T02:35:00+08:00`,
        actual: 80, predicted: 70, baseline: 75, modelVersion: "occupancy-v1", unit: "%",
        historicalObservations: 12, dataQuality: "medium", exclusion: null };
    });
    mockFetch({
      "/api/analytics/insights": { data: insights },
      "/api/analytics/evaluation": { data: { from: "2026-08-09", through: "2026-09-07", rows, databaseMode: "supabase" } }
    });
    render(<PredictiveInsightsPanel role="manager" />);
    fireEvent.click(await screen.findByRole("tab", { name: "Forecast Accuracy" }));
    expect(await screen.findByText("The 7-day average was closer.")).toBeTruthy();
    const summary = within(screen.getByLabelText("Forecast accuracy summary"));
    expect(summary.getByText("10 pp")).toBeTruthy();
    expect(summary.getByText("5 pp")).toBeTruthy();
    expect(screen.getByText(/^MAPE /).closest("details")?.open).toBe(false);
    expect(screen.queryByText("How we measure accuracy")).toBeNull();
  });
  it("lets Admin inspect saved days and open the evidence without counting missing values as zero", async () => {
    const rows = [72, null, 83].map((actual, index) => {
      const targetDate = "2026-09-0" + (index + 1);
      return { id: targetDate, targetDate, windowStart: targetDate, generatedAt: targetDate + "T02:35:00+08:00",
        actual, predicted: 76, baseline: 78, modelVersion: "occupancy-v1", unit: "%",
        historicalObservations: 12, dataQuality: "medium", exclusion: actual == null ? "Actual unavailable" : null };
    });
    mockFetch({ "/api/analytics/evaluation": { data: { from: "2026-09-01", through: "2026-09-03", rows, databaseMode: "supabase" } } });
    render(<ForecastEvaluationPanel command snapshotAt={null} />);
    expect(await screen.findByText("83%")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Previous date" }));
    expect(screen.getByText("—")).toBeTruthy();
    expect(screen.queryByLabelText("Forecast accuracy summary")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "View daily evidence" }));
    const records = within(screen.getByRole("dialog", { name: "Daily evidence" }));
    expect(records.getByText("Actual unavailable")).toBeTruthy();
    expect(records.getAllByRole("row")).toHaveLength(4);
  });
  it("refreshes predictions through the generate endpoint", async () => {
    const fetchMock = mockFetch({
      "/api/analytics/insights": { data: insights },
      "/api/analytics/generate": { data: { generatedAt: "2026-09-08T03:00:00Z", persisted: true } }
    });
    render(<PredictiveInsightsPanel role="manager" />);
    await waitFor(() => expect(screen.getByText("Predictive Analytics")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /Refresh predictions/ }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/analytics/generate", expect.objectContaining({ method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })));
    await waitFor(() => expect(screen.getByText(/Predictions refreshed/)).toBeTruthy());
  });

  it("groups forecast freshness with Refresh predictions", async () => {
    mockFetch({ "/api/analytics/insights": { data: insights } });
    const { container } = render(<PredictiveInsightsPanel role="manager" />);
    await waitFor(() => expect(screen.getByText("Predictive Analytics")).toBeTruthy());
    const hero = container.querySelector(".insights-title")!;
    expect(hero).toBeTruthy();
    expect(hero.querySelector("img")).toBeNull();
    const actions = hero.querySelector(".page-header-actions")!;
    expect(actions).toBeTruthy();
    expect(actions.textContent).toContain("Live forecast calculated");
    expect(actions.textContent).toContain("Refresh predictions");
  });

  it("keeps the outlook first and exposes Forecast Accuracy alongside it", async () => {
    mockFetch({ "/api/analytics/insights": { data: insights } });
    const { container } = render(<PredictiveInsightsPanel role="manager" />);
    await waitFor(() => expect(screen.getByText("Occupancy outlook · 2 nights")).toBeTruthy());
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((tab) => tab.getAttribute("aria-label"))).toEqual([
      "Weekly Plan", "Occupancy Forecast",
      "Demand & Rate Forecast",
      "Revenue Forecast",
      "Housekeeping Workload",
      "Inventory Consumption",
      "Recurring Maintenance Risk",
      "Seasonal Outlook",
      "Forecast Accuracy"
    ]);
    expect(screen.getByRole("tab", { name: "Occupancy Forecast" }).getAttribute("aria-selected")).toBe("true");
    // Only the selected panel renders — sibling forecasts stay out of the DOM.
    expect(screen.queryByRole("heading", { name: "Housekeeping Workload Forecast" })).toBeNull();
    expect(container.querySelectorAll(".insights-row")).toHaveLength(0);
    expect(screen.queryByRole("tabpanel", { name: "Forecast Accuracy" })).toBeNull();
  });

  it("switches forecast panels without reloading the operational forecast", async () => {
    const fetchMock = mockFetch({ "/api/analytics/insights": { data: insights } });
    render(<PredictiveInsightsPanel role="manager" />);
    await waitFor(() => expect(screen.getByText("Occupancy outlook · 2 nights")).toBeTruthy());
    fireEvent.click(screen.getByRole("tab", { name: "Housekeeping Workload" }));
    expect(screen.getByRole("heading", { name: "Housekeeping Workload Forecast" })).toBeTruthy();
    expect(screen.queryByText("Occupancy outlook · 2 nights")).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "Inventory Consumption" }));
    expect(screen.getByRole("button", { name: "Bath towels" })).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Recurring Maintenance Risk" }));
    expect(screen.getByRole("heading", { name: "Flagged rooms and issues" })).toBeTruthy();
    // Tab switches render already-loaded data — the insights endpoint is hit once.
    expect(fetchMock.mock.calls.filter(([url]) => url === "/api/analytics/insights")).toHaveLength(1);
  });

  it("moves tab selection with arrow keys", async () => {
    mockFetch({ "/api/analytics/insights": { data: insights } });
    render(<PredictiveInsightsPanel role="manager" />);
    await waitFor(() => expect(screen.getByText("Occupancy outlook · 2 nights")).toBeTruthy());
    fireEvent.keyDown(screen.getByRole("tablist"), { key: "ArrowRight" });
    expect(screen.getByRole("tabpanel", { name: "Demand & Rate Forecast" })).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("tablist"), { key: "ArrowRight" });
    expect(screen.getByRole("tabpanel", { name: "Revenue Forecast" })).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("tablist"), { key: "ArrowRight" });
    expect(screen.getByRole("heading", { name: "Housekeeping Workload Forecast" })).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("tablist"), { key: "End" });
    expect(screen.getByRole("tabpanel", { name: "Forecast Accuracy" })).toBeTruthy();
  });

  it("keeps the active tab after Refresh predictions", async () => {
    const fetchMock = mockFetch({
      "/api/analytics/insights": { data: insights },
      "/api/analytics/generate": { data: { generatedAt: "2026-09-08T03:00:00Z", persisted: true } }
    });
    render(<PredictiveInsightsPanel role="manager" />);
    await waitFor(() => expect(screen.getByText("Occupancy outlook · 2 nights")).toBeTruthy());
    fireEvent.click(screen.getByRole("tab", { name: "Inventory Consumption" }));
    expect(screen.getByRole("button", { name: "Bath towels" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Refresh predictions/ }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/analytics/generate", expect.objectContaining({ method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })));
    // Still on Inventory — refresh reloads data without resetting navigation.
    expect(screen.getByRole("button", { name: "Bath towels" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Inventory Consumption" }).getAttribute("aria-selected")).toBe("true");
  });

  it("keeps every housekeeping and inventory column in the full-width views", async () => {
    mockFetch({ "/api/analytics/insights": { data: insights } });
    render(<PredictiveInsightsPanel role="manager" />);
    await waitFor(() => expect(screen.getByText("Occupancy outlook · 2 nights")).toBeTruthy());
    fireEvent.click(screen.getByRole("tab", { name: "Housekeeping Workload" }));
    const hkTable = screen.getByRole("table", { name: "Housekeeping workload forecast" });
    expect(within(hkTable).getAllByRole("columnheader")).toHaveLength(11);
    for (const header of ["Checkout cleans", "Stayover services", "Guest requests", "Inspections", "Open now", "Expected new", "Total tasks", "Workload", "Est. work hours", "Based on"]) {
      expect(within(hkTable).getByText(header)).toBeTruthy();
    }
    fireEvent.click(screen.getByRole("tab", { name: "Inventory Consumption" }));
    const invTable = screen.getByRole("table", { name: "Inventory shortage forecast" });
    expect(within(invTable).getAllByRole("columnheader")).toHaveLength(8);
  });

  it("renders the designed empty maintenance state with its disclaimer", async () => {
    mockFetch({ "/api/analytics/insights": { data: { ...insights, maintenance: { ...insights.maintenance, risks: [], elevatedCount: 0 } } } });
    render(<PredictiveInsightsPanel role="manager" />);
    await waitFor(() => expect(screen.getByText("Occupancy outlook · 2 nights")).toBeTruthy());
    fireEvent.click(screen.getByRole("tab", { name: "Recurring Maintenance Risk" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "No repeat issues" })).toBeTruthy());
    expect(screen.getByText("No rooms show recurring work-order patterns in the last 90 days.")).toBeTruthy();
    expect(screen.queryByText("How HAVEN flags repeat issues")).toBeNull();
  });

  it("surfaces the AI explanation with its disclosure line", async () => {
    mockFetch({
      "/api/analytics/insights": { data: insights },
      "/api/ai/explain": { data: explanation, model: "gemini-2.5-flash" }
    });
    render(<PredictiveInsightsPanel role="manager" />);
    await waitFor(() => expect(screen.getByText("Occupancy outlook · 2 nights")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Explain with Gemini" }));
    // The read-only explanation opens in the shared accessible dialog.
    await waitFor(() => expect(screen.getByRole("dialog", { name: "Why this forecast?" })).toBeTruthy());
    expect(screen.getByText(/Late pickup pattern/)).toBeTruthy();
    expect(screen.getByText(/AI-generated operational guidance/)).toBeTruthy();
  });

  it.each([["housekeeping", undefined], ["evaluation", undefined], ["inventory", "i1"]] as const)("offers an explanation on the %s view", async (view, focus) => {
    const request = mockFetch({ "/api/analytics/insights": { data: insights }, "/api/ai/explain": { data: explanation } });
    render(<PredictiveInsightsPanel role="owner" view={view} />);
    fireEvent.click(await screen.findByRole("button", { name: "Explain with Gemini" }));
    await screen.findByRole("dialog", { name: "Why this forecast?" });
    expect(request).toHaveBeenCalledWith("/api/ai/explain", expect.objectContaining({ body: JSON.stringify({ type: view, focus }) }));
  });
});

describe("Forecast screens", () => {
  it("shows stock and use in the same units and distinguishes zero from missing usage", async () => {
    const stocked = { ...insights.inventory.items[0], itemId: "i3", name: "Hand soap", currentStock: 100,
      predictedConsumption: 0, projectedShortage: 0, recommendedReorder: 0, risk: "low", riskBasis: "none" };
    const inventory = { ...insights.inventory, items: [...insights.inventory.items, stocked] };
    mockFetch({ "/api/analytics/insights": { data: { ...insights, inventory } } });
    render(<PredictiveInsightsPanel role="front_desk" view="inventory" />);
    const review = within(await screen.findByRole("region", { name: "Stock review" }));
    expect(review.getByText("40 pcs")).toBeTruthy();
    expect(review.getByText("66 pcs")).toBeTruthy();
    expect(review.getByText("26 pcs short")).toBeTruthy();
    expect(review.getByText("86 pcs")).toBeTruthy();
    expect(review.queryByRole("progressbar")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Next supply" }));
    expect(review.getByText("Expected use").nextSibling?.textContent).toBe("Unavailable");
    expect(review.getByText("50 bottles")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next supply" }));
    expect(review.getByText("No shortage projected")).toBeTruthy();
    expect(review.getByText("Expected use").nextSibling?.textContent).toBe("0 pcs");
    expect(screen.queryByText("How HAVEN estimates stock use")).toBeNull();
  });

  it("turns the plan into steps that open the right view, and can hand it to HAVEN AI", async () => {
    const plan = { from: "2026-09-08", through: "2026-09-14", comparedWith: "2026-09-06T18:35:00Z",
      steps: [
        { id: "a", tone: "bad", date: "2026-09-08", title: "Shampoo 40ml will run short", detail: "50 bottles left.", view: "inventory", focus: "i2" },
        { id: "b", tone: "warn", date: "2026-09-08", title: "Tuesday is the busiest night", detail: "12 booked now.", view: "occupancy", focus: "2026-09-08" },
      ],
      changes: [{ date: "2026-09-09", title: "3 more rooms booked", detail: "3 new bookings." }] };
    mockFetch({ "/api/analytics/insights": { data: { ...insights, plan } } });
    const asked = vi.fn();
    window.addEventListener("haven:ask", asked);
    render(<PredictiveInsightsPanel role="front_desk" />);
    fireEvent.click(await screen.findByRole("tab", { name: "Weekly Plan" }));
    expect(screen.getByText("3 new bookings.")).toBeTruthy();
    expect(screen.getByText("Since the forecast saved Sep 7, 2:35 AM.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Ask HAVEN AI" }));
    expect(asked).toHaveBeenCalledTimes(1);
    window.removeEventListener("haven:ask", asked);
    fireEvent.click(screen.getByRole("button", { name: /Tuesday is the busiest night/ }));
    expect(screen.getAllByRole<HTMLInputElement>("radio")[0].checked).toBe(true);
    fireEvent.click(screen.getByRole("tab", { name: "Weekly Plan" }));
    fireEvent.click(screen.getByRole("button", { name: /Shampoo 40ml will run short/ }));
    expect(screen.getByText("Usage estimate unavailable")).toBeTruthy();
  });

  it("does not show room changes to a role without the room forecast, and says when nothing stands out", async () => {
    mockFetch({ "/api/analytics/insights": { data: { ...insights, plan: { from: "2026-09-08", through: "2026-09-14", steps: [], changes: [], comparedWith: null } } } });
    render(<PredictiveInsightsPanel role="maintenance" view="plan" />);
    expect(await screen.findByText("Nothing stands out in the next 7 days.")).toBeTruthy();
    expect(screen.queryByText("What changed")).toBeNull();
  });

  it("opens housekeeping from a single role-specific action", async () => {
    const open = vi.fn();
    mockFetch({ "/api/analytics/insights": { data: insights } });
    render(<PredictiveInsightsPanel role="housekeeping" view="housekeeping" onOpenWork={open} />);
    fireEvent.click(await screen.findByRole("button", { name: "Open housekeeping tasks" }));
    expect(open).toHaveBeenCalledWith("housekeeping_tasks");
  });

  it("compares cleans and hours by date without implying zero for an untimed day", async () => {
    const days = insights.housekeeping.days.map((day, i) => i ? day : { ...day, estimatedLaborHours: undefined });
    mockFetch({ "/api/analytics/insights": { data: { ...insights, housekeeping: { ...insights.housekeeping, days } } } });
    render(<PredictiveInsightsPanel role="housekeeping" view="housekeeping" />);
    const chart = within(await screen.findByRole("table", { name: "Daily housekeeping comparison" }));
    expect(screen.getByText("Peak workload · Sep 9")).toBeTruthy();
    expect(screen.getByText("Today’s queue · Sep 8")).toBeTruthy();
    expect(chart.getByText("Most tasks").closest("tr")?.textContent).toContain("10.1 h");
    expect(chart.getByText("No estimate").closest("tr")?.textContent).toContain("Sep 8");
    expect(chart.getByText("4")).toBeTruthy();
    expect(screen.queryByText("How HAVEN estimates the work")).toBeNull();
  });

  it("keeps the chosen night through tab changes and opens the calendar for its hotel date", async () => {
    const request = mockFetch({ "/api/analytics/insights": { data: insights } });
    const calendar = vi.fn();
    render(<PredictiveInsightsPanel role="front_desk" onOpenCalendar={calendar} onOpenWork={vi.fn()} />);
    const nights = await screen.findAllByRole<HTMLInputElement>("radio");
    expect(nights[1].checked).toBe(true);
    expect(nights[1].closest("label")?.textContent).toContain("5 left");
    fireEvent.click(nights[0]);
    expect(screen.getByText(/12 of 20 rooms are already booked/)).toBeTruthy();
    expect(screen.getByText(/needs more saved booking snapshots/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /View supply risks/ }));
    expect(screen.getByText("26 pcs short")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Review stock in Inventory/ })).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "Occupancy Forecast" }));
    fireEvent.click(screen.getByRole("button", { name: "View room calendar" }));
    expect(calendar).toHaveBeenCalledWith("2026-09-08");
    expect(request).toHaveBeenCalledTimes(1);
  });

  it.each(["manager", "housekeeping", "maintenance"] as const)("opens only permitted supply work for %s", async role => {
    const onOpenWork = vi.fn();
    mockFetch({ "/api/analytics/insights": { data: insights } });
    render(<PredictiveInsightsPanel role={role} view="inventory" onOpenWork={onOpenWork} />);
    await screen.findByText("26 pcs short");
    fireEvent.click(screen.getByRole("button", { name: "Next supply" }));
    expect(screen.getByText("Usage estimate unavailable")).toBeTruthy();
    expect(screen.queryByText("26 pcs short")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Review stock in Inventory" }));
    expect(onOpenWork).toHaveBeenCalledWith("inventory", "Shampoo 40ml");
  });

  it("keeps the last management night in context when closed history is unavailable", async () => {
    const occupancy = forecastOccupancy({
      today: insights.occupancy.today, reservations: [],
      rooms: [{ id: "room", number: "101", status: "available" }],
    });
    const data = { ...insights, occupancy: { ...occupancy, historyUnavailable: true } };
    mockFetch({ "/api/analytics/insights": { data } });
    const calendar = vi.fn();
    render(<PredictiveInsightsPanel role="manager" onOpenCalendar={calendar} />);
    await screen.findByText("Recorded occupancy is temporarily unavailable.");
    const night = occupancy.days.at(-1)!.date;
    expect(screen.getByText("Occupancy outlook · 8 nights")).toBeTruthy();
    expect(screen.getByText(/Sep 8 – Sep 15 · 8 nights including today/)).toBeTruthy();
    fireEvent.click(screen.getAllByRole("radio").at(-1)!);
    const nights = screen.getAllByRole<HTMLInputElement>("radio");
    expect(nights).toHaveLength(8);
    expect(nights.find(input => input.checked)?.value).toBe(night);
    expect(screen.getByText("No estimates yet")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "View room calendar" }));
    expect(calendar).toHaveBeenCalledWith(night);
  });

  it("recovers from missing data without inventing a forecast or an inventory route", async () => {
    const data = { ...insights, databaseMode: undefined, lastSnapshotAt: null,
      occupancy: { ...insights.occupancy, days: [] }, inventory: { ...insights.inventory, items: [] } };
    const request = vi.fn().mockResolvedValueOnce(Response.json({data:null}))
      .mockResolvedValueOnce(Response.json({data}));
    vi.stubGlobal("fetch", request);
    render(<PredictiveInsightsPanel role="front_desk" onOpenWork={vi.fn()} />);
    expect(screen.getByRole("status").textContent).toContain("Preparing forecasts");
    fireEvent.click(await screen.findByRole("button", {name:"Try again"}));
    await screen.findByText(/No hotel nights/);
    expect(screen.queryByText(/Live forecast calculated/)).toBeNull();
    expect(screen.getAllByRole("tab").map(t => t.textContent)).toEqual(["Plan", "Occupancy", "Inventory"]);
    fireEvent.change(screen.getByLabelText("Forecast view"), {target:{value:"inventory"}});
    expect(screen.getByText("No inventory items")).toBeTruthy();
    expect(screen.queryByRole("button", {name:"Review stock in Inventory"})).toBeNull();
  });
});
