import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, X } from "lucide-react";
import { formatPeso, fromCentavos, toCentavos } from "@/lib/format";
import { publicDepositEstimate, type PublicBookingInformation } from "@/lib/public-booking-information";
import { nightsOf, plural, rangeLabel, stayQuery, type PublicStay } from "@/lib/stay-label";
import { closeSheet, Sheet } from "./stay-editor";

export type PolicyRate = { id: string; name: string; rate: number; capacity: number };

export function PolicyEstimate({ kind, deposit, rates, stay, cancelLabel, percent, timeline, onClose }: {
  kind: "payment" | "refund";
  deposit: PublicBookingInformation["deposit"];
  rates: PolicyRate[];
  stay: PublicStay | null;
  cancelLabel: string;
  percent: number;
  timeline: ReactNode;
  onClose: () => void;
}) {
  const refund = kind === "refund";
  const title = refund ? "Estimate your refund" : "Estimate your payment";
  const nights = stay ? nightsOf(stay) : 1;
  const eligible = rates.filter(rate => rate.capacity >= (stay?.guests ?? 1) && rate.rate > 0);
  const [selection, setSelection] = useState(deposit.enabled && eligible.length ? eligible[0].id : "enter");
  const [input, setInput] = useState("");
  const room = eligible.find(rate => rate.id === selection);
  const entered = /^\d{1,10}(\.\d{1,2})?$/.test(input.trim()) && Number(input) > 0 ? Number(input) : null;
  const total = room ? fromCentavos(toCentavos(room.rate) * nights) : entered;
  const paid = refund && !room ? entered : total === null ? null : publicDepositEstimate(total, deposit);
  const back = paid === null ? null : fromCentavos(Math.round(toCentavos(paid) * Math.round(percent * 100) / 10000));
  const roomsHref = stay ? "/booking/search?" + stayQuery(stay) : "/booking/search";
  return <Sheet className="bp-estimate" label={title} onClose={onClose}>
    <div className="bp-window">
      <header className="public-sheet-head">
        <div><h2>{title}</h2>
          {stay && <p>{rangeLabel(stay)} · {plural(nights, "night")} · {plural(stay.guests, "guest")}</p>}
        </div>
        <button type="button" className="public-icon" onClick={closeSheet} aria-label="Close estimate"><X size={20} /></button>
      </header>
      <div className="bp-body">
        {deposit.enabled && eligible.length > 0 && <label>
          Estimate from
          <select value={selection} onChange={event => setSelection(event.target.value)}>
            {eligible.map(rate => <option key={rate.id} value={rate.id}>{rate.name} · {formatPeso(rate.rate)} / night</option>)}
            <option value="enter">{refund ? "My verified deposit" : "My room total"}</option>
          </select>
        </label>}
        {room ? <p className="bp-note">Base rate for {plural(nights, "night")}. Offers and date-specific prices may change the total.</p> :
          <label>{refund ? "Verified deposit paid (PHP)" : "Total room price (PHP)"}
            <input type="text" inputMode="decimal" value={input} onChange={e => setInput(e.target.value)} placeholder="0.00"
              aria-invalid={!!input && !entered} aria-describedby={input && !entered ? "bp-error" : undefined} />
            {input && !entered && <span id="bp-error" role="alert">Enter a positive amount with up to two decimal places.</span>}
          </label>}
        {refund && <>
          <div className="bp-outcome" aria-live="polite">
            <span>{cancelLabel}</span><strong>{back === null ? "—" : formatPeso(back)}</strong>
            <small>{percent}% of the verified deposit</small>
          </div>
          {timeline}
        </>}
        {paid !== null && <dl className="bp-amounts" aria-live="polite">
          {(room || !refund) && total !== null && <div><dt>Room total</dt><dd>{formatPeso(total)}</dd></div>}
          <div><dt>{refund && !room ? "Deposit paid" : "Deposit required"}</dt><dd>{formatPeso(paid)}</dd></div>
          {refund && back !== null ? <div><dt>Hotel keeps</dt><dd>{formatPeso(fromCentavos(toCentavos(paid) - toCentavos(back)))}</dd></div>
            : total !== null && <div><dt>Remaining balance</dt><dd>{formatPeso(fromCentavos(toCentavos(total) - toCentavos(paid)))}</dd></div>}
        </dl>}
        <p className="bp-note">{refund ? "The hotel reviews your verified deposit and the policy saved with your booking before processing a refund."
          : `Pay within ${plural(deposit.holdMinutes, "minute")} after submitting guest details. Confirmation follows payment verification.`}</p>
      </div>
      <footer className="bp-row">
        <button type="button" className="bp-link" onClick={closeSheet}>Back to policy</button>
        <Link href={roomsHref} className="bp-action" onClick={closeSheet}>Check rooms <ArrowRight size={16} /></Link>
      </footer>
    </div>
  </Sheet>;
}
