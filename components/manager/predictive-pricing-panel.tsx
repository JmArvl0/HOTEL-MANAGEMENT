"use client";


import { fetchPublic, readResponse } from "@/lib/client-errors";

import { userMessage } from "@/lib/errors";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowDownRight, RefreshCw, SlidersHorizontal, TrendingDown, TrendingUp } from "lucide-react";
import { Area, Bar, CartesianGrid, ComposedChart, Line, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { TablePagination, useTablePagination } from "@/components/ui/table-pagination";
import { Modal } from "@/components/ui/Modal";
import { ModalNote, SideSlip } from "@/components/ui/modal-parts";
import { HavenSkeletonCard, HavenErrorAlert } from "@/components/ui/haven-data-controls";
import { DYNAMIC_PRICING_MODEL_VERSION, MAX_RATE_PROPOSALS, type DynamicRateRecommendation } from "@/lib/analytics/dynamic-pricing";
import type { PricingRecommendationResult, ReviewedRate } from "@/lib/analytics/pricing-service";
import type { PriceLearning } from "@/lib/analytics/price-changes";
import type { RoomTypeNight } from "@/lib/analytics/room-type-occupancy";
import { usePrefersReducedMotion } from "@/lib/motion/reduced-motion";
import { ForecastAccuracyPreview } from "./forecast-evaluation-panel";
import { ForecastCard, ForecastHeader, ForecastQuality, ForecastTooltip, forecastDay, forecastPeriod } from "./forecast-workspace";
import styles from "./forecast-workspace.module.css";

type PricingResponse = Omit<PricingRecommendationResult, "generatedAt">;

const peso = (value: number) => new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP", minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(value);
const dateLabel = (value: string) => new Intl.DateTimeFormat("en-PH", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`));
const recommendationKey = (entry: Pick<DynamicRateRecommendation, "roomTypeId" | "targetDate">) => `${entry.roomTypeId}:${entry.targetDate}`;
const rateAction = (change: number) => change > 0 ? `Raise +${change}%` : change < 0 ? `Lower ${Math.abs(change)}%` : "Keep current rate";
const scopeName = (entry: DynamicRateRecommendation) => entry.occupancyScope === "hotel" ? "Hotel" : entry.roomTypeName;
const occupancyCaption = (entry: DynamicRateRecommendation) => `${scopeName(entry)} ${entry.occupancyBasis === "fact" ? "already booked" : "expected occupancy"}`;
const occupancyText = (entry: DynamicRateRecommendation) => `${entry.projectedOccupancy}% ${entry.occupancyBasis === "fact" ? "booked" : "expected"}`;

export default function PredictivePricingPanel({ onAccuracy, snapshotAt = null, canPropose = false, explain }: { onAccuracy?: () => void; snapshotAt?: string | null; canPropose?: boolean; explain?: (focus?: string) => ReactNode }) {
  const fillId = useId();
  const stayDateSelect = useRef<HTMLSelectElement>(null);
  const [data, setData] = useState<PricingResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const [reviewRows, setReviewRows] = useState<ReviewedRate[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [rates, setRates] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [roomType, setRoomType] = useState("");
  const [stayDate, setStayDate] = useState("");
  const chartAnimated = !usePrefersReducedMotion();

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetchPublic("/api/analytics/pricing-recommendations", { cache: "no-store", signal });
      const body = await readResponse(response);
      if (signal?.aborted) return;
      if (!response.ok) throw new Error(body?.error ?? "Unable to load pricing recommendations.");
      const raw = body.data as Partial<PricingResponse>;
      if (!Array.isArray(raw.recommendations)) throw new Error("Pricing recommendations are unavailable in this response.");
      const next: PricingResponse = {
        modelRunId: raw.modelRunId ?? null,
        modelVersion: raw.modelVersion ?? DYNAMIC_PRICING_MODEL_VERSION,
        recommendations: raw.recommendations,
        outcomes: raw.outcomes ?? [],
        learning: raw.learning ?? [],
        roomTypeNights: raw.roomTypeNights ?? [],
        confidence: raw.confidence ?? { level: "limited", basis: "Forecast confidence is unavailable." },
      };
      setData(next);
      setRates(Object.fromEntries(next.recommendations.map((entry) => [recommendationKey(entry), entry.recommendedRate.toFixed(2)])));
      setSelected(new Set());
      setError("");
    } catch (caught) {
      if (!signal?.aborted) setError(userMessage(caught, "Unable to load pricing recommendations."));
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

  const ordered = useMemo(() => [...(data?.recommendations ?? [])]
    .sort((a, b) => a.targetDate.localeCompare(b.targetDate) || a.roomTypeName.localeCompare(b.roomTypeName)), [data]);

  const toggle = (key: string) => setSelected((current) => {
    const next = new Set(current);
    if (next.has(key)) next.delete(key); else if (next.size < MAX_RATE_PROPOSALS) next.add(key);
    return next;
  });

  const submit = async () => {
    if (!data?.modelRunId || selected.size === 0 || submitting) return;
    const recommendations = data.recommendations.filter((entry) => selected.has(recommendationKey(entry))).map((entry) => ({
      roomTypeId: entry.roomTypeId,
      targetDate: entry.targetDate,
      reviewKey: entry.reviewKey,
      nightlyRate: Number(rates[recommendationKey(entry)]),
    }));
    if (data.recommendations.some(entry => {
      const key = recommendationKey(entry);
      if (!selected.has(key)) return false;
      const value = Number(rates[key]);
      return !rates[key]?.trim() || !Number.isFinite(value) || value < entry.floorRate || value > entry.ceilingRate;
    })) {
      setFeedback("Enter a nightly rate within the allowed range for every selected stay date.");
      return;
    }
    setSubmitting(true);
    setFeedback("");
    try {
      const response = await fetchPublic("/api/analytics/pricing-recommendations/propose", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ modelRunId: data.modelRunId, recommendations }),
      });
      const body = await readResponse(response);
      if (response.status === 409) {
        setOpen(false);
        await load();
        setFeedback(body?.error ?? "Suggestions changed. Review the refreshed rates before submitting.");
        return;
      }
      if (!response.ok) throw new Error(body?.error ?? "Unable to submit the rate proposal.");
      setOpen(false);
      setSelected(new Set());
      setFeedback(`${body.data?.submitted ?? recommendations.length} rate proposal${recommendations.length === 1 ? "" : "s"} sent to Owner/Admin review. Live rates are unchanged.`);
    } catch (caught) {
      setFeedback(userMessage(caught, "Unable to submit the rate proposal."));
    } finally {
      setSubmitting(false);
    }
  };

  const roomTypes = new Map(ordered.map(entry => [entry.roomTypeId, entry.roomTypeName]));
  const room = roomTypes.has(roomType) ? roomType : "";
  const visible = ordered.filter(entry => !room || entry.roomTypeId === room);
  const stayDates = [...new Set(visible.map(entry => entry.targetDate))];
  const activeDate = stayDates.includes(stayDate) ? stayDate : "";
  const sending = reviewRows.filter(entry => selected.has(recommendationKey(entry)));
  const rateRows = activeDate ? visible.filter(entry => entry.targetDate === activeDate) : visible;
  const ratePage = useTablePagination(rateRows, 8);

  if (loading) return <div role="status" aria-label="Loading predictive pricing"><HavenSkeletonCard hasHeader /></div>;
  if (error) return <HavenErrorAlert title="Pricing outlook unavailable" body={error} action={<button type="button" className="btn btn-soft btn-sm" onClick={() => { setLoading(true); void load(); }}><RefreshCw size={14} /> Try again</button>} variant="internal" />;
  if (!data) return null;

  const featured = [...visible].sort((a, b) => Math.abs(b.percentageChange) - Math.abs(a.percentageChange))[0];
  const ChangeIcon = featured && featured.percentageChange < 0 ? TrendingDown : TrendingUp;
  const chartRoom = featured?.roomTypeId;
  const days = visible.filter(entry => entry.roomTypeId === chartRoom);
  const chartRows = days.map(entry => ({
    day: entry.targetDate,
    forecast: entry.occupancyBasis === "prediction" ? entry.projectedOccupancy : null,
    booked: entry.occupancyBasis === "fact" ? entry.projectedOccupancy : null,
    suggested: entry.recommendedRate,
    selling: entry.sellingRate ?? entry.baseRate,
    highDemand: entry.demandTier === "high"
  }));

  const highDemandDays = chartRows.filter(row => row.highDemand);
  return <>
    <ForecastHeader title="Demand & Rate Forecast"
      period={forecastPeriod(ordered[0]?.targetDate, ordered.at(-1)?.targetDate)}>
      {roomTypes.size > 0 && <label className={styles.control}>Room type
        <select value={room} onChange={event => { setRoomType(event.target.value); ratePage.setPage(1); }}>
          <option value="">All room types</option>
          {[...roomTypes].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>}
      {featured && explain?.(recommendationKey(featured))}
    </ForecastHeader>
    {featured ? <>
      <div className={`${styles.alert} ${styles.rateAlert}`}>
        <ChangeIcon size={20} aria-hidden="true" />
        <div><strong>{featured.percentageChange === 0 ? "Keep" : "Consider"} {peso(featured.recommendedRate)} for {featured.roomTypeName} on {dateLabel(featured.targetDate)}.</strong>
          <p>{featured.percentageChange === 0 ? "No rate change is suggested." : `${rateAction(featured.percentageChange)} compared with its ${peso(featured.sellingRate ?? featured.baseRate)} selling rate.`} {occupancyCaption(featured)} is {featured.projectedOccupancy}%.</p></div>
        <button type="button" className={`${styles.textButton} ${styles.rateJump}`} onClick={() => {
          setStayDate(featured.targetDate);
          ratePage.setPage(1);
          stayDateSelect.current?.focus();
        }}>See rates for {forecastDay(featured.targetDate)} <ArrowDownRight size={15} aria-hidden="true" /></button>
      </div>
      <div className={styles.split}>
        <div className={styles.splitTable}>
        <ForecastCard title="Demand & rate outlook" description={`${featured.occupancyScope === "hotel" ? "Hotel-wide" : `${featured.roomTypeName}`} occupancy and suggested nightly rates for ${featured.roomTypeName}.`}>
          <div className={styles.legend}>
            {chartRows.some(row => row.booked !== null) && <span><i data-series="booked" />Already booked</span>}
            {chartRows.some(row => row.forecast !== null) && <span><i data-series="actual" />Expected occupancy</span>}
            <span><i data-series="rate" />Suggested nightly rate</span>
            <span><i data-series="expected" />Current selling rate</span>
          </div>
          {highDemandDays.length > 0 && <p className={styles.description}>
            <strong>High demand</strong> · {highDemandDays.map(row => forecastDay(row.day)).join(", ")}
          </p>}
          <div className={styles.chart}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartRows} accessibilityLayer>
                <defs>
                  <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--forecast-actual)" stopOpacity={0.28} />
                    <stop offset="100%" stopColor="var(--forecast-actual)" stopOpacity={0.035} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="var(--forecast-grid)" strokeDasharray="3 4" vertical={false} />
                <XAxis dataKey="day" tickFormatter={forecastDay} axisLine={false} tickLine={false} minTickGap={12} padding={{ left: 9, right: 9 }} />
                <YAxis yAxisId="occupancy" domain={[0, 100]} unit="%" width={44} axisLine={false} tickLine={false} />
                <YAxis yAxisId="rate" orientation="right" tickFormatter={peso} width={62} axisLine={false} tickLine={false} />
                <Tooltip cursor={{ stroke: "var(--forecast-cursor)", strokeDasharray: "4 4" }}
                  content={props => <ForecastTooltip {...props} units={(name, value) => name.includes("rate") ? peso(value) : `${value}%`} />} />
                {highDemandDays.map(row => <ReferenceArea key={row.day} yAxisId="occupancy" x1={row.day} x2={row.day} fill="var(--forecast-actual)" fillOpacity={0.11} />)}
                <Bar yAxisId="occupancy" dataKey="booked" name="Already booked" fill="var(--forecast-booked)" maxBarSize={19} radius={[4, 4, 0, 0]} isAnimationActive={chartAnimated} />
                <Area yAxisId="occupancy" type="monotone" dataKey="forecast" name="Expected occupancy" stroke="var(--forecast-actual)" fill={`url(#${fillId})`} strokeWidth={2.5}
                  dot={{ r: 2.4, fill: "var(--forecast-actual)", stroke: "var(--forecast-actual)" }} isAnimationActive={chartAnimated} />
                <Line yAxisId="rate" dataKey="selling" name="Current selling rate" stroke="var(--forecast-projection)" strokeWidth={2} strokeDasharray="5 4" dot={false} isAnimationActive={false} />
                <Line yAxisId="rate" type="monotone" dataKey="suggested" name="Suggested nightly rate" stroke="var(--forecast-rate)" strokeWidth={2.2}
                  dot={{ r: 2.4, fill: "var(--st-bg-surface)", stroke: "var(--forecast-rate)" }} isAnimationActive={chartAnimated} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </ForecastCard>
      <ForecastCard title="Suggested rates by stay date" description={canPropose ? "Select the rates you want to send to the Owner for approval." : "Suggested nightly rates for each stay date. Only a Manager can propose changes."}>
        <div className={styles.rateToolbar}>
          <label className={styles.control}>Filter by stay date
            <select ref={stayDateSelect} value={activeDate} onChange={event => { setStayDate(event.target.value); ratePage.setPage(1); }}>
              <option value="">All dates</option>
              {stayDates.map(date => <option key={date} value={date}>{dateLabel(date)}</option>)}
            </select>
          </label>
          <span className={styles.rateCount} aria-live="polite">
            {rateRows.length} {rateRows.length === 1 ? "rate" : "rates"}{selected.size > 0 && ` · ${selected.size} selected`}
          </span>
          {canPropose && <button type="button" className={styles.primaryAction} onClick={() => {
            setReviewRows(selected.size ? ordered.filter(entry => selected.has(recommendationKey(entry))) : rateRows);
            setFeedback("");
            setOpen(true);
          }} disabled={!data.modelRunId}>
            <SlidersHorizontal size={15} aria-hidden="true" /> Review rate proposals{selected.size > 0 && ` (${selected.size})`}
          </button>}
          {canPropose && !data.modelRunId && <small>Refresh predictions to record a snapshot before proposing rates.</small>}
        </div>
        <p className={styles.tableHint}>Scroll the table to see all columns.</p>
        <div className={`${styles.table} ${styles.tableRates}`} tabIndex={0} role="region" aria-label="Suggested rates by stay date">
          <table>
            <thead><tr>{canPropose && <th>Select</th>}<th>Stay date</th><th>Room type</th><th>Current rate</th><th>Suggested rate</th><th>Room type occupancy</th><th>Demand</th><th>Action</th></tr></thead>
            <tbody>{ratePage.rows.map(entry => {
              const key = recommendationKey(entry);
              return <tr key={key} data-selected={selected.has(key)}>
                {canPropose && <td><input type="checkbox" aria-label={`Select ${entry.roomTypeName}, ${dateLabel(entry.targetDate)}`} checked={selected.has(key)} disabled={!selected.has(key) && selected.size >= MAX_RATE_PROPOSALS} onChange={() => toggle(key)} /></td>}
                <th scope="row">{dateLabel(entry.targetDate)}</th><td>{entry.roomTypeName}</td>
                <td className={styles.numeric}>{peso(entry.sellingRate ?? entry.baseRate)}</td><td className={styles.numeric}><b>{peso(entry.recommendedRate)}</b></td>
                <td>{occupancyText(entry)}{entry.occupancyScope === "hotel" && <small> (whole hotel)</small>}</td>
                <td><span className={`badge ${entry.demandTier === "high" ? "pending" : "confirmed"}`}>{entry.demandTier}</span></td>
                <td>{rateAction(entry.percentageChange)}</td>
              </tr>;
            })}</tbody>
          </table>
        </div>
        {ratePage.pageCount > 1 && <TablePagination {...ratePage} onPageChange={ratePage.setPage} noun="suggested rates" />}
      </ForecastCard>
        </div>
        <div className={styles.rail}>
          <ForecastCard title="Why this rate?">
            <h4>{featured.roomTypeName} · {dateLabel(featured.targetDate)}</h4>
            <p>{featured.occupancyBasis === "fact"
              ? `HAVEN used ${featured.projectedOccupancy}% already booked${featured.occupancyScope === "hotel" ? " for the whole hotel" : ` for ${featured.roomTypeName} rooms`} because pickup history is limited for this date. The rate also considers room-type booking activity in the past 48 hours and day of week.`
              : featured.reasoning}</p>
            <p className={styles.description}>{featured.observations ?? 0} matched nights for this date’s occupancy estimate.</p>
            <ForecastQuality label="Data confidence" value={featured.confidence} basis={featured.occupancyBasis === "fact" ? "Booked occupancy is the basis for this stay date." : data.confidence.basis} />
          </ForecastCard>
          <PastPriceChanges learning={data.learning} />
          {onAccuracy && <ForecastAccuracyPreview metric="occupancy" snapshotAt={snapshotAt} title="Occupancy Forecast Accuracy" description="How close the occupancy model was on completed nights." onOpen={onAccuracy} />}
        </div>
      </div>
    </> : <ForecastCard title="No rate suggestions yet" description="Set an active room type with a base nightly rate to get suggestions." />}

    {data.roomTypeNights.length > 0 && <RoomTypeDemand nights={data.roomTypeNights} />}

    {data.outcomes.length > 0 && <ForecastCard fold title="Reviewed rate outcomes" description="What was booked after each approved rate, next to similar nights without a change.">
      <div className={styles.table} tabIndex={0} role="region" aria-label="Reviewed rate outcomes">
        <table><thead><tr><th>Stay date</th><th>Room type</th><th>Proposed rate</th><th>Status</th><th>Average booked rate</th><th>Room-nights</th><th>Rooms after approval</th><th>Similar nights</th></tr></thead>
          <tbody>{data.outcomes.map(row => <tr key={row.id}><th scope="row">{dateLabel(row.date)}</th><td>{row.roomType}</td>
            <td>{peso(row.proposedRate)}</td><td>{row.status}</td><td>{row.recordedAverage === null ? "—" : peso(row.recordedAverage)}</td><td>{row.recordedNights}</td><td>{row.result?.roomsAfter ?? "—"}</td><td>{row.result?.usual ? `${row.result.usual.rooms} rooms` : "Not enough to compare"}</td></tr>)}</tbody>
        </table>
      </div>
    </ForecastCard>}
    {feedback && !open && <p className="pricing-feedback" role="status">{feedback}</p>}

    <Modal isOpen={open} onClose={() => setOpen(false)} title="Set the nightly rates" description="Drag within the hotel’s limits. The Owner or an Admin approves before any rate changes." size="lg" className={styles.rateReview} aside={<>
      <h3>What the Owner will see</h3>
      <SideSlip title={`${selected.size} ${selected.size === 1 ? "rate" : "rates"} to approve`} lines={sending.slice(0, 5).map(entry => ({ label: entry.roomTypeName, note: `${dateLabel(entry.targetDate)}, now ${peso(entry.sellingRate ?? entry.baseRate)}`, value: peso(Number(rates[recommendationKey(entry)]) || 0), hot: true }))} />
      {sending.length > 5 && <p>And {sending.length - 5} more.</p>}
    </>} closeOnOverlayClick={!submitting} closeOnEscape={!submitting} showCloseButton={!submitting} footer={<>
      <span className={styles.reviewCount}>{selected.size} of {reviewRows.length} selected</span>
      <button type="button" className="btn btn-soft" onClick={() => setOpen(false)} disabled={submitting}>Cancel</button>
      <button type="button" className="btn btn-accent" onClick={() => void submit()} disabled={submitting || selected.size === 0}>{submitting ? "Sending…" : selected.size ? `Send ${selected.size} ${selected.size === 1 ? "rate" : "rates"} to Owner` : "Send to Owner"}</button>
    </>}>
      <div className={styles.reviewRows}>
        {reviewRows.map((entry) => {
          const key = recommendationKey(entry);
          const checked = selected.has(key);
          const name = `${entry.roomTypeName} on ${dateLabel(entry.targetDate)}`;
          const setRate = (value: string) => setRates((current) => ({ ...current, [key]: value }));
          const rate = Number(rates[key]);
          return <article className={styles.reviewRow} data-selected={checked} key={key}>
            <div className={styles.reviewHead}>
              <label className={styles.reviewSelect}><input type="checkbox" checked={checked} disabled={submitting} onChange={() => toggle(key)} /><span><b>{entry.roomTypeName}</b><small>{dateLabel(entry.targetDate)} · Base {peso(entry.baseRate)}</small></span></label>
              <span className={styles.reviewRate}><span aria-hidden="true">₱</span><input type="number" inputMode="decimal" aria-label={`Nightly rate for ${name} (₱)`} min={entry.floorRate} max={entry.ceilingRate} step="0.01" value={rates[key] ?? ""} onChange={(event) => setRate(event.target.value)} disabled={!checked || submitting} /></span>
            </div>
            <input className={styles.reviewSlider} type="range" aria-label={`Slide the rate for ${name}`} aria-valuetext={peso(rate || 0)} min={entry.floorRate} max={entry.ceilingRate} step="1" value={rate || entry.floorRate} onChange={(event) => setRate(event.target.value)} disabled={!checked || submitting} />
            <p className={styles.reviewLimits}><span>Lowest {peso(entry.floorRate)}</span><span>Highest {peso(entry.ceilingRate)}</span></p>
            <small>{scopeName(entry)} {occupancyText(entry)}</small>
          </article>;
        })}
      </div>
      {feedback && <ModalNote tone="bad" role="alert">{feedback}</ModalNote>}
    </Modal>
  </>;
}

/** What approved rate changes did, next to similar nights that kept their price. */
export function PastPriceChanges({ learning }: { learning: readonly PriceLearning[] }) {
  return <ForecastCard title="Did past rate changes help?">
    {!learning.length && <p className={styles.description}>No approved rate change has enough similar nights to compare yet.</p>}
    {learning.map(({ direction, measured, roomsAfter, usualRooms, earned, usualEarned, softened }) => {
      const name = direction === "raise" ? "raise" : "cut", difference = Math.round((earned / usualEarned - 1) * 100);
      return <div key={direction}>
        <h4>{measured} rate {measured === 1 ? name : `${name}s`}: {!usualEarned ? "no usual earnings to compare" : difference === 0 ? "earned about the same" : `earned ${Math.abs(difference)}% ${difference > 0 ? "more" : "less"}`}</h4>
        <p>{roomsAfter} rooms booked after the change. Similar nights booked {usualRooms}.{softened && ` HAVEN now suggests ${name}s half as large.`}</p>
      </div>;
    })}
    {learning.length > 0 && <p className={styles.description}>Average per night. Other causes are possible.</p>}
  </ForecastCard>;
}

/** One row per room type, one column per night: how full each type is, so prices can differ by type. */
export function RoomTypeDemand({ nights }: { nights: readonly RoomTypeNight[] }) {
  const types = [...new Set(nights.map(night => night.roomType))];
  const dates = [...new Set(nights.map(night => night.date))].sort();
  const cell = (type: string, date: string) => nights.find(night => night.roomType === type && night.date === date);
  const level = (value: number) => value >= 80 ? "high" : value >= 50 ? "moderate" : "low";
  return <ForecastCard fold title="Demand by room type">
    <div className={`${styles.table} ${styles.typeDemand}`} tabIndex={0} role="region" aria-label="Occupancy by room type and night">
      <table>
        <thead><tr><th scope="col">Room type</th>{dates.map(date => <th scope="col" key={date}>{forecastDay(date)}</th>)}</tr></thead>
        <tbody>{types.map(type => <tr key={type}>
          <th scope="row">{type}<small>{cell(type, dates[0])?.rooms ?? 0} rooms</small></th>
          {dates.map(date => {
            const night = cell(type, date);
            if (!night) return <td key={date}>—</td>;
            const value = night.expectedPct ?? night.bookedPct;
            return <td key={date} data-level={level(value)}><b>{value}%</b><small>{night.basis === "prediction" ? `${night.booked} booked` : `${night.booked} of ${night.rooms}`}</small></td>;
          })}
        </tr>)}</tbody>
      </table>
    </div>
    <p className={styles.description}>Percent shows expected occupancy when there is enough history, otherwise rooms already booked. 80% or more is high demand, 50% to 79% moderate.</p>
  </ForecastCard>;
}
