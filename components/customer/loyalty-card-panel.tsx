"use client";

import { fetchPublic, readResponse } from "@/lib/client-errors";

import { userMessage } from "@/lib/errors";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ChevronDown,
  Award,
  Check,
  Coins,
  Crown,
  History,
  ReceiptText,
  Sparkles,
  TrendingUp,
  WalletCards,
} from "lucide-react";
import {
  LOYALTY_TIERS,
  POINTS_TO_PESO,
  TIER_MULTIPLIERS,
  TIER_THRESHOLDS,
  nextTier,
  normalizeTier,
  spendToNextTier,
  tierLabel,
  tierProgress,
  type LoyaltyTier,
} from "@/lib/loyalty";
import { formatHotelDateTime } from "@/lib/format";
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

const TIER_DETAILS: Record<LoyaltyTier, { range: string; perk: string; perks: string[] }> = {
  silver: {
    range: "₱0 – ₱19,999 settled spend",
    perk: "Standard member privileges",
    perks: [
      "1× points for every ₱100 in settled spend",
      "Member-only rate guarantee across all rooms",
      "Digital key & express mobile check-in",
    ],
  },
  gold: {
    range: "₱20,000 – ₱49,999 settled spend",
    perk: "Priority early check-in requests",
    perks: [
      "1.25× points for every ₱100 spend (+25% bonus)",
      "Priority early check-in & late checkout requests",
      "Complimentary welcome beverage & amenities",
    ],
  },
  platinum: {
    range: "₱50,000+ settled spend",
    perk: "Priority upgrades and enhanced privileges",
    perks: [
      "1.5× points for every ₱100 spend (+50% bonus)",
      "Priority room upgrades upon availability",
      "Dedicated concierge & VIP arrival lounge access",
    ],
  },
};

function peso(value: number) {
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(value) ? value : 0);
}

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

function transactionLabel(type: LedgerType) {
  if (type === "earned") return "Earned";
  if (type === "redeemed") return "Redeemed";
  if (type === "expired") return "Expired";
  return "Adjusted";
}

function LoyaltyLoading() {
  return (
    <div className="loyalty-loading" aria-label="Loading loyalty rewards" aria-busy="true">
      <div className="loyalty-summary-loading" aria-hidden="true">
        <HavenSkeleton size="tile" />
      </div>
      <HavenSkeleton size="sm" width={240} height={28} />
      <div className="loyalty-tier-grid" aria-hidden="true">
        {[0, 1, 2].map((item) => <HavenSkeleton key={item} size="tile" height={190} />)}
      </div>
      <HavenSkeleton height={245} />
      <span className="sr-only">Loading your rewards.</span>
    </div>
  );
}

function RewardSummary({ data }: { data: LoyaltyData }) {
  const TierIcon = data.tier === "platinum" ? Crown : Award;
  const next = data.nextTierLabel;
  return (
    <section className={`loyalty-summary tier-${data.tier}`} aria-label="Rewards summary">
      <div className="tier-surface">
        <h2><TierIcon aria-hidden="true" size={24} />{data.tierLabel} member</h2>
        <strong>{TIER_MULTIPLIERS[data.tier]}× points on eligible stays</strong>
        <p>{TIER_DETAILS[data.tier].perk}</p>
      </div>
      <div className="loyalty-credit">
        <dl>
          <div>
            <dt>Available discount</dt>
            <dd>{peso(data.points * POINTS_TO_PESO)}</dd>
            <dd>{data.points.toLocaleString("en-PH")} {data.points === 1 ? "point" : "points"}</dd>
          </div>
          <div>
            <dt>Lifetime settled spend</dt>
            <dd>{peso(data.lifetimeSpend)}</dd>
          </div>
        </dl>
        <div>
          {next
            ? <p><strong>{peso(data.spendToNext)}</strong> more in settled spend to reach {next}</p>
            : <p><Check size={16} aria-hidden="true" />You’ve reached the highest tier.</p>}
          <div className="loyalty-progress" role="progressbar" aria-valuenow={Math.round(data.progress * 100)}
            aria-valuemin={0} aria-valuemax={100} aria-label={next ? "Progress to " + next : "Top loyalty tier reached"}>
            <span style={{ transform: `scaleX(${data.progress})` }} />
          </div>
        </div>
      </div>
    </section>
  );
}

