"use client";

import { useMemo, useState } from "react";
import { CalendarDays, CheckCheck, ChevronDown, Clock3, Search, SlidersHorizontal, Wallet } from "lucide-react";
import { TablePagination, useTablePagination } from "@/components/ui/table-pagination";
import type { CashDrawerLedger } from "@/lib/accounting";
import { cashDate, cashDifference, cashExpected, cashMoney, filterCashHistory, recordedVariance, type CashRecord } from "@/lib/cash-shift-display";

export const shortId = (row: CashRecord) => String(row.id).slice(0, 8);
export const stateLabel = (row: CashRecord) => row.status === "open" ? "Open" : row.status === "closed" ? "Awaiting reconciliation" : row.status === "reconciled" ? "Reconciled" : "Status unavailable";
export const text = (value: unknown, fallback = "Not supplied") => typeof value === "string" && value.trim() ? value : fallback;

export const emptyFilters = { status: "all", difference: "all", from: "", to: "" };
type Props = {
  ledger: CashDrawerLedger;
  onReview?: () => void;
  search: string;
  setSearch: (term: string) => void;
  filters: typeof emptyFilters;
  setFilters: (next: typeof emptyFilters) => void;
  onDetail: (id: string) => void;
  onActivity: (id: string) => void;
  onReconcile?: (row: CashRecord) => void;
};

