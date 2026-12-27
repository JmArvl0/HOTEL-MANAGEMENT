"use client";

import { useMemo, useState } from "react";
import { ArrowUpRight, ChartNoAxesCombined, ChevronLeft, ChevronRight } from "lucide-react";
import { cashDate, cashExpected, cashMoney, cashNumber, shiftCashBasis, type CashRecord } from "@/lib/cash-shift-display";
import styles from "./cash-flow.module.css";

export function movementLabel(row: CashRecord) {
  if (row.purpose === "refund") return "Cash refund";
  const purpose = typeof row.purpose === "string" ? row.purpose.replaceAll("_", " ").trim() : "";
  return purpose ? purpose[0].toUpperCase() + purpose.slice(1) : "Cash payment";
}

export function movementAmount(row: CashRecord) {
  const amount = cashNumber(row.amount);
  if (amount === null || row.status !== "paid") return cashMoney(amount);
  return (row.purpose === "refund" ? "−" : "+") + cashMoney(amount);
}

type Props = { shift: CashRecord; transactions: readonly CashRecord[]; onSelect?: (id: string) => void };
type Point = { id: string; label: string; balance: number; time: string; row?: CashRecord };

// The horizontal axis advances once per posting, irrespective of the time between payments.
function series(shift: CashRecord, transactions: readonly CashRecord[]): Point[] | null {
  const basis = shiftCashBasis(shift, transactions);
  const opening = cashNumber(shift.opening_amount);
  if (!basis.agrees || opening === null) return null;
  const points: Point[] = [{ id: "opening", label: "Opening cash", balance: opening, time: cashDate(shift.opened_at) }];
  const payments = basis.linked.filter(row => row.status === "paid")
    .sort((a, b) => Date.parse(String(a.created_at)) - Date.parse(String(b.created_at)));
  for (const row of payments) {
    const amount = cashNumber(row.amount);
    if (amount === null || amount < 0 || !Number.isFinite(Date.parse(String(row.created_at)))) return null;
    const balance = cashExpected(points[points.length - 1].balance, row.purpose === "refund" ? -amount : amount);
    if (balance === null) return null;
    points.push({ id: String(row.id), label: movementLabel(row), balance, time: cashDate(row.created_at), row });
  }
  return points;
}

export function CashFlow({ shift, transactions, onSelect }: Props) {
  const points = useMemo(() => series(shift, transactions), [shift, transactions]);
  const [selection, setSelection] = useState<string | null>(null);
  if (!points || points.length < 2) return <section className={styles.graph} aria-label="Cash flow">
    <h3>Cash flow</h3>
    <p>{points ? "No paid transactions yet." : "Cash flow unavailable. Check the linked records and refresh the ledger."}</p>
    {points && <strong>Opening cash · {cashMoney(points[0].balance)}</strong>}
  </section>;

  const last = points.length - 1;
  const selected = points.findIndex(point => point.id === selection);
  const index = selected < 0 ? last : selected;
  const current = points[index];
  // Keep touch targets separated even for a full day of payments on a phone.
  const start = Math.max(0, Math.min(index - 2, points.length - 6));
  const range = points.slice(start, start + 6);
  const low = Math.min(...range.map(point => point.balance));
  const span = Math.max(...range.map(point => point.balance)) - low;
  const coords = range.map((point, i) => ({
    x: 100 * i / (range.length - 1), y: span ? 88 - 76 * (point.balance - low) / span : 50,
  }));
  const line = coords.map(({ x, y }, i) => i === 0 ? `M0 ${y}` : `H${x} V${y}`).join(" ");
  const select = (at: number) => setSelection(at === last ? null : points[at].id);

  return <section className={styles.graph} aria-label="Cash flow">
    <div className={styles.head}>
      <h3><ChartNoAxesCombined size={17} aria-hidden /> Cash flow</h3>
      <div>
        <button type="button" aria-label="Previous cash balance" disabled={index === 0} onClick={() => select(index - 1)}><ChevronLeft size={18} /></button>
        <button type="button" aria-label="Next cash balance" disabled={index === last} onClick={() => select(index + 1)}><ChevronRight size={18} /></button>
      </div>
    </div>
    <div className={styles.balance} aria-live="polite" aria-atomic="true">
      <span>{index === last ? "Expected cash" : index === 0 ? "Opening cash" : "Balance after transaction"}</span>
      <strong>{cashMoney(current.balance)}</strong>
    </div>
    <div className={styles.plot} role="group" aria-label="Balances in posting order" onKeyDown={event => {
      const next = { ArrowRight: Math.min(index + 1, last), ArrowLeft: Math.max(index - 1, 0), Home: 0, End: last }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      const graph = event.currentTarget;
      select(next);
      requestAnimationFrame(() => graph.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({ preventScroll: true }));
    }}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
        {[12, 50, 88].map(y => <path key={y} d={`M0 ${y}H100`} stroke="#40607c" strokeDasharray="4 6" vectorEffect="non-scaling-stroke" />)}
        <path d={line + "V100H0Z"} fill="#1b5360" />
        <path d={line} fill="none" stroke="#85e2d1" strokeWidth="3" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      {range.map((point, i) => <button key={point.id} type="button" style={{ left: coords[i].x + "%", top: coords[i].y + "%" }}
        aria-label={`${point.label}, ${point.time}, balance ${cashMoney(point.balance)}`}
        data-refund={point.row?.purpose === "refund"} aria-pressed={index === start + i} tabIndex={index === start + i ? 0 : -1}
        onClick={() => select(start + i)}>{point.row?.purpose === "refund" && <span aria-hidden>−</span>}</button>)}
    </div>
    <div className={styles.legend}><span>{start === 0 ? "Opening" : `Payment #${start}`}</span><span>{start + range.length === points.length ? "Latest" : `Payment #${start + range.length - 1}`}</span></div>
    <div className={styles.readout}>
      <div><strong>{current.label}{current.row && " · " + movementAmount(current.row)}</strong><span>{current.time}</span></div>
      {current.row && onSelect && <button type="button" onClick={() => onSelect(current.id)}>Details <ArrowUpRight size={16} aria-hidden /></button>}
    </div>
  </section>;
}
