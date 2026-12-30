"use client";

import { useState, type ReactNode } from "react";
import { CheckCircle2, CirclePause, Download, RefreshCw } from "lucide-react";
import { FeeArt } from "@/components/manager/fee-art";
import { dateOf, possessive } from "@/components/cash-review/review-dialog";
import { day as dayText, peso } from "@/components/folios/folio-dialog";
import { Choice, Figure, FinanceSteps, MoneyDialog, NoteField, PesoField, plural, recordAbout, recordName, TextField, useTask, weekday } from "@/components/owner-money/money-parts";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { ModalRows, SideSlip } from "@/components/ui/modal-parts";
import { hotelRequest } from "@/components/manager/hotel-operations-client";
import { userMessage } from "@/lib/errors";
import type { FinanceExportFormat } from "@/lib/finance-export";
import { readAmount } from "@/lib/folios";
import type { HotelFee, OperatingDayCoverage } from "@/lib/hotel-operations";
import { answersFor, canResend, FINANCE_STATE, STATEMENT_METHODS, type FinanceAnswer, type FinanceRecord, type MoneyDay, type OnlineCheck, type OwnerMoney } from "@/lib/owner-money";
import { saveBlob } from "@/lib/receipt-image";

export type Send = <T>(url: string, body: object, method?: string) => Promise<T>;
type Base = { send: Send; onClose: () => void };
const Hero = ({ label, value, children }: { label: string; value: string; children?: ReactNode }) => <><h3>{label}</h3><p className="modal-aside-value">{value}</p>{children}</>;
type Back = { name: string; go: () => void };
const OFF = <p className="hs-note">Changes are off until HAVEN loads the latest records.</p>;
const amountOrZero = (text: string) => /^0+(\.0{1,2})?$/.test(text.trim()) ? 0 : readAmount(text);

/** Writes down what Finance said. HAVEN never sends money and never contacts Finance. */
export function FinanceDialog({ record, live, back, send, onClose }: Base & { record: FinanceRecord; live: boolean; back?: Back }) {
  // Kept from when the dialog opened, so the result stays on screen after the record changes.
  const [resending] = useState(canResend(record));
  const [answer, setAnswer] = useState<FinanceAnswer>();
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const refund = record.kind === "refund", choices = answersFor(record);
  const body = { status: answer, ...(answer === "paid" && { reference: reference.trim() }), ...(answer === "rejected" && { note: note.trim() }) };
  const task = useTask(!answer ? { field: "hm-answer", text: "Choose what Finance said." } : answer === "paid" && reference.trim().length < 2 ? { field: "hm-reference", text: "Enter Finance's payment reference." }
    : answer === "rejected" && note.trim().length < 3 && { field: "hm-reason", text: "Enter Finance's reason." }, async idempotencyKey => {
    await send(`/api/owner/finance-handoffs/${record.id}/outcome`, { ...body, idempotencyKey });
    return "Finance's answer is saved.";
  }, body);
  const options = ([["accepted", "Accepted it", refund ? "Finance will pay this" : "The amount is fine"], ["paid", "Paid it", "You have the reference"], ["rejected", "Sent it back", "Finance gave a reason"]] as [FinanceAnswer, string, string][]).filter(([key]) => choices.includes(key));
  const effect = answer && { accepted: refund ? "Nothing changes on the guest's bill yet." : "HAVEN marks this as accepted.", paid: "HAVEN adds the refund to the guest's bill. It does not send money.",
    rejected: refund ? "The refund comes back to you. Fix the problem, then send it to Finance again." : "This closes the record for good." }[answer];
  const line = record.state === "back" ? refund ? "Fix the problem, then send it again." : "Finance closed this record." : record.state === "paid" ? record.reference ? `Finance reference ${record.reference}` : "No reference was saved." : refund ? `Sent ${dateOf(record.sentAt)}, ${record.wait ? `${plural(record.wait, "day")} ago` : "today"}` : recordAbout(record);

  if (resending) return <ResendDialog record={record} live={live} back={back} send={send} onClose={onClose} />;
  return <MoneyDialog title={recordName(record)} about={refund ? record.about : `Business day ${dayText(record.day)}`} task={task} action={answer ? { accepted: "Save as accepted", paid: "Save as paid", rejected: "Save as returned" }[answer] : "Save answer"} back={back} onClose={onClose}
    aside={<Hero label={FINANCE_STATE[record.state]} value={`${record.amount < 0 ? "-" : ""}${peso(record.amount)}`}><FinanceSteps record={record} /><p>{line}</p>{effect && !task.saved && <p className="modal-aside-quote" role="status"><strong>After you save</strong><br />{effect}</p>}</Hero>}
    form={live && choices.length > 0 && <>
      <Choice id="hm-answer" label="What did Finance say?" options={options} value={answer} onChange={setAnswer} task={task} />
      {answer === "paid" && <TextField id="hm-reference" label="Finance's payment reference" value={reference} onChange={setReference} task={task} hint="Example: FIN-20431" />}
      {answer === "rejected" && <NoteField id="hm-reason" label="Finance's reason" value={note} onChange={setNote} task={task} hint="Example: the account name does not match" />}</>}>
    {record.state === "back" && record.note && <div className="hs-note hc-said"><span>Finance wrote</span><p>{record.note}</p></div>}
    {record.resent && <div className="hs-note hc-said"><span>Sent again {record.resent.count === 1 ? "once" : `${record.resent.count} times`}. What was fixed</span><p>{record.resent.note}</p></div>}
    {!live && choices.length > 0 && !task.saved && OFF}
  </MoneyDialog>;
}