export function CashHistory({ ledger, onReview, search, setSearch, filters, setFilters, onDetail, onActivity, onReconcile }: Props) {
  const [more, setMore] = useState(false);
  const { status, difference, from, to } = filters;
  const invalidDates = Boolean(from && to && from > to);
  const matching = useMemo(() => filterCashHistory(ledger.cashShifts, search, status, difference, from, to),
    [ledger.cashShifts, search, status, difference, from, to]);
  const history = useTablePagination(matching);
  const [expanded, setExpanded] = useState<{ id: string; search: string } | null>(null);
  const filtered = Boolean(search || status !== "all" || difference !== "all" || from || to);
  const variance = useMemo(() => recordedVariance(matching), [matching]);
  const hasTotal = useMemo(() => recordedVariance(ledger.cashShifts) !== null, [ledger.cashShifts]);

  function change(next: Partial<typeof filters>, term = search) {
    setExpanded(null);
    history.setPage(1);
    setFilters({ ...filters, ...next });
    if (term !== search) setSearch(term);
  }
  return <section className="cash-history" aria-label="Shift history">
    <div className="cash-filters">
      <label><Search size={17} aria-hidden /><input type="search" aria-label="Search shifts" value={search} placeholder="Cashier, shift or location" onChange={e => change({}, e.target.value)} /></label>
      <select aria-label="Shift status" value={status} onChange={e => change({ status: e.target.value })}>
        <option value="all">All shifts</option><option value="open">Open</option>
        <option value="closed">Awaiting reconciliation</option><option value="reconciled">Reconciled</option>
      </select>
      <button type="button" className="cash-button" aria-expanded={more} aria-controls="cash-more" onClick={() => setMore(!more)}><SlidersHorizontal size={16} aria-hidden /> Filters</button>
    </div>
    <div id="cash-more" className="cash-filters" hidden={!more}>
      <label>Difference<select aria-label="Cash difference" value={difference} onChange={e => change({ difference: e.target.value })}>
        <option value="all">All differences</option><option value="balanced">Balanced</option>
        <option value="short">Short</option><option value="over">Over</option>
      </select></label>
      <label>From<input type="date" value={from} max={to || undefined} onChange={e => change({ from: e.target.value })} /></label>
      <label>To<input type="date" value={to} min={from || undefined} aria-invalid={invalidDates} onChange={e => change({ to: e.target.value })} /></label>
    </div>
    {invalidDates && <p className="cash-notice" role="alert">Choose an end date on or after the start date.</p>}
    <div className="cash-totals">
      <span>Opened in Manila time{!more && difference !== "all" && " · " + difference}{!more && (from || to) && " · " + (from || "Start") + " – " + (to || "Today")}</span>
      {onReview && status !== "closed" && <button className="cash-text-action" onClick={onReview}><Clock3 size={15} aria-hidden />Awaiting review</button>}
      {filtered && <button className="cash-text-action" onClick={() => change(emptyFilters, "")}>Clear filters</button>}
    </div>
    <div className="cash-card">
    {history.rows.map(row => {
      const id = String(row.id);
      const open = row.status === "open";
      const diff = cashDifference(open ? null : row.variance);
      const expected = open ? cashExpected(row.opening_amount, row.collected) : row.expected_cash;
      const shown = expanded?.id === id && expanded.search === search;
      const Icon = open ? Wallet : row.status === "reconciled" ? CheckCheck : Clock3;
      return <div key={id} className="cash-history-item">
        <button type="button" className="cash-history-toggle" onClick={() => setExpanded(shown ? null : { id, search })}
          onKeyDown={event => { if (event.key === "Escape") setExpanded(null); }}
          aria-label={`${shown ? "Hide" : "View"} shift ${id} details`} aria-describedby={`cash-history-facts-${id}`} aria-expanded={shown} aria-controls={`cash-shift-detail-${id}`}>
          <span className="cash-icon"><CalendarDays size={18} aria-hidden /></span>
          <span id={`cash-history-facts-${id}`}><strong>{text(row.staff_name, "Staff name not supplied")}</strong><small>{cashDate(row.opened_at)}</small></span>
          <strong data-tone={diff.amount === null ? undefined : diff.amount === 0 ? "good" : "warn"}>
            {open ? "Expected " + cashMoney(expected) : diff.amount ? diff.label + " " + cashMoney(diff.amount) : diff.label}
          </strong>
          <span className="cash-tag" data-tone={open ? "info" : row.status === "reconciled" ? "good" : "warn"}><Icon size={14} aria-hidden />{row.status === "closed" ? "Needs review" : stateLabel(row)}</span>
          <ChevronDown size={17} aria-hidden />
        </button>
        <section id={`cash-shift-detail-${id}`} aria-label={`Shift ${id} details`} className="cash-history-detail" hidden={!shown}>
          {shown && <>
            <strong>{text(row.location, "Shared drawer")} · #{shortId(row)}</strong>
            <dl className="cash-facts">
              <div><dt>Opening float</dt><dd>{cashMoney(row.opening_amount)}</dd></div>
              <div><dt>Net collected</dt><dd>{cashMoney(row.collected)}</dd></div>
              {!open && <><div><dt>Expected</dt><dd>{cashMoney(expected)}</dd></div>
              <div><dt>Counted</dt><dd>{cashMoney(row.actual_cash)}</dd></div></>}
              <div><dt>Closed</dt><dd>{open ? "Still open" : cashDate(row.closed_at)}</dd></div>
            </dl>
            {!open && Boolean(row.close_notes) && <p>{text(row.close_notes)}</p>}
            <div className="si-actions">
              <button className="si-button" onClick={() => onDetail(id)} aria-label={`Open full record for shift ${id}`}>Open full record</button>
              <button className="si-button" onClick={() => onActivity(id)}>View cash movements</button>
              {row.status === "closed" && onReconcile && <button className="si-button primary" onClick={() => onReconcile(row)} aria-label={`Reconcile shift ${id}`}>Reconcile shift</button>}
            </div>
          </>}
        </section>
      </div>;
    })}
    {!matching.length && !invalidDates && <p className="cash-empty">{ledger.cashShifts.length ? "No shifts match these filters." : "No shifts recorded yet."}</p>}
    </div>
    {history.pageCount > 1 && <TablePagination {...history} onPageChange={page => { setExpanded(null); history.setPage(page); }} noun="matching shifts" />}
    <div className="cash-totals" role="status">
      {filtered && <span>Filtered variance <strong>{cashMoney(variance)}</strong></span>}
      <span>All closed shifts · net variance <strong>{cashMoney(hasTotal ? ledger.metrics.cashVariance : null)}</strong></span>
    </div>
  </section>;
}
