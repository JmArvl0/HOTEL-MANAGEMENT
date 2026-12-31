"use client";

import { useMemo, useState } from "react";
import { ChevronRight, CircleUserRound, History, PanelsTopLeft, Rows3, Wallet } from "lucide-react";
import { HavenSearchInput } from "@/components/ui/haven-data-controls";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { addAmounts, cents, pesos, STAGES } from "@/lib/cash-review";
import type { FinanceRecord, OwnerMoney } from "@/lib/owner-money";
import { refundDate } from "./refund-tracker";
import { actionLabel, amountText, basis, RefundAdvice, RefundBadge, RefundDetails, rowOf, type RefundRow } from "./refund-info";

const LIMIT = 30;
const filters = ["All", "Unpaid", "Paid"] as const;
type Props = { rows: RefundRow[]; owner?: boolean; edit?: (record: FinanceRecord) => void; search?: string; setSearch?: (value: string) => void };

export function OwnerRefunds({ money, edit }: { money: OwnerMoney; edit?: Props["edit"] }) {
  const rows = useMemo(() => {
    const order = STAGES.map(([stage]) => stage);
    return [...money.records.filter(row => row.kind === "refund").map(rowOf), ...money.unsent, ...(money.priorRefunds ?? [])]
      .sort((a, b) => order.indexOf(a.stage) - order.indexOf(b.stage) || a.at.localeCompare(b.at));
  }, [money]);
  return <RefundDesk rows={rows} owner edit={edit} />;
}

function LedgerTotals({ rows }: Pick<Props, "rows">) {
  const total = addAmounts(rows), paid = addAmounts(rows.filter(row => row.stage === "paid"));
  const unpaid = pesos(cents(total) - cents(paid));
  return <div className="rf-totals">
    <div className="rf-ring" aria-hidden>
      <svg viewBox="0 0 48 48" fill="none" strokeWidth="5">
        <circle cx="24" cy="24" r="19" stroke={total ? "var(--si-blue)" : "var(--si-line)"} />
        {!!paid && <circle cx="24" cy="24" r="19" pathLength="100" stroke="var(--si-green)" strokeDasharray={`${paid / total * 100} 100`} />}
      </svg>
      <Wallet size={18} />
    </div>
    <div>In view<strong>{amountText(total)}</strong></div>
    <div><i aria-hidden />Unpaid<strong>{amountText(unpaid)}</strong></div>
    <div><i aria-hidden />Paid<strong>{amountText(paid)}</strong></div>
  </div>;
}