function LoyaltyContent({ data }: { data: LoyaltyData }) {
  const [selectedTier, setSelectedTier] = useState<LoyaltyTier | null>(null);
  const selected = selectedTier ?? data.tier;
  const pagination = useTablePagination(data.ledger, 8);

  return (
    <>
      <RewardSummary data={data} />
      <section className="loyalty-comparison" aria-labelledby="loyalty-tiers-heading">
        <header>
          <div>
            <h2 id="loyalty-tiers-heading">Compare membership tiers</h2>
            <p>Select a tier to see its benefits and how to qualify.</p>
          </div>
        </header>

        <div className="loyalty-tier-grid" role="group" aria-label="Membership tiers">
          {LOYALTY_TIERS.map((tier) => {
            const active = tier === data.tier;
            const chosen = tier === selected;
            const details = TIER_DETAILS[tier];
            return (
              <button
                type="button"
                className={"loyalty-tier-option tier-" + tier + (active ? " is-active" : "") + (chosen ? " is-selected" : "")}
                key={tier}
                aria-pressed={chosen}
                onClick={() => setSelectedTier(tier)}
              >
                <div className="tier-surface">
                <div className="loyalty-tier-option-top">
                  <span className={"loyalty-tier-mark tier-" + tier}>
                    {tier === "platinum" ? <Crown aria-hidden="true" size={18} /> : <Award aria-hidden="true" size={18} />}
                  </span>
                  {active ? (
                    <span className="loyalty-active-tier">
                      <Check aria-hidden="true" size={12} /> Active tier
                    </span>
                  ) : (
                    <span className="loyalty-tier-status-hint">
                      {chosen ? "Viewing perks" : "Select to compare"}
                    </span>
                  )}
                </div>
                <div className="loyalty-tier-name-row">
                  <strong>{tierLabel(tier)}</strong>
                  <span className="loyalty-tier-spend-range">{details.range}</span>
                </div>
                <div>
                  <b>{TIER_MULTIPLIERS[tier]}× points multiplier</b>
                </div>
                </div>
                <small className="loyalty-tier-lead-perk">{details.perk}</small>
                <ul className="loyalty-tier-perks-list" aria-label={`${tierLabel(tier)} key privileges`}>
                  {details.perks.map((item) => (
                    <li key={item}>
                      <Check aria-hidden="true" size={16} className="loyalty-perk-check" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </button>
            );
          })}
        </div>

        <div className={"loyalty-tier-detail tier-" + selected} aria-live="polite">
          <div className="loyalty-tier-detail-icon">
            <Sparkles aria-hidden="true" size={20} />
          </div>
          <div className="loyalty-tier-detail-copy">
            <p>
              <strong>{tierLabel(selected)} privileges:</strong> {TIER_DETAILS[selected].perk}. Earn {TIER_MULTIPLIERS[selected]}× points on eligible stays.
            </p>
            <span className="loyalty-tier-detail-meta">
              {selected === data.tier
                ? "This is your current tier."
                : TIER_THRESHOLDS[selected] > data.lifetimeSpend
                  ? `${peso(TIER_THRESHOLDS[selected] - data.lifetimeSpend)} more in settled spend to reach ${tierLabel(selected)}.`
                  : `Your lifetime spend meets the ${tierLabel(selected)} threshold.`}
            </span>
          </div>
        </div>
      </section>

      <section className="loyalty-how-it-works" aria-labelledby="loyalty-how-heading">
        <header className="loyalty-how-header">
          <h2 id="loyalty-how-heading">How Haven Rewards works</h2>
        </header>
        <div className="reward-guide">
          <details>
            <summary><Coins size={20} aria-hidden="true" />How do I earn points?<ChevronDown size={18} aria-hidden="true" /></summary>
            <p>Earn points for every ₱100 of eligible settled spend. Your {data.tierLabel} rate is {TIER_MULTIPLIERS[data.tier]}×. Points appear after checkout.</p>
          </details>
          <details>
            <summary><TrendingUp size={20} aria-hidden="true" />How do I move up a tier?<ChevronDown size={18} aria-hidden="true" /></summary>
            <p>Lifetime settled spend unlocks Gold at {peso(TIER_THRESHOLDS.gold)} and Platinum at {peso(TIER_THRESHOLDS.platinum)}.</p>
          </details>
          <details>
            <summary><WalletCards size={20} aria-hidden="true" />What are my points worth?<ChevronDown size={18} aria-hidden="true" /></summary>
            <p>Each point takes {peso(POINTS_TO_PESO)} off eligible charges at checkout. Your balance is worth {peso(data.points * POINTS_TO_PESO)}.</p>
          </details>
        </div>
      </section>

      <section className="loyalty-ledger-card" aria-labelledby="loyalty-history-heading">
        <header>
          <div className="loyalty-ledger-head-left">
            <span className="loyalty-section-icon"><History aria-hidden="true" size={20} /></span>
            <div>
              <h2 id="loyalty-history-heading">Points history</h2>
              <p>Most recent activity first.</p>
            </div>
          </div>
          {data.ledger.length > 0 && (
            <span className="loyalty-ledger-count">
              {data.ledger.length} {data.ledger.length === 1 ? "entry" : "entries"}
            </span>
          )}
        </header>

        {data.ledger.length === 0 ? (
          <div className="loyalty-empty">
            <span className="loyalty-empty-icon"><ReceiptText aria-hidden="true" size={26} /></span>
            <h3>Your points story starts after checkout</h3>
            <p>Eligible points will appear here automatically once a completed stay is settled.</p>
            <Link href="/account/find-room" className="btn btn-soft loyalty-empty-cta">
              <Sparkles aria-hidden="true" size={14} />
              Book your next stay to start earning
            </Link>
          </div>
        ) : (
          <>
            <div className="loyalty-table-wrap">
              <table className="loyalty-ledger-table">
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    <th scope="col">Reservation ref</th>
                    <th scope="col">Activity</th>
                    <th scope="col">Points</th>
                  </tr>
                </thead>
                <tbody>
                  {pagination.rows.map((row) => (
                    <tr key={row.id}>
                      <td data-label="Date"><time dateTime={row.created_at}>{formatHotelDateTime(row.created_at)}</time></td>
                      <td data-label="Reservation ref"><span className="loyalty-reference">{row.reservation_id ?? "Account adjustment"}</span></td>
                      <td data-label="Activity">
                        <div className="loyalty-activity-cell">
                          <span className={"loyalty-transaction-badge type-" + row.transaction_type}>{transactionLabel(row.transaction_type)}</span>
                          {row.notes ? <small className="loyalty-activity-notes">{row.notes}</small> : null}
                        </div>
                      </td>
                      <td data-label="Points" className={row.points > 0 ? "points-positive" : "points-negative"}>
                        {row.points > 0 ? "+" : ""}{row.points.toLocaleString("en-PH")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {pagination.pageCount > 1 && <TablePagination
              page={pagination.page}
              pageCount={pagination.pageCount}
              start={pagination.start}
              end={pagination.end}
              total={pagination.total}
              noun="transactions"
              onPageChange={pagination.setPage}
            />}
          </>
        )}
      </section>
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