/** Sends a returned refund to Finance again. It stays one record, so it is still paid once. */
function ResendDialog({ record, live, back, send, onClose }: Base & { record: FinanceRecord; live: boolean; back?: Back }) {
  const [fixed, setFixed] = useState(""), note = fixed.trim();
  const task = useTask(note.length < 3 && { field: "hm-fixed", text: "Write what was fixed." }, async idempotencyKey => {
    await send(`/api/owner/finance-handoffs/${record.id}/resend`, { note, idempotencyKey });
    return "The refund is with Finance again.";
  }, note);
  return <MoneyDialog title={recordName(record)} about={record.about} task={task} action="Send to Finance again" back={back} onClose={onClose}
    aside={<Hero label={FINANCE_STATE[record.state]} value={peso(record.amount)}><FinanceSteps record={record} /><p>HAVEN puts the same refund back on Finance&apos;s list, so it is still paid once.</p></Hero>}
    form={live && <><NoteField id="hm-fixed" label="What was fixed?" value={fixed} onChange={setFixed} task={task} hint="Example: corrected the account name with the guest" />
      <p className="hs-note">Your note stays in HAVEN, so give Finance the corrected details yourself.</p></>}>
    {record.note && <div className="hs-note hc-said"><span>Finance wrote</span><p>{record.note}</p></div>}
    {!live && OFF}
  </MoneyDialog>;
}

