"use client";

import { useState } from "react";
import { CheckCircle2, History, ReceiptText } from "lucide-react";
import { chargeLeft, type Folio, type FolioFix } from "@/lib/folios";
import { formatPaymentSubmittedAt } from "@/lib/payment-display";
import styles from "./corrections.module.css";

const amount = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });
export const exact = (value: number) => amount.format(value);
export const signed = (value: number) => (value < 0 ? "−" : "+") + exact(Math.abs(value));
type Entries = Pick<Folio, "charges" | "fixes">;
export const FIX_NAME: Record<string, string> = { reversal: "Charge reversal", credit: "Credit", write_off: "Written off", adjustment: "Adjustment" };

export function fixTitle(folio: Entries, fix: FolioFix) {
  const charge = fix.chargeId && folio.charges.find(item => item.id === fix.chargeId);
  return charge ? charge.name + " reversal" : fix.kind === "adjustment" ? fix.amount < 0 ? "Amount taken off" : "Amount added" : FIX_NAME[fix.kind] ?? "Correction";
}

/** Posted entries don't carry historical balances. Show the exact signed change and its original item. */
export function CorrectionJournal({ folio, initial }: { folio: Entries; initial?: string }) {
  const [filter, setFilter] = useState("");
  const [picked, setPicked] = useState(initial);
  const kinds = [...new Set(folio.fixes.map(entry => entry.kind))];
  const rows = folio.fixes.filter(fix => !filter || filter === fix.kind).sort((a, b) => b.at.localeCompare(a.at));
  const entry = rows.find(fix => fix.id === picked) ?? rows[0];
  const original = entry?.chargeId && folio.charges.find(item => item.id === entry.chargeId);
  if (!folio.fixes.length) return <p className={styles.note}>No corrections recorded.</p>;
  return <section className={styles.pane} aria-label="Correction journal">
    <div className={styles.journal}>
      <div className={styles.picks}>
        <h3><History size={18} aria-hidden />Correction history</h3>
        {kinds.length > 1 && <select aria-label="Filter corrections" value={filter} onChange={e => setFilter(e.target.value)}>
          <option value="">All corrections</option>
          {kinds.map(k => <option key={k} value={k}>{FIX_NAME[k] ?? k.replaceAll("_", " ")}</option>)}
        </select>}
        <div className={styles.scroll}>{rows.map(fix =>
          <button key={fix.id} type="button" aria-pressed={entry.id === fix.id} onClick={() => setPicked(fix.id)}>
            <span><small>{formatPaymentSubmittedAt(fix.at)}</small>{fixTitle(folio, fix)}</span>
            <b>{signed(fix.amount)}</b>
          </button>)}</div>
      </div>
      {entry && <div className={styles.detail} aria-live="polite">
        <h3>{fixTitle(folio, entry)}</h3>
        <span className={styles.stamp}><CheckCircle2 size={16} aria-hidden />Posted · {formatPaymentSubmittedAt(entry.at)}</span>
        <strong className={styles.impact}>{signed(entry.amount)}</strong>
        {entry.reason && <div className={styles.note}><b>Reason</b><p>{entry.reason}</p></div>}
        {original && <details key={entry.id} className={styles.source}>
          <summary><ReceiptText size={16} aria-hidden /> Original charge</summary>
          <div className={styles.line}><span>{original.name}</span><b>{exact(original.amount)}</b></div>
          <div className={styles.line}><span>Reversed to date</span><b>{exact(original.removed)}</b></div>
          <div className={styles.line}><span>Remaining</span><b>{exact(chargeLeft(original))}</b></div>
        </details>}
      </div>}
    </div>
  </section>;
}
