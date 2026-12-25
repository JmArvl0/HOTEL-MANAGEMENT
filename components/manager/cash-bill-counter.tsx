import { Minus, Plus } from "lucide-react";
import { cashMoney } from "@/lib/cash-shift-display";

const BILLS = [1000, 500, 200, 100, 50, 20, 10, 5, 1, 0.25];
const MAX_PIECES = 9999;
export type BillCount = Record<string, number>;

/** The total of the counted pieces, or an empty string while nothing is counted. */
export function billTotal(pieces: BillCount) {
  const centavos = BILLS.reduce((sum, bill) => sum + Math.round(bill * 100) * (pieces[bill] ?? 0), 0);
  return centavos ? String(centavos / 100) : "";
}

const billName = (bill: number) => bill < 1 ? `${bill * 100}¢` : `₱${bill.toLocaleString("en-PH")}`;

/** Count by piece. HAVEN adds it up; only the total is saved. */
export function CashBillCounter({ pieces, disabled, onChange }: { pieces: BillCount; disabled: boolean; onChange: (pieces: BillCount) => void }) {
  const set = (bill: number, count: number) => onChange({ ...pieces, [bill]: Math.min(MAX_PIECES, Math.max(0, Math.trunc(count) || 0)) });
  return <ul className="cash-bills" aria-label="Count by bill and coin">
    {BILLS.map(bill => {
      const count = pieces[bill] ?? 0;
      const name = billName(bill);
      return <li key={bill}>
        <b>{name}</b>
        <button type="button" disabled={disabled || !count} aria-label={`One less ${name}`} onClick={() => set(bill, count - 1)}><Minus size={17} aria-hidden="true" /></button>
        <input type="number" inputMode="numeric" min="0" max={MAX_PIECES} step="1" placeholder="0" aria-label={`Pieces of ${name}`}
          disabled={disabled} value={count || ""} onChange={event => set(bill, Number(event.target.value))} />
        <button type="button" disabled={disabled} aria-label={`One more ${name}`} onClick={() => set(bill, count + 1)}><Plus size={17} aria-hidden="true" /></button>
        <span>{count ? cashMoney(bill * count) : ""}</span>
      </li>;
    })}
  </ul>;
}
