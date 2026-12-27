"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { CheckCircle2, ChevronRight } from "lucide-react";
import { peso } from "@/components/folios/folio-dialog";
import { Modal } from "@/components/ui/Modal";
import { needsReason, refundTone, STAGES, type Drawer, type LooseCash, type RefundTrack } from "@/lib/cash-review";
import { userMessage } from "@/lib/errors";

export type ReviewItem = { kind: "drawer"; row: Drawer } | { kind: "cash"; row: LooseCash } | { kind: "refund"; row: RefundTrack };
const zone = { timeZone: "Asia/Manila" } as const;
export const dateOf = (at: string) => new Date(at).toLocaleDateString("en-PH", { month: "short", day: "numeric", ...zone });
const timeOf = (at: string) => new Date(at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", ...zone });
export const hours = ({ openedAt, closedAt }: Drawer) => dateOf(openedAt) === dateOf(closedAt) ? `${dateOf(closedAt)}, ${timeOf(openedAt)} to ${timeOf(closedAt)}` : `${dateOf(openedAt)}, ${timeOf(openedAt)} to ${dateOf(closedAt)}, ${timeOf(closedAt)}`;
export const offBy = ({ difference }: Pick<Drawer, "difference">) => difference === null ? "No count saved" : difference ? `${peso(difference)} ${difference < 0 ? "short" : "over"}` : "Exact";
export const stageName = (refund: RefundTrack) => STAGES.find(([stage]) => stage === refund.stage)![1];
export const possessive = (name: string) => `${name}'s`;

const STEP = { unsent: 0, back: 1, sent: 1, accepted: 2, paid: 3 };
export function RefundSteps({ refund }: { refund: RefundTrack }) {
  return <span className="hc-steps" data-key={refundTone(refund)} role="img" aria-label={stageName(refund)}>{[1, 2, 3].map(step => <i key={step} data-on={step <= STEP[refund.stage] || undefined} />)}</span>;
}
export function Tile({ tone, mark, name, value, about, quiet, onOpen }: { tone: string; quiet?: boolean; mark: string; name: string; value: string; about: string; onOpen: () => void }) {
  return <button className="hc-item" data-key={tone} data-quiet={quiet || undefined} aria-label={`${name}, ${mark}, ${value}, ${about}`} onClick={onOpen}>
    <b>{mark}</b><span>{name}{quiet && <small> · Reviewed</small>}</span><strong>{value}</strong><ChevronRight size={15} aria-hidden />
  </button>;
}
const Line = ({ name, value, sum }: { name: string; value: string; sum?: boolean }) => <li data-sum={sum || undefined}><span>{name}</span><b>{value}</b></li>;
const Said = ({ who, children }: { who: string; children: ReactNode }) => <div className="hs-note hc-said"><span>{who}</span><p>{children}</p></div>;

/** One drawer, one old cash payment or one refund. Only the first two can be saved here. */
export function ReviewDialog({ item, canReview, readOnly = "Ask the Owner or the assigned day-close Manager to review this.", retry, save, next, onClose }: { item: ReviewItem; canReview: boolean; readOnly?: string; retry?: () => void; save: (item: ReviewItem, note: string) => Promise<string>; next?: () => void; onClose: () => void }) {
  const [note, setNote] = useState(item.kind === "cash" ? item.row.note : "");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState("");
  const [error, setError] = useState("");
  const top = useRef<HTMLDivElement>(null), field = useRef<HTMLTextAreaElement>(null);
  // The save button goes away after saving, so the keyboard moves to the result.
  useEffect(() => { if (saved) top.current?.focus(); }, [saved]);
  const { kind, row } = item, open = canReview && !saved && (kind === "cash" || kind === "drawer" && !row.reviewed);
  const required = kind === "cash" || kind === "drawer" && needsReason(row);
  const wrong = required && note.trim().length < 3 ? "Write what you found first." : "";

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !open) return;
    setTried(true);
    if (wrong) { field.current?.focus(); return; }
    setBusy(true); setError("");
    try { setSaved(await save(item, note.trim())); }
    catch (problem) { setError(userMessage(problem, "Save unavailable. Keep your entries and retry.")); }
    finally { setBusy(false); }
  }
  const title = kind === "drawer" ? `${possessive(row.who)} drawer` : kind === "cash" ? "Cash with no drawer" : `${possessive(row.guest)} refund`;
  const about = kind === "drawer" ? hours(row) : kind === "cash" ? `${row.guest}, booking ${row.booking}` : `Booking ${row.booking}`;

  return <Modal isOpen onClose={() => { if (!busy) onClose(); }} title={title} description={about} className="staff-task-dialog ax-dialog hs-dialog hc-dialog"
    aside={kind === "drawer" ? <>
      <h3>{row.difference === null ? "The count is missing" : row.difference < 0 ? "Less cash than expected" : row.difference > 0 ? "More cash than expected" : "The count matches"}</h3>
      <p className="modal-aside-value">{offBy(row)}</p>
      <p>{row.reviewed ? `Reviewed${row.reviewer ? ` by ${row.reviewer}` : ""}` : "Review keeps the original count and difference."}</p>
    </> : kind === "cash" ? <>
      <h3>{row.refund ? "Cash refund" : "Cash payment"} on {dateOf(row.at)}</h3>
      <p className="modal-aside-value">{peso(row.amount)}</p>
      <p>Recorded without a drawer.</p>
    </> : <>
      <h3>{stageName(row)}</h3>
      <p className="modal-aside-value">{peso(row.amount)}</p>
      <RefundSteps refund={row} />
      <p>{{ back: "Finance did not pay this. The Owner settles it with Finance.", unsent: "This refund has no Finance record yet. Tell the Owner.", sent: "Finance has not accepted this yet.", accepted: "Finance accepted this and has not paid it yet.", paid: "The guest's refund is paid." }[row.stage]}</p>
    </>}
    footer={open ? <div className="staff-task-actions hr-foot"><button type="submit" form="hc-form" className="btn btn-accent" disabled={busy}>{busy ? "Saving…" : kind === "drawer" ? "Finish review" : "Save note"}</button></div>
      : saved ? <div className="staff-task-actions hr-foot">{next ? <><button type="button" className="btn btn-soft" onClick={onClose}>Done</button><button type="button" className="btn btn-accent" onClick={next}>Review next drawer</button></> : <button type="button" className="btn btn-accent" onClick={onClose}>Done</button>}</div> : undefined}>
    <div className="hs-form hr-form hf-form hc-form" ref={top} tabIndex={-1}>
      {saved && <p className="hs-note hf-saved" role="status"><CheckCircle2 size={19} aria-hidden />{saved}</p>}
      {kind === "drawer" && <>
        <ul className="hf-bill" aria-label="Drawer"><Line name="Started with" value={peso(row.opening)} /><Line name="Cash received" value={`+${peso(row.received)}`} />{row.refunded > 0 && <Line name="Cash refunded" value={`-${peso(row.refunded)}`} />}
          {row.other !== 0 && <Line name="Other changes" value={`${row.other < 0 ? "-" : "+"}${peso(row.other)}`} />}
          <Line sum name="Should be in the drawer" value={row.expected === null ? "Not saved" : peso(row.expected)} /><Line name="Cashier counted" value={row.counted === null ? "Not saved" : peso(row.counted)} /></ul>
        {row.cashierNote && <Said who={`${row.who} wrote`}>{row.cashierNote}</Said>}
        {row.reviewed && row.reviewNote && <Said who="Review note">{row.reviewNote}</Said>}
      </>}
      {kind === "cash" && <>
        {row.reference && <ul className="hf-bill" aria-label="Payment"><Line name="Reference" value={row.reference} /></ul>}
        {!open && row.note && <Said who="Note">{row.note}</Said>}
      </>}
      {kind === "refund" && <>
        {row.note && <Said who="Note from Finance">{row.note}</Said>}
        <ul className="hf-bill" aria-label="Refund"><Line name={{ back: "Returned on", unsent: "Requested on", sent: "Sent on", accepted: "Accepted on", paid: "Paid on" }[row.stage]} value={dateOf(row.at)} /><Line name="Basis" value={row.exception ? "Approved exception" : "Hotel refund policy"} />{row.reference && <Line name="Finance reference" value={row.reference} />}</ul>
        {row.reason && <Said who="Reason for the refund">{row.reason}</Said>}
      </>}
      {open && <form id="hc-form" onSubmit={event => void submit(event)} noValidate>
        <label className="hs-field">{required ? "What did you find?" : "What did you find? (optional)"}<textarea ref={field} rows={3} aria-label="What did you find?" value={note} maxLength={kind === "cash" ? 1000 : 400} disabled={busy} placeholder={kind === "cash" ? "Example: receipt found in the October 12 envelope" : "Example: matched the receipts, change was given twice"}
          aria-invalid={tried && Boolean(wrong) || undefined} aria-describedby={tried && wrong ? "hc-note-error" : undefined} onChange={event => setNote(event.target.value)} />{tried && wrong && <span id="hc-note-error" role="alert">{wrong}</span>}</label>
        {kind === "cash" && <p className="hs-note">A note does not change the payment or any drawer.</p>}
        {error && <p className="hs-note hr-error" role="alert">{error}</p>}
      </form>}
      {!canReview && !saved && kind !== "refund" && !(kind === "drawer" && row.reviewed) && <div className="hs-note" role="status">{readOnly}
        {retry && <button type="button" className="btn btn-soft" onClick={retry}>Refresh</button>}</div>}
    </div></Modal>;
}