export function RefundDesk({ rows, owner = false, edit, search, setSearch }: Props) {
  const [ledger, setLedger] = useState(false);
  const [sort, setSort] = useState("latest");
  const [scope, setScope] = useState<typeof filters[number]>("All");
  const [query, setQuery] = useState("");
  const [focus, setFocus] = useState("");
  const [details, show] = useState("");
  const [limit, setLimit] = useState(LIMIT);
  const value = search ?? query;
  const find = (s: string) => { (setSearch ?? setQuery)(s); setLimit(LIMIT); };
  const list = useMemo(() => {
    const needle = value.trim().toLowerCase();
    const filtered = rows.filter(row => (scope === "All" || (scope === "Paid") === (row.stage === "paid"))
      && (!needle || [row.booking, row.guest, row.reference, row.id].join(" ").toLowerCase().includes(needle)));
    return !ledger ? filtered : filtered.sort((a, b) => sort === "latest" ? Date.parse(b.at) - Date.parse(a.at)
      : sort === "largest" ? b.amount - a.amount : a.amount - b.amount);
  }, [rows, value, scope, ledger, sort]);
  const row = list.find(r => r.id === focus) ?? list[0];
  const selected = details && rows.find(r => r.id === details);
  const visible = list.slice(0, limit);
  if (!ledger && row && !visible.includes(row)) visible.push(row);
  const select = (r: RefundRow, inspect: boolean) => {
    setFocus(r.id);
    if (inspect) show(r.id);
  };
  const tools = <div className="rf-tools">
    <HavenSearchInput value={value} label="Find a refund" placeholder="Guest, booking or reference" onValueChange={find} />
    <SlidingRail role="group" aria-label="Refund status" active={scope}>
      {filters.map(name => <button type="button" key={name} aria-pressed={scope === name} onClick={() => { setScope(name); setLimit(LIMIT); }}>{name}</button>)}
    </SlidingRail>
    {ledger && <select value={sort} aria-label="Sort refunds" onChange={e => { setSort(e.target.value); setLimit(LIMIT); }}>
      <option value="latest">Latest activity</option><option value="largest">Highest amount</option><option value="smallest">Lowest amount</option>
    </select>}
  </div>;
  const more = list.length > visible.length && <button type="button" className="si-button rf-more" onClick={() => setLimit(limit + LIMIT)}>Show more · {list.length - visible.length} left</button>;
  const empty = <div className="rf-empty" role="status">
    <strong>{rows.length ? "No matching refunds" : "No refunds yet"}</strong>
    {(value || scope !== "All") && <button type="button" className="si-button" onClick={() => { find(""); setScope("All"); }}>Clear filters</button>}
  </div>;
  const record = row?.record, action = record && actionLabel(record);
  return <section className="rf-desk" aria-label="Refunds and payouts">
    <header className="rf-bar"><h2>Refunds &amp; payouts{!owner && <small>View only</small>}</h2>
      <SlidingRail active={ledger ? "ledger" : "settlement"} role="group" aria-label="Refund layout">
        <button type="button" aria-pressed={!ledger} onClick={() => setLedger(false)}><PanelsTopLeft size={16} aria-hidden />Settlement</button>
        <button type="button" aria-pressed={ledger} onClick={() => setLedger(true)}><Rows3 size={16} aria-hidden />Ledger</button>
      </SlidingRail>
    </header>
    {ledger ? <div className="si-box rf-ledger">
      <LedgerTotals rows={list} />{tools}
      {list.length ? <>
        <div className="rf-transaction rf-head" aria-hidden><span>Guest</span><span>Latest activity</span><span>Status</span><span>Amount</span><span /></div>
        {visible.map(item => <button type="button" key={item.id} className="rf-transaction" aria-haspopup="dialog" onClick={() => select(item, true)}>
          <span><strong>{item.guest}</strong><small>{item.booking}</small></span>
          <span>{refundDate(item.at, item.timeZone)}</span>
          <RefundBadge stage={item.stage} />
          <strong>{amountText(item.amount)}</strong><ChevronRight size={16} aria-hidden />
        </button>)}
        {more}
      </> : empty}
    </div> : <div className="rf-split">
      <div className="si-box rf-list"><h3>Refund queue</h3>{tools}
        {row ? <div className="rf-queue">{visible.map(item => <button type="button" key={item.id} aria-pressed={row.id === item.id}
          onClick={e => select(item, getComputedStyle(e.currentTarget).getPropertyValue("--open-details").trim() === "yes")}>
          <span><strong>{item.guest}</strong><strong>{amountText(item.amount)}</strong></span>
          <span><RefundBadge stage={item.stage} /><ChevronRight size={16} aria-hidden /></span>
        </button>)}{more}</div> : empty}
      </div>
      {row && <article className="si-box rf-ticket">
        <div className="rf-paper">
          <div className="rf-customer"><span><CircleUserRound size={24} aria-hidden /><span><strong className="rf-guest">{row.guest}</strong><small>Booking {row.booking}</small></span></span>
            <RefundBadge stage={row.stage} /></div>
          <div className="rf-total"><span>{row.stage === "paid" ? "Refund paid" : "Eligible refund"}</span><strong>{amountText(row.amount)}</strong></div>
          <dl className="rf-facts">
            <div><dt>Basis</dt><dd>{basis(row)}</dd></div>
            <div><dt>{row.requestedAt ? "Requested" : "Latest activity"}</dt><dd>{refundDate(row.requestedAt || row.at, row.timeZone)}</dd></div>
            {row.reference && <div><dt>Reference</dt><dd>{row.reference}</dd></div>}
          </dl>
        </div>
        <div className="rf-perf" aria-hidden />
        <div className="rf-paper">
          <RefundAdvice row={row} owner={owner} />
          <div className="rf-actions">
            {edit && record && action && <button type="button" className="si-button primary" onClick={() => edit(record)}>{action}<ChevronRight size={16} aria-hidden /></button>}
            <button type="button" className={`si-button${!edit || !action ? " primary" : ""}`} onClick={() => show(row.id)}><History size={16} aria-hidden />{row.stage === "paid" ? "Payout record" : "Details & history"}</button>
          </div>
        </div>
      </article>}
    </div>}
    {selected && <RefundDetails row={selected} owner={owner} onClose={() => show("")} onEdit={selected.record && edit ? () => { show(""); edit(selected.record!); } : undefined} />}
  </section>;
}
