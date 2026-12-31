"use client";

import { SlidingRail } from "@/components/ui/sliding-rail";
import { StockReview } from "./outlook-stock";
import { OutlookNights } from "./outlook-nights";
import { staffSections } from "@/config/role-navigation";
import { fetchPublic, readResponse } from "@/lib/client-errors";

import { userMessage } from "@/lib/errors";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Activity, BedDouble, CalendarDays, Clock, ClipboardCheck, RefreshCw, Sparkles } from "lucide-react";
import { usePrefersReducedMotion } from "@/lib/motion/reduced-motion";
import { TablePagination, useTablePagination } from "@/components/ui/table-pagination";
import { Modal } from "@/components/ui";
import { ModalAnswer, ModalNote } from "@/components/ui/modal-parts";
import { HavenSkeletonCard } from "@/components/ui/haven-data-controls";
import PredictivePricingPanel from "@/components/manager/predictive-pricing-panel";
import ForecastEvaluationPanel, { ForecastAccuracyPreview } from "@/components/manager/forecast-evaluation-panel";
import ForecastBacktestCard from "@/components/manager/forecast-backtest-card";
import ForecastArrivalsCard from "@/components/manager/forecast-arrivals-card";
import HotelEventsCard from "@/components/manager/hotel-events-card";
import RevenueForecastPanel from "@/components/manager/revenue-forecast-panel";
import { useHotelEvents } from "@/components/manager/use-hotel-events";
import { useLongRange } from "@/components/manager/use-long-range";
import { combineOutlook, LONG_RANGE_HORIZONS, type LongRangeHorizon, type OutlookDay } from "@/lib/analytics/long-range";
import SeasonalOccupancyPanel from "@/components/manager/seasonal-occupancy-panel";
import { shiftDate } from "@/lib/analytics/types";
import type { HotelEvent } from "@/lib/analytics/events";
import { canManageHotelEvents, canProposePredictiveRates, canRefreshForecasts, canViewBacktest, canViewForecast, canViewLongRange } from "@/lib/analytics/access";
import type { Role } from "@/lib/types";
import type { EvaluationMetric } from "@/lib/analytics/evaluation";
import type { OccupancyDay } from "@/lib/analytics/occupancy";
import type { HousekeepingDayForecast } from "@/lib/analytics/housekeeping";
import type { InventoryForecast, InventoryRisk } from "@/lib/analytics/inventory";
import { maintenanceRiskKey, maintenanceTrend, type MaintenanceRisk } from "@/lib/analytics/maintenance";
import { FORECAST_TABS, ForecastLegend, ForecastTimeline, QuantityBar, ForecastCard, ForecastChoice, ForecastHeader, ForecastMetrics, ForecastQuality, forecastPeriod, type ForecastTab } from "./forecast-workspace";
import WeekPlanView from "./week-plan-view";
import type { PlanStep, WeekPlan } from "@/lib/analytics/week-plan";
import frame from "./forecast-evaluation-panel.module.css";
import styles from "./forecast-workspace.module.css";
import ownerStyles from "./owner-predictive-insights.module.css";

/**
 * Predictive Insights — the analytics engine's storefront. Every number on
 * this page is computed by HAVEN's own forecast models (lib/analytics); the
 * [Explain with AI] buttons send that same server-rebuilt output to Gemini
 * for interpretation. Gemini never produces figures, and the panel labels
 * what is booked fact versus predicted.
 */

type InsightsData = {
  generatedAt: string; lastSnapshotAt: string | null; snapshotUnavailable?: boolean; snapshotCount: number; databaseMode?: string;
  plan?: WeekPlan;
  occupancy: { today: string; days: OccupancyDay[]; method: string; notes: string[]; historyUnavailable?: boolean; history?: { date: string; percent: number | null }[] };
  housekeeping: { today: string; days: HousekeepingDayForecast[]; method: string; notes: string[] };
  inventory: { today: string; items: InventoryRisk[]; shortageCount: number; attentionCount: number; method: string; notes: string[]; guests?: InventoryForecast["guests"] };
  maintenance: { today: string; risks: MaintenanceRisk[]; elevatedCount: number; method: string; notes: string[]; history?: { date: string; count: number }[] };
};

type Explanation = {
  explanation: string;
  key_factors: string[];
  data_quality_note: string;
};

const AI_DISCLOSURE = "AI-generated operational guidance. Verify important decisions using authoritative HAVEN records.";

const label = (value: unknown) => String(value ?? "—").replaceAll("_", " ");
const fmtDay = (value: string) => {
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", timeZone: "UTC" }).format(date);
};
const fmtStamp = (value: string | null) => value
  ? new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" }).format(new Date(value))
  : "—";
const riskBadge = (risk: string) => `badge ${risk === "high" ? "cancelled" : risk === "medium" ? "pending" : "confirmed"}`;
const inventoryPageSize = 10;
const stockPriority = { "predicted-shortage": 3, "current-low-stock": 2, "predicted-below-reorder": 1, none: 0 };
const priority = { high: 2, medium: 1, low: 0 };
const percent = (value: number | undefined) => value === undefined ? "—" : `${value}%`;
const fixed = (value: number | undefined | null, unit: string) => value == null ? "—" : `${value} ${unit}`;
/** Compact evidence for the selected supply, using the same hotel nights as the model. */
export function guestSentence(guests: NonNullable<InventoryForecast["guests"]>, item: Pick<InventoryRisk, "basis" | "perGuestNight" | "unit" | "predictedConsumption">) {
  const total = guests.upcoming.reduce((sum, day) => sum + day.guests, 0);
  const facts = [`${total} booked guest-nights`];
  if (guests.usualPerNight != null) facts.push(`Usual average ${guests.usualPerNight} guests/night`);
  if (item.predictedConsumption != null && item.basis === "guests" && item.perGuestNight != null) {
    facts.push(`${item.perGuestNight} ${item.unit}/guest-night`);
  }
  return facts.join(" · ");
}
// A saved label or the hotel-wide weekly series can't establish a room's trend.
function frequencyComparison(issue: MaintenanceRisk, today: string) {
  const counts = issue.frequency;
  if (!counts) return null;
  const { recent, previous, windowDays } = counts;
  if (![recent, previous, windowDays].every(Number.isSafeInteger) || windowDays < 1 ||
      recent < 0 || previous < 0 || recent + previous > issue.incidents90Days) return null;

  const period = (offset: number) => forecastPeriod(shiftDate(today, -offset - windowDays), shiftDate(today, -offset - 1));
  return {
    trend: maintenanceTrend(recent, previous),
    recent: { period: period(0), count: recent },
    previous: { period: period(windowDays), count: previous }
  };
}

const lastReported = (days: number | null) => days === null ? "—" : days <= 0 ? "Today" : days === 1 ? "Yesterday" : `${days} days ago`;

const eventLabel = (event: HotelEvent) => event.confirmed ? event.name : `${event.name} (to confirm)`;

