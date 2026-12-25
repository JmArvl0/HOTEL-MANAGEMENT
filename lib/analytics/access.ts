import type { Role } from "@/lib/types";

// Single authority for who sees which Predictive Analytics view and who may
// act on it (approved 2026-12-08). Routes and the UI both read this map; the
// database RPCs keep their own role checks as the final boundary.

export const FORECAST_VIEWS = [
  "plan",
  "occupancy",
  "rates",
  "revenue",
  "housekeeping",
  "inventory",
  "maintenance",
  "seasonal",
  "evaluation",
] as const;
export type ForecastView = (typeof FORECAST_VIEWS)[number];

export const FORECAST_VIEW_ROLES: Record<ForecastView, readonly Role[]> = {
  // One plan from the forecasts this role may read, so it shows nothing the other views hide.
  plan: ["manager", "owner", "front_desk", "housekeeping", "maintenance"],
  occupancy: ["manager", "owner", "front_desk"],
  rates: ["manager", "owner"],
  revenue: ["manager", "owner"],
  housekeeping: ["manager", "owner", "housekeeping"],
  inventory: ["manager", "owner", "front_desk", "housekeeping", "maintenance"],
  maintenance: ["manager", "owner", "maintenance"],
  seasonal: ["manager", "owner"],
  evaluation: ["manager", "owner", "admin"],
};

export const canViewForecast = (role: Role, view: ForecastView) => FORECAST_VIEW_ROLES[view].includes(role);
export const forecastViewsFor = (role: Role): ForecastView[] => FORECAST_VIEWS.filter(view => canViewForecast(role, view));
export const canOpenPredictiveAnalytics = (role: Role) => forecastViewsFor(role).length > 0;

// Refresh rebuilds the shared snapshot (the daily cron still runs on its own).
export const canRefreshForecasts = (role: Role) => role === "manager";
// Managers propose nightly rates; only the Owner approves predictive proposals.
export const canProposePredictiveRates = (role: Role) => role === "manager";
export const canApprovePredictiveRates = (role: Role) => role === "owner";
// Checks of the forecast on past nights are for the people who act on it.
export const canViewBacktest = (role: Role) => role === "manager" || role === "owner";
// Front Desk works with the next seven nights; the 30, 60 and 90-night outlook is for planning.
export const canViewLongRange = canViewBacktest;
// The people who plan around holidays keep the list. The database checks this again.
export const canManageHotelEvents = canViewBacktest;
