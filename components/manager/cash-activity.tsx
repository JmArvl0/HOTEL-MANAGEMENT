"use client";

import { useMemo, useState } from "react";
import { ArrowDownLeft, ArrowRight, ArrowUpRight, ChevronRight, ListFilter, Search } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { ModalRows } from "@/components/ui/modal-parts";
import { TablePagination, useTablePagination } from "@/components/ui/table-pagination";
import { cashDate, cashNumber, type CashRecord } from "@/lib/cash-shift-display";
import { CashFlow, movementAmount, movementLabel } from "./cash-flow";
import { shortId, text } from "./cash-history";

type Props = {
  shift: CashRecord; transactions: CashRecord[];
  viewAll?: () => void; onCurrent?: () => void; onDetail?: () => void; active?: boolean;
};

function status(row: CashRecord) {
  return text(row.status, "Unknown").replaceAll("_", " ").replace(/^./, letter => letter.toUpperCase());
}

export function CashActivity({ shift, transactions, viewAll, onCurrent, onDetail, active }: Props) {
  const [id, setId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const linked = useMemo(() => transactions.filter(row => row.cash_shift_id === shift.id)
    .sort((a, b) => (Date.parse(String(b.created_at)) || 0) - (Date.parse(String(a.created_at)) || 0)), [shift.id, transactions]);
  const selected = linked.find(row => row.id === id);
  const rows = useMemo(() => linked.filter(row => {
    const type = row.status !== "paid" ? "excluded" : row.purpose === "refund" ? "out" : "in";
    return (filter === "all" || filter === type) && [row.id, row.reference, row.received_by_name, row.amount, movementLabel(row), status(row)]
      .some(value => String(value ?? "").toLowerCase().includes(query.trim().toLowerCase()));
  }), [filter, query, linked]);
  const page = useTablePagination(rows, 6);
  const list = <div className="cash-card cash-list">
    <div className="cash-card-head">
      <h2>{viewAll ? "Recent activity" : "Transactions"}</h2>
      {viewAll ? <button type="button" className="cash-text-action" onClick={viewAll}>View all <ArrowRight size={16} aria-hidden /></button>
        : <small>Manila time</small>}
    </div>
    {!viewAll && linked.length > 0 && <div className="cash-filters">
      <label><Search size={16} aria-hidden /><input type="search" aria-label="Search transactions" placeholder="Payment, staff or amount" value={query} onChange={event => { setQuery(event.target.value); page.setPage(1); }} /></label>
      <label><ListFilter size={16} aria-hidden /><select aria-label="Transaction type" value={filter} onChange={event => { setFilter(event.target.value); page.setPage(1); }}>
        <option value="all">All entries</option><option value="in">Cash in</option><option value="out">Refunds</option><option value="excluded">Excluded</option>
      </select></label>
    </div>}
    {(viewAll ? linked.slice(0, 2) : page.rows).map(row => {
      const refund = row.purpose === "refund";
      const Icon = refund ? ArrowUpRight : ArrowDownLeft;
      const paid = row.status === "paid";
      return <button type="button" className="cash-line" key={String(row.id)} onClick={() => setId(String(row.id))}>
        <span className="cash-icon" data-tone={paid ? refund ? "warn" : "good" : undefined}><Icon size={18} aria-hidden /></span>
        <span><strong>{movementLabel(row)}</strong><small>{[row.received_by_name, cashDate(row.created_at)].filter(Boolean).join(" · ")}</small></span>
        <span data-tone={!paid ? undefined : refund ? "warn" : "good"}><strong>{movementAmount(row)}</strong>{!paid && <small>{status(row)} · Excluded</small>}</span>
        <ChevronRight size={16} aria-hidden />
      </button>;
    })}
    {!rows.length && <p className="cash-empty">{linked.length ? "No matching transactions." : "No transactions linked to this shift."}</p>}
    {!viewAll && page.pageCount > 1 && <TablePagination {...page} onPageChange={page.setPage} noun="cash movements" />}
  </div>;

  return <section className={viewAll ? "cash-recent" : "cash-stack"} aria-label={viewAll ? "Recent activity" : "Cash activity"}>
    {viewAll ? list : <>
      <div className="cash-context">
        <div><strong>{text(shift.staff_name, "Shared drawer")}</strong><small>#{shortId(shift)} · {cashDate(shift.opened_at)}</small></div>
        {onCurrent && <button className="cash-text-action" onClick={onCurrent}>Return to {active ? "current drawer" : "latest shift"}</button>}
        <button className="cash-button" onClick={onDetail}>Shift details <ArrowUpRight size={16} aria-hidden /></button>
      </div>
      <div className="cash-split cash-register">
        <CashFlow shift={shift} transactions={linked} onSelect={setId} />
        {list}
      </div>
    </>}
    {selected && <Modal isOpen onClose={() => setId(null)} title={movementLabel(selected)} description={cashDate(selected.created_at)}
      className="cash-count-dialog" aside={<>
        <h3>{status(selected)}</h3>
        <p className="modal-aside-value">{movementAmount(selected)}</p>
        <p>{selected.status !== "paid" ? "Excluded from expected cash" : cashNumber(selected.amount) === null ? "Amount unavailable" : selected.purpose === "refund" ? "Paid out of the drawer" : "Received in the drawer"}</p>
      </>} footer={<button type="button" className="btn btn-primary" onClick={() => setId(null)}>Done</button>}>
      <ModalRows rows={[
        ["Recorded by", text(selected.received_by_name)], ["Method", text(selected.method)],
        ["Shift", "#" + shortId(shift)], ["Transaction ID", String(selected.id)],
        !!selected.reference && ["Reference", text(selected.reference)],
        !!selected.reservation_id && ["Reservation", text(selected.reservation_id)],
      ]} />
    </Modal>}
  </section>;
}