/** Says what a holiday did to the estimate, or that it did nothing yet. */
function EventNote({ day, events }: { day: OutlookDay; events: HotelEvent[] }) {
  if (!events.length) return null;
  const rooms = day.eventRooms;
  const count = `${Math.abs(rooms ?? 0)} ${Math.abs(rooms ?? 0) === 1 ? "room" : "rooms"}`;
  const effect = !events.some(event => event.confirmed) ? "The date is not official yet, so the estimate does not use it."
    : rooms === undefined ? "Demand may be higher. There are not enough past nights like this yet to adjust the estimate."
      : rooms === 0 ? "Similar past nights filled about as many rooms as usual."
        : `The estimate ${rooms > 0 ? "adds" : "takes off"} about ${count}, based on similar past nights.`;
  return <p className={styles.range}><strong>{events.map(eventLabel).join(", ")}.</strong> {effect}</p>;
}

/** Says which past nights the standard estimate was learned from. */
const nightBasis = (day: OutlookDay) => day.confidence !== "standard" ? `Learned from ${day.basisObservations} similar past nights.`
  : day.basisNights === "weekend" ? `Learned from ${day.basisObservations} past Friday and Saturday nights.`
    : day.basisNights === "weekday" ? `Learned from ${day.basisObservations} past Sunday to Thursday nights.`
      : `Learned from ${day.basisObservations} past nights. There are too few nights of the same kind to separate weekends yet.`;

function ExplanationCard({ explanation, onClose }: { explanation: Explanation; onClose: () => void }) {
  // The first sentence is the answer. A new sentence starts with a capital letter, so amounts and dates stay whole.
  const [answer, ...details] = explanation.explanation.split(/(?<=[.!?])\s+(?=[A-Z])/);
  return <Modal isOpen onClose={onClose} title="Why this forecast?" description="AI explanation. It cannot change records."
    footer={<button type="button" className="btn btn-primary" onClick={onClose}>Close</button>}>
    <div className="modal-stack">
      <ModalAnswer label="In short" text value={answer}>{details.join(" ")}</ModalAnswer>
      <ul className={styles.reasons}>{explanation.key_factors.map((factor) => <li key={factor}>{factor}</li>)}</ul>
      <ModalNote>{explanation.data_quality_note}</ModalNote>
      <p className={styles.eventEmpty}>{AI_DISCLOSURE}</p>
    </div>
  </Modal>;
}

