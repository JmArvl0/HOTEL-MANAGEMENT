import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  CHART_AXIS,
  CHART_FORECAST,
  CHART_GRID,
  CHART_OCCUPANCY,
  CHART_REPORT_OCCUPANCY,
} from "@/lib/chart-tokens";

// Chart color ownership contract (Stage 1 of the reference-design roadmap).
// The Outlook panel delegates SVG rendering to ForecastTimeline. Guard both
// sides of that boundary, including the shared fallback behind the theme.
const renderers = [
  ["manager-overview", "CHART_OCCUPANCY"],
  ["forecast-workspace", "CHART_GRID"],
  ["performance-reports", "CHART_REPORT_OCCUPANCY"],
] as const;

const sourceOf = (name: string) =>
  readFileSync(join(process.cwd(), "components/manager", name), "utf8");

describe("chart color source contract", () => {
  it("keeps the canonical values in the token module", () => {
    expect(CHART_GRID).toBe("#e8e7e2");
    expect(CHART_AXIS).toBe("#94a3b8");
    expect(CHART_OCCUPANCY).toBe("#176773");
    expect(CHART_REPORT_OCCUPANCY).toBe("#2a9098");
    expect(CHART_FORECAST).toBe("#b8860b");
  });

  it.each(renderers)("%s imports and uses its shared chart token", (name, token) => {
    const source = sourceOf(`${name}.tsx`);
    expect(source).toMatch(new RegExp(`import\\s*\\{[^}]*\\b${token}\\b[^}]*\\}\\s*from\\s*["']@/lib/chart-tokens["']`));
    expect(source).toMatch(new RegExp(`(?:stroke|fill|stopColor)=\\{[^}]*\\b${token}\\b`));
  });

  it("keeps Outlook charts in the shared renderer and the grid theme-aware", () => {
    const panel = sourceOf("predictive-insights-panel.tsx");
    expect(panel).toMatch(/import\s*\{[^}]*\bForecastTimeline\b[^}]*\}\s*from\s*["']\.\/forecast-workspace["']/);
    expect(panel).toContain("<ForecastTimeline");
    expect(panel).not.toMatch(/from\s*["']recharts["']/);
    expect(sourceOf("forecast-workspace.tsx")).toContain("var(--forecast-grid, ${CHART_GRID})");
    expect(sourceOf("forecast-workspace.module.css")).toMatch(/--forecast-grid:\s*[^;]*var\(--st-text-secondary\)/);
  });

  it.each(["predictive-insights-panel", ...renderers.map(([name]) => name)])("%s has no private hex palette", name => {
    expect(sourceOf(`${name}.tsx`)).not.toMatch(/#[\da-f]{3,8}\b/i);
  });
});
