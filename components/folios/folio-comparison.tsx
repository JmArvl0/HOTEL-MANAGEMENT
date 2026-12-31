"use client";

import { ArrowRight, ChevronRight, CircleCheck, ReceiptText } from "lucide-react";
import { chargeLeft, type Folio, type FolioCharge } from "@/lib/folios";
import { exact, fixTitle, signed } from "./correction-journal";
import styles from "./corrections.module.css";

type Balance = Pick<Folio, "due" | "credit">;
const total = ({ due, credit }: Balance) => due || credit;
const label = ({ due, credit }: Balance) => due ? "Amount due" : credit ? "Guest credit" : "Settled";

export function BalanceCompare({ before, after, change, name }: {
  before: Folio; after: Balance | null; change: number | null; name: string;
}) {
  const scale = Math.max(total(before), after ? total(after) : 0, 1);
  return <div className={styles.compare}>
    <h3>Balance impact</h3>
    <div className={styles.mirror} data-large={scale >= 100000} aria-live="polite" aria-atomic="true">
      <div><small>Current</small><b>{exact(total(before))}</b><span>{label(before)}</span></div>
      <span className={styles.arrow}><ArrowRight size={17} aria-hidden /></span>
      <div><small>Preview</small><b>{after ? exact(total(after)) : "—"}</b><span>{after ? label(after) : "Check amount"}</span></div>
    </div>
    {after && <div className={styles.bars} aria-hidden="true">
      <span>Current</span><div><i style={{ width: total(before) / scale * 100 + "%" }} /></div>
      <span>Preview</span><div><i style={{ width: total(after) / scale * 100 + "%" }} /></div>
    </div>}
    <div>
      <div className={styles.line}><span>Folio total</span><b>{exact(before.total)}</b></div>
      <div className={styles.line}><span>Paid</span><b>{before.paid ? "−" : ""}{exact(before.paid)}</b></div>
      <div className={styles.sum}><span>{name}</span><b>{change == null ? "—" : signed(change)}</b></div>
    </div>
    {after && after.credit > before.credit && <p className={styles.note}>The credit stays on the folio. Any refund goes through Finance.</p>}
  </div>;
}

export function FolioReceipt({ folio, choose, chosen, inspect }: {
  folio: Folio; choose?: (charge: FolioCharge) => void; chosen?: string; inspect: (id: string) => void;
}) {
  return <div className={styles.receipt} role="group" aria-label="Itemized folio">
    {!!folio.booking && <div className={styles.line}><span>{folio.booking > 0 ? "Room and booking" : "Other changes"}</span><b>{exact(folio.booking)}</b></div>}
    {folio.charges.map(charge => {
      const left = chargeLeft(charge);
      const entry = <><ReceiptText size={17} aria-hidden /><span>{charge.name}
        {!!charge.removed && <small>{left ? exact(left) + " remaining" : "Fully reversed"}</small>}</span><b>{exact(charge.amount)}</b></>;
      return left && choose ? <button type="button" className={styles.pick} aria-pressed={chosen === charge.id} key={charge.id} onClick={() => choose(charge)}>
        {entry}{chosen === charge.id ? <CircleCheck size={17} aria-hidden /> : <ChevronRight size={16} aria-hidden />}</button>
        : <div key={charge.id} className={styles.line}>{entry}</div>;
    })}
    {folio.fixes.map(fix => <button type="button" className={styles.pick} key={fix.id} onClick={() => inspect(fix.id)}>
      <span>{fixTitle(folio, fix)}{fix.reason && <small>{fix.reason}</small>}</span><b>{signed(fix.amount)}</b><ChevronRight size={16} aria-hidden /></button>)}
    <div className={styles.sum}><span>Folio total</span><b>{exact(folio.total)}</b></div>
    <div className={styles.line}><span>Paid</span><b>{folio.paid ? "−" : ""}{exact(folio.paid)}</b></div>
    <div className={styles.sum}><strong>{label(folio)}</strong><strong>{exact(total(folio))}</strong></div>
  </div>;
}
