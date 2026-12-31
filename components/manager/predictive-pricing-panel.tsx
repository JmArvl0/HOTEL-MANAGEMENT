"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowDownRight, ArrowRight, ArrowUpRight, BedDouble, ChartNoAxesCombined, Check, ClipboardList, Clock3, History, Layers, Minus, Plus, RefreshCw, X } from "lucide-react";
import { RatePlanDesk } from "@/components/catalog/rate-plan-desk";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { ModalNote } from "@/components/ui/modal-parts";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { HavenSkeletonCard, HavenErrorAlert } from "@/components/ui/haven-data-controls";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
import { roomPhotoNeedsDirectUrl } from "@/lib/room-images";
import type { Role } from "@/lib/types";
import { DYNAMIC_PRICING_MODEL_VERSION, MAX_RATE_PROPOSALS } from "@/lib/analytics/dynamic-pricing";
import type { PricingRecommendationResult, ReviewedRate, RateOutcome } from "@/lib/analytics/pricing-service";
import type { PriceLearning } from "@/lib/analytics/price-changes";
import type { RoomTypeNight } from "@/lib/analytics/room-type-occupancy";
import { ForecastAccuracyPreview } from "./forecast-evaluation-panel";
import { ForecastCard, ForecastHeader, forecastDay, forecastPeriod } from "./forecast-workspace";
import styles from "./forecast-workspace.module.css";
import ui from "./predictive-pricing-panel.module.css";

type PricingResponse = Omit<PricingRecommendationResult, "generatedAt">;
type Dialog = "edit" | "confirm" | "outcomes" | "accuracy" | "demand" | "evidence";
type Props = {
  role?: Role;
  onAccuracy?: () => void;
  snapshotAt?: string | null;
  canPropose?: boolean;
  explain?: (focus?: string) => ReactNode;
};