export default function PredictiveInsightsPanel({ role, view, onViewChange, onOpenWork, onOpenCalendar }: {
  role: Role;
  view?: ForecastTab; onViewChange?: (tab: ForecastTab) => void;
  onOpenCalendar?: (night: string) => void;
  onOpenWork?: (section: "housekeeping_tasks" | "inventory" | "maintenance_orders", search?: string) => void;
}) {
  // What this role may see and do (lib/analytics/access.ts). Hidden tabs are never rendered.
  const allowedTabs = FORECAST_TABS.filter(tab => canViewForecast(role, tab.key));
  const destinations = staffSections(role);
  const canExplain = role === "manager" || role === "owner";
  const canSeeAccuracy = canViewForecast(role, "evaluation");
  const [data, setData] = useState<InsightsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [explanation, setExplanation] = useState<{ type: string; data: Explanation } | null>(null);
  const [explaining, setExplaining] = useState(false);
  const [localTab, setLocalTab] = useState<ForecastTab>("occupancy");
  const requestedTab = view ?? localTab;
  const activeForecastTab: ForecastTab = allowedTabs.some(tab => tab.key === requestedTab) ? requestedTab : (allowedTabs[0]?.key ?? "occupancy");
  const setActiveForecastTab = onViewChange ?? setLocalTab;
  const [accuracy, setAccuracy] = useState<{ metric: EvaluationMetric; inventoryItem?: string }>({ metric: "occupancy" });
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const selectedSummary = useRef<HTMLHeadingElement>(null);
  const [occupancyDate, setOccupancyDate] = useState("");
  const [horizon, setHorizon] = useState<LongRangeHorizon | null>(null);
  const hotelEvents = useHotelEvents(canManageHotelEvents(role) && activeForecastTab === "occupancy");
  const [eventChanges, setEventChanges] = useState(0);
  const longRange = useLongRange(canViewLongRange(role) && activeForecastTab === "occupancy" ? horizon ?? 7 : null, data ? `${data.generatedAt}:${eventChanges}` : undefined);
  const [risksOnly, setRisksOnly] = useState(false);
  const [inventoryItem, setInventoryItem] = useState("");
  const [maintenanceIssue, setMaintenanceIssue] = useState("");
  const tabRefs = useRef<Partial<Record<ForecastTab, HTMLButtonElement | null>>>({});
  function viewAccuracy(metric: EvaluationMetric, inventoryItem?: string) {
    if (!canSeeAccuracy) return;
    setAccuracy({ metric, inventoryItem });
    setActiveForecastTab("evaluation");
    window.requestAnimationFrame(() => document.getElementById("forecast-panel-evaluation")?.focus());
  }
  /** Opens the view a step comes from, with its night, item or repair already chosen. */
  function openStep({ view: target, focus }: PlanStep) {
    if (focus && target === "occupancy") setOccupancyDate(focus);
    if (focus && target === "inventory") { setRisksOnly(true); inventoryPage.setPage(1); setInventoryItem(focus); }
    if (focus && target === "maintenance") setMaintenanceIssue(focus);
    setActiveForecastTab(target);
    window.requestAnimationFrame(() => document.getElementById(`forecast-panel-${target}`)?.focus());
  }
  // Roving tabindex + arrow/Home/End, mirroring the room-detail tab pattern.
  const handleTabKeys = (event: React.KeyboardEvent) => {
    const index = allowedTabs.findIndex((entry) => entry.key === activeForecastTab);
    let next: number | null = null;
    if (event.key === "ArrowRight") next = (index + 1) % allowedTabs.length;
    else if (event.key === "ArrowLeft") next = (index - 1 + allowedTabs.length) % allowedTabs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = allowedTabs.length - 1;
    if (next === null) return;
    event.preventDefault();
    setActiveForecastTab(allowedTabs[next].key);
    tabRefs.current[allowedTabs[next].key]?.focus();
  };
  // Motion policy: chart draw-in off under prefers-reduced-motion (docs/ui-motion-guidelines.md).
  const chartAnimated = !usePrefersReducedMotion();

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetchPublic("/api/analytics/insights", { cache: "no-store", signal });
      const body = await readResponse(response);
      if (signal?.aborted) return;
      if (!response.ok || !body?.data) throw new Error(body?.error ?? "Unable to load predictions.");
      setData(body.data);
      setError("");
    } catch (caught) {
      if (!signal?.aborted) setError(userMessage(caught, "Unable to load predictions."));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void Promise.resolve().then(() => {
      if (!controller.signal.aborted) return load(controller.signal);
    });
    return () => controller.abort();
  }, [load]);

  const [confirmRefresh, setConfirmRefresh] = useState(false);
  const refresh = async () => {
    setConfirmRefresh(false);
    setRefreshing(true);
    setToast("");
    try {
      const response = await fetchPublic("/api/analytics/generate", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      const body = await readResponse(response);
      setToast(response.ok ? "Predictions refreshed and snapshot recorded." : body?.error ?? "Unable to refresh predictions.");
      if (response.ok) await load();
    } catch {
      setToast("Unable to reach HAVEN.");
    } finally {
      setRefreshing(false);
    }
  };

  const explain = async (type: string, focus?: string) => {
    if (explaining) return;
    setExplaining(true);
    setExplanation(null);
    try {
      const response = await fetchPublic("/api/ai/explain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type, focus })
      });
      const body = await readResponse(response);
      if (response.ok && body.data) setExplanation({ type, data: body.data });
      else setToast(body?.message ?? body?.error ?? "AI interpretation is unavailable right now.");
    } catch {
      setToast("AI interpretation is unavailable right now.");
    } finally {
      setExplaining(false);
    }
  };

  const housekeepingRows = data?.housekeeping.days ?? [];
  const inventoryRows = useMemo(() => [...(data?.inventory.items ?? [])].sort((a, b) =>
    stockPriority[b.riskBasis] - stockPriority[a.riskBasis] || a.name.localeCompare(b.name)), [data]);
  const housekeepingPage = useTablePagination(housekeepingRows);
  const attentionItems = inventoryRows.filter(item => item.riskBasis !== "none");
  const supplies = risksOnly ? attentionItems : inventoryRows;
  const inventoryPage = useTablePagination(supplies, inventoryPageSize);

  if (loading) return <div role="status"><p>Preparing forecasts…</p><div aria-hidden="true"><HavenSkeletonCard hasHeader /></div></div>;
  if (error) return <div className="insights-state insights-state-error" role="alert"><Activity size={24} /><h3>Predictions unavailable</h3><p>{error}</p><button type="button" className="btn btn-soft" onClick={() => { setLoading(true); void load(); }}>Try again</button></div>;
  if (!data || !allowedTabs.length) return <p role="status">No forecast views available.</p>;

  const isLongRange = horizon !== null && longRange.outlook !== null;
  const outlookDays: OutlookDay[] = horizon !== null && longRange.outlook
    ? combineOutlook(data.occupancy.days, longRange.outlook.days)
    : data.occupancy.days.map(day => ({ ...day, confidence: "standard", arrivals: longRange.outlook?.days.find(entry => entry.date === day.date)?.arrivals }));
  const eventsOn = (night: string) => hotelEvents.events.filter(event => event.startDate <= night && event.endDate >= night);
  const chartEvents = outlookDays.flatMap(day => eventsOn(day.date).map(event => ({ date: day.date, label: eventLabel(event) })));
  const overbookedDay = outlookDays.find(day => day.overbookedRooms > 0);
  const housekeepingToday = housekeepingRows.find(day => day.date === data.housekeeping.today);
  const occupancyTomorrow = outlookDays.find(day => day.date === shiftDate(data.occupancy.today, 1));
  const selectedOccupancy = outlookDays.find(day => day.date === occupancyDate) ?? occupancyTomorrow ?? outlookDays[0];
  const firstLessCertain = outlookDays.find(day => day.confidence === "less_certain");
  const firstRough = outlookDays.find(day => day.confidence === "rough");
  const occupancyToday = outlookDays.find(day => day.date === data.occupancy.today);
  const predictedDays = outlookDays.flatMap(day => day.predictedOccupancyPct === undefined ? [] : [{ date: day.date, expected: day.predictedOccupancyPct }]);
  const rankedOccupancy = [...predictedDays].sort((a, b) => b.expected - a.expected);
  const peak = rankedOccupancy[0];
  const low = rankedOccupancy.length > 1 ? rankedOccupancy.at(-1) : undefined;
  const averageExpected = predictedDays.length ? Math.round(predictedDays.reduce((sum, day) => sum + day.expected, 0) / predictedDays.length) : undefined;
  const tightest = outlookDays.filter(day => day.totalRooms && day.roomsAvailableToSell != null)
    .reduce<OutlookDay | undefined>((best, day) => !best || day.roomsAvailableToSell < best.roomsAvailableToSell ? day : best, undefined);
  const priorityNight = overbookedDay ?? tightest;
  const occupancyPeriod = forecastPeriod(outlookDays[0]?.date, outlookDays.at(-1)?.date);
  const ownerNights = outlookDays.filter(day => day.date > data.occupancy.today).slice(0, 7);
  const ownerPeriod = horizon === null
    ? forecastPeriod(ownerNights[0]?.date, ownerNights.at(-1)?.date)
    : occupancyPeriod;
  const nightCount = `${outlookDays.length} ${outlookDays.length === 1 ? "night" : "nights"}`;
  const explainButton = (focus?: string) => canExplain ? <button type="button" className={styles.textButton} onClick={() => explain(activeForecastTab, focus)} disabled={explaining}>
    <Sparkles size={14} aria-hidden="true" /> {explaining ? "Preparing explanation…" : "Explain with Gemini"}
  </button> : null;
  const calendarAvailable = onOpenCalendar && destinations.includes("room_rack") && destinations.includes("reservations");
  const busiest = [...housekeepingRows].sort((a, b) => b.totalTasks - a.totalTasks)[0];
  const hasWork = busiest && busiest.totalTasks > 0;
  const staffingDay = hasWork ? busiest : housekeepingToday;
  const selectedItem = supplies.find(item => item.itemId === inventoryItem) ?? supplies[0];
  const maintenanceRows = [...data.maintenance.risks].sort((a, b) =>
    priority[b.risk] - priority[a.risk] || b.openIncidents - a.openIncidents || b.incidents90Days - a.incidents90Days);
  const selectedIssue = maintenanceRows.find(issue => maintenanceRiskKey(issue) === maintenanceIssue) ?? maintenanceRows[0];
  const frequency = selectedIssue && frequencyComparison(selectedIssue, data.maintenance.today);
  const weeklyOrders = data.maintenance.history ?? [];
  const itemsWithoutEstimate = data.inventory.items.filter(item => item.predictedConsumption === null).length;
  const history = data.occupancy.history ?? [];
  const hasActualOccupancy = history.some(day => day.percent !== null);
  const chartData = [
    ...(hasActualOccupancy ? history.map(day => ({ date: day.date, actual: day.percent })) : []),
    ...outlookDays.map(day => ({
      date: day.date, range: day.lowPct === undefined || day.highPct === undefined ? undefined : [day.lowPct, day.highPct] as const, booked: day.totalRooms ? Math.min(day.knownOccupancyPct, 100) : undefined,
      expected: day.predictedOccupancyPct
    }))
  ];
  const usageChart = selectedItem ? [
    ...(selectedItem.usageHistory ?? []).map(day => ({ date: day.date, actual: day.quantity })),
    { date: data.inventory.today },
    ...Array.from({ length: 3 }, (_, index) => ({ date: shiftDate(data.inventory.today, index + 1), expected: selectedItem.dailyExpected }))
  ] : [];
  const hasTimedWork = housekeepingRows.some(day => day.estimatedLaborHours != null);
  const maxCleans = Math.max(0, ...housekeepingRows.map(day => day.checkoutCleans));
  const maxHours = Math.max(0, ...housekeepingRows.map(day => day.estimatedLaborHours ?? 0));
  return (
    <div className={`predictive-insights ${styles.workspace}${role === "owner" ? ` ${ownerStyles.ownerWorkspace}` : ""}`} data-view={activeForecastTab}>
      {role === "owner" ? <header className={ownerStyles.hero} aria-label="Predictive Analytics overview">
        <div className={ownerStyles.heroCopy}>
          <span className={ownerStyles.eyebrow}>Executive analytics</span>
          <h1>Predictive Analytics</h1>
          <p>Demand, workload, and risk forecasts for the owner.</p>
        </div>
        <div className={ownerStyles.heroRight}>
          <section className={ownerStyles.status} aria-label="Forecast status">
            <strong className={ownerStyles.statusHeadline}><i aria-hidden="true" />{data.databaseMode === "demo" ? "Demo outlook" : "Current outlook"}</strong>
            <dl><div><dt>Calculated</dt><dd>{fmtStamp(data.generatedAt)} Manila</dd></div>
              <div><dt>Last saved</dt><dd>{data.snapshotUnavailable ? "Unavailable" : data.lastSnapshotAt ? `${fmtStamp(data.lastSnapshotAt)} Manila` : "No saved forecast"}</dd></div></dl>
          </section>
          <span className={ownerStyles.period}><CalendarDays size={16} aria-hidden="true" />{ownerPeriod}</span>
        </div>
      </header> : <header className={`insights-title ${styles.mast}`}>
        <h1>Predictive Analytics</h1>
        <div className={`page-header-actions ${styles.freshness}`}>
          <small>{data.databaseMode === "demo" ? "Demo outlook" : data.databaseMode === "supabase" ? "Live forecast calculated" : "Calculated"} · {fmtStamp(data.generatedAt)}
            {data.databaseMode !== "demo" && (data.snapshotUnavailable ? " · Saved forecast status is unavailable" : !data.lastSnapshotAt && " · No saved forecast yet")}</small>
          {canRefreshForecasts(role) && <button type="button" className={styles.textButton} onClick={() => activeForecastTab === "rates" ? setConfirmRefresh(true) : void refresh()} disabled={refreshing}>
            <RefreshCw size={15} aria-hidden="true" />{refreshing ? "Refreshing…" : "Refresh predictions"}
          </button>}
        </div>
      </header>}
      <div className={styles.utilityBar}>
        <label className={`${styles.control} ${styles.viewSwitcher}`}>Forecast view
          <select aria-label="Forecast view" value={activeForecastTab} onChange={event => setActiveForecastTab(event.target.value as ForecastTab)}>
            {allowedTabs.map(tab => <option key={tab.key} value={tab.key}>{tab.label}</option>)}
          </select>
        </label>
      </div>
      {confirmRefresh && <Modal isOpen title="Refresh predictions?" size="sm" onClose={() => setConfirmRefresh(false)}
        footer={<><button type="button" className="btn btn-soft" onClick={() => setConfirmRefresh(false)}>Cancel</button>
          <button type="button" className="btn btn-accent" onClick={refresh}>Refresh predictions</button></>}>
        <p>Refreshing saves a new forecast and clears unsent rate selections. Submitted plans stay unchanged.</p>
      </Modal>}
      {toast && <p className="insights-toast" role="status">{toast}</p>}

      <SlidingRail active={activeForecastTab} className={styles.tabs} role="tablist" aria-label="Forecast views" onKeyDown={handleTabKeys}>
        {allowedTabs.map(({ key, label: tabLabel, short, icon: TabIcon }) => (
          <button key={key} ref={(element) => { tabRefs.current[key] = element; }} type="button" role="tab" aria-label={tabLabel} id={`forecast-tab-${key}`} aria-selected={activeForecastTab === key} aria-controls={`forecast-panel-${key}`} tabIndex={activeForecastTab === key ? 0 : -1} onClick={() => setActiveForecastTab(key)}><TabIcon size={14} aria-hidden="true" />{short}</button>
        ))}
      </SlidingRail>

      {allowedTabs.filter(tab => tab.key !== activeForecastTab).map(tab => <div key={tab.key} id={`forecast-panel-${tab.key}`} hidden />)}
      {activeForecastTab === "plan" && (data.plan
        ? <WeekPlanView plan={data.plan} showChanges={canViewForecast(role, "occupancy")} onOpen={openStep} />
        : <p role="status" className={styles.unavailable}>The plan could not be read. The other views still work.</p>)}
      {activeForecastTab === "occupancy" && (
        <article className={styles.view} role="tabpanel" id="forecast-panel-occupancy" aria-labelledby="forecast-tab-occupancy" tabIndex={0}>
          {role === "owner" ? <header className={ownerStyles.sectionHeader}>
            <span className={ownerStyles.sectionIcon}><BedDouble size={21} aria-hidden="true" /></span>
            <div className={ownerStyles.sectionTitle}><small>Forecast view / 01</small><h2>Occupancy forecast</h2><p>Booked rooms and expected occupancy for the coming hotel nights.</p></div>
            <div className={ownerStyles.sectionActions}><span><CalendarDays size={15} aria-hidden="true" />{horizon === null ? "Next 7 nights" : `${nightCount} including today`}</span>
              {selectedOccupancy?.confidence === "standard" && explainButton(selectedOccupancy.date)}</div>
          </header> : <ForecastHeader title="Occupancy Forecast" period={outlookDays.length ? `${occupancyPeriod} · ${nightCount}${outlookDays[0].date === data.occupancy.today ? " including today" : ""}` : occupancyPeriod}>
            {selectedOccupancy?.confidence === "standard" && explainButton(selectedOccupancy.date)}
          </ForecastHeader>}
          {outlookDays.length === 0 ? <p role="status" className={styles.unavailable}>No hotel nights were returned for this outlook.</p> :
            !outlookDays.some(day => day.totalRooms > 0) ? <p role="status" className={styles.unavailable}>No active room capacity is available for this outlook.</p> : <>
          <div className={styles.brief}>
            <div>
              <strong>{overbookedDay
                ? `${fmtDay(overbookedDay.date)} has ${overbookedDay.overbookedRooms} ${overbookedDay.overbookedRooms === 1 ? "booking" : "bookings"} above serviceable capacity.`
                : tightest ? `${fmtDay(tightest.date)} · ${tightest.roomsAvailableToSell} ${tightest.roomsAvailableToSell === 1 ? "room" : "rooms"} available to sell now`
                : "Check availability in the room calendar."}</strong>
              <p>{overbookedDay ? `${overbookedDay.knownOccupied} booked · ${overbookedDay.serviceableRooms} serviceable`
                : ""}
                {peak ? ` Highest estimate: ${peak.expected}% on ${fmtDay(peak.date)}.` : " Only booked figures are available."}</p>
            </div>
            {priorityNight && <button type="button" className={styles.textButton}
              onClick={() => {
                setOccupancyDate(priorityNight.date);
                window.requestAnimationFrame(() => selectedSummary.current?.focus());
              }}>Review availability</button>}
            {canViewForecast(role, "inventory") && attentionItems.length > 0 &&
              <button className={styles.textButton} type="button" onClick={() => {
                setRisksOnly(true);
                inventoryPage.setPage(1);
                setInventoryItem(attentionItems[0].itemId);
                setActiveForecastTab("inventory");
                window.requestAnimationFrame(() => document.getElementById("forecast-panel-inventory")?.focus());
              }}>View supply risks ({attentionItems.length})</button>}
          </div>
          <ForecastMetrics metrics={[
            { label: "Already booked today", value: occupancyToday?.totalRooms ? percent(occupancyToday.knownOccupancyPct) : "—", detail: occupancyToday ? `${occupancyToday.knownOccupied} of ${occupancyToday.totalRooms} rooms` : "Hotel-wide" },
            { label: "Expected tomorrow", value: percent(occupancyTomorrow?.predictedOccupancyPct), detail: occupancyTomorrow ? fmtDay(occupancyTomorrow.date) : "No estimate available" },
            { label: "Average expected", value: percent(averageExpected), detail: predictedDays.length ? `${predictedDays.length} of ${nightCount} estimated` : "No estimates yet" }
          ]} />
          <div className={styles.split}>
          <div className={styles.view}>
          {selectedOccupancy && <section className={styles.nightReview} aria-label="Hotel night availability">
            {role === "owner" && horizon === null ? <section className={ownerStyles.outlook} aria-label="Seven-night outlook">
              <div className={ownerStyles.cardHead}><div><h3>Seven-night outlook</h3><p>Each bar uses the full 0–100% room capacity scale.</p></div>
                <div className={ownerStyles.legend}><span><i />Expected</span><span><i />Booked</span></div></div>
              {ownerNights.length ? <>
                <div className={ownerStyles.scale} aria-hidden="true"><div className={ownerStyles.scaleTicks}><span>0%</span><span>25%</span><span>50%</span><span>75%</span><span>100%</span></div></div>
                <div className={ownerStyles.nights}>{ownerNights.map(day => <button key={day.date} type="button" className={day.date === selectedOccupancy.date ? ownerStyles.selectedNight : ""} aria-pressed={day.date === selectedOccupancy.date} aria-label={`${fmtDay(day.date)}: ${day.knownOccupancyPct}% booked, ${day.predictedOccupancyPct === undefined ? "No estimate" : `${day.predictedOccupancyPct}% expected occupancy`}`} onClick={() => setOccupancyDate(day.date)}>
                  <span className={ownerStyles.nightDate}><strong>{fmtDay(day.date)}</strong><small>{new Intl.DateTimeFormat("en-PH", { weekday: "short", timeZone: "UTC" }).format(new Date(`${day.date}T00:00:00Z`))}</small></span>
                  <span className={ownerStyles.track} aria-hidden="true"><i className={ownerStyles.expectedBar} style={{ width: `${Math.min(100, day.predictedOccupancyPct ?? 0)}%` }} /><i className={ownerStyles.bookedBar} style={{ width: `${Math.min(100, day.knownOccupancyPct)}%` }} /></span>
                  <strong className={ownerStyles.nightValue}>{percent(day.predictedOccupancyPct)}</strong>
                </button>)}</div>
              </> : <p>No upcoming hotel nights are available.</p>}
            </section> : <OutlookNights days={outlookDays} today={data.occupancy.today} selected={selectedOccupancy.date} onSelect={setOccupancyDate} />}
            <div className={styles.selectedNight}>
              <div aria-live="polite" aria-atomic="true">
                <h3 ref={selectedSummary} tabIndex={-1}>
                  {fmtDay(selectedOccupancy.date)} · {selectedOccupancy.totalRooms > 0 && selectedOccupancy.roomsAvailableToSell != null
                    ? selectedOccupancy.overbookedRooms > 0 ? `${selectedOccupancy.overbookedRooms} over capacity`
                      : `${selectedOccupancy.roomsAvailableToSell} ${selectedOccupancy.roomsAvailableToSell === 1 ? "room" : "rooms"} available to sell now`
                    : "Availability not reported"}
                </h3>
                {selectedOccupancy.totalRooms > 0 && <>
                  <p>{selectedOccupancy.knownOccupied} of {selectedOccupancy.totalRooms} rooms are already booked. {selectedOccupancy.predictedOccupancyPct !== undefined
                    ? `HAVEN expects ${selectedOccupancy.predictedOccupied ?? "—"} ${selectedOccupancy.predictedOccupied === 1 ? "room" : "rooms"} to be occupied (${selectedOccupancy.predictedOccupancyPct}%).`
                    : "HAVEN needs more saved booking snapshots and closed nights to estimate occupancy."}</p>
                  {selectedOccupancy.lowPct !== undefined && selectedOccupancy.highPct !== undefined && <p className={styles.range}>
                    Likely between {selectedOccupancy.lowPct}% and {selectedOccupancy.highPct}%.{selectedOccupancy.confidence !== "standard" && <strong> {selectedOccupancy.confidence === "rough" ? "Rough guide only." : "Less certain."}</strong>}
                  </p>}
                  <EventNote day={selectedOccupancy} events={eventsOn(selectedOccupancy.date)} />
                </>}
              </div>
              <div className={styles.nightActions}>
                {selectedOccupancy.totalRooms > 0 && <ForecastQuality value={selectedOccupancy.dataQuality} basis={nightBasis(selectedOccupancy)} />}
                {(isLongRange || outlookDays.length > 8) && <label className={styles.control}>View a hotel night
                  <select value={selectedOccupancy.date} onChange={event => setOccupancyDate(event.target.value)}>
                    {outlookDays.map(day => <option key={day.date} value={day.date}>{fmtDay(day.date)}</option>)}
                  </select>
                </label>}
                {calendarAvailable && selectedOccupancy.totalRooms > 0 &&
                  <button className={styles.primaryAction} type="button" onClick={() => onOpenCalendar(selectedOccupancy.date)}>
                    <CalendarDays size={18} aria-hidden="true" /> View room calendar
                  </button>}
              </div>
            </div>
          </section>}
            <ForecastCard title={`Occupancy outlook · ${nightCount}`} description={low ? `Lowest estimate ${low.expected}% on ${fmtDay(low.date)}` : undefined}
              action={canViewLongRange(role) && <ForecastChoice label="Hotel nights including today" value={horizon ?? 7} onChange={option => setHorizon(option === 7 ? null : option)}
                options={([7, ...LONG_RANGE_HORIZONS] as const).map(option => ({ value: option, label: `${option + 1} nights` }))} />}>
              {horizon !== null && longRange.loading && <p className={styles.description} role="status">Working out the next {horizon} days…</p>}
              {horizon !== null && !longRange.loading && !isLongRange && <p className={styles.description} role="alert">The {horizon}-day outlook couldn’t load. Showing the standard outlook.</p>}
              {outlookDays.some(day => day.totalRooms) ? <ForecastTimeline data={chartData} actualLabel="Recorded occupancy" expectedLabel="Expected occupancy" today={data.occupancy.today} unit="%" maximum={100} focusDate={selectedOccupancy?.date} animated={chartAnimated} events={chartEvents} />
                : <p className={styles.unavailable}>Add active rooms to get an occupancy outlook.</p>}
              <ForecastLegend items={[
                ...(hasActualOccupancy ? [{ label: "Recorded occupancy", series: "actual" as const }] : []),
                ...(predictedDays.length ? [{ label: "Expected occupancy", series: "expected" as const }] : []),
                ...(outlookDays.some(day => day.lowPct !== undefined) ? [{ label: "Likely range", series: "range" as const }] : []),
                { label: "Already booked", series: "booked" as const },
                ...(chartEvents.length ? [{ label: "Holiday or event", series: "event" as const }] : [])
              ]} />
              {isLongRange && <div className={styles.certainty}>
                {firstLessCertain && <p><strong>Less certain</strong> from {fmtDay(firstLessCertain.date)}.{firstRough && <> <strong>Rough guide only</strong> from {fmtDay(firstRough.date)}.</>}</p>}
                {outlookDays.some(day => day.lowPct !== undefined)
                  ? <p>{longRange.outlook?.usesLastYear ? "Includes last year’s records." : "There are no records from last year yet."}</p>
                  : <p>HAVEN needs more past stays to estimate these nights. The bars show what is already booked.</p>}
              </div>}
              {data.occupancy.historyUnavailable && <p role="status" className={styles.description}>Recorded occupancy is temporarily unavailable.</p>}
              <details className={frame.details}>
                <summary>Daily room figures</summary>
                <div className={styles.table} tabIndex={0} role="region" aria-label="Daily room figures">
                  <table>
                    <thead><tr><th scope="col">Date</th><th scope="col">Booked</th>{canViewLongRange(role) && <th scope="col">Expected to arrive</th>}<th scope="col">Expected occupied</th>{isLongRange && <th scope="col">Likely range</th>}<th scope="col">Available to sell</th><th scope="col">Recorded occupancy</th></tr></thead>
                    <tbody>{history.map(day => <tr key={day.date}><th scope="row">{fmtDay(day.date)}</th><td>—</td>{canViewLongRange(role) && <td>—</td>}<td>—</td>{isLongRange && <td>—</td>}<td>—</td>
                      <td>{day.percent === null ? "Unrecorded" : percent(day.percent)}</td></tr>)}
                    {outlookDays.map(day => (
                      <tr key={day.date}><th scope="row">{fmtDay(day.date)}{eventsOn(day.date).map(event => <small className={styles.eventName} key={event.id}>{eventLabel(event)}</small>)}</th><td>{day.knownOccupied} rooms</td>{canViewLongRange(role) && <td>{day.arrivals ? `${day.arrivals.expected} (${day.arrivals.low}–${day.arrivals.high})` : "—"}</td>}<td>{day.predictedOccupied ?? "—"}{day.predictedOccupied !== undefined && ` rooms · ${percent(day.predictedOccupancyPct)}`}</td>{isLongRange && <td>{day.lowPct === undefined ? "—" : `${day.lowPct}–${day.highPct}%`}</td>}<td>{day.roomsAvailableToSell ?? "—"}</td><td>—</td></tr>
                    ))}</tbody>
                  </table>
                </div>
              </details>
            </ForecastCard>
            </div>
            <div className={styles.rail}>
              {canViewLongRange(role) && <ForecastArrivalsCard day={selectedOccupancy} summary={longRange.outlook?.arrivals ?? null} loading={longRange.loading} />}
              {canManageHotelEvents(role) && <HotelEventsCard list={hotelEvents} today={data.occupancy.today} onChanged={() => { hotelEvents.reload(); setEventChanges(current => current + 1); void load(); }} />}
              {canViewBacktest(role) && <ForecastBacktestCard snapshotAt={data.lastSnapshotAt} onOpen={canSeeAccuracy ? () => viewAccuracy("occupancy") : undefined} />}
            </div>
          </div>
          </>}
        </article>
      )}

      {activeForecastTab === "rates" && (
        <article className={styles.view} role="tabpanel" id="forecast-panel-rates" aria-labelledby="forecast-tab-rates" tabIndex={0}>
          <PredictivePricingPanel role={role} key={data.generatedAt} snapshotAt={data.lastSnapshotAt} canPropose={canProposePredictiveRates(role)} explain={explainButton} onAccuracy={canSeeAccuracy ? () => viewAccuracy("occupancy") : undefined} />
        </article>
      )}

      {activeForecastTab === "revenue" && (
        <article className={styles.view} role="tabpanel" id="forecast-panel-revenue" aria-labelledby="forecast-tab-revenue" tabIndex={0}>
          <RevenueForecastPanel refreshKey={data.generatedAt} animated={chartAnimated} explain={explainButton} />
        </article>
      )}

      {activeForecastTab === "housekeeping" && (
        <article className={styles.view} role="tabpanel" id="forecast-panel-housekeeping" aria-labelledby="forecast-tab-housekeeping" tabIndex={0}>
          <ForecastHeader title="Housekeeping Workload Forecast"
            period={forecastPeriod(housekeepingRows[0]?.date, housekeepingRows.at(-1)?.date)}>
            {explainButton()}
          </ForecastHeader>
          {(housekeepingToday || hasWork) && <div className={styles.brief}>
            {hasWork && <div>
              <strong>Peak workload · {fmtDay(busiest.date)}</strong>
              <p>Plan coverage for {Math.round(busiest.totalTasks)} expected tasks.</p>
            </div>}
            {housekeepingToday && <div>
              <strong>Today’s queue · {fmtDay(housekeepingToday.date)}</strong>
              <p>{housekeepingToday.openTasks ?? "—"} open · {housekeepingToday.expectedNewTasks ?? "—"} additional tasks expected</p>
            </div>}
            {onOpenWork && destinations.includes("housekeeping_tasks") &&
              <button className={styles.primaryAction} type="button" onClick={() => onOpenWork("housekeeping_tasks")}>
                <ClipboardCheck size={18} aria-hidden="true" /> Open housekeeping tasks
              </button>}
          </div>}
          {staffingDay && <ForecastMetrics metrics={[
            { label: "Room cleans", value: staffingDay.checkoutCleans + staffingDay.stayoverServices, detail: fmtDay(staffingDay.date) },
            { label: "Estimated work hours", value: fixed(staffingDay.estimatedLaborHours, "h"), detail: fmtDay(staffingDay.date) },
            { label: "Average timed task", value: fixed(staffingDay.meanTaskMinutes, "min"), detail: "Recorded task duration" },
            { label: "Expected inspections", value: staffingDay.inspections, detail: fmtDay(staffingDay.date) }
          ]} />}
          <div className={styles.split}>
          <ForecastCard title="Housekeeping work by date">
              {housekeepingRows.length === 0 ? <p className={styles.unavailable}>No housekeeping dates available.</p> : <>
                <table className={styles.workChart} aria-label="Daily housekeeping comparison">
                  <thead><tr>
                    <th scope="col">Date</th>
                    <th scope="col"><BedDouble size={17} aria-hidden="true" /> Checkout cleans</th>
                    {hasTimedWork && <th scope="col"><Clock size={17} aria-hidden="true" /> Est. work hours</th>}
                  </tr></thead>
                  <tbody>{housekeepingRows.map(day => (
                    <tr key={day.date}>
                      <th scope="row">
                        <time dateTime={day.date}>{fmtDay(day.date)}</time>
                        {hasWork && day.date === busiest.date && <small>Most tasks</small>}
                      </th>
                      <td>{day.checkoutCleans} <span className={styles.chartUnit}>{day.checkoutCleans === 1 ? "room" : "rooms"}</span><QuantityBar value={day.checkoutCleans} maximum={maxCleans} /></td>
                      {hasTimedWork && <td>{day.estimatedLaborHours == null ? <small>No estimate</small> : <>
                        {fixed(day.estimatedLaborHours, "h")}
                        <QuantityBar value={day.estimatedLaborHours} maximum={maxHours} estimate />
                      </>}</td>}
                    </tr>
                  ))}</tbody>
                </table>
                {!hasTimedWork && <p className={styles.description}>More timed tasks are needed to chart work hours.</p>}
              </>}
            {hasWork && <div className={styles.chartFoot}>
              <span><strong>{fmtDay(busiest.date)}</strong> · {Math.round(busiest.totalTasks)} expected tasks · {busiest.estimatedLaborHours != null ? `${busiest.estimatedLaborHours} h estimated` : "Hours unavailable"}</span>
              <ForecastQuality value={busiest.dataQuality} basis={busiest.basisNote} />
            </div>}
          </ForecastCard>
          <div className={styles.rail}>
            {canSeeAccuracy && <ForecastAccuracyPreview metric="housekeeping" snapshotAt={data.lastSnapshotAt} description="Forecast work hours compared with logged hours." onOpen={() => viewAccuracy("housekeeping")} />}
          </div>
          </div>
          <ForecastCard fold title="Daily cleaning breakdown">
            <p className={styles.tableHint}>Scroll the table to see all columns.</p>
            <div className={styles.table} tabIndex={0} role="region" aria-label="Daily cleaning breakdown">
              <table aria-label="Housekeeping workload forecast">
                <thead><tr><th>Day</th><th>Checkout cleans</th><th>Stayover services</th><th>Guest requests</th><th>Inspections</th><th>Open now</th><th>Expected new</th><th>Total tasks</th><th>Workload</th><th>Est. work hours</th><th>Based on</th></tr></thead>
                <tbody>{housekeepingPage.rows.map(day => <tr key={day.date}>
                  <th scope="row">{fmtDay(day.date)}</th><td>{day.checkoutCleans}</td><td>{day.stayoverServices}</td><td>{day.guestRequestTasks}</td><td>{day.inspections}</td>
                  <td>{day.openTasks ?? "—"}</td><td>{day.expectedNewTasks ?? "—"}</td><td><b>{day.totalTasks}</b></td><td><span className={riskBadge(day.workload)}>{label(day.workload)}</span></td>
                  <td>{fixed(day.estimatedLaborHours, "h")}</td><td><small>{day.basisNote}</small></td>
                </tr>)}</tbody>
              </table>
            </div>
            <TablePagination {...housekeepingPage} onPageChange={housekeepingPage.setPage} noun="forecast days" />
          </ForecastCard>
        </article>
      )}

      {activeForecastTab === "inventory" && (
        <article className={styles.view} role="tabpanel" id="forecast-panel-inventory" aria-labelledby="forecast-tab-inventory" tabIndex={0}>
          <ForecastHeader title="Inventory Consumption Forecast"
            period={forecastPeriod(shiftDate(data.inventory.today, 1), shiftDate(data.inventory.today, 3))}>
            {selectedItem && explainButton(selectedItem.itemId)}
          </ForecastHeader>
          {inventoryRows.length > 0 && <div className={styles.brief}>
            <div>
              <strong>{attentionItems.length ? `${attentionItems.length} ${attentionItems.length === 1 ? "item needs" : "items need"} review` : "No current stock alerts"}</strong>
              <p>{(attentionItems[0]?.projectedShortage ?? 0) > 0
                ? `${attentionItems[0].name} may run short by ${fixed(attentionItems[0].projectedShortage, attentionItems[0].unit)}.`
                : "Review available stock against the reorder point."}
                {itemsWithoutEstimate > 0 && ` ${itemsWithoutEstimate} without a usage estimate.`}</p>
            </div>
            <button type="button" className={role === "front_desk" ? styles.primaryAction : styles.textButton} aria-pressed={risksOnly} disabled={!risksOnly && !attentionItems.length}
              onClick={() => { setRisksOnly(!risksOnly); inventoryPage.setPage(1); setInventoryItem(""); }}>{risksOnly ? "Show all supplies" : `Needs attention (${attentionItems.length})`}</button>
          </div>}
          {selectedItem ? <>
            <StockReview headingRef={reviewHeading} items={supplies} selected={selectedItem}
              onSelect={item => {
                setInventoryItem(item.itemId);
                inventoryPage.setPage(Math.floor(supplies.indexOf(item) / inventoryPageSize) + 1);
              }}
              onOpen={onOpenWork && destinations.includes("inventory") ? () => onOpenWork("inventory", selectedItem.name) : undefined} />
            <div className={styles.split}>
              <ForecastCard title="Consumption forecast" description={`${selectedItem.name} · daily usage in ${selectedItem.unit}`}>
                <ForecastTimeline data={usageChart} today={data.inventory.today} unit={selectedItem.unit} actualLabel="Recorded usage" expectedLabel="Expected daily use" animated={chartAnimated} />
                <ForecastLegend items={[
                  ...(usageChart.some(day => "actual" in day && day.actual != null) ? [{ label: "Recorded usage", series: "actual" as const }] : []),
                  ...(selectedItem.dailyExpected != null ? [{ label: "Expected daily use", series: "expected" as const }] : [])
                ]} />
                <details className={frame.details}><summary>Daily usage figures</summary>
                  {data.inventory.guests && <p className={styles.description}>{guestSentence(data.inventory.guests, selectedItem)}</p>}
                  <div className={styles.table} tabIndex={0} role="region" aria-label="Daily usage figures">
                    <table><thead><tr><th scope="col">Date</th><th scope="col">Recorded use</th><th scope="col">Expected use</th></tr></thead>
                      <tbody>{usageChart.map(row => <tr key={row.date}><th scope="row">{fmtDay(row.date)}</th>
                        <td>{"actual" in row ? row.actual == null ? "Unrecorded" : fixed(row.actual, selectedItem.unit) : "—"}</td>
                        <td>{"expected" in row ? fixed(row.expected, selectedItem.unit) : "—"}</td></tr>)}</tbody>
                    </table>
                  </div>
                </details>
              </ForecastCard>
              <div className={styles.rail}>
                {canSeeAccuracy && <ForecastAccuracyPreview metric="inventory" inventory={selectedItem} snapshotAt={data.lastSnapshotAt} description={`${selectedItem.name} · 3-day forecasts compared with recorded use.`} onOpen={() => viewAccuracy("inventory", selectedItem.itemId)} />}
              </div>
            </div>
            <ForecastCard fold title="Inventory forecast by item">
              <p className={styles.tableHint}>Scroll the table to see all columns.</p>
              <div className={styles.table} tabIndex={0} role="region" aria-label="Inventory forecast by item">
                <table aria-label="Inventory shortage forecast">
                  <thead><tr><th>Item</th><th>In stock</th><th>Reorder at</th><th>Expected 3-day use</th><th>May be short by</th><th>Suggested order</th><th>Risk</th><th>Based on</th></tr></thead>
                  <tbody>{inventoryPage.rows.map(item => <tr key={item.itemId} data-selected={selectedItem.itemId === item.itemId}>
                    <th scope="row"><button className={styles.textButton} type="button" aria-pressed={selectedItem.itemId === item.itemId} onClick={() => {
                      setInventoryItem(item.itemId);
                      window.requestAnimationFrame(() => reviewHeading.current?.focus());
                    }}>{item.name}</button> <small>{item.unit}</small></th>
                    <td>{item.currentStock}</td><td>{item.reorderPoint}</td><td>{item.predictedConsumption ?? "—"}</td>
                    <td>{(item.projectedShortage ?? 0) > 0 ? item.projectedShortage : "—"}</td><td>{item.recommendedReorder ?? "—"}</td>
                    <td>{item.predictedConsumption === null && !item.belowReorderPoint ? "Forecast unavailable" : <span className={riskBadge(item.risk)}>{label(item.risk)}</span>}</td>
                    <td><small>{item.movementDays} recorded days{item.predictedConsumption === null ? " · more history needed" : item.basis === "guests" ? " · guests booked" : " · daily average"}</small></td>
                  </tr>)}</tbody>
                </table>
              </div>
              <TablePagination {...inventoryPage} onPageChange={page => { inventoryPage.setPage(page); setInventoryItem(supplies[(page - 1) * inventoryPageSize].itemId); }} noun="inventory items" />
            </ForecastCard>
          </> : <ForecastCard title={risksOnly ? "No supplies need attention" : "No inventory items"}>
            <p className={styles.description}>{risksOnly ? "Clear the attention filter to review all supplies." : "Stock forecasts appear when inventory and usage records are available."}</p>
          </ForecastCard>}
        </article>
      )}

      {activeForecastTab === "maintenance" && (
        <article className={styles.view} role="tabpanel" id="forecast-panel-maintenance" aria-labelledby="forecast-tab-maintenance" tabIndex={0}>
          <ForecastHeader title="Recurring Maintenance Risk" period="Last 90 days of work orders">
            {selectedIssue && explainButton(maintenanceRiskKey(selectedIssue))}
          </ForecastHeader>
          <ForecastMetrics metrics={[
            { label: "High-priority issues", value: maintenanceRows.filter(issue => issue.risk === "high").length, detail: "Room and issue pairs" },
            { label: "Flagged rooms", value: new Set(maintenanceRows.map(issue => issue.roomId)).size, detail: "With repeat issues" },
            { label: "Open work orders", value: maintenanceRows.reduce((total, issue) => total + issue.openIncidents, 0), detail: "Within flagged issues" },
            { label: "Work orders recorded", value: maintenanceRows.reduce((total, issue) => total + issue.incidents90Days, 0), detail: "Across flagged issues" }
          ]} />
          {selectedIssue ? <>
            <div className={styles.split}>
              <ForecastCard title="Weekly repeat work orders" description="All flagged rooms and issues · Last 90 days">
                {weeklyOrders.length ? <>
                <ForecastTimeline animated={chartAnimated} actualLabel="Recorded work orders" unit="orders" risk
                  data={weeklyOrders.map(day => ({ date: day.date, actual: day.count }))} />
                <details className={frame.details}><summary>Weekly work-order counts</summary>
                  <div className={styles.table} tabIndex={0} role="region" aria-label="Weekly work-order counts"><table>
                    <thead><tr><th scope="col">Week ending</th><th scope="col">Work orders</th></tr></thead><tbody>
                    {weeklyOrders.map(week => <tr key={week.date}><th scope="row">{fmtDay(week.date)}</th><td>{week.count}</td></tr>)}
                  </tbody></table></div>
                </details>
                </> : <p role="status" className={styles.unavailable}>
                  Weekly counts unavailable. The 90-day totals are shown below.
                </p>}
              </ForecastCard>
              <ForecastCard title="Recommended next step">
                <h4>{selectedIssue.suggestedAction || "Monitor for new work orders."}</h4>
                <p>{selectedIssue.assetName && <strong>{selectedIssue.assetName} · </strong>}Room {selectedIssue.roomNumber}: {selectedIssue.incidents90Days} {label(selectedIssue.category)} work orders in 90 days.</p>
                <dl className={styles.facts}>
                  <div><dt>Priority</dt><dd><span className={riskBadge(selectedIssue.risk)}>{label(selectedIssue.risk)}</span></dd></div>
                  <div><dt>Frequency</dt><dd>{frequency
                    ? frequency.trend === "increasing" ? "Increasing" : "Steady"
                    : "Trend unavailable"}</dd></div>
                  {frequency && [frequency.recent, frequency.previous].map(({ period, count }) =>
                    <div key={period}><dt>{period}</dt><dd>{count} {count === 1 ? "work order" : "work orders"}</dd></div>
                  )}
                  <div><dt>Last reported</dt><dd>{lastReported(selectedIssue.daysSinceLast)}</dd></div>
                </dl>
                <div className={styles.chartFoot}>
                  <ForecastQuality value={selectedIssue.dataQuality} basis={frequency
                    ? "Frequency compares work orders for this issue across the two completed periods above."
                    : "This issue has no comparable period counts. The 90-day total alone cannot establish a trend."} />
                  {onOpenWork && destinations.includes("maintenance_orders") &&
                    <button className={styles.primaryAction} type="button" onClick={() => onOpenWork("maintenance_orders", selectedIssue.roomNumber)}>
                      Review maintenance work orders
                    </button>}
                </div>
              </ForecastCard>
            </div>
            <ForecastCard title="Flagged rooms and issues">
              <p className={styles.tableHint}>Scroll the table to see all columns.</p>
              <div className={styles.table} tabIndex={0} role="region" aria-label="Flagged rooms and issues">
                <table>
                  <thead><tr><th>Room / issue</th><th>Priority</th><th>Past 90 days</th><th>Open now</th><th>Last reported</th><th>Suggested action</th></tr></thead>
                  <tbody>{maintenanceRows.map(issue => <tr key={maintenanceRiskKey(issue)} data-selected={maintenanceRiskKey(issue) === maintenanceRiskKey(selectedIssue)}>
                    <th scope="row"><button type="button" className={styles.textButton} aria-pressed={maintenanceRiskKey(issue) === maintenanceRiskKey(selectedIssue)} onClick={() => setMaintenanceIssue(maintenanceRiskKey(issue))}>Room {issue.roomNumber} · {issue.assetName ?? label(issue.category)}</button></th>
                    <td><span className={riskBadge(issue.risk)}>{label(issue.risk)}</span></td><td>{issue.incidents90Days}</td><td>{issue.openIncidents}</td>
                    <td>{lastReported(issue.daysSinceLast)}</td><td>{issue.suggestedAction || "Monitor for new work orders."}</td>
                  </tr>)}</tbody>
                </table>
              </div>
            </ForecastCard>
          </> : <ForecastCard title="No repeat issues"><p className={styles.description}>No rooms show recurring work-order patterns in the last 90 days.</p></ForecastCard>}
        </article>
      )}

      {explanation?.type === activeForecastTab && <ExplanationCard explanation={explanation.data} onClose={() => setExplanation(null)} />}
      {activeForecastTab === "evaluation" && <ForecastEvaluationPanel snapshotAt={data.lastSnapshotAt} initialMetric={accuracy.metric} initialItem={accuracy.inventoryItem} action={explainButton()} />}
      {activeForecastTab === "seasonal" && <SeasonalOccupancyPanel today={data.occupancy.today} snapshotAt={data.lastSnapshotAt} explain={explainButton} />}
    </div>
  );
}
