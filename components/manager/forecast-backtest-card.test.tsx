// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ForecastBacktestCard, { RevenueAccuracyCard } from "./forecast-backtest-card";

const score = (key: string, meanError: number, bias = 0) => ({
  key, fromLead: 1, throughLead: 7, comparisons: 90, meanError, bias, percentageError: 11.2, baselineError: 12.2, averageActual: 57, insideRange: null as number | null
});
const saved = {
  from: "2026-09-14", through: "2026-12-12", generatedAt: "2026-12-12T18:36:00Z", modelVersion: "occupancy-v2", activeRooms: 20, nightsChecked: 90,
  scores: [score("week", 6.2, 2.4), score("next-day", 4.8), score("days-2-3", 0.4), score("days-4-7", 1.1)]
};
const respond = (backtest: unknown, ok = true) =>
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok, json: async () => ok ? { data: { backtest } } : { error: "Unavailable" } } as Response)));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("ForecastBacktestCard", () => {
  it("says in one line how far off the forecast usually is", async () => {
    respond(saved);
    const open = vi.fn();
    render(<ForecastBacktestCard snapshotAt={null} onOpen={open} />);
    expect(await screen.findByText("Usually off by about 6 points")).toBeTruthy();
    expect(screen.getByText(/usually guesses about 2 points too high/)).toBeTruthy();
    expect(screen.getByText("Tomorrow").nextSibling?.textContent).toBe("5 points");
    expect(screen.getByText("2 to 3 days ahead").nextSibling?.textContent).toBe("less than 1 point");
    expect(screen.getByText("4 to 7 days ahead").nextSibling?.textContent).toBe("1 point");
    fireEvent.click(screen.getByRole("button", { name: "View saved comparisons" }));
    expect(open).toHaveBeenCalledOnce();
  });

  it("adds the longer distances and how often the range held", async () => {
    respond({ ...saved, scores: [...saved.scores, { ...score("days-8-30", 8), insideRange: 86 }, { ...score("days-31-60", 9), insideRange: 90 }] });
    render(<ForecastBacktestCard snapshotAt={null} />);
    expect((await screen.findByText("8 to 30 days ahead")).nextSibling?.textContent).toBe("8 points");
    expect(screen.queryByText("61 to 90 days ahead")).toBeNull();
    expect(screen.getByText("Within range beyond 7 days").nextSibling?.textContent).toBe("88%");
    expect(screen.queryByText("How this was checked")).toBeNull();
  });

  it("never shows a score without enough past nights", async () => {
    respond({ ...saved, nightsChecked: 9, scores: [] });
    render(<ForecastBacktestCard snapshotAt={null} />);
    expect(await screen.findByText("Not enough past nights yet.")).toBeTruthy();
    expect(screen.getByText(/It has 9 so far/)).toBeTruthy();
    expect(screen.queryByText(/Usually off/)).toBeNull();
  });

  it("shows the same empty state before the first check", async () => {
    respond(null);
    render(<ForecastBacktestCard snapshotAt={null} />);
    expect(await screen.findByText("Not enough past nights yet.")).toBeTruthy();
  });

  it("shows how far revenue forecasts were for the chosen period only", async () => {
    const revenue = [{ key: "revenue-30", days: 30, comparisons: 60, errorPercent: 8.4, biasPercent: 3.2, baselinePercent: 14.6, meanError: 90000, averageActual: 1000000, insideRange: 81 }];
    respond({ ...saved, revenue });
    render(<RevenueAccuracyCard days={30} refreshKey="a" />);
    expect(await screen.findByText("Usually off by about 8%")).toBeTruthy();
    expect(screen.getByText(/usually about 3% too high/)).toBeTruthy();
    expect(screen.getByText("Error if the last 30 nights were repeated").nextSibling?.textContent).toBe("15%");
    cleanup();
    render(<RevenueAccuracyCard days={90} refreshKey="a" />);
    expect(await screen.findByText("Not enough past nights yet.")).toBeTruthy();
    expect(screen.queryByText(/Usually off/)).toBeNull();
  });

  it("says it is unavailable when loading fails", async () => {
    respond(null, false);
    render(<ForecastBacktestCard snapshotAt={null} />);
    expect(await screen.findByText("Forecast accuracy is unavailable right now.")).toBeTruthy();
  });
});
