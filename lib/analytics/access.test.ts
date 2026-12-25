import { describe, expect, it } from "vitest";
import {
  canApprovePredictiveRates,
  canOpenPredictiveAnalytics,
  canProposePredictiveRates,
  canRefreshForecasts,
  canViewForecast,
  forecastViewsFor,
} from "@/lib/analytics/access";
import type { Role } from "@/lib/types";

// The approved role matrix (2026-12-08). Changing a row here is a policy change.
const matrix: Record<Role, string[]> = {
  manager: ["plan", "occupancy", "rates", "revenue", "housekeeping", "inventory", "maintenance", "seasonal", "evaluation"],
  owner: ["plan", "occupancy", "rates", "revenue", "housekeeping", "inventory", "maintenance", "seasonal", "evaluation"],
  admin: ["evaluation"],
  front_desk: ["plan", "occupancy", "inventory"],
  housekeeping: ["plan", "housekeeping", "inventory"],
  maintenance: ["plan", "inventory", "maintenance"],
  accounting: [],
  guest: [],
};

describe("Predictive Analytics role matrix", () => {
  it.each(Object.entries(matrix))("%s sees exactly its approved views", (role, views) => {
    expect(forecastViewsFor(role as Role)).toEqual(views);
    expect(canOpenPredictiveAnalytics(role as Role)).toBe(views.length > 0);
  });

  it("gives Owner and Manager every view and no one else the rates, revenue or seasonal views", () => {
    for (const role of ["front_desk", "housekeeping", "maintenance", "admin", "accounting", "guest"] as Role[]) {
      expect(canViewForecast(role, "rates")).toBe(false);
      expect(canViewForecast(role, "revenue")).toBe(false);
      expect(canViewForecast(role, "seasonal")).toBe(false);
    }
  });
});

describe("Predictive Analytics actions", () => {
  it("lets only the Manager refresh forecasts or propose rates", () => {
    const roles: Role[] = ["manager", "owner", "admin", "front_desk", "housekeeping", "maintenance", "accounting", "guest"];
    expect(roles.filter(canRefreshForecasts)).toEqual(["manager"]);
    expect(roles.filter(canProposePredictiveRates)).toEqual(["manager"]);
  });

  it("lets only the Owner approve predictive rate proposals", () => {
    const roles: Role[] = ["manager", "owner", "admin", "front_desk", "housekeeping", "maintenance", "accounting", "guest"];
    expect(roles.filter(canApprovePredictiveRates)).toEqual(["owner"]);
  });
});
