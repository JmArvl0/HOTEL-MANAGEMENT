"use client";

import { useEffect, useId, useState } from "react";
import Link from "next/link";
import { ArrowDownLeft, ArrowRight, ArrowUpRight, Award, BedDouble, ChevronDown, ChevronRight, Clock3, Coins, Crown, Info, Landmark, Medal, Search, ShieldCheck, SlidersHorizontal, X } from "lucide-react";
import { RewardsRedemptionDialog } from "@/components/booking/loyalty-redemption-selector";
import { Modal } from "@/components/ui/Modal";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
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
import { formatHotelDateTime, formatPeso, HOTEL_TIME_ZONE } from "@/lib/format";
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

/** What happened, in the guest's words. Adjustment notes stay with the transaction details. */
function whatHappened(row: LedgerRow) {
  if (row.transaction_type === "earned") return "Completed stay";
  if (row.transaction_type === "redeemed") return "Used on your bill";
  if (row.transaction_type === "expired") return "Points expired";
  return "Hotel adjustment";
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

// Original engraved façade. Lines use the tier's ink color and the same solid metal substrate.
function Facade() {
  const seed=useId().replace(/[^a-zA-Z0-9]/g, "");
  return <svg aria-hidden="true" className="rw-engraving" viewBox="0 0 300 260" fill="none" stroke="currentColor" strokeWidth=".95" strokeLinejoin="round">
    <defs>
      <g id={seed+"-window"}>
        <path d="M0 17V5a5 5 0 0 1 10 0v12ZM1.7 16V5a3.3 3.3 0 1 1 6.6 0v11M0 6h10M5 1v16M-1 17h12v1H-1z"/>
        <path d="M2 8v7M7 8v7" opacity=".64" strokeWidth="1.6"/>
      </g>
      <g id={seed+"-wing"}>
        <path d="M0 160V10h97v150M-3 10V6h103v4ZM1 5V2h95v3M0 14H97M0 121H97M-3 126h103v5H-3ZM5 10V121M93 10V121" fill="var(--metal)"/>
        {Array.from({length:4},(_,r)=><g key={r} transform={"translate(0 "+(r*26+19)+")"}>
          {Array.from({length:5},(_,i)=><use key={i} href={"#"+seed+"-window"} x={10+i*17}/>)}
          <path d="M0 21h97M0 23h97"/>
        </g>)}
        {[5,24,43,62,81].map(x=><path key={x} d={"M"+x+" 160v-21a6 6 0 1 1 12 0v21m-2 0v-21a4 4 0 1 0-8 0v21"}/>)}
      </g>
    </defs>
    <g opacity=".6">
      {[47,50,54,60,72].map(r=><circle key={r} cx="133" cy="85" r={r} opacity={47/r}/>)}
      {Array.from({length:55},(_,i)=><path key={i} d={"M133 42v-"+(i%4?24:39)} transform={"rotate("+i*6.55+" 133 85)"} strokeWidth=".65"/>)}
      <path d="M32 105Q50 94 67 98M24 116q11-9 30-8M16 123q17-7 48-3M262 62q9-7 15-7M278 45q-5-2-11-1"/>
    </g>
    <use href={"#"+seed+"-wing"} x="58" y="102"/>
    <use href={"#"+seed+"-wing"} x="225" y="102"/>
    <g transform="translate(142 33)">
      <path d="M0 229V50h87v179M5 50V34h77v16M24 34V19h39v15M35 19V8h17v11M43 8v-18" fill="var(--metal)"/>
      {[5,11,17,70,76,82].map(x=><path key={x} d={"M"+x+" 34v150h4V34M"+(x+1)+" 60v121"}/>)}
      <path d="M-3 50h93v6H-3zM1 34h85v4H1zM21 19h45v4H21zM30 34V23m5 11V23m5 11V23m6 11V23m5 11V23m5 11V23" fill="var(--metal)"/>
      {Array.from({length:5},(_,i)=><g key={i} transform={"translate(0 "+(i*24+62)+")"}>
        {[23,38,53].map(x=><use key={x} href={"#"+seed+"-window"} x={x}/>)}
        <path d="M19 21h49"/>
      </g>)}
      <path d="M-4 183h95v6H-4ZM24 228v-14a19 19 0 1 1 38 0v14m-34 0v-14a15 15 0 1 1 30 0v14m-15 0v-29M28 214h30M7 191v37m6-37v37m60-37v37m6-37v37M26 41h34m-34 4h34"/>
    </g>
    <g transform="translate(58 209)" fill="var(--metal)">
      <path d="M-9 52Q1 32 0 0Q8 24-3 52ZM1 1q-26-3-33 18Q-29-6 1 1ZM2 2q-20-19-38-12Q-18-23 2 2ZM2 1q-6-21-17-27Q-1-24 2 1ZM1 1q6-25 26-23Q13-19 1 1ZM2 1q20-15 39 0Q20-6 2 1ZM2 1q18 6 23 25Q14 10 2 1Z"/>
    </g>
  </svg>;
}


const tierIcons = { silver: ShieldCheck, gold: Medal, platinum: Crown };

function TierGuide({ data, close }: { data: LoyaltyData; close: () => void }) {
  const [selected, choose] = useState(data.tier);
  const Icon = tierIcons[selected];
  const threshold = TIER_THRESHOLDS[selected];
  return (
    <Modal isOpen onClose={close} className="rw-dialog" title="Membership tiers"
      description={data.tierLabel + " member · " + formatPeso(data.lifetimeSpend) + " in paid stays"}
      footer={<button className="btn btn-accent" type="button" onClick={close}>Done</button>}>
      <div className="rw-benefits">
        <SlidingRail active={selected} role="group" aria-label="Compare tiers">
          {LOYALTY_TIERS.map(tier => (
            <button key={tier} type="button" aria-pressed={tier === selected} onClick={() => choose(tier)}>
              {tierLabel(tier)}
            </button>
          ))}
        </SlidingRail>
        <div className="rw-metal rw-sample" data-metal={selected}>
          <Facade />
          <span className="rw-badge"><Icon size={17} />{tierLabel(selected)}</span>
          <strong>{TIER_MULTIPLIERS[selected]}×</strong>
          <span>Points earned per stay</span>
        </div>
        <dl className="rw-lines" aria-live="polite">
          <div><dt>Tier begins</dt><dd>{threshold ? formatPeso(threshold) + " in stays" : "On joining"}</dd></div>
          <div><dt>For a {formatPeso(10000)} stay</dt><dd>{pointCount(pointsForStay(10000, selected))}</dd></div>
          <div><dt>Your progress</dt><dd>{selected === data.tier ? "Current tier"
            : data.lifetimeSpend >= threshold ? "Reached" : formatPeso(threshold - data.lifetimeSpend) + " to go"}</dd></div>
        </dl>
        <details className="rw-rules">
          <summary>How points work<ChevronDown size={17} /></summary>
          <p>Earn 1 point per {formatPeso(100)} at Silver. Your tier multiplier applies before rounding down to whole points at checkout.</p>
          <p>Each point takes {formatPeso(POINTS_TO_PESO)} off a confirmed or checked-in stay with an open bill. Using points keeps your tier.</p>
        </details>
      </div>
    </Modal>
  );
}

function RewardSummary({ data, guestName }: { data: LoyaltyData; guestName?: string | null }) {
  const [dialog, show] = useState<"tiers" | "redeem" | null>(null);
  const close = () => show(null);
  const guide = () => show("tiers");
  const Icon = tierIcons[data.tier];
  const value = formatPeso(data.points * POINTS_TO_PESO);
  return (
    <section className="rw-layout" aria-label="Rewards summary">
      <div className="rw-primary-card">
        <button type="button" className="rw-metal" data-metal={data.tier} onClick={guide} aria-haspopup="dialog"
          aria-label={data.tierLabel + " membership details · " + pointCount(data.points) + " worth " + value}>
          <Facade />
          <span className="rw-lockup"><Landmark size={20} />HAVEN</span>
          <span className="rw-badge"><Icon size={17} />{data.tierLabel} · {TIER_MULTIPLIERS[data.tier]}×</span>
          <span className="rw-value"><span>Toward your bill</span><strong data-long={value.length > 6}>{value}</strong><span>{pointCount(data.points)}</span></span>
          <span className="rw-holder" title={guestName || undefined}>{guestName || "Haven member"}</span>
          <span className="rw-open"><ArrowUpRight size={18} /></span>
        </button>
        <div className="rw-card-tools">
          <button type="button" className="btn btn-soft" aria-haspopup="dialog" onClick={guide}><Medal size={17} />Tier guide</button>
          {data.points > 0
            ? <button type="button" className="btn btn-accent" aria-haspopup="dialog" onClick={() => show("redeem")}>Use points <ArrowRight size={17} /></button>
            : <Link href="/account/payments" className="btn btn-accent">View bills <ArrowRight size={17} /></Link>}
        </div>
      </div>
      <StayEstimate data={data} guide={guide} />
      {dialog === "tiers" && <TierGuide data={data} close={close} />}
      {dialog === "redeem" && <RewardsRedemptionDialog onClose={close} />}
    </section>
  );
}

function StayEstimate({ data, guide }: { data: LoyaltyData; guide: () => void }) {
  const [spend, setSpend] = useState(12000);
  const after = data.lifetimeSpend + spend;
  const reached = tierForSpend(after);
  const movesUp = LOYALTY_TIERS.indexOf(reached) > LOYALTY_TIERS.indexOf(data.tier);
  const next = data.nextTierLabel;
  return (
    <section className="rw-box rw-calculator" aria-labelledby="rw-plan-title">
      <div className="rw-between">
        <h2 id="rw-plan-title">Next stay estimate</h2>
        <button type="button" className="rw-icon" aria-label="How points work" aria-haspopup="dialog" onClick={guide}><Info size={18} /></button>
      </div>
      <div className="rw-estimate">
        <div className="rw-between"><label htmlFor="rw-spend">Stay amount</label><strong>{formatPeso(spend)}</strong></div>
        <input id="rw-spend" type="range" min={2000} max={60000} step={500} value={spend} aria-valuetext={formatPeso(spend)}
          onChange={event => setSpend(Number(event.target.value))} />
        <div className="rw-presets">
          {[5000, 12000, 20000].map(value => <button key={value} type="button" aria-pressed={spend === value}
            onClick={() => setSpend(value)}>{formatPeso(value)}</button>)}
        </div>
        <output htmlFor="rw-spend">
          <span><Coins size={21} /><strong>+{pointCount(pointsForStay(spend, data.tier))}</strong> at checkout</span>
          <span>{movesUp ? `You’d reach ${tierLabel(reached)}. Future stays earn ${TIER_MULTIPLIERS[reached]}× points.`
            : next ? `${formatPeso(spendToNextTier(after, data.tier))} more to reach ${next} after this stay.`
              : "You’re at the highest tier."}</span>
        </output>
      </div>
      <div className="rw-level">
        <div className="rw-between"><b>{data.tierLabel} member</b><span>{next ? formatPeso(data.spendToNext) + " to " + next : "Highest tier"}</span></div>
        <div role="progressbar" aria-valuenow={Math.round(data.progress * 100)} aria-valuemin={0} aria-valuemax={100}
          aria-label={next ? "Progress to " + next : "Top loyalty tier reached"}><i style={{ width: data.progress * 100 + "%" }} /></div>
      </div>
    </section>
  );
}

const changeIcons = { earned: ArrowDownLeft, redeemed: ArrowUpRight, expired: Clock3, adjusted: SlidersHorizontal };
const monthStamp = new Intl.DateTimeFormat("en-CA", { timeZone: HOTEL_TIME_ZONE, year: "numeric", month: "2-digit" });
const monthText = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short" });
const filters = [["all", "All"], ["earned", "Earned"], ["redeemed", "Used"], ["other", "Other"]] as const;
type Change = LedgerRow & { balance: number; month: number; date: string };

function monthIndex(date: Date) {
  const parts = monthStamp.formatToParts(date);
  return Number(parts.find(part => part.type === "year")?.value) * 12 + Number(parts.find(part => part.type === "month")?.value) - 1;
}

function historyRows(data: LoyaltyData): Change[] {
  let balance = data.points;
  return data.ledger.map(row => {
    const time = new Date(row.created_at);
    const valid = Number.isFinite(time.getTime());
    const result = { ...row, balance, month: valid ? monthIndex(time) : -1, date: valid ? ledgerDate.format(time) : "Date unavailable" };
    balance -= row.points;
    return result;
  });
}

// Reconstruct month-end balances backwards from the current, authoritative
// balance. A full API page may omit older transactions, so leave gaps.
function monthlyBalances(rows: Change[], points: number, current: number) {
  let balance = points;
  const oldest = rows.length >= 100 ? rows[rows.length - 1].month : -1;
  const missingDates = rows.some(row => row.month < 0);
  return Array.from({ length: 6 }, (_, i) => {
    const key = current - i;
    const year = Math.floor(key / 12);
    const label = monthText.format(new Date(Date.UTC(year, key % 12)));
    const changes = rows.filter(row => row.month === key);
    const incoming = changes.reduce((sum, row) => sum + Math.max(row.points, 0), 0);
    const outgoing = changes.reduce((sum, row) => sum - Math.min(row.points, 0), 0);
    const known = !i || (!missingDates && key >= oldest && balance >= 0);
    const result = { key, label, year, incoming, outgoing, balance, known, partial: missingDates || key === oldest };
    balance += outgoing - incoming;
    return result;
  }).reverse();
}

function BalanceChart({ months, selected, select }: {
  months: ReturnType<typeof monthlyBalances>; selected: number | null; select: (month: number | null) => void;
}) {
  const chosen = months.find(item => item.key === selected) ?? months[5];
  const max = Math.max(1, ...months.filter(item => item.known).map(item => item.balance));
  const x = (i: number) => 4 + i * 18.4;
  const y = (balance: number) => 88 - balance / max * 74;
  const line = months.map((item, i) => item.known ? x(i) + "," + y(item.balance) : "").filter(Boolean).join(" ");
  const start = months.findIndex(item => item.known);
  return (
    <section className="rw-chart rw-box" aria-labelledby="rw-chart-title">
      <div className="rw-between">
        <h2 id="rw-chart-title">Points balance</h2>
        <span className="rw-year">{months[0].label} {months[0].year !== months[5].year && months[0].year} – {months[5].label} {months[5].year}</span>
      </div>
      <div className="rw-output" aria-live="polite">
        <strong>{pointCount(chosen.balance)}</strong>
        <span>{chosen.label} · {chosen.partial ? "Partial history" : chosen.incoming.toLocaleString("en-PH") + " in · " + chosen.outgoing.toLocaleString("en-PH") + " out"}</span>
      </div>
      <div className="rw-plot" role="group" aria-label="Filter history by month">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {[14, 38, 63, 88].map(value => <line key={value} x1="0" x2="100" y1={value} y2={value} stroke="var(--rw-line)" strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />)}
          {start < 5 && <>
            <polygon points={x(start) + ",99 " + line + " 96,99"} fill="var(--rw-plot-fill)" />
            <polyline points={line} stroke="var(--rw-blue)" strokeWidth="2.8" strokeLinejoin="round" vectorEffect="non-scaling-stroke" fill="none" />
          </>}
        </svg>
        {months.map(({ key, label, year, balance, known }, i) => (
          <button key={key} type="button" className="rw-month" disabled={!known} aria-pressed={selected === key}
            aria-label={label + " " + year + " · " + (known ? pointCount(balance) : "Balance unavailable")}
            data-focus={chosen.key === key} onClick={() => select(selected === key ? null : key)} style={{ left: x(i) + "%" }}>
            {known && <i style={{ top: y(balance) + "%" }} />}<span>{label}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

function ChangeDetail({ row, close }: { row: Change; close: () => void }) {
  const Icon = changeIcons[row.transaction_type];
  return (
    <Modal isOpen className="rw-dialog" title={whatHappened(row)} description={formatHotelDateTime(row.created_at)}
      size="sm" focusableBody onClose={close} footer={<>
        <button type="button" className="btn btn-soft" onClick={close}>Done</button>
        {row.reservation_id && <Link href={"/my-reservations/" + encodeURIComponent(row.reservation_id)} className="btn btn-accent">
          Stay details <ArrowRight size={17} />
        </Link>}
      </>}>
      <div className="rw-strip"><Icon size={22} /><strong>{signed(row.points)} pts</strong></div>
      <dl className="rw-lines">
        {row.reservation_id && <div><dt>Reservation</dt><dd>{row.reservation_id}</dd></div>}
        {row.transaction_type === "redeemed" && <div><dt>Bill credit</dt><dd>{formatPeso(Math.abs(row.points) * POINTS_TO_PESO)}</dd></div>}
        <div><dt>Before</dt><dd>{pointCount(row.balance - row.points)}</dd></div>
        <div><dt>After</dt><dd>{pointCount(row.balance)}</dd></div>
      </dl>
      {row.notes && row.notes !== whatHappened(row) && <p className="rw-note">{row.notes}</p>}
    </Modal>
  );
}

function PointsHistory({ data }: { data: LoyaltyData }) {
  const [current] = useState(() => monthIndex(new Date()));
  const [month, selectMonth] = useState<number | null>(null);
  const [entry, detail] = useState<Change | null>(null);
  const [filter, pick] = useState<typeof filters[number][0]>("all");
  const [query, search] = useState("");
  const rows = historyRows(data);
  const months = monthlyBalances(rows, data.points, Math.max(current, rows[0]?.month ?? 0));
  const selected = months.find(item => item.key === month);
  const term = query.trim().toLowerCase();
  const filtered = rows.filter(row =>
    (!selected || row.month === selected.key) &&
    (filter === "all" || row.transaction_type === filter || (filter === "other" && ["expired", "adjusted"].includes(row.transaction_type))) &&
    [row.reservation_id, row.date, row.transaction_type, whatHappened(row), row.notes, row.points].join(" ").toLowerCase().includes(term));
  const page = useTablePagination(filtered, 4);
  function choose(value: number | null) {
    selectMonth(value);
    page.setPage(1);
  }
  if (!rows.length) return (
    <section className="rw-box rw-blank">
      <BedDouble size={26} />
      <h2>Points history</h2>
      <p>Your first completed stay will appear here.</p>
      <Link className="btn btn-soft" href="/account/find-room">Find a room <ArrowRight size={16} /></Link>
    </section>
  );
  return (
    <div className="rw-ledger">
      <BalanceChart months={months} selected={month} select={choose} />
      <section className="rw-box rw-activity" aria-labelledby="rw-history-title">
        <div className="rw-between">
          <h2 id="rw-history-title">Points history</h2>
          {selected && <button type="button" className="rw-reset" onClick={() => choose(null)} aria-label="Clear month">
            {selected.label} {selected.year} <X size={15} />
          </button>}
        </div>
        <div className="rw-refine">
          <label className="rw-search"><Search size={17} />
            <input type="search" aria-label="Search activity" placeholder="Search activity" value={query}
              onChange={event => { search(event.target.value); page.setPage(1); }} />
          </label>
          <SlidingRail role="group" aria-label="Filter points" active={filter}>
            {filters.map(([key, label]) => <button key={key} type="button" aria-pressed={key === filter}
              onClick={() => { pick(key); page.setPage(1); }}>{label}</button>)}
          </SlidingRail>
        </div>
        <div className="rw-rows">
          {page.rows.map(row => {
            const Icon = changeIcons[row.transaction_type];
            return (
              <button key={row.id} type="button" className="rw-item" aria-haspopup="dialog" onClick={() => detail(row)}>
                <span className="rw-symbol" data-sign={row.points > 0}><Icon size={18} /></span>
                <span><b>{whatHappened(row)}</b><small>{row.date}</small></span>
                <span><b className={row.points > 0 ? "rw-plus" : ""}>{signed(row.points)} pts</b><small>{row.balance.toLocaleString("en-PH")} left</small></span>
                <ChevronRight size={16} />
              </button>
            );
          })}
        </div>
        {!filtered.length && <div className="rw-blank">
          <p role="status">No matching activity</p>
          <button type="button" className="btn btn-soft" onClick={() => { choose(null); pick("all"); search(""); }}>Show all activity</button>
        </div>}
        {page.pageCount > 1 && <TablePagination page={page.page} pageCount={page.pageCount} start={page.start} end={page.end}
          total={page.total} noun="transactions" onPageChange={page.setPage} />}
        {rows.length >= 100 && <p className="rw-note">Showing the latest 100 changes.</p>}
      </section>
      {entry && <ChangeDetail row={entry} close={() => detail(null)} />}
    </div>
  );
}

export default function LoyaltyCardPanel({ guestName }: { guestName?: string | null }) {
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
  return (
    <div className="rw-root">
      <RewardSummary data={data} guestName={guestName} />
      <PointsHistory data={data} />
    </div>
  );
}