const CHECKED: Record<string, string> = { active: "The guest can still finish paying. Check again later.", review_required: "Xendit has this payment. Handle it, then write what you did." };
/** An online payment HAVEN could not match. The check only reads Xendit's answer. */
export function OnlineDialog({ item, waiting, live, send, onClose }: Base & { item: OnlineCheck; waiting: boolean; live: boolean }) {
  const [note, setNote] = useState("");
  const [session, setSession] = useState("");
  const [asking, setAsking] = useState(false);
  const [asked, setAsked] = useState("");
  const [failed, setFailed] = useState("");
  const url = "/api/accounting/xendit-reconciliation", evidence = note.trim();
  const task = useTask(evidence.length < 8 && { field: "hm-found", text: "Write what you found and a reference." }, async () => {
    await send(url, { action: "resolve", paymentId: item.id, evidence });
    return "Payment check closed.";
  }, evidence);
  async function ask() {
    const sessionId = session.trim();
    if (item.needsSession && !/^ps-[a-zA-Z0-9-]{1,60}$/.test(sessionId)) { setFailed("Enter the session ID from Xendit. It starts with ps-."); document.getElementById("hm-session")?.focus(); return; }
    setAsking(true); setFailed(""); setAsked("");
    try { const { outcome } = await send<{ outcome: string }>(url, { action: "check", paymentId: item.id, ...(sessionId && { sessionId }) }); setAsked(CHECKED[outcome] ?? "Xendit's answer is saved in HAVEN."); }
    catch (problem) { setFailed(userMessage(problem, "Xendit could not be checked. Try again.")); }
    finally { setAsking(false); }
  }
  // Xendit's own answer can close the check, and then there is nothing left to write.
  const closed = !waiting && !task.busy && !task.saved && !asking;
  return <MoneyDialog title={`${possessive(item.guest)} online payment`} about={`${dateOf(item.at)}, booking ${item.booking}`} task={task} action="Save and close check" blocked={asking} onClose={onClose}
    aside={<Hero label={item.late ? "Paid after the room was released" : "We do not know if this went through"} value={peso(item.amount)}><p>{item.late ? "Xendit has the guest's money, but the booking no longer holds a room." : "The checkout stopped before Xendit confirmed it."}</p></Hero>}
    form={live && !closed && <>
      <div className="hm-ask"><div><strong>Xendit status</strong></div><button type="button" className="btn btn-soft" disabled={asking || task.busy} onClick={() => void ask()}><RefreshCw size={16} aria-hidden />{asking ? "Checking…" : asked ? "Check again" : "Check status"}</button>
        {item.needsSession && <TextField id="hm-session" label="Xendit session ID" value={session} onChange={setSession} task={task} hint="Starts with ps-" max={63} />}
        {asked && <p role="status">{asked}</p>}{failed && <p className="hr-error" role="alert">{failed}</p>}</div>
      <NoteField id="hm-found" label="What did you find?" value={note} onChange={setNote} task={task} hint={item.late ? "Example: refund reference, or the new booking" : "Example: not paid, checked in Xendit on December 23"} />
      <p className="hs-note">Saving closes this check. It does not send money back.</p></>}>
    {closed && <p className="hs-note" role="status">{asked || "This check is closed."} Nothing more is needed here.</p>}
    {!live && !closed && OFF}
  </MoneyDialog>;
}

