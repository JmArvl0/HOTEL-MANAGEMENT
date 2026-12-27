"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { CheckCircle2 } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { SideSlip } from "@/components/ui/modal-parts";
import { RoomNights } from "@/components/folios/room-nights";
import { userMessage } from "@/lib/errors";
import { balanceAfter, chargeLeft, fixKinds, fixRequest, folioTone, mostFor, readAmount, type FixKind, type Folio } from "@/lib/folios";

export const peso = (value: number) => "₱" + Math.abs(value).toLocaleString("en-PH", { minimumFractionDigits: value % 1 ? 2 : 0, maximumFractionDigits: 2 });
export const standing = ({ due, credit }: { due: number; credit: number }) => due ? `${peso(due)} due` : credit ? `${peso(credit)} credit` : "Settled";
// Replayed reversals may omit credit. Only claim settlement with a complete pair.
export function correctionSummary(saved?: { folioBalance?: number; folioCredit?: number }) {
  const due = saved?.folioBalance, credit = saved?.folioCredit;
  if (due == null || credit == null || !Number.isFinite(due) || !Number.isFinite(credit) || due < 0 || credit < 0) {
    return "Correction saved. Check the latest balance.";
  }
  return "Correction saved. Balance now: " + standing({ due, credit }) + ".";
}
export const FIX_NAME: Record<string, string> = { reversal: "Charge removed", credit: "Credit", write_off: "Written off", adjustment: "Adjustment" };
export const signedPeso = (value: number) => `${value < 0 ? "-" : "+"}${peso(value)}`;
export const day = (value: string) => new Date(value.length === 10 ? `${value}T00:00:00Z` : value).toLocaleDateString("en-PH", { month: "short", day: "numeric", timeZone: value.length === 10 ? "UTC" : "Asia/Manila" });
export const placeOf = (folio: Folio) => folio.room ? `Room ${folio.room}` : "No room yet";

export function stayText(folio: Folio) {
  if (!folio.stay) return "Stay details not found";
  const { status, checkIn, checkOut } = folio.stay;
  if (status === "checked_out") return `Left, booked ${day(checkIn)} to ${day(checkOut)}`;
  if (status === "cancelled") return "Cancelled booking";
  if (status === "no_show") return `Did not arrive on ${day(checkIn)}`;
  if (folio.missed) return `Was due to arrive ${day(checkIn)}, booked until ${day(checkOut)}`;
  if (folio.when === "upcoming") return `Arrives ${day(checkIn)}, leaves ${day(checkOut)}`;
  return folio.overstay ? `Was due to leave ${day(checkOut)}` : `${folio.when === "today" ? "Leaves today" : folio.when === "tomorrow" ? "Leaves tomorrow" : `Leaves ${day(checkOut)}`}, arrived ${day(checkIn)}`;
}
const KIND: Record<FixKind, [string, string]> = {
  charge: ["Remove a charge", "A charge is wrong or was posted twice"], credit: ["Give a credit", "Make up for a problem during the stay"],
  add: ["Add an amount", "Something was missed on the folio"], off: ["Write off", "The hotel will not collect this balance"],
};
type FixDraft = { kind?: FixKind; chargeId: string; text: string };
const NO_DRAFT: FixDraft = { chargeId: "", text: "" };
/** The balance once this correction is saved, or null while it is incomplete or too large. */
function afterFix(folio: Folio, { kind, chargeId, text }: FixDraft) {
  const amount = readAmount(text);
  return kind && amount !== null && amount <= mostFor(folio, kind, folio.charges.find(item => item.id === chargeId)) ? balanceAfter(folio, kind, amount) : null;
}
type Save = (folio: Folio, request: ReturnType<typeof fixRequest>, key: string) => Promise<string>;

export function PayBar({ folio }: { folio: Folio }) {
  const applied = Math.min(folio.paid, folio.total), all = Math.max(folio.total, folio.paid);
  return <span className="hf-pay" role="img" aria-label={`${peso(applied)} paid of ${peso(folio.total)}`}>{all > 0 && <>
    {applied > 0 && <i data-key="ok" style={{ flex: applied / all }} />}{folio.due > 0 && <i data-key={folioTone(folio)} style={{ flex: folio.due / all }} />}{folio.credit > 0 && <i data-key="held" style={{ flex: folio.credit / all }} />}</>}</span>;
}

