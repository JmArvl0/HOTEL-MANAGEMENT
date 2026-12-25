"use client";

import { fetchPublic, readResponse } from "@/lib/client-errors";

import { userMessage } from "@/lib/errors";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Award, ChevronDown } from "lucide-react";
import {
  LOYALTY_TIERS,
  POINTS_TO_PESO,
  TIER_MULTIPLIERS,
  TIER_THRESHOLDS,
  nextTier,
  normalizeTier,
  pointsForStay,
  spendToNextTier,
  tierForSpend,
  tierLabel,
  tierProgress,
  type LoyaltyTier,
} from "@/lib/loyalty";
import { formatPeso, HOTEL_TIME_ZONE } from "@/lib/format";
import { TablePagination, useTablePagination } from "@/components/ui/table-pagination";
import "./loyalty-summary.css";
import { HavenSkeleton } from "@/components/ui/haven-skeleton";

type LedgerType = "earned" | "redeemed" | "adjusted" | "expired";
type LedgerRow = {
  id: string;
  points: number;
  transaction_type: LedgerType;
  notes: string | null;
  reservation_id: string | null;
  created_at: string;
};
type LoyaltyData = {
  points: number;
  tier: LoyaltyTier;
  tierLabel: string;
  lifetimeSpend: number;
  nextTier: LoyaltyTier | null;
  nextTierLabel: string | null;
  spendToNext: number;
  progress: number;
  ledger: LedgerRow[];
};

const ledgerDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: HOTEL_TIME_ZONE });
const pointCount = (points: number) => `${points.toLocaleString("en-PH")} ${points === 1 ? "point" : "points"}`;
const signed = (points: number) => `${points < 0 ? "−" : "+"}${Math.abs(points).toLocaleString("en-PH")}`;

function finiteNonNegative(value: unknown) {
  const number = Number(value ?? 0);
  return Number.isFinite(number) ? Math.max(0, number) : 0;
}

function parseLoyaltyData(value: unknown): LoyaltyData | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const tier = normalizeTier(record.tier);
  const lifetimeSpend = finiteNonNegative(record.lifetimeSpend);
  const upcomingTier = nextTier(tier);
  const ledger = Array.isArray(record.ledger)
    ? record.ledger.flatMap((entry): LedgerRow[] => {
      if (!entry || typeof entry !== "object") return [];
      const row = entry as Record<string, unknown>;
      const transactionType = String(row.transaction_type ?? "").toLowerCase();
      if (!["earned", "redeemed", "adjusted", "expired"].includes(transactionType)) return [];
      return [{
        id: String(row.id ?? ""),
        points: Number.isFinite(Number(row.points)) ? Number(row.points) : 0,
        transaction_type: transactionType as LedgerType,
        notes: row.notes === null || row.notes === undefined ? null : String(row.notes),
        reservation_id: row.reservation_id === null || row.reservation_id === undefined ? null : String(row.reservation_id),
        created_at: String(row.created_at ?? ""),
      }];
    })
    : [];

  return {
    points: finiteNonNegative(record.points),
    tier,
    tierLabel: tierLabel(tier),
    lifetimeSpend,
    nextTier: upcomingTier,
    nextTierLabel: upcomingTier ? tierLabel(upcomingTier) : null,
    spendToNext: spendToNextTier(lifetimeSpend, tier),
    progress: tierProgress(lifetimeSpend, tier),
    ledger,
  };
}

/** What happened, in the guest's words. Staff adjustments carry the reason staff wrote. */
function whatHappened(row: LedgerRow) {
  if (row.transaction_type === "earned") return "Completed stay";
  if (row.transaction_type === "redeemed") return "Used on your bill";
  if (row.transaction_type === "expired") return "Points expired";
  return row.notes || "Changed by the hotel";
}

function LoyaltyLoading() {
  return (
    <div className="loyalty-loading" aria-label="Loading loyalty rewards" aria-busy="true">
      <div className="loyalty-summary-loading" aria-hidden="true"><HavenSkeleton size="tile" /></div>
      <HavenSkeleton size="sm" width={260} height={28} />
      <HavenSkeleton height={245} />
      <span className="sr-only">Loading your rewards.</span>
    </div>
  );
}

function RewardSummary({ data }: { data: LoyaltyData }) {
  const next = data.nextTierLabel;
  return (
    <section className={`rw-credit tier-${data.tier}`} aria-label="Rewards summary">
      <h2>Off your next checkout</h2>
      <strong>{formatPeso(data.points * POINTS_TO_PESO)}</strong>
      <p>{pointCount(data.points)}. Each point is worth {formatPeso(POINTS_TO_PESO)}.</p>
      <div className="rw-next">
        <p><b>{data.tierLabel} member.</b> {next ? `Spend ${formatPeso(data.spendToNext)} more to reach ${next}.` : "You are at the highest tier."}</p>
        <div className="rw-bar" role="progressbar" aria-valuenow={Math.round(data.progress * 100)}
          aria-valuemin={0} aria-valuemax={100} aria-label={next ? "Progress to " + next : "Top loyalty tier reached"}>
          <span style={{ transform: `scaleX(${data.progress})` }} />
        </div>
      </div>
    </section>
  );
}