const FILES: [FinanceExportFormat, string][] = [["xlsx", "Excel"], ["csv", "CSV"], ["pdf", "PDF"], ["json", "JSON"]];
export function DayDialog({ day, records, live, onOpen, onClose }: { day: MoneyDay; records: FinanceRecord[]; live: boolean; onOpen: (record: FinanceRecord) => void; onClose: () => void }) {
  const [busy, setBusy] = useState("");
  const [told, setTold] = useState({ text: "", bad: false });
  const complete = day.received !== null && day.refunded !== null && day.rooms !== null;
  async function file(format: FinanceExportFormat, name: string) {
    if (busy) return;
    setBusy(format); setTold({ text: "", bad: false });
    try {
      const response = await fetchPublic(`/api/accounting/exports?${new URLSearchParams({ date: day.date, format })}`, { cache: "no-store" });
      if (!response.ok) throw new Error((await readResponse(response)).error);
      saveBlob(await response.blob(), response.headers.get("Content-Disposition")?.match(/filename="([^"]+)"/)?.[1] ?? `HAVEN-close-${day.date}.${format}`);
      setTold({ text: `${name} download started.`, bad: false });
    } catch (problem) { setTold({ text: userMessage(problem, "The file could not be prepared. Try again."), bad: true }); }
    finally { setBusy(""); }
  }
  return <MoneyDialog title={`${weekday(day.date)}, ${dayText(day.date)}`} about={day.date.slice(0, 4) + " · Closed day"} onClose={onClose}
    aside={<><h3>The day in figures</h3><dl className="hm-figures"><div><dt>Received</dt><dd><Figure value={day.received} /></dd></div><div><dt>Refunded</dt><dd><Figure value={day.refunded} /></dd></div><div><dt>Room revenue</dt><dd><Figure value={day.rooms} /></dd></div></dl></>}>
    <section><h3>What went to Finance</h3>{records.length ? <ul className="hm-sent">{records.map(record => { const ask = live && answersFor(record).length > 0, resend = live && canResend(record); return <li key={record.id}><div><strong>{recordName(record)}</strong><small>{FINANCE_STATE[record.state]}</small></div><b>{record.amount < 0 ? "-" : ""}{peso(record.amount)}</b>
      <button type="button" className="btn btn-soft" aria-label={`${ask ? "Record Finance's answer for" : resend ? "Review returned" : "View"} ${recordName(record)}`} onClick={() => onOpen(record)}>{ask ? "Answer" : resend ? "Review" : "View"}</button></li>; })}</ul> : <p className="hs-note">HAVEN has no Finance records for this day.</p>}</section>
    <section><h3>Download this day</h3>{complete ? <div className="hm-files">{FILES.map(([format, name]) => <button key={format} type="button" className="btn btn-soft" disabled={Boolean(busy)} aria-label={`Download ${name}`} onClick={() => void file(format, name)}><Download size={16} aria-hidden />{busy === format ? "Preparing…" : name}</button>)}</div>
      : <p className="hs-note">Download unavailable. The day is missing a saved figure.</p>}
      {told.text && <p className={`hs-note${told.bad ? " hr-error" : ""}`} role={told.bad ? "alert" : "status"}>{told.text}</p>}</section>
  </MoneyDialog>;
}

export function StatementDialog({ today, send, onClose }: Base & { today: string }) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [method, setMethod] = useState<string>();
  const [total, setTotal] = useState("");
  const [note, setNote] = useState("");
  const amount = amountOrZero(total), body = { periodStart: from, periodEnd: to, method, settledAmount: amount, ...(note.trim() && { notes: note.trim() }) };
  const task = useTask(!from ? { field: "hm-from", text: "Choose a start date." } : !to || to < from ? { field: "hm-to", text: "Choose an end date on or after the start." } : !method ? { field: "hm-method", text: "Choose how guests paid." }
    : amount === null && { field: "hm-total", text: "Enter the total on the statement." }, async idempotencyKey => {
    const { variance } = await send<{ variance: number | string }>("/api/accounting/reconciliations", { ...body, idempotencyKey }), off = Number(variance);
    return off ? `Saved. The statement shows ${peso(off)} ${off < 0 ? "less" : "more"} than HAVEN.` : "It matches. Saved.";
  }, body);
  return <MoneyDialog title="Check a statement" about="Compare a statement with what HAVEN recorded" task={task} action="Compare and save" onClose={onClose}
    aside={<><h3>What will be compared</h3><SideSlip title={STATEMENT_METHODS.find(([key]) => key === method)?.[1] ?? "No method yet"} sub={from && to ? `${dayText(from)} to ${dayText(to)}` : "Choose the dates"}
      lines={[{ label: "On the statement", value: amount === null ? "–" : peso(amount), hot: true }, { label: "In HAVEN", value: "Checked when you save" }]} /><p>This saves the comparison. It never changes a payment.</p></>} form={<>
    <div className="hm-pair"><TextField id="hm-from" label="From" type="date" value={from} onChange={setFrom} task={task} /><TextField id="hm-to" label="To" type="date" value={to} onChange={setTo} task={task} /></div>
    {to > today && <p className="hs-note">This period is not over yet, so later payments will be missing.</p>}
    <Choice id="hm-method" label="Paid by" options={STATEMENT_METHODS} value={method} onChange={setMethod} task={task} />
    <PesoField id="hm-total" label="Total on the statement" value={total} onChange={setTotal} task={task} />
    <NoteField id="hm-note" label="Note (needed when the totals do not match)" value={note} onChange={setNote} task={task} max={400} hint="Example: one transfer landed the next day" /></>} />;
}

