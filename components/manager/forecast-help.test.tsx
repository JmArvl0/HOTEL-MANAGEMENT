// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ForecastHeader, FORECAST_TABS } from "./forecast-workspace";

afterEach(cleanup);

describe("Forecast headers", () => {
  it.each(FORECAST_TABS)("keeps the $label date range and actions without a tutorial", tab => {
    render(<ForecastHeader view={tab.key} title={tab.label} period="Dec 20 – Dec 22">
      <button type="button">Review</button>
    </ForecastHeader>);
    expect(screen.getByRole("heading", { name: tab.label })).toBeTruthy();
    expect(screen.getByText("Dec 20 – Dec 22")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Review" })).toBeTruthy();
    expect(screen.queryByText("How to read this")).toBeNull();
  });
});
