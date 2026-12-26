// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import PredictiveAnalyticsPrototype from "./predictive-analytics-prototype";

afterEach(cleanup);

describe("Owner predictive analytics prototype", () => {
  it("keeps forecast status visible while switching views and hotel nights", () => {
    render(<PredictiveAnalyticsPrototype />);
    expect(screen.getByRole("heading", { name: "Predictive Analytics" })).toBeTruthy();
    expect(screen.getByText("Demand, workload, and risk forecasts for the owner.")).toBeTruthy();
    expect(screen.getByLabelText("Forecast status").textContent).toContain("Calculated");
    expect(screen.getByRole("tablist", { name: "Forecast views" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Thu Dec 31/ }));
    expect(screen.getByLabelText("Selected hotel night").textContent).toContain("6 of 10 rooms");
    fireEvent.click(screen.getByRole("tab", { name: "Inventory" }));
    expect(screen.getByRole("tabpanel", { name: "Inventory" })).toBeTruthy();
    expect(screen.getByLabelText("Forecast status").textContent).toContain("Dec 26 · 1:28 PM");
  });

  it("responds to the theme button, every forecast tab, and every night button", () => {
    render(<PredictiveAnalyticsPrototype />);
    fireEvent.click(screen.getByRole("button", { name: "Switch to dark preview" }));
    expect(screen.getByRole("button", { name: "Switch to light preview" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Switch to light preview" }));
    expect(screen.getByRole("button", { name: "Switch to dark preview" })).toBeTruthy();

    for (const label of ["Demand & rates", "Housekeeping", "Inventory", "Maintenance", "Seasonal", "Accuracy", "Occupancy"]) {
      const tab = screen.getByRole("tab", { name: label });
      fireEvent.click(tab);
      expect(tab.getAttribute("aria-selected")).toBe("true");
      expect(screen.getByRole("tabpanel", { name: label })).toBeTruthy();
    }

    for (const label of [/Sun Dec 27/, /Mon Dec 28/, /Tue Dec 29/, /Wed Dec 30/, /Thu Dec 31/, /Fri Jan 1/, /Sat Jan 2/]) {
      const button = screen.getByRole("button", { name: label });
      fireEvent.click(button);
      expect(button.getAttribute("aria-pressed")).toBe("true");
    }
    fireEvent.keyDown(screen.getByRole("tablist", { name: "Forecast views" }), { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: "Demand & rates" }).getAttribute("aria-selected")).toBe("true");
  });
});