/** One folio: what is on it, what is left to pay and a guided correction. */
export function FolioDialog({ folio, stay, limit, canFix, readOnly = "Ask the Owner or the assigned day-close Manager to correct this folio.", save, onClose, startFix = false, retryRead }: {
  startFix?: boolean; folio: Folio; stay: string; limit: number; canFix: boolean; readOnly?: string; save: Save; onClose: () => void;
  retryRead?: { refresh: () => Promise<void>; loading: boolean };
}) {
  const [fixing, setFixing] = useState(startFix && canFix);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState(NO_DRAFT);
  const [saved, setSaved] = useState("");
  const top = useRef<HTMLDivElement>(null), started = useRef(false);
  // Moving between the folio and its form keeps the keyboard inside the dialog.
  useEffect(() => { if (started.current) top.current?.focus(); started.current = true; }, [fixing]);
  const place = placeOf(folio);
  const kinds = fixKinds(folio);
  const after = fixing ? afterFix(folio, draft) : null, amount = readAmount(draft.text);

  return <Modal isOpen onClose={() => { if (!busy) onClose(); }} title={fixing ? "Correct this folio" : folio.guest} description={fixing ? `${folio.guest}, ${place}` : `${place}. ${stay}`} className="staff-task-dialog ax-dialog hs-dialog hf-dialog"
    aside={fixing ? <>
      <h3>The folio after this</h3>
      <SideSlip title={folio.guest} sub={place} lines={[{ label: "Now", value: standing(folio) },
        { label: draft.kind ? KIND[draft.kind][0] : "Correction", value: after && amount !== null ? `${draft.kind === "add" ? "+" : "-"}${peso(amount)}` : "–", hot: true }]}
        total={["After this", after ? standing(after) : "–"]} />
      <p>This is saved as a new line. Nothing is overwritten.</p>
    </> : <>
      <h3>{folio.credit ? "Guest credit" : folio.when === "upcoming" ? "Remaining on stay" : folio.due ? "Balance due" : "Balance"}</h3>
      <p className="modal-aside-value">{folio.credit ? peso(folio.credit) : folio.due ? peso(folio.due) : "Settled"}</p>
      <PayBar folio={folio} />
      <p>{folio.closed ? "This folio is cancelled and cannot be changed." : folio.credit ? "The guest paid more than the folio total. Refunds go through Finance." : folio.when === "upcoming" ? stay : folio.due ? "Front Desk collects the payment." : "Nothing left to collect."}</p>
    </>}
    footer={fixing ? <div className="staff-task-actions hr-foot"><button type="button" className="btn btn-soft" disabled={busy} onClick={() => { setFixing(false); setDraft(NO_DRAFT); }}>Back to folio</button><button type="submit" form="hf-form" className="btn btn-accent" disabled={!canFix || busy || !draft.kind || !kinds.includes(draft.kind)}>{busy ? "Saving…" : "Save correction"}</button></div>
      : canFix && kinds.length > 0 ? <div className="staff-task-actions hr-foot"><button type="button" className="btn btn-accent" onClick={() => { setSaved(""); setFixing(true); }}>Correct this folio</button></div> : undefined}>
    <div className="hs-form hr-form hf-form" ref={top} tabIndex={-1}>
      {fixing ? <FixForm folio={folio} kinds={kinds} limit={limit} busy={busy} setBusy={setBusy} draft={draft} setDraft={setDraft} save={canFix ? save : async () => { throw new Error("Refresh before correcting this folio."); }} onSaved={message => { setSaved(message); setFixing(false); setDraft(NO_DRAFT); }} /> : <>
        {saved && <p className="hs-note hf-saved" role="status"><CheckCircle2 size={19} aria-hidden />{saved}</p>}
        <ul className="hf-bill" aria-label="Folio">
          {folio.booking !== 0 && <li><span>{folio.booking > 0 ? "Room and booking" : "Other changes"}</span><b>{folio.booking < 0 ? "-" : ""}{peso(folio.booking)}</b></li>}
          {folio.charges.map(charge => <li key={charge.id}><span>{charge.name}</span><b>{peso(charge.amount)}</b></li>)}
          {folio.fixes.map(fix => <li key={fix.id} data-fix><span>{fixTitle(folio, fix)}{fix.reason && <small>{fix.reason}</small>}</span><b>{signedPeso(fix.amount)}</b></li>)}
          <li data-sum><span>Folio total</span><b>{peso(folio.total)}</b></li>
          <li><span>Paid</span><b>{folio.paid ? "-" : ""}{peso(folio.paid)}</b></li>
        </ul>
        {folio.stay && <RoomNights nights={folio.nights} checkIn={folio.stay.checkIn} checkOut={folio.stay.checkOut} />}
        {!canFix && !folio.closed && <p className="hs-note">{readOnly}</p>}
      </>}
      {fixing && !canFix && !busy && <p className="hs-note" role="status">
        {retryRead ? <>Check the latest balance before retrying.{" "}
          <button type="button" className="btn btn-soft" disabled={retryRead.loading}
            onClick={async () => { await retryRead.refresh(); top.current?.focus(); }}>
            {retryRead.loading ? "Refreshing…" : "Refresh folio"}
          </button></> : "Corrections are unavailable for this folio."}
      </p>}
    </div></Modal>;
}
export function fixTitle(folio: Folio, fix: Folio["fixes"][number]) {
  const charge = fix.chargeId && folio.charges.find(item => item.id === fix.chargeId);
  return charge ? `${charge.name} removed` : fix.kind === "adjustment" ? fix.amount < 0 ? "Amount taken off" : "Amount added" : FIX_NAME[fix.kind] ?? "Correction";
}