/** Lets the guest try an amount. The hotel awards the real points at checkout, using the same rule. */
function StayEstimate({ data }: { data: LoyaltyData }) {
  const [spend, setSpend] = useState(12000);
  const after = data.lifetimeSpend + spend;
  const reached = tierForSpend(after);
  const movesUp = LOYALTY_TIERS.indexOf(reached) > LOYALTY_TIERS.indexOf(data.tier);
  const next = nextTier(data.tier);
  return (
    <section className="rw-plan" aria-labelledby="rw-plan-title">
      <h2 id="rw-plan-title">What would my next stay earn?</h2>
      <label htmlFor="rw-spend">If I spend <b>{formatPeso(spend)}</b></label>
      <input id="rw-spend" type="range" min={2000} max={60000} step={500} value={spend} aria-valuetext={formatPeso(spend)} onChange={event => setSpend(Number(event.target.value))} />
      <output htmlFor="rw-spend">
        <p className="rw-earn">+{pointCount(pointsForStay(spend, data.tier))}</p>
        <p className="rw-muted">{movesUp
          ? `That stay moves you to ${tierLabel(reached)}. Every stay after it earns ${TIER_MULTIPLIERS[reached]} times the points.`
          : next ? `${formatPeso(spendToNextTier(after, data.tier))} more after that and you reach ${tierLabel(next)}.`
            : `You already earn ${TIER_MULTIPLIERS[data.tier]} times the points.`}</p>
      </output>
    </section>
  );
}

function PointsHistory({ data }: { data: LoyaltyData }) {
  // Newest first, so each row's balance is today's points minus everything newer.
  const rows = data.ledger.map((row, index) => ({ ...row, balance: data.points - data.ledger.slice(0, index).reduce((sum, newer) => sum + newer.points, 0) }));
  const pagination = useTablePagination(rows, 8);
  return (
    <section className="rw-history" aria-labelledby="rw-history-title">
      <h2 id="rw-history-title">Where your points came from</h2>
      {rows.length === 0 ? (
        <div className="rw-empty">
          <h3>Your points story starts after checkout</h3>
          <p className="rw-muted">Points from a completed stay appear here on their own.</p>
          <Link href="/account/find-room" className="btn btn-soft">Find a room</Link>
        </div>
      ) : <>
        <table className="rw-ledger">
          <thead><tr><th scope="col">Date</th><th scope="col">What happened</th><th scope="col">Points</th><th scope="col">Balance</th></tr></thead>
          <tbody>{pagination.rows.map(row => <tr key={row.id}>
            <td><time dateTime={row.created_at}>{ledgerDate.format(new Date(row.created_at))}</time></td>
            <td><b>{whatHappened(row)}</b>{row.reservation_id && <small>Booking <span>{row.reservation_id}</span></small>}</td>
            <td className={row.points > 0 ? "points-positive" : "points-negative"}>{signed(row.points)}</td>
            <td>{row.balance.toLocaleString("en-PH")} left</td>
          </tr>)}</tbody>
        </table>
        {pagination.pageCount > 1 && <TablePagination page={pagination.page} pageCount={pagination.pageCount} start={pagination.start} end={pagination.end}
          total={pagination.total} noun="transactions" onPageChange={pagination.setPage} />}
      </>}
    </section>
  );
}

function LoyaltyContent({ data }: { data: LoyaltyData }) {
  return (
    <>
      <div className="rw-wallet"><RewardSummary data={data} /><StayEstimate data={data} /></div>
      <PointsHistory data={data} />
      <details className="rw-tiers">
        <summary>How points and tiers work<ChevronDown size={20} aria-hidden="true" /></summary>
        <ol>{LOYALTY_TIERS.map(tier => <li key={tier} aria-current={tier === data.tier || undefined}>
          <b>{tierLabel(tier)}</b>
          <span>{TIER_THRESHOLDS[tier] ? `After ${formatPeso(TIER_THRESHOLDS[tier])} of paid stays` : "From your first stay"}{tier === data.tier && ". You are here."}</span>
          <span>{pointsForStay(10000, tier)} points for every {formatPeso(10000)}</span>
        </li>)}</ol>
        <p>You have paid {formatPeso(data.lifetimeSpend)} for stays so far. Points are added after you check out. To use them, open your booking and choose how many points to take off your bill.</p>
      </details>
    </>
  );
}

export default function LoyaltyCardPanel() {
  const [data, setData] = useState<LoyaltyData | null>(null);
  const [error, setError] = useState("");
  const [retryToken, setRetryToken] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetchPublic("/api/account/loyalty", { cache: "no-store", signal: controller.signal });
        const body: unknown = await readResponse(response);
        const payload = body && typeof body === "object" ? body as Record<string, unknown> : {};
        const parsed = parseLoyaltyData(payload.data);
        if (!response.ok || !parsed) throw new Error(typeof payload.error === "string" ? payload.error : "Unable to load loyalty rewards.");
        setData(parsed);
        setError("");
      } catch (reason) {
        if (controller.signal.aborted) return;
        setError(userMessage(reason, "Unable to load loyalty rewards."));
      }
    }
    void load();
    return () => controller.abort();
  }, [retryToken]);

  if (error) {
    return (
      <section className="loyalty-error" role="alert">
        <div className="loyalty-error-icon">
          <Award aria-hidden="true" size={24} />
        </div>
        <div className="loyalty-error-copy">
          <h2>We couldn&apos;t load your rewards</h2>
          <p>{error} Check your connection and try again.</p>
        </div>
        <button className="btn btn-soft" type="button" onClick={() => { setError(""); setRetryToken((value) => value + 1); }}>Try again</button>
      </section>
    );
  }

  if (!data) return <LoyaltyLoading />;
  return <LoyaltyContent data={data} />;
}
