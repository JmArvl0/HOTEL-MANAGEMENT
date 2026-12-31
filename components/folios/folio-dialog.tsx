"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, ChevronRight, CircleMinus, CirclePlus, FileMinus2, History, ReceiptText, Undo2 } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { RoomNights } from "@/components/folios/room-nights";
import { userMessage } from "@/lib/errors";
import { balanceAfter, chargeLeft, fixKinds, fixRequest, mostFor, readAmount, type CorrectionKind, type FixKind, type Folio, type FolioCharge } from "@/lib/folios";
import { CorrectionJournal, exact } from "./correction-journal";
import { BalanceCompare, FolioReceipt } from "./folio-comparison";
import styles from "./corrections.module.css";

export { fixTitle } from "./correction-journal";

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

const kinds = {
  charge: ["Reverse charge", Undo2],
  credit: ["Give credit", CircleMinus],
  add: ["Adjust amount", CirclePlus],
  off: ["Write off", FileMinus2],
} as const;
const nameOf = (key: CorrectionKind) => key === "add" ? "Add amount" : key === "reduce" ? "Reduce amount" : kinds[key][0];

type Step = "receipt" | "edit" | "choose" | "journal" | "review";
type Save = (folio: Folio, request: ReturnType<typeof fixRequest>, key: string) => Promise<string>;