function FixForm({ folio, kinds, limit, busy, setBusy, draft, setDraft, save, onSaved }: { folio: Folio; kinds: FixKind[]; limit: number; busy: boolean; setBusy: (busy: boolean) => void; draft: FixDraft; setDraft: (draft: FixDraft) => void; save: Save; onSaved: (message: string) => void }) {
  const { kind, chargeId, text } = draft;
  const [reason, setReason] = useState("");
  const [tried, setTried] = useState(false);
  const [error, setError] = useState("");
  // A retry of the same correction reuses its key, so an unclear first answer can never post it twice.
  const sent = useRef({ content: "", key: "" });
  const form = useRef<HTMLFormElement>(null);
  const charge = folio.charges.find(item => item.id === chargeId), amount = readAmount(text), most = kind ? mostFor(folio, kind, charge) : 0;
  const badCharge = kind === "charge" && !charge ? "Choose the charge first." : "";
  const over = amount !== null && amount > limit;
  const badAmount = amount === null ? "Enter an amount above zero." : amount > most ? `The most you can enter here is ${peso(most)}.` : over ? `This is above your ${peso(limit)} limit. The Owner must make it.` : "";
  const badReason = reason.trim().length < 4 ? "Write a short reason first." : "";

  function choose(next: FixKind) { setDraft({ kind: next, chargeId: "", text: next === "off" ? String(folio.due) : "" }); setTried(false); setError(""); }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !kind || !kinds.includes(kind)) return;
    setTried(true);
    const wrong = badCharge ? "[name=hf-charge]" : badAmount ? "#hf-amount" : badReason ? "#hf-reason" : "";
    if (wrong) { form.current?.querySelector<HTMLElement>(wrong)?.focus(); return; }
    const request = fixRequest(folio, kind, amount!, reason.trim(), chargeId), content = JSON.stringify(request);
    if (sent.current.content !== content) sent.current = { content, key: crypto.randomUUID() };
    setBusy(true); setError("");
    try { onSaved(await save(folio, request, sent.current.key)); }
    catch (problem) { setError(userMessage(problem, "Save unavailable. Keep your entries and retry.")); }
    finally { setBusy(false); }
  }
  const showAmount = Boolean(badAmount) && (tried || over || amount !== null);
  return <form id="hf-form" ref={form} onSubmit={event => void submit(event)} noValidate>
    <fieldset className="hs-field hf-kinds" disabled={busy}><legend>What needs to change?</legend><div>{kinds.map(key => <label key={key}><input type="radio" name="hf-kind" checked={kind === key} onChange={() => choose(key)} /><strong>{KIND[key][0]}</strong><small>{KIND[key][1]}</small></label>)}</div></fieldset>
    {kind === "charge" && <fieldset className="hs-field hf-charges" disabled={busy}><legend>Which charge?</legend><div>{folio.charges.filter(item => chargeLeft(item) > 0).map(item => <label key={item.id}><input type="radio" name="hf-charge" checked={chargeId === item.id} onChange={() => setDraft({ ...draft, chargeId: item.id, text: String(Math.min(chargeLeft(item), folio.total)) })} /><span>{item.name}</span><b>{peso(chargeLeft(item))}</b></label>)}</div>{tried && badCharge && <span role="alert">{badCharge}</span>}</fieldset>}
    {kind && <>
      <label className="hs-field">Amount<span className="hf-amount"><i aria-hidden="true">₱</i><input id="hf-amount" aria-label="Amount" inputMode="decimal" autoComplete="off" value={text} disabled={busy} aria-invalid={showAmount || undefined} aria-describedby="hf-amount-error" onChange={event => setDraft({ ...draft, text: event.target.value })} /></span>{showAmount && <span id="hf-amount-error" role="alert">{badAmount}</span>}</label>
      <label className="hs-field">Reason<textarea id="hf-reason" rows={2} aria-label="Reason" value={reason} maxLength={400} placeholder="Example: laundry was posted twice" disabled={busy} aria-invalid={tried && Boolean(badReason) || undefined} aria-describedby="hf-reason-error" onChange={event => setReason(event.target.value)} />{tried && badReason && <span id="hf-reason-error" role="alert">{badReason}</span>}</label>
    </>}
    {error && <p className="hs-note hr-error" role="alert">{error}</p>}
  </form>;
}