export function LimitDialog({ limit, send, onClose }: Base & { limit: OwnerMoney["limit"] }) {
  const [text, setText] = useState("");
  const [reason, setReason] = useState("");
  const amount = amountOrZero(text), body = { limit: amount, reason: reason.trim() };
  const task = useTask(amount === null || amount > 10_000_000 ? { field: "hm-limit", text: "Enter an amount up to ₱10,000,000." } : amount === limit.amount ? { field: "hm-limit", text: "That is already the limit." }
    : reason.trim().length < 3 && { field: "hm-why", text: "Write a short reason." }, async () => {
    await send("/api/owner/correction-limit", { ...body, expectedVersion: limit.version }, "PUT");
    return "Limit saved.";
  }, body);
  return <MoneyDialog title="Change the correction limit" about="Applies to day-close Managers" task={task} action="Save limit" onClose={onClose}
    aside={<Hero label="Each correction, up to" value={peso(amount ?? limit.amount)}><ModalRows rows={[["Now", peso(limit.amount)], ["After", amount === null ? "–" : peso(amount)]]} /><p>Applies immediately. Your own corrections have no limit.</p></Hero>} form={<>
    <PesoField id="hm-limit" label="New limit" value={text} onChange={setText} task={task} />
    <NoteField id="hm-why" label="Why are you changing it?" value={reason} onChange={setReason} task={task} hint="Example: busy holiday weeks" /></>} />;
}

/** The two Managers who may close the day. A removed account must be replaced before saving. */
export function CoverageDialog({ coverage, onSaved, onClose }: { coverage: OperatingDayCoverage; onSaved: (next: OperatingDayCoverage) => void; onClose: () => void }) {
  const { candidates } = coverage, eligible = (id: string | null) => candidates.some(person => person.id === id) ? id! : "";
  const [main, setMain] = useState(eligible(coverage.primaryId)), [backup, setBackup] = useState(eligible(coverage.backupId)), [reason, setReason] = useState("");
  const body = { primaryId: main || null, backupId: backup || null, reason: reason.trim() };
  const task = useTask(!main && backup ? { field: "hm-main", text: "Choose the main Manager." } : main && !backup ? { field: "hm-backup", text: "Choose a backup Manager." } : main && main === backup ? { field: "hm-backup", text: "Choose a different Manager as backup." }
    : main === (coverage.primaryId ?? "") && backup === (coverage.backupId ?? "") ? { field: "hm-main", text: "Nothing has changed yet." } : body.reason.length < 3 && { field: "hm-cover-why", text: "Write a short reason." }, async () => {
    onSaved(await hotelRequest<OperatingDayCoverage>("/api/owner/operating-day-coverage", { ...body, expectedVersion: coverage.version }, "PUT"));
    return "Day-close Managers saved.";
  }, body);
  const pick = (id: string, label: string, value: string, set: (value: string) => void) => <label className="hs-field">{label}<select id={id} aria-label={label} value={value} disabled={task.busy} aria-invalid={task.wrong?.field === id || undefined} aria-describedby={task.wrong?.field === id ? `${id}-error` : undefined} onChange={event => set(event.target.value)}>
    <option value="">No one</option>{candidates.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}</select>{task.wrong?.field === id && <span id={`${id}-error`} role="alert">{task.wrong.text}</span>}</label>;
  return <MoneyDialog title="Day-close Managers" about="Who can close the day besides you" task={task} action="Save Managers" onClose={onClose}
    aside={<><h3>Who can close the day</h3><ModalRows rows={[["You", "Always"], ["Main", candidates.find(person => person.id === main)?.name ?? "No one"], ["Backup", candidates.find(person => person.id === backup)?.name ?? "No one"]]} />
      <p>They can close the day, review cash drawers, accept overpayments and correct bills up to your limit.</p></>} form={<>
    {candidates.length < 2 && <p className="hs-note">Two active Manager accounts are needed. Ask the administrator to add or turn on another one.</p>}
    <div className="hm-pair">{pick("hm-main", "Main Manager", main, setMain)}{pick("hm-backup", "Backup Manager", backup, setBackup)}</div>
    <NoteField id="hm-cover-why" label="Why are you changing it?" value={reason} onChange={setReason} task={task} hint="Example: Mia is on leave this week" /></>} />;
}

