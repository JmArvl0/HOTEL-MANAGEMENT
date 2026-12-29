"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { ArrowRight, ChevronRight, CircleCheck, Coins } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { formatPeso, formatStayDate, fromCentavos, toCentavos } from "@/lib/format";
import { POINTS_TO_PESO } from "@/lib/loyalty";
import "./loyalty-redemption.css";

type Bill = { id: string; reference: string; balance: number };
type Stay = Bill & { room: string; checkIn: string; checkOut: string; current: boolean };
type Offer = { points: number; stays: Stay[] };
type Result = { creditAmount: number; remainingPoints: number; folioBalance: number };

const count = (value: number) => value.toLocaleString("en-PH");
const cap = (points: number, balance: number) => Math.min(Math.floor(points), Math.floor(balance / POINTS_TO_PESO), 1000000);

// The card requests eligible bills only when opened. In the reservation view the
// server has already chosen an invoice, so both paths can share one confirmation.
export function RewardsRedemptionDialog({ onClose }: { onClose: () => void }) {
  const [offer, setOffer] = useState<Offer | null>(null);
  const [stay, choose] = useState<Stay | null>(null);
  const [error, fail] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const res = await fetchPublic("/api/account/loyalty?view=redemption", { cache: "no-store", signal: controller.signal });
        const { data } = await readResponse(res);
        if (!res.ok || !Array.isArray(data?.stays)) throw new Error();
        if (!controller.signal.aborted) setOffer(data);
      } catch {
        if (!controller.signal.aborted) fail("Unable to load your bills. Try again.");
      }
    }
    void load();
    return () => controller.abort();
  }, [retry]);

  const selected = stay ?? (offer?.stays.length === 1 ? offer.stays[0] : null);
  if (selected && offer) return (
    <CreditDialog points={offer.points} bill={selected} onClose={onClose}
      changeStay={offer.stays.length > 1 ? () => choose(null) : undefined} />
  );
  return (
    <Modal isOpen title={offer?.stays.length ? "Choose a stay" : "Use points"} onClose={onClose} className="rw-credit-dialog"
      footer={<>
        <button type="button" className="btn btn-soft" onClick={onClose}>Close</button>
        {error && <button type="button" className="btn btn-accent" onClick={() => { fail(""); setRetry(retry + 1); }}>Try again</button>}
        {offer && !offer.stays.length && <Link className="btn btn-accent" href="/account/payments">View bills</Link>}
      </>}>
      {error ? <p role="alert">{error}</p> : !offer ? <p role="status">Checking open bills…</p>
        : !offer.stays.length ? <p role="status">{offer.points < 1 ? "There are no points available." :
          "No eligible bill yet. Use points on a confirmed or checked-in stay with at least " + formatPeso(POINTS_TO_PESO) + " left to pay."}</p>
          : offer.stays.map(row => (
            <button type="button" className="rw-stay" key={row.id} onClick={() => choose(row)}>
              <span><strong>{row.room || "Stay"} · {row.reference}</strong>
                <small>{formatStayDate(row.checkIn)} – {formatStayDate(row.checkOut)}</small>
                <small>{row.current ? "Checked in" : "Confirmed"}</small>
              </span>
              <b>{formatPeso(row.balance)}</b><ChevronRight size={16} />
            </button>
          ))}
    </Modal>
  );
}

