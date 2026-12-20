// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import ForecastHelp, { FORECAST_HELP } from "./forecast-help";
import { ForecastHeader, FORECAST_TABS } from "./forecast-workspace";

afterEach(cleanup);

describe("How to read this", () => {
  it("has plain help for every analytics view", () => {
    for (const tab of FORECAST_TABS) {
      const help = FORECAST_HELP[tab.key];
      expect(help.shows.length).toBeGreaterThan(20);
      expect(help.read.length).toBeGreaterThan(0);
      expect(help.act.length).toBeGreaterThan(20);
    }
  });

  it("starts closed and opens to the three answers", () => {
    render(<ForecastHelp view="occupancy" />);
    const summary = screen.getByText("How to read this");
    const details = summary.closest("details")!;
    expect(details.open).toBe(false);
    fireEvent.click(summary);
    expect(details.open).toBe(true);
    for (const term of ["What it shows", "How to read it", "What to do with it"]) expect(screen.getByText(term)).toBeTruthy();
    expect(screen.getByText(/Bars are rooms already booked. They are facts./)).toBeTruthy();
  });

  it("comes with every forecast header", () => {
    render(<ForecastHeader view="inventory" title="Inventory" description="Supplies" period="Dec 20 – Dec 22" />);
    expect(screen.getByText("How to read this").closest("details")?.getAttribute("data-view")).toBe("inventory");
  });
});