export function FeeDialog({ fee, fees, send, onClose }: Base & { fee?: HotelFee; fees: HotelFee[] }) {
  const [review, setReview] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState(fee?.name ?? "");
  const [text, setText] = useState(fee ? String(fee.unit_amount) : "");
  const [use, setUse] = useState<"on" | "off">(fee && !fee.active ? "off" : "on");
  const amount = readAmount(text), short = code.trim().toUpperCase(), body = { code: fee?.code ?? short, name: name.trim(), unitAmount: amount, active: use === "on" };
  const problem = !fee && !/^[A-Z0-9_-]{2,40}$/.test(short) ? { field: "hm-code", text: "Use 2–40 letters, numbers, dashes or underscores." } : !fee && fees.some(other => other.code.toUpperCase() === short) ? { field: "hm-code", text: "Another fee already has this code." }
    : name.trim().length < 2 ? { field: "hm-name", text: "Enter at least two characters." } : (amount === null || amount > 10_000_000) && { field: "hm-price", text: "Enter a price from ₱0.01 to ₱10,000,000." };
  const task = useTask(problem, async () => {
    await send("/api/accounting/hotel-fees", { ...body, expectedVersion: fee?.version ?? 0 });
    return "Fee saved.";
  }, body);
  const preview = <div className="hm-fee-preview">
    <FeeArt name={body.name} code={body.code} className="hm-fee-art" />
    <SideSlip title="Guest bill" lines={[{ label: body.name || "Fee name", note: body.code || undefined, value: amount === null ? "–" : peso(amount), hot: true }]} />
    <p data-tone={body.active ? "ok" : "warn"}>{body.active ? "Available for new charges." : "Hidden from new charges."}</p>
  </div>;
  const line = (title: string, label: string, price: number, active: boolean) => <section>
    <h3>{title}</h3><strong>{label}</strong><b>{peso(price)}</b>
    <span>{active ? <><CheckCircle2 size={16} aria-hidden/>Active</> : <><CirclePause size={16} aria-hidden/>Inactive</>}</span>
  </section>;
  if (review) return <MoneyDialog key="review" title={task.saved ? body.name : "Review fee changes"} about={body.code}
    action="Save fee" task={task} onClose={onClose} back={task.saved ? undefined : { name: "Back", go: () => setReview(false) }}
    aside={task.saved ? preview : undefined}
    form={<div className="hm-fee-compare">
      {fee && line("Now", fee.name, fee.unit_amount, fee.active)}
      {amount !== null && line("For new charges", body.name, amount, body.active)}
      <p className="hs-note">Existing charges keep their original price.</p>
    </div>} />;
  return <MoneyDialog key="edit" title={fee ? `Edit ${fee.name}` : "Add a hotel fee"} about={fee?.code ?? "Haven Money · Rules"}
    task={{ ...task, submit: async event => {
      event.preventDefault();
      if (problem) return task.submit(event);
      setReview(true);
    } }} action="Review changes" onClose={onClose} aside={preview} form={<>
    {!fee && <TextField id="hm-code" label="Short code" value={code} onChange={setCode} task={task} hint="For example, LATE-CHECKOUT" max={40} />}
    <TextField id="hm-name" label="Name on the bill" value={name} onChange={setName} task={task} max={120} />
    <PesoField id="hm-price" label="Price" value={text} onChange={setText} task={task} />
    <Choice id="hm-use" label="Availability" options={[["on", "Active"], ["off", "Inactive"]]} value={use} onChange={setUse} task={task} /></>} />;
}
