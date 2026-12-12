"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { TablePagination, useTablePagination } from "@/components/ui/table-pagination";
import { cashDate, cashDifference, cashMoney, filterCashHistory, shiftCashBasis, type CashRecord } from "@/lib/cash-shift-display";
import "./owner-cash-shift-history.css";

const statusLabel = (value: unknown) => value === "open" ? "Open" : value === "closed" ? "Awaiting Manager review" : value === "reconciled" ? "Reconciled" : "Status unavailable";
const supplied = (value: unknown, fallback: string) => typeof value === "string" && value.trim() ? value : fallback;

export default function OwnerCashShiftHistory({ shifts, transactions }: { shifts: CashRecord[]; transactions: CashRecord[] }) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const matching = filterCashHistory(shifts, search, status);
  const page = useTablePagination(matching);

  return <section className="data-panel owner-cash-shifts" aria-labelledby="owner-cash-shift-heading">
    <header className="owner-cash-shift-header"><div><h2 id="owner-cash-shift-heading">Cash shift history</h2><p>Recorded drawer counts and Manager review status · read only</p></div><span>{shifts.length} shifts</span></header>
    <div className="owner-cash-shift-controls"><label>Search shifts<input type="search" value={search} onChange={event => { setSearch(event.target.value); setExpandedId(null); page.setPage(1); }} placeholder="Cashier, shift ID or notes" /></label><label>Shift status<select value={status} onChange={event => { setStatus(event.target.value); setExpandedId(null); page.setPage(1); }}><option value="all">All shifts</option><option value="open">Open</option><option value="closed">Awaiting Manager review</option><option value="reconciled">Reconciled</option></select></label></div>
    <div className="owner-cash-shift-list">{page.rows.map(row => {
      const id = String(row.id);
      const expanded = expandedId === id;
      const expected = row.status === "open" ? shiftCashBasis(row, transactions).expected : row.expected_cash;
      const difference = cashDifference(row.status === "open" ? null : row.variance);
      return <div className="owner-cash-shift-item" key={id}><button type="button" className="owner-cash-shift-toggle" aria-label={`${expanded ? "Hide" : "View"} shift ${id} details`} aria-expanded={expanded} aria-controls={`owner-cash-detail-${id}`} onClick={() => setExpandedId(expanded ? null : id)} onKeyDown={event => { if (event.key === "Escape" && expanded) setExpandedId(null); }}><span className="owner-cash-shift-person"><strong>#{id.slice(0, 8)}</strong><small>{supplied(row.staff_name, "Staff name not supplied")} · {cashDate(row.opened_at)}</small></span><span><small>Expected</small><strong>{cashMoney(expected)}</strong></span><span><small>Counted</small><strong>{row.status === "open" ? "Not recorded" : cashMoney(row.actual_cash)}</strong></span><span className="owner-cash-shift-status">{statusLabel(row.status)}</span><span className="owner-cash-shift-cue">{expanded ? "Hide details" : "View details"}<ChevronDown size={18} aria-hidden="true" /></span></button><div id={`owner-cash-detail-${id}`} className="owner-cash-shift-detail" data-open={expanded} role="region" aria-label={`Shift ${id} details`} aria-hidden={!expanded} inert={!expanded}><div className="owner-cash-shift-detail-clip"><div className="owner-cash-shift-detail-card"><span className="owner-cash-shift-eyebrow">SHIFT DETAILS</span><p>{difference.amount === null ? "Physical count has not been recorded" : difference.amount === 0 ? "Balanced · no recorded difference" : `${difference.label} ${cashMoney(difference.amount)}`}</p><dl><div><dt>Opening float</dt><dd>{cashMoney(row.opening_amount)}</dd></div><div><dt>Net collected</dt><dd>{cashMoney(row.collected)}</dd></div><div><dt>Recorded variance</dt><dd>{row.status === "open" ? "Not recorded" : cashMoney(row.variance)}</dd></div><div><dt>Closed</dt><dd>{row.closed_at ? cashDate(row.closed_at) : "Not closed"}</dd></div></dl><p><strong>Close note</strong> {supplied(row.close_notes, "No close note supplied")}</p>{Boolean(row.reconciliation_notes) && <p><strong>Review note</strong> {String(row.reconciliation_notes)}</p>}</div></div></div></div>;
    })}{!matching.length && <p className="owner-cash-shift-empty">{shifts.length ? "No shifts match these filters." : "No cash shifts have been recorded."}</p>}</div>
    <TablePagination {...page} onPageChange={next => { setExpandedId(null); page.setPage(next); }} noun="cash shifts" />
  </section>;
}