const currency = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP", minimumFractionDigits: 0, maximumFractionDigits: 2 });
const peso = (value: number) => currency.format(value);
const dayFormat = new Intl.DateTimeFormat("en-PH", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const dateLabel = (value: string) => dayFormat.format(new Date(`${value}T00:00:00Z`));
const recommendationKey = (entry: ReviewedRate) => `${entry.roomTypeId}:${entry.targetDate}`;
const occupancyText = (entry: ReviewedRate) => `${entry.projectedOccupancy}% ${entry.occupancyBasis === "fact" ? "booked" : "expected"}${entry.occupancyScope === "hotel" ? " · whole hotel" : ""}`;
const signed = (value: number) => value > 0 ? `+${value}` : String(value);
const pendingFor = (entry: ReviewedRate, outcomes: RateOutcome[]) => entry.pendingPlanId !== undefined
  ? entry.pendingPlanId
  : outcomes.find(row => row.status === "pending" && row.roomType === entry.roomTypeName && row.date === entry.targetDate)?.id;

function validRate(entry: ReviewedRate, text: string) {
  const amount = Number(text);
  return /^\d+(\.\d{1,2})?$/.test(text) && amount > 0 && amount <= 10_000_000 &&
    amount >= entry.floorRate && amount <= entry.ceilingRate;
}

function Change({ rate, amount = false }: { rate: ReviewedRate; amount?: boolean }) {
  const delta = rate.recommendedRate - rate.sellingRate;
  const Icon = delta > 0 ? ArrowUpRight : delta < 0 ? ArrowDownRight : Minus;
  return <span className={ui.change} data-sign={Math.sign(delta)}>
    <Icon size={15} aria-hidden />
    {!delta ? "Hold" : amount || !rate.percentageChange
      ? `${delta > 0 ? "+" : "−"}${peso(Math.abs(delta))}` : `${signed(rate.percentageChange)}%`}
  </span>;
}

function Compare({ rate }: { rate: ReviewedRate }) {
  return <div className={ui.compare}>
    <span><small>Current selling rate</small><b>{peso(rate.sellingRate)}</b></span>
    <ArrowRight size={19} aria-hidden />
    <span><small>Suggested</small><b>{peso(rate.recommendedRate)}</b></span>
    <Change rate={rate} amount />
  </div>;
}

function Evidence({ entry }: { entry: ReviewedRate }) {
  return <div className={ui.stack}>
    <div className={ui.row}>
      <b>{entry.occupancyBasis === "fact" ? "Already booked" : "Expected occupancy"}{entry.occupancyScope === "hotel" && " · whole hotel"}</b>
      <strong>{entry.projectedOccupancy}%</strong>
    </div>
    <div className={ui.gauge} aria-hidden><span style={{ width: `${Math.min(100, entry.projectedOccupancy)}%` }} /></div>
    <dl className={ui.facts}>
      <div><dt>Net bookings · 48 hours</dt><dd>{signed(entry.bookingPace)}</dd></div>
      <div><dt>Base rate</dt><dd>{peso(entry.baseRate)}</dd></div>
      <div><dt>Allowed rate</dt><dd>{peso(entry.floorRate)} – {peso(entry.ceilingRate)}</dd></div>
      <div><dt>Confidence</dt><dd>{entry.confidence} · {entry.observations} matched nights</dd></div>
    </dl>
    {entry.occupancyBasis === "fact" && <small>Too little history to estimate occupancy. Only bookings count for this night.</small>}
  </div>;
}

function RoomPhoto({ entry, photos }: { entry: ReviewedRate; photos?: Record<string, string> }) {
  const src = photos?.[entry.roomTypeId];
  if (!src) return <span className={ui.noPhoto}><BedDouble size={22} aria-hidden /></span>;
  return <Image src={src} width={148} height={108} alt="" unoptimized={roomPhotoNeedsDirectUrl(src)} />;
}

function RateTrends({ entries, selected, onSelect }: {
  entries: ReviewedRate[]; selected: ReviewedRate; onSelect: (entry: ReviewedRate) => void;
}) {
  const values = entries.flatMap(entry => [entry.sellingRate, entry.recommendedRate]);
  const low = Math.min(...values), high = Math.max(...values);
  const pad = Math.max((high - low) * .18, high * .025, .02);
  // Keep the five guide labels legible without rounding the plotted rates.
  const step = (high - low + 2 * pad) / 4;
  const unit = Math.max(.01, 10 ** Math.floor(Math.log10(step)));
  const min = Math.max(0, Math.floor((low - pad) / unit) * unit);
  const max = min + 4 * Math.ceil((high + pad - min) / (4 * unit)) * unit;
  const y = (value: number) => (max - value) * 100 / (max - min);
  const points = (key: "sellingRate" | "recommendedRate") =>
    entries.map((entry, index) => `${(index + .5) * 100 / entries.length},${y(entry[key])}`).join(" ");

  return <>
    <div className={ui.legend}><span>Suggested rate</span><span>Current selling rate</span><span>Occupancy</span></div>
    <div className={ui.scroll}>
      <div className={ui.plot} role="group" aria-label={`Nightly rates for ${selected.roomTypeName}`} style={{ minWidth: entries.length * 68 }}>
        {[0, .25, .5, .75, 1].map(tick => <span key={tick} className={ui.gridLine} style={{ top: `${tick * 100}%` }}>
          <span>{peso(max - tick * (max - min))}</span>
        </span>)}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <polyline points={points("sellingRate")} stroke="var(--forecast-secondary)" strokeDasharray="5 5" strokeWidth="2" fill="none" vectorEffect="non-scaling-stroke" />
          <polyline points={points("recommendedRate")} stroke="var(--info-fg)" strokeWidth="3" strokeLinejoin="round" fill="none" vectorEffect="non-scaling-stroke" />
        </svg>
        {entries.map((entry, index) => {
          const current = entry === selected;
          const label = `${dateLabel(entry.targetDate)}, suggested ${peso(entry.recommendedRate)}, current ${peso(entry.sellingRate)}, ${occupancyText(entry)}`;
          return <button type="button" key={entry.targetDate} aria-label={label} title={label} aria-pressed={current}
            style={{ width: `${100 / entries.length}%`, left: `${100 * index / entries.length}%` }}
            onClick={() => onSelect(entry)} onKeyDown={event => {
              const offset = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
              if (!offset || !entries[index + offset]) return;
              event.preventDefault();
              const next = offset === 1 ? event.currentTarget.nextElementSibling : event.currentTarget.previousElementSibling;
              if (next instanceof HTMLButtonElement) next.focus();
              onSelect(entries[index + offset]);
            }}>
            <span className={ui.point} style={{ top: `${y(entry.recommendedRate)}%` }}>
              {current && <b>{peso(entry.recommendedRate)}</b>}
            </span>
            <span className={ui.bar}><span style={{ height: `${Math.min(100, entry.projectedOccupancy)}%` }} />
              <b>{entry.projectedOccupancy}%</b>
              <small>{entry.occupancyBasis === "fact" ? "Booked" : "Expected"}</small>
            </span>
            <span className={ui.axisDate}>{forecastDay(entry.targetDate)}</span>
          </button>;
        })}
      </div>
    </div>
  </>;
}

export default function PredictivePricingPanel({ role, onAccuracy, snapshotAt = null, canPropose = false, explain }: Props) {
  const [data, setData] = useState<PricingResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [plans, setPlans] = useState<{ id?: string } | null>(null);
  const [selected, setSelected] = useState("");
  const [view, setView] = useState<"calendar" | "trends">("calendar");
  const [metric, setMetric] = useState<"rates" | "occupancy">("rates");
  const [draft, setDraft] = useState<Record<string, { value: string; reviewKey: string }>>({});
  const [sent, setSent] = useState<Set<string>>(new Set());
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [failure, setFailure] = useState("");
  const firstInvalid = useRef<HTMLInputElement>(null);
  const canManage = canPropose && (!role || role === "manager");
  const canViewPlans = role === "owner" || role === "manager";

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetchPublic("/api/analytics/pricing-recommendations", { cache: "no-store", signal });
      const body = await readResponse(response);
      if (signal?.aborted) return;
      if (!response.ok) throw new Error(body?.error ?? "Unable to load pricing recommendations.");
      const raw = body.data as Partial<PricingResponse>;
      if (!Array.isArray(raw?.recommendations)) throw new Error("Pricing recommendations are unavailable in this response.");
      const next: PricingResponse = {
        modelRunId: raw.modelRunId ?? null,
        modelVersion: raw.modelVersion ?? DYNAMIC_PRICING_MODEL_VERSION,
        recommendations: raw.recommendations,
        roomPhotos: raw.roomPhotos,
        outcomes: raw.outcomes ?? [],
        learning: raw.learning ?? [],
        roomTypeNights: raw.roomTypeNights ?? [],
        confidence: raw.confidence ?? { level: "limited", basis: "Forecast confidence is unavailable." },
      };
      setData(next);
      setSent(new Set());
      setDraft(current => Object.fromEntries(next.recommendations.flatMap(entry => {
        const key = recommendationKey(entry);
        return current[key]?.reviewKey === entry.reviewKey && !pendingFor(entry, next.outcomes) ? [[key, current[key]]] : [];
      })));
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
  if (loading) return <div role="status" aria-label="Loading predictive pricing"><HavenSkeletonCard hasHeader /></div>;
  if (error) return <HavenErrorAlert title="Pricing outlook unavailable" body={error} action={<button type="button" className="btn btn-soft btn-sm" onClick={() => { setLoading(true); void load(); }}><RefreshCw size={14} /> Try again</button>} variant="internal" />;
  if (!data) return null;

  const roomTypes = new Map(ordered.map(entry => [entry.roomTypeId, entry.roomTypeName]));
  const dates = [...new Set(ordered.map(entry => entry.targetDate))];
  const byKey = new Map(ordered.map(entry => [recommendationKey(entry), entry]));
  const featured = byKey.get(selected) ?? ordered.reduce<ReviewedRate | undefined>((best, entry) =>
    !best || Math.abs(entry.percentageChange) > Math.abs(best.percentageChange) ? entry : best, undefined);
  const sending = ordered.filter(entry => draft[recommendationKey(entry)]);
  const invalid = sending.find(entry => !validRate(entry, draft[recommendationKey(entry)].value));
  const choose = (entry: ReviewedRate) => {
    setSelected(recommendationKey(entry));
    setFeedback("");
  };
  const toggle = (entry: ReviewedRate) => {
    const key = recommendationKey(entry);
    setDraft(current => {
      const next = { ...current };
      if (next[key]) delete next[key];
      else if (Object.keys(next).length < MAX_RATE_PROPOSALS) next[key] = { value: entry.recommendedRate.toFixed(2), reviewKey: entry.reviewKey };
      return next;
    });
    setFailure("");
    setFeedback("");
  };
  const close = () => { setDialog(null); setFailure(""); };
  const submit = async () => {
    if (!canManage || !data.modelRunId || invalid || !sending.length || submitting || dialog !== "confirm") return;
    const recommendations = sending.map(entry => ({
      roomTypeId: entry.roomTypeId,
      targetDate: entry.targetDate,
      reviewKey: entry.reviewKey,
      nightlyRate: Number(draft[recommendationKey(entry)].value),
    }));
    setSubmitting(true);
    setFailure("");
    try {
      const response = await fetchPublic("/api/analytics/pricing-recommendations/propose", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ modelRunId: data.modelRunId, recommendations }),
      });
      const body = await readResponse(response);
      if (response.status === 409) {
        close();
        setDraft({});
        setLoading(true);
        await load();
        setFeedback(body?.error ?? "Suggestions changed. Review the refreshed rates before submitting.");
        return;
      }
      if (!response.ok) throw new Error(body?.error ?? "Unable to submit the rate proposal.");
      close();
      setSent(current => new Set([...current, ...sending.map(recommendationKey)]));
      setDraft({});
      const count = body.data?.submitted ?? recommendations.length;
      setFeedback(`${count} rate proposal${count === 1 ? "" : "s"} sent to the Owner. Live rates are unchanged.`);
    } catch (caught) {
      setFailure(userMessage(caught, "Unable to submit the rate proposal."));
    } finally {
      setSubmitting(false);
    }
  };

  const key = featured && recommendationKey(featured);
  const pending = featured && pendingFor(featured, data.outcomes);
  const inReview = key && (pending || sent.has(key));
  const added = key && !!draft[key];
  const atLimit = !added && sending.length >= MAX_RATE_PROPOSALS;
  const review = canManage && sending.length > 0 && <button type="button" className="btn btn-accent btn-sm" onClick={() => setDialog("edit")}>
    Review selection ({sending.length})
  </button>;
  const action = featured && (inReview
    ? canViewPlans ? <button type="button" className="btn btn-accent btn-sm" onClick={() => { close(); setPlans({ id: pending ?? undefined }); }}>
      <Clock3 size={16} aria-hidden />{role === "owner" ? "Review proposal" : "View proposal"}
    </button> : <span>Awaiting Owner review</span>
    : canManage ? <button type="button" className={added ? "btn btn-soft btn-sm" : "btn btn-accent btn-sm"}
      disabled={!data.modelRunId || atLimit} onClick={() => toggle(featured)}>
      {added ? <><Check size={16} aria-hidden />Remove from selection</> : <><Plus size={16} aria-hidden />Add to proposal</>}
    </button> : null);
  const blocker = canManage && !inReview && (!data.modelRunId ? "Refresh predictions before proposing a rate." : atLimit ? `Select up to ${MAX_RATE_PROPOSALS} nights at once.` : null);
  const accuracy = onAccuracy && <button type="button" className={styles.textButton} onClick={() => setDialog("accuracy")}>
    <ChartNoAxesCombined size={15} aria-hidden />Forecast accuracy
  </button>;

  return <>
    <ForecastHeader title="Nightly rates" period={forecastPeriod(dates[0], dates.at(-1))}>
      {featured && <SlidingRail role="group" aria-label="Rates view" active={view}>
        <button type="button" aria-pressed={view === "calendar"} onClick={() => setView("calendar")}>Calendar</button>
        <button type="button" aria-pressed={view === "trends"} onClick={() => setView("trends")}>Trends</button>
      </SlidingRail>}
      <button type="button" className={styles.textButton} onClick={() => setDialog("outcomes")}><History size={16} aria-hidden />Outcomes</button>
      {featured && canViewPlans && <button type="button" className={styles.textButton} onClick={() => setPlans({})}><ClipboardList size={16} aria-hidden />Rate plans</button>}
      {review}
    </ForecastHeader>
    {feedback && <div role="status" className={ui.notice}>{feedback}<button type="button" aria-label="Dismiss message" onClick={() => setFeedback("")}><X size={17} /></button></div>}
    {featured ? <>
      {view === "calendar" ? <section className={styles.card}>
        <div className={styles.cardHead}>
          <h3>Suggested rates by stay date</h3>
          <SlidingRail role="group" aria-label="Calendar values" active={metric}>
            <button type="button" aria-pressed={metric === "rates"} onClick={() => setMetric("rates")}>Suggested rates</button>
            <button type="button" aria-pressed={metric === "occupancy"} onClick={() => setMetric("occupancy")}>Occupancy</button>
          </SlidingRail>
        </div>
        <div className={ui.scroll}>
          <div className={ui.grid} style={{ gridTemplateColumns: `var(--room-column, minmax(154px, 1.7fr)) repeat(${dates.length}, minmax(86px, 1fr))` }}>
            <small>Room type</small>
            {dates.map(day => <span key={day} data-active={featured.targetDate === day}>{dateLabel(day)}</span>)}
            {[...roomTypes.entries()].map(([id, name]) => {
              const room = ordered.find(entry => entry.roomTypeId === id)!;
              return <div className={ui.gridRow} key={id}>
                <div className={ui.room}>
                  <RoomPhoto entry={room} photos={data.roomPhotos} />
                  <span><b>{name}</b><small>Base {peso(room.baseRate)}</small></span>
                </div>
                {dates.map(day => {
                  const code = `${id}:${day}`;
                  const entry = byKey.get(code);
                  if (!entry) return <span key={day} aria-label="No suggestion">—</span>;
                  const awaiting = pendingFor(entry, data.outcomes) || sent.has(code);
                  const showingPrice = metric === "rates";
                  const direction = showingPrice ? Math.sign(entry.recommendedRate - entry.sellingRate)
                    : entry.demandTier === "high" ? 1 : entry.demandTier === "low" ? -1 : 0;
                  return <button key={day} type="button" data-sign={direction} aria-pressed={entry === featured}
                    aria-label={`${name}, ${dateLabel(day)}, ${showingPrice ? peso(entry.recommendedRate) : occupancyText(entry)}${draft[code] ? ", added" : awaiting ? ", Owner review" : ""}`}
                    onClick={() => choose(entry)}>
                    {showingPrice ? <><b>{peso(entry.recommendedRate)}</b><Change rate={entry} /></> :
                      <><b>{entry.projectedOccupancy}%</b><small>{entry.occupancyScope === "hotel" && "Hotel · "}{entry.occupancyBasis === "fact" ? "Booked" : entry.demandTier}</small></>}
                    {draft[code] ? <Check size={14} aria-hidden /> : awaiting && <Clock3 size={14} aria-hidden />}
                  </button>;
                })}
              </div>;
            })}
          </div>
        </div>
        <div className={ui.caption}>
          <small>{metric === "rates" ? "Change from the current nightly rate" : "Expected occupancy unless labeled booked"}</small>
          {sending.length > 0 && <small><Check size={14} aria-hidden />Selected</small>}
          {(sent.size > 0 || ordered.some(entry => pendingFor(entry, data.outcomes))) && <small><Clock3 size={14} aria-hidden />Owner review</small>}
        </div>
      </section> : <section className={styles.card}>
        <div className={styles.cardHead}>
          <h3>Rate and occupancy trends</h3>
          <label className={styles.control}>Room type
            <select value={featured.roomTypeId} onChange={event => {
              const id = event.target.value;
              const next = byKey.get(`${id}:${featured.targetDate}`) ?? ordered.find(row => row.roomTypeId === id);
              if (next) choose(next);
            }}>
              {[...roomTypes].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
        </div>
        <RateTrends entries={ordered.filter(entry => entry.roomTypeId === featured.roomTypeId)} selected={featured} onSelect={choose} />
      </section>}
      <section className={ui.focus} aria-label="Selected nightly rate">
        <div className={ui.summary}>
          <RoomPhoto entry={featured} photos={data.roomPhotos} />
          <div aria-live="polite">
            <small>{dateLabel(featured.targetDate)}</small>
            <h3>{featured.roomTypeName}</h3>
            <span className={ui.tier}>{featured.demandTier} demand</span>
          </div>
        </div>
        <div className={ui.stack}>
          <Compare rate={featured} />
          <div className={ui.row}>
            <span>{occupancyText(featured)}</span>
            <button type="button" className={styles.textButton} onClick={() => setDialog("evidence")}>Why this rate?</button>
          </div>
        </div>
        <div className={ui.actions}>
          {action}
          {blocker && <small>{blocker}</small>}
          {explain?.(recommendationKey(featured))}
        </div>
      </section>
    </> : <ForecastCard title="No rate suggestions yet" description="An active room type with a base nightly rate is required." />}
    <div className={ui.row}>
      {data.roomTypeNights.length > 0 && <button type="button" className={styles.textButton} onClick={() => setDialog("demand")}><Layers size={16} aria-hidden />Demand by room type</button>}
      {accuracy}
    </div>

    {plans && canViewPlans && featured && <RatePlanDesk role={role} initialPlanId={plans.id}
      room={{ id: featured.roomTypeId, name: featured.roomTypeName, base_rate: featured.baseRate,
        photo_urls: data.roomPhotos?.[featured.roomTypeId] ? [data.roomPhotos[featured.roomTypeId]] : [] }}
      onClose={changed => {
        setPlans(null);
        if (changed) {
          setLoading(true);
          setFeedback(sending.length ? "Rates updated. Only unchanged selections are kept." : "");
          void load();
        }
      }} />}

    {dialog === "evidence" && featured && <Modal isOpen title={featured.roomTypeName} description={dateLabel(featured.targetDate)} onClose={close}
      footer={<><ModalCloseButton>Done</ModalCloseButton>{action}{review}</>}>
      <div className={ui.stack}>
        <Compare rate={featured} />
        <Evidence entry={featured} />
        <p className={ui.note}>{featured.reasoning}</p>
        {blocker && <small>{blocker}</small>}
      </div>
    </Modal>}

    {dialog === "demand" && <Modal isOpen title="Demand by room type" size="xl" onClose={close} className={ui.dialog}
      footer={<ModalCloseButton>Done</ModalCloseButton>}>
      <RoomTypeDemand nights={data.roomTypeNights} entries={ordered} onSelect={entry => { choose(entry); setDialog("evidence"); }} />
    </Modal>}

    {dialog === "accuracy" && onAccuracy && <Modal isOpen title="Occupancy accuracy" onClose={close} className={ui.dialog}
      footer={<ModalCloseButton>Done</ModalCloseButton>}>
      <ForecastAccuracyPreview metric="occupancy" snapshotAt={snapshotAt} title="Hotel occupancy"
        description="How close the forecast was on completed nights." onOpen={onAccuracy} />
      {sending.length > 0 && <ModalNote tone="warn">Opening saved comparisons clears your draft selection.</ModalNote>}
    </Modal>}

    {dialog === "outcomes" && <Modal isOpen title="Past rate changes" onClose={close} className={ui.dialog}
      footer={<ModalCloseButton>Done</ModalCloseButton>}>
      <div className={ui.stack}>
        <PastPriceChanges learning={data.learning} />
        {data.outcomes.length === 0 && <p>No recent proposals.</p>}
        {data.outcomes.map(row => <details key={row.id} className={ui.outcome}>
          <summary>{row.roomType} · {dateLabel(row.date)}<small>{row.status} · {peso(row.proposedRate)}</small></summary>
          <dl className={ui.facts}>
            <div><dt>Average booked rate</dt><dd>{row.recordedAverage === null ? "Unavailable" : peso(row.recordedAverage)}</dd></div>
            <div><dt>Recorded room nights</dt><dd>{row.recordedNights}</dd></div>
            <div><dt>Rooms booked after approval</dt><dd>{row.result?.roomsAfter ?? "Unavailable"}</dd></div>
            <div><dt>Similar nights</dt><dd>{row.result?.usual ? `${row.result.usual.rooms} rooms` : "Not enough to compare"}</dd></div>
          </dl>
        </details>)}
      </div>
    </Modal>}

    {canManage && dialog === "edit" && <Modal isOpen title="Review selection" description={`${sending.length} of ${MAX_RATE_PROPOSALS} nights selected`}
      confirmDiscard={false} onClose={close} footer={<>
        <ModalCloseButton>{sending.length ? "Keep editing later" : "Choose nights"}</ModalCloseButton>
        <button type="button" className="btn btn-accent" disabled={!sending.length} onClick={() => {
          if (invalid) {
            setFailure("Use an amount within each range with up to two decimal places.");
            firstInvalid.current?.focus();
            return;
          }
          setDialog("confirm");
        }}>Continue <ArrowRight size={15} aria-hidden /></button>
      </>}>
      {sending.length === 0 && <p>No nights selected.</p>}
      {sending.map(entry => {
        const code = recommendationKey(entry);
        const name = `${entry.roomTypeName} on ${dateLabel(entry.targetDate)}`;
        const text = draft[code].value;
        const edit = (value: string) => {
          setDraft(current => ({ ...current, [code]: { ...current[code], value } }));
          setFailure("");
        };
        return <article key={code} className={ui.edit}>
          <div className={ui.row}>
            <span><strong>{entry.roomTypeName}</strong><small>{dateLabel(entry.targetDate)} · {occupancyText(entry)}</small></span>
            <button type="button" className="btn btn-soft btn-sm" aria-label={`Remove ${name}`} onClick={() => toggle(entry)}><X size={16} aria-hidden /></button>
          </div>
          <div className={ui.row}>
            <label>Proposed rate (₱)
              <input className="form-input" type="text" inputMode="decimal" aria-label={`Nightly rate for ${name} (₱)`}
                ref={entry === invalid ? firstInvalid : undefined} aria-invalid={!validRate(entry, text)} aria-describedby={`limits-${code}`}
                value={text} onChange={event => edit(event.target.value)} />
            </label>
            <div><small>Current {peso(entry.sellingRate)}</small>
              <button type="button" className={ui.reset} onClick={() => edit(entry.recommendedRate.toFixed(2))}>Use {peso(entry.recommendedRate)}</button>
            </div>
          </div>
          <input className={ui.slider} type="range" min={entry.floorRate} max={entry.ceilingRate} step="0.01"
            aria-label={`Slide the rate for ${name}`} value={validRate(entry, text) ? text : entry.floorRate}
            onChange={event => edit(event.target.value)} />
          <small id={`limits-${code}`}>Allowed {peso(entry.floorRate)} – {peso(entry.ceilingRate)} · Up to two decimals</small>
        </article>;
      })}
      {failure && <ModalNote tone="bad" role="alert">{failure}</ModalNote>}
    </Modal>}

    {canManage && dialog === "confirm" && <Modal isOpen title="Send for Owner review?" onClose={close}
      closeOnOverlayClick={!submitting} closeOnEscape={!submitting} showCloseButton={!submitting} focusableBody
      footer={<>
        <button type="button" disabled={submitting} className="btn btn-soft" onClick={() => { setFailure(""); setDialog("edit"); }}>Edit rates</button>
        <button type="button" className="btn btn-accent" onClick={() => void submit()} disabled={submitting}>
          {submitting ? "Sending…" : `Send ${sending.length} ${sending.length === 1 ? "rate" : "rates"} to Owner`}
        </button>
      </>}>
      {sending.map(entry => <div key={recommendationKey(entry)} className={`${ui.row} ${ui.confirm}`}>
        <span><b>{entry.roomTypeName}</b><small>{dateLabel(entry.targetDate)}</small></span>
        <span><small>Current {peso(entry.sellingRate)}</small><b>{peso(Number(draft[recommendationKey(entry)].value))} per night</b></span>
      </div>)}
      <p className={ui.note}>Rates stay the same until the Owner approves each proposal. Existing bookings and holds keep their agreed prices.</p>
      {failure && <ModalNote tone="bad" role="alert">{failure}</ModalNote>}
    </Modal>}
  </>;
}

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
export function RoomTypeDemand({ nights, entries = [], onSelect }: {
  nights: readonly RoomTypeNight[]; entries?: ReviewedRate[]; onSelect?: (entry: ReviewedRate) => void;
}) {
  const types = [...new Set(nights.map(night => night.roomType))];
  const dates = [...new Set(nights.map(night => night.date))].sort();
  const cell = (type: string, date: string) => nights.find(night => night.roomType === type && night.date === date);
  const level = (value: number) => value >= 80 ? "high" : value >= 50 ? "moderate" : "low";
  return <>
    <div className={`${styles.table} ${styles.typeDemand}`} tabIndex={0} role="region" aria-label="Occupancy by room type and night">
      <table>
        <thead><tr><th scope="col">Room type</th>{dates.map(date => <th scope="col" key={date}>{forecastDay(date)}</th>)}</tr></thead>
        <tbody>{types.map(type => <tr key={type}>
          <th scope="row">{type}<small>{cell(type, dates[0])?.rooms ?? 0} rooms</small></th>
          {dates.map(date => {
            const night = cell(type, date);
            if (!night) return <td key={date}>—</td>;
            const value = night.expectedPct ?? night.bookedPct;
            const entry = entries.find(row => row.roomTypeName === type && row.targetDate === date);
            const content = <><b>{value}%</b><small>{night.basis === "prediction" ? `${night.booked} booked` : `${night.booked} of ${night.rooms}`}</small></>;
            return <td key={date} data-level={level(value)}>
              {entry && onSelect ? <button type="button" className={ui.demand} aria-label={`${type}, ${dateLabel(date)}, ${occupancyText(entry)}`}
                onClick={() => onSelect(entry)}>{content}</button> : content}
            </td>;
          })}
        </tr>)}</tbody>
      </table>
    </div>
    <p className={styles.description}>Percent shows expected occupancy when there is enough history, otherwise rooms already booked. 80% or more is high demand, 50% to 79% moderate.</p>
  </>;
}
