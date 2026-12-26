"use client";

import { Fragment, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { TablePagination, useTablePagination } from "@/components/ui/table-pagination";
import { cashDate, cashDifference, cashMoney, filterCashHistory, shiftCashBasis, type CashRecord } from "@/lib/cash-shift-display";
import "./owner-cash-shift-history.css";

const shiftStatuses = {
  open: { label: "Open", tone: "info" },
  closed: { label: "Awaiting Accounting", tone: "pending" },
  reconciled: { label: "Reconciled", tone: "completed" },
} as const;
const supplied = (value: unknown, fallback: string) => typeof value === "string" && value.trim() ? value : fallback;

export default function OwnerCashShiftHistory({
  shifts, transactions, previewAction,
}: {
  shifts: CashRecord[];
  transactions: CashRecord[];
  previewAction?: ReactNode;
}) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const preview = Boolean(previewAction);
  const Heading = preview ? "h2" : "h1";
  const matching = filterCashHistory(shifts, search, status);
  const page = useTablePagination(matching, preview ? 2 : 10);

  function changePage(next: number) {
    setExpandedId(null);
    page.setPage(next);
  }

  return (
    <section className="data-panel owner-cash-shifts" aria-labelledby="owner-cash-shift-heading">
      <header className="owner-cash-shift-header">
        <div>
          <Heading id="owner-cash-shift-heading">Cash shift history</Heading>
          {!preview && <p>Recorded drawer counts and Accounting review status. Read only.</p>}
        </div>
        {previewAction}
      </header>
      {!preview && (
        <div className="owner-cash-shift-controls">
          <label>Search shifts
            <input type="search" value={search} onChange={(event) => { setSearch(event.target.value); changePage(1); }} placeholder="Cashier, shift ID or notes" />
          </label>
          <label>Shift status
            <select value={status} onChange={(event) => { setStatus(event.target.value); changePage(1); }}>
              <option value="all">All shifts</option>
              {Object.entries(shiftStatuses).map(([value, { label }]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
        </div>
      )}
      {matching.length > 0 ? (
        <div className="table-scroll" role="region" aria-label="Cash shift history table" tabIndex={0}>
          <table aria-labelledby="owner-cash-shift-heading">
            <thead>
              <tr>
                <th scope="col">Shift ID</th>
                <th scope="col">Cashier</th>
                {!preview && <th scope="col">Opened</th>}
                <th scope="col" className="owner-cash-amount">Expected</th>
                <th scope="col" className="owner-cash-amount">Counted</th>
                <th scope="col">Status</th>
                <th scope="col" aria-label="Shift details" />
              </tr>
            </thead>
            <tbody>
              {page.rows.map((row) => {
                const id = String(row.id);
                const expanded = expandedId === id;
                const open = row.status === "open";
                const expected = open ? shiftCashBasis(row, transactions).expected : row.expected_cash;
                const rowStatus = shiftStatuses[row.status as keyof typeof shiftStatuses];
                const detailId = `owner-cash-detail-${id}`;

                return (
                  <Fragment key={id}>
                    <tr>
                      <th scope="row"><span className="owner-record-id" title={id}>#{id.slice(0, 8)}</span></th>
                      <td>{supplied(row.staff_name, "Staff name not supplied")}</td>
                      {!preview && <td>{cashDate(row.opened_at)}</td>}
                      <td className="owner-cash-amount">{cashMoney(expected)}</td>
                      <td className="owner-cash-amount">{open ? "Not recorded" : cashMoney(row.actual_cash)}</td>
                      <td><StatusBadge status={rowStatus?.tone ?? ""} label={rowStatus?.label ?? "Status unavailable"} showIcon={false} /></td>
                      <td className="owner-cash-shift-action">
                        <button
                          type="button"
                          className="table-action owner-cash-shift-toggle"
                          aria-label={`${expanded ? "Hide" : "View"} shift ${id} details`}
                          aria-expanded={expanded}
                          aria-controls={detailId}
                          onClick={() => setExpandedId(expanded ? null : id)}
                          onKeyDown={(event) => { if (event.key === "Escape" && expanded) setExpandedId(null); }}
                        >
                          {expanded ? "Hide details" : "View details"}<ChevronDown size={16} aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                    <tr hidden={!expanded} className="owner-cash-shift-detail">
                      <td colSpan={preview ? 6 : 7}>
                        <div id={detailId} role="region" aria-label={`Shift ${id} details`} className="owner-cash-shift-detail-card">
                          {expanded && <ShiftDetails row={row} />}
                        </div>
                      </td>
                    </tr>
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="owner-cash-shift-empty">{shifts.length ? "No shifts match these filters." : "No cash shifts have been recorded."}</p>
      )}
      {!preview && <TablePagination {...page} onPageChange={changePage} noun="cash shifts" />}
    </section>
  );
}

function ShiftDetails({ row }: { row: CashRecord }) {
  const difference = cashDifference(row.status === "open" ? null : row.variance);

  return <>
    <span className="owner-cash-shift-eyebrow">SHIFT DETAILS</span>
    <p>{difference.amount === null ? "Physical count has not been recorded" : difference.amount === 0 ? "Balanced · no recorded difference" : `${difference.label} ${cashMoney(difference.amount)}`}</p>
    <dl>
      <div><dt>Opening float</dt><dd>{cashMoney(row.opening_amount)}</dd></div>
      <div><dt>Net collected</dt><dd>{cashMoney(row.collected)}</dd></div>
      <div><dt>Recorded variance</dt><dd>{row.status === "open" ? "Not recorded" : cashMoney(row.variance)}</dd></div>
      <div><dt>Closed</dt><dd>{row.closed_at ? cashDate(row.closed_at) : "Not closed"}</dd></div>
    </dl>
    <p><strong>Close note</strong> {supplied(row.close_notes, "No close note supplied")}</p>
    {Boolean(row.reconciliation_notes) && <p><strong>Accounting note</strong> {String(row.reconciliation_notes)}</p>}
  </>;
}