export function FolioDialog({ folio, stay, limit, canFix, readOnly = "Ask the Owner or the assigned day-close Manager to correct this folio.", save,
  onClose, startFix = false, initialCharge, initialEntry, retryRead }: {
  startFix?: boolean; initialCharge?: string; initialEntry?: string; folio: Folio; stay: string; limit: number;
  canFix: boolean; readOnly?: string; save: Save; onClose: () => void;
  retryRead?: { refresh: () => Promise<void>; loading: boolean };
}) {
  const available = fixKinds(folio);
  const first = initialCharge ? folio.charges.find(c => c.id === initialCharge) : folio.charges.find(c => chargeLeft(c));
  const staleCharge = !!initialCharge && (!first || !chargeLeft(first));
  const [step, open] = useState<Step>(initialEntry ? "journal" : startFix && canFix && available.length && !staleCharge ? "edit" : "receipt");
  const [back, returnTo] = useState<"edit" | "receipt" | "choose">("receipt");
  const [entry, showEntry] = useState(initialEntry);
  const [kind, setKind] = useState<CorrectionKind>(available[0] ?? "credit");
  const [selected, pick] = useState(first?.id);
  const [text, setText] = useState(first && available[0] === "charge" ? String(chargeLeft(first)) : "");
  const [reason, setReason] = useState("");
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [reviewed, snapshot] = useState("");
  const [tried, setTried] = useState(false);
  const top = useRef<HTMLDivElement>(null), field = useRef<HTMLInputElement>(null), note = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const sent = useRef({ content: "", key: "" });
  const editing = step === "edit", reviewing = step === "review", journal = step === "journal", choosing = step === "choose";
  const allowed = canFix && available.length > 0;
  const charge = folio.charges.find(c => c.id === selected);
  const amount = readAmount(text), most = mostFor(folio, kind, charge);
  const actualKind = kind === "reduce" ? "add" : kind;
  const badAmount = !available.includes(actualKind) || !most ? "This correction is no longer available." :
    amount === null ? "Enter ₱0.01 to ₱10,000,000 with up to two decimals." :
    amount > most ? "The most you can enter here is " + peso(most) + "." :
    amount > limit ? "This is above your " + peso(limit) + " limit. The Owner must make it." : "";
  const badReason = reason.trim().length < 4;
  const after = !badAmount && amount !== null ? balanceAfter(folio, kind, amount) : null;
  const validAmount = !badAmount && amount !== null;
  const label = kind === "charge" && charge ? charge.name + " reversal" : nameOf(kind);
  const showError = badAmount && (tried || text.trim() || reviewing);
  // An error or linked stay refresh can change the amounts while the review is open.
  const identity = JSON.stringify([folio.id, folio.total, folio.paid, folio.due, folio.credit, most, kind, amount, selected, reason.trim()]);
  const changed = reviewing && reviewed !== identity;
  const maySave = reviewing && !busy && allowed && validAmount && !badReason && !changed;
  useEffect(() => {
    top.current?.focus({ preventScroll: true });
    const body = top.current?.closest(".modal-body");
    if (body) body.scrollTop = 0;
  }, [step]);

  function select(next: CorrectionKind, item = charge && chargeLeft(charge) ? charge : folio.charges.find(c => chargeLeft(c))) {
    setKind(next);
    pick(item?.id);
    setText(next === "charge" && item ? String(chargeLeft(item)) : next === "off" ? String(folio.due) : "");
    setError(""); setSaved(""); setTried(false);
  }
  function choose(item: FolioCharge) {
    select("charge", item); open("edit");
  }
  function inspect(next?: string) {
    returnTo(choosing ? "choose" : editing ? "edit" : "receipt");
    showEntry(next); open("journal");
  }
  function review() {
    setTried(true);
    if (!validAmount) { field.current?.focus(); return; }
    if (badReason) { note.current?.focus(); return; }
    setError(""); snapshot(identity); open("review");
  }
  async function submit() {
    if (!maySave || !amount) return;
    const request = fixRequest(folio, kind, amount, reason.trim(), selected ?? ""), content = JSON.stringify(request);
    // Reuse the key for retries until the server confirms or the payload changes.
    if (sent.current.content !== content) sent.current = { content, key: crypto.randomUUID() };
    setBusy(true); setError("");
    try {
      const result = await save(folio, request, sent.current.key);
      sent.current = { content: "", key: "" };
      setSaved(result); setDirty(false); setReason(""); setTried(false); open("receipt");
    } catch (problem) {
      setError(userMessage(problem, "Save unavailable. Keep your entries and retry."));
    } finally { setBusy(false); }
  }

  const title = editing ? "Correct folio" : reviewing ? "Review correction" : journal ? "Correction journal" : choosing ? "Choose a charge" : folio.guest;
  const details = <FolioReceipt folio={folio} choose={canFix && available.includes("charge") ? choose : undefined}
    chosen={choosing ? selected : undefined} inspect={inspect} />;
  const history = <button type="button" className="btn btn-soft" disabled={busy} onClick={() => inspect()}><History size={16} aria-hidden />History</button>;
  return <Modal isOpen onClose={() => { if (!busy) onClose(); }} title={title} size="xl"
    description={step === "receipt" ? placeOf(folio) + " · " + stay : [folio.guest, placeOf(folio), folio.confirmation].filter(Boolean).join(" · ")}
    className={"staff-task-dialog " + styles.dialog} unsaved={dirty && !busy} showCloseButton={!busy}
    closeOnEscape={!busy} closeOnOverlayClick={!busy} footer={<div className={styles.footer}>
      {step === "receipt" ? <>
        {history}
        {allowed && <button type="button" className="btn btn-accent" onClick={() => { select(available[0]); open("edit"); }}>Correct this folio</button>}
      </> : <>
        <button type="button" className="btn btn-soft" disabled={busy} onClick={() => open(journal ? back : editing ? "receipt" : "edit")}>
          <ArrowLeft size={16} aria-hidden />{editing ? "Back to folio" : "Back"}
        </button>
        {editing && <button className="btn btn-accent" type="button" onClick={review} disabled={!allowed}>Review correction<ArrowRight size={16} aria-hidden /></button>}
        {reviewing && <button className="btn btn-accent" type="button" disabled={!maySave} onClick={() => void submit()}>{busy ? "Saving…" : "Save correction"}</button>}
      </>}
    </div>}>
    <div className={styles.root} ref={top} tabIndex={-1}>
      {saved && <p role="status" className={styles.success}><CheckCircle2 size={18} aria-hidden />{saved}</p>}
      {error && <p role="alert" className={styles.error}>{error}</p>}
      {changed && <p className={styles.note}>This folio changed. Go back and check the updated balance before saving.</p>}
      {!canFix && !busy && <div className={styles.note} role="status">
        {retryRead ? <>Check the latest balance before retrying.{" "}
          <button type="button" className="btn btn-soft" disabled={retryRead.loading}
            onClick={async () => { await retryRead.refresh(); top.current?.focus(); }}>
            {retryRead.loading ? "Refreshing…" : "Refresh folio"}
          </button></> : editing || reviewing ? "Corrections are unavailable for this folio." : readOnly}
      </div>}
      {step === "receipt" && <>
        {!saved && staleCharge && <p className={styles.note}>The selected charge is no longer reversible.</p>}
        {folio.closed && <p className={styles.note}>This folio is closed.</p>}
        {details}
        {folio.stay && <RoomNights nights={folio.nights} checkIn={folio.stay.checkIn} checkOut={folio.stay.checkOut} />}
      </>}
      {choosing && details}
      {journal && <CorrectionJournal folio={folio} initial={entry} />}
      {(editing || reviewing) && <div className={styles.grid}>
        <div className={styles.editor}>
          {editing ? <>
            <div className={styles.row}><h3>Correction</h3>{history}</div>
            <div className={styles.modes} role="group" aria-label="Correction type">
              {available.map((key: FixKind) => {
                const [name, Icon] = kinds[key];
                return <button type="button" key={key} aria-pressed={actualKind === key} onClick={() => select(key)}>
                  <Icon size={17} aria-hidden />{name}</button>;
              })}
            </div>
            {actualKind === "add" && <label>Adjustment
              <select value={kind} onChange={event => select(event.target.value === "reduce" ? "reduce" : "add")}>
                <option value="add">Add to folio</option>
                {folio.total > 0 && <option value="reduce">Reduce folio</option>}
              </select></label>}
            {kind === "charge" && <div><h4>Original charge</h4>
              <button type="button" className={styles.pick} onClick={() => open("choose")}>
                <ReceiptText size={17} aria-hidden /><span>{charge?.name ?? "Choose a charge"}{charge && <small>{exact(chargeLeft(charge))} remaining</small>}</span>
                <ChevronRight size={17} aria-hidden />
              </button></div>}
            <label>Amount<span className={styles.amount}>₱<input ref={field} aria-label="Amount" autoComplete="off" inputMode="decimal"
              value={text} maxLength={16} onChange={e => { setText(e.target.value); setDirty(true); setError(""); }}
              aria-invalid={!!showError} aria-describedby={showError ? id + "amount" : undefined} /></span></label>
            {showError && <p className={styles.error} id={id + "amount"} role="alert">{badAmount}</p>}
            <label>Reason<textarea ref={note} aria-label="Reason" rows={2} maxLength={400} value={reason}
              placeholder="Why is this changing?" onChange={e => { setReason(e.target.value); setDirty(true); setError(""); }}
              aria-invalid={tried && badReason} aria-describedby={id + "reason"} /></label>
            <p id={id + "reason"} className={styles.help}>{tried && badReason && <span role="alert">Write a short reason first.</span>} Guests can see this reason.</p>
          </> : <>
            <h3>{label}</h3>
            <div className={styles.note}><b>Reason</b><p>{reason}</p></div>
            {showError && <p role="alert" className={styles.error}>{badAmount}</p>}
            <p>Saving adds a line to the guest’s folio. The original entry stays in the history.</p>
          </>}
        </div>
        <BalanceCompare before={folio} after={after} change={validAmount ? (kind === "add" ? amount : -amount) : null} name={label} />
      </div>}
    </div>
  </Modal>;
}