function CreditDialog({ points, bill, onClose, changeStay }: {
  points: number; bill: Bill; onClose: () => void; changeStay?: () => void;
}) {
  const [amount, change] = useState("");
  const [key, confirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [unconfirmed, flag] = useState(false);
  const [result, finish] = useState<Result | null>(null);
  const input = useId();
  const max = cap(points, bill.balance);
  const value = Number(amount);
  const valid = Number.isInteger(value) && value > 0 && value <= max;
  const credit = result?.creditAmount ?? (valid ? value * POINTS_TO_PESO : 0);
  const balance = result?.folioBalance ?? fromCentavos(toCentavos(bill.balance) - toCentavos(credit));
  const refresh = () => window.location.reload();
  const close = result || unconfirmed ? refresh : onClose;

  async function redeem() {
    if (!valid || !key || busy || result || unconfirmed) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetchPublic("/api/account/loyalty/redeem", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reservationId: bill.id, points: value, idempotencyKey: key }),
      });
      const body = await readResponse(res);
      if (body.outcome === "unknown" || (res.ok && !body.data)) {
        flag(true);
        return;
      }
      if (!res.ok) {
        setError(body.message || body.error || "Unable to redeem points.");
        return;
      }
      finish(body.data);
    } catch {
      flag(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal isOpen className="rw-credit-dialog" onClose={close} confirmDiscard={false}
      closeOnEscape={!busy} showCloseButton={!busy} closeOnOverlayClick={!busy}
      title={result ? "Points applied" : unconfirmed ? "Check your bill" : key ? "Apply " + count(value) + " pts?" : "Use points"}
      description={"Reservation " + bill.reference}
      footer={result || unconfirmed ? <>
        <button className="btn btn-soft" type="button" onClick={refresh}>{result ? "Done" : "Refresh"}</button>
        <Link className="btn btn-accent" href={"/account/payments?q=" + encodeURIComponent(bill.reference)}>View bill <ArrowRight size={16} /></Link>
      </> : <>
        <button type="button" className="btn btn-soft" disabled={busy}
          onClick={key ? () => { confirm(""); setError(""); } : changeStay || onClose}>
          {key ? "Edit" : changeStay ? "Change stay" : "Cancel"}
        </button>
        <button type="button" className="btn btn-accent" disabled={!valid || busy}
          onClick={key ? redeem : () => confirm(crypto.randomUUID())}>
          {busy ? "Applying…" : key ? "Apply " + count(value) + " pts" : "Review credit"}
        </button>
      </>}>
      <div className="rw-use">
        {result ? <div className="rw-credit-done" role="status"><CircleCheck size={24} />
          {formatPeso(credit)} credited to this bill</div>
          : unconfirmed ? <p role="alert">We couldn’t confirm this credit. Check your bill and points before trying again.</p>
          : !key ? <>
            <div className="rw-available"><strong>{count(points)} pts available</strong><span>1 point = {formatPeso(POINTS_TO_PESO)}</span></div>
            <div className="rw-amount">
              <label htmlFor={input}>Points to use</label>
              <input type="number" id={input} min={1} max={max} step={1} value={amount} placeholder="0" inputMode="numeric"
                aria-invalid={amount !== "" && !valid} aria-describedby={input + "-hint"} onChange={event => change(event.target.value)} />
              <button type="button" disabled={value === max} onClick={() => change(String(max))}>Use max</button>
            </div>
            <small id={input + "-hint"} role={amount !== "" && !valid ? "alert" : undefined}>Use 1 to {count(max)} whole points.</small>
            <input aria-label="Choose points" aria-valuetext={(valid ? count(value) : 0) + " points"} type="range" min={0} max={max} step={1}
              value={valid ? value : 0} onChange={event => change(event.target.value === "0" ? "" : event.target.value)} />
          </> : <p>Use {count(value)} points on this stay?</p>}
        {!unconfirmed && <dl className="rw-credit-lines" aria-live="polite">
          <div><dt>Balance before credit</dt><dd>{formatPeso(bill.balance)}</dd></div>
          <div><dt>Rewards credit</dt><dd>{credit > 0 ? "−" : ""}{formatPeso(credit)}</dd></div>
          <div><dt>Points left</dt><dd>{count(result?.remainingPoints ?? (points - (valid ? value : 0)))}</dd></div>
          <div><dt>Remaining bill</dt><dd>{formatPeso(balance)}</dd></div>
        </dl>}
        {error && <p role="alert">{error}</p>}
      </div>
    </Modal>
  );
}

export default function LoyaltyRedemptionSelector({ reservationId, reference, folioBalance }: {
  reservationId: string; reference?: string; folioBalance: number;
}) {
  const [points, setPoints] = useState(0);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!(folioBalance >= POINTS_TO_PESO)) return;
    const controller = new AbortController();
    fetchPublic("/api/account/loyalty", { cache: "no-store", signal: controller.signal })
      .then(async res => ({ ok: res.ok, body: await readResponse(res) }))
      .then(({ ok, body }) => { if (!controller.signal.aborted && ok) setPoints(Number(body.data?.points ?? 0)); })
      .catch(() => {});
    return () => controller.abort();
  }, [folioBalance]);
  const max = cap(points, folioBalance);
  if (!(max > 0)) return null;
  return (
    <section className="rw-redemption" aria-label="Redeem rewards points">
      <Coins size={23} />
      <div><h3>Haven Rewards</h3><p>{count(points)} pts · Up to {formatPeso(max * POINTS_TO_PESO)} off this bill</p></div>
      <button type="button" className="btn btn-accent" aria-haspopup="dialog" onClick={() => setOpen(true)}>Use points <ArrowRight size={16} /></button>
      {open && <CreditDialog points={points} bill={{ id: reservationId, reference: reference || reservationId, balance: folioBalance }}
        onClose={() => setOpen(false)} />}
    </section>
  );
}
