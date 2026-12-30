"use client";

import { useRef, useState } from "react";
import { ArrowLeft, ArrowRight, BedDouble, CalendarCheck, ChevronRight, CircleAlert, CircleCheck, ClipboardList,
  History, Info, Landmark, LockKeyhole, Moon, Printer, ReceiptText, RefreshCw, SlidersHorizontal } from "lucide-react";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { ModalChange, ModalNote, ModalRows } from "@/components/ui/modal-parts";
import { shiftDate } from "@/lib/analytics/types";
import { cashMoney } from "@/lib/cash-shift-display";
import { userMessage } from "@/lib/errors";
import { formatHotelDateTime, formatStayDate } from "@/lib/format";
import type { NightAudit } from "@/lib/hotel-operations";
import type { Role } from "@/lib/types";
import FinanceCloseHistory, { ReceiptsChart } from "./finance-close-history";
import { hotelRequest, useHotelResource } from "./hotel-operations-client";
import { AuditReport, Charges, CheckList, Totals, chargeTitle, checkCopy, roomAmount, type AuditLinks } from "./night-audit-details";
import "./staff-task-dialog.css";
import "./night-audit.css";

type AuditProps = AuditLinks & {
  role: Role;
  onRules?: () => void;
  readOnly?: boolean;
};

function HotelAtNight() {
  return <svg aria-hidden="true" className="na-art" viewBox="0 0 236 104" fill="none">
    <circle cx="134" cy="57" r="42" fill="#ffda9e"/>
    <path d="M40 102V64h22V48h31V34h10V24h28V34h9v32h24v-8h18v30h24v14" fill="#104b45" stroke="#a2c9b9" strokeWidth="1.2"/>
    <path d="M13 102H232M116 24V11M104 35h26M95 102V35m44 66V68m25 34V59M79 50v52m49 0V75h-23v27M70 102V75H48v27M183 88v14" stroke="#a2c9b9"/>
    {[0,1,2,3].map(x => [0,1,2].map(y => <rect key={x + "-" + y} x={102+x*9} y={41+y*11} width="3" height="6" fill={(y+x)%3 === 0 ? "#ffda9e" : "#60958b"}/>))}
    <path d="M193 35h20m-15-9h26M8 42h49M38 32h27" stroke="#82ac9c" strokeLinecap="round"/>
  </svg>;
}

type ReviewDialog = "close" | "report" | "history" | "saved" | "totals" | "rooms";
const steps = ["Required checks", "Reconcile", "Carry forward", "Sign-off"] as const;

function Review({ data, financial, canManage, allowExport, links, unassigned, busy, commit, reload, onRules }: {
  data: NightAudit; financial: boolean; canManage: boolean; allowExport: boolean; links: AuditLinks;
  unassigned: boolean; busy: boolean; commit: () => void; reload: () => void; onRules?: () => void;
}) {
  const { businessDate, metrics, roomCharges, blockers, warnings, recentCloses = [] } = data;
  const [dialog, open] = useState<ReviewDialog | null>(null);
  const [date, select] = useState("");
  const [step, setStep] = useState<number | null>(null);
  const [reviewed, setReviewed] = useState(false);
  const focus = useRef<HTMLHeadingElement>(null);
  const selected = recentCloses.find(day => day.business_date === date);
  const ready = !blockers.length;
  const blockedLabel = blockers.length + " close blocker" + (blockers.length === 1 ? "" : "s");
  const currentDay = formatStayDate(businessDate);
  const dismiss = () => open(null);
  function move(next: number | null) {
    setStep(next);
    setReviewed(false);
    requestAnimationFrame(() => focus.current?.focus());
  }
  const required = <CheckList checks={blockers} links={links} charges={financial ? roomCharges : null}/>;
  const carry = <CheckList checks={warnings} links={links} advisory/>;
  const rooms = roomCharges && <button type="button" className="na-link" onClick={() => open("rooms")}>
    <BedDouble size={17} aria-hidden/>Room charges · {roomCharges.length}
    <b>{roomAmount(metrics)}</b><ChevronRight size={16} aria-hidden/>
  </button>;
  const totals = metrics && <button type="button" className="na-link" onClick={() => open("totals")}>
    <ReceiptText size={17} aria-hidden/>Reconciliation<ChevronRight size={16} aria-hidden/>
  </button>;
  const reviewActions = <div className="na-actions">
    <button className="na-button" aria-label="Refresh night audit" type="button" disabled={busy} onClick={reload}>
      <RefreshCw size={16} aria-hidden/><span>Refresh</span>
    </button>
    <button className="na-button" type="button" disabled={busy} onClick={() => open("report")}><Printer size={16} aria-hidden/>Report</button>
    {financial && <button className="na-button" type="button" disabled={busy} onClick={() => open("history")}><History size={16} aria-hidden/>Closed days</button>}
    {onRules && <button className="na-button" type="button" disabled={busy} onClick={onRules}><SlidersHorizontal size={16} aria-hidden/>Open Rules</button>}
  </div>;

  return <>
    <header className="na-between">
      <div className="na-day">
        <h2><CalendarCheck size={18} aria-hidden/>Operating day {currentDay}</h2>
        {data.assessedAt ? <small>Checked {formatHotelDateTime(data.assessedAt)} PHT</small> :
          data.calendarDate && data.calendarDate !== businessDate && <small>Today {formatStayDate(data.calendarDate)}</small>}
      </div>
      {reviewActions}
    </header>

    {step === null || !canManage ? <div className="na-grid">
      <div className="na-stack">
        <section className="na-card">
          <div className="na-hero">
            <div>
              <div className="na-kicker"><Moon size={16} aria-hidden/>Night audit</div>
              <h3 tabIndex={-1} ref={focus}>{ready ? "Ready for sign-off" : "Before you close"}</h3>
              <p>{ready ? canManage ? "Review the totals before closing." : "The Owner or an assigned Manager can close."
                : <><span>{blockedLabel}</span>{warnings.length > 0 && " · " + warnings.length + " can carry forward"}</>}</p>
            </div>
            <HotelAtNight/>
          </div>
          <div className="na-box">{required}</div>
        </section>
        {!!warnings.length && <section className="na-card na-box">
          <div className="na-between"><h3>Can carry forward</h3><small>Won’t block close</small></div>{carry}
        </section>}
      </div>
      {financial ? <section className="na-card na-box">
        <ReceiptsChart data={data} selected={selected} select={select}/>
        {selected ? <>
          <button type="button" className="na-link" onClick={() => open("saved")}>
            <LockKeyhole size={17} aria-hidden/>View saved close<ChevronRight size={16} aria-hidden/>
          </button>
          <button type="button" className="na-button" onClick={() => select("")}><ArrowLeft size={16} aria-hidden/>Return to open day</button>
        </> : <>
          {totals}{rooms}
          {unassigned && <p className="na-note">Ask the Owner to assign you as a day-close Manager to sign off.</p>}
          {canManage && <div className="na-sign">
            {!ready && <p className="na-note"><LockKeyhole size={17} aria-hidden/>Clear the required checks to enable sign-off.</p>}
            <button type="button" className={"na-button" + (ready ? " na-primary" : "")} disabled={busy} onClick={() => move(0)}>
              {ready ? "Review and close" : "Review checklist"}<ArrowRight size={17} aria-hidden/>
            </button>
          </div>}
        </>}
      </section> : <section className="na-card na-box na-stack">
        <ClipboardList size={25} aria-hidden/><h3>Desk handover</h3>
        <p>Resolve open arrivals, departures and your own drawer. The Owner or an assigned Manager signs off.</p>
        {links.onFollow && <button type="button" className="na-button" onClick={links.onFollow}>View follow-ups<ArrowRight size={16} aria-hidden/></button>}
      </section>}
    </div> : <section className="na-card">
      <div className="na-route" role="group" aria-label="Close checklist">
        {steps.map((name, i) => <button key={name} type="button" aria-current={i === step ? "step" : undefined} onClick={() => move(i)}>
          <span aria-hidden>{i === 0 && ready ? <CircleCheck size={18}/> : i+1}</span>{name}
        </button>)}
      </div>
      <div className="na-grid na-box">
        <div className="na-stack">
          <div>
            <span className="na-kicker">Step {step+1} of {steps.length}</span>
            <h3 tabIndex={-1} ref={focus} className="na-step-title">{["What needs attention?", "Check the money in and out", "What carries forward?", "Sign off " + currentDay][step]}</h3>
          </div>
          {step === 0 && required}
          {step === 1 && <>
            {metrics ? <dl className="na-lines">
              <div><dt>Hotel receipts</dt><dd>{cashMoney(metrics.received)}</dd></div>
              <div><dt>Refunds</dt><dd>{cashMoney(metrics.refunds)}</dd></div>
              <div className="na-total"><dt>Net receipts</dt><dd>{cashMoney(metrics.netReceipts)}</dd></div>
              <div><dt>Outstanding</dt><dd>{cashMoney(metrics.outstanding)}</dd></div>
            </dl> : <p>No financial totals supplied.</p>}
            {rooms}
          </>}
          {step === 2 && carry}
          {step === 3 && <>
            <dl className="na-lines">
              <div><dt>Required checks</dt><dd>{ready ? "Clear" : blockedLabel}</dd></div>
              <div><dt>Net receipts</dt><dd>{cashMoney(metrics?.netReceipts)}</dd></div>
              <div><dt>Room charges</dt><dd>{roomAmount(metrics)}</dd></div>
              <div><dt>Carry forward</dt><dd>{warnings.length}</dd></div>
            </dl>
            <div className="na-sign">
              <label><input type="checkbox" checked={reviewed} disabled={busy || !ready} onChange={e => setReviewed(e.target.checked)}/>
                I reviewed the assessment, ledger and carry-forward work.</label>
              <button type="button" className="na-button na-primary" disabled={busy || !ready || !reviewed} onClick={() => open("close")}>
                Close operating day<ArrowRight size={17} aria-hidden/>
              </button>
            </div>
          </>}
        </div>
        <aside className="na-guide">
          {step === 0 && <><HotelAtNight/><h3>{ready ? "Checks cleared" : blockedLabel}</h3>
            <p>{ready ? "Review the day’s receipts and posted amounts next." : "You can review the remaining steps. Sign-off stays locked."}</p></>}
          {step === 1 && <><Landmark size={26} aria-hidden/><h3>Receipts and room nights</h3>
            <p>Room postings record this night without charging guests again.</p>{totals}</>}
          {step === 2 && <><Info size={25} aria-hidden/><h3>Next shift</h3><p>Closing the day won’t release rooms or resolve pending tasks.</p></>}
          {step === 3 && <><LockKeyhole size={24} aria-hidden/><h3>{ready ? "Ready for sign-off" : blockedLabel}</h3>
            <p>{ready ? "Closing is permanent. The next operating day opens automatically." : "Return to the first step to review open checks."}</p></>}
        </aside>
      </div>
      <div className="na-between na-stepfoot">
        <button className="na-button" type="button" onClick={() => move(null)}><ArrowLeft size={16} aria-hidden/>Back to brief</button>
        <div className="na-actions">
          {step > 0 && <button type="button" className="na-button" onClick={() => move(step-1)}>Back</button>}
          {step < steps.length-1 && <button type="button" className="na-button na-primary" onClick={() => move(step+1)}>
            Next · {steps[step+1]}<ArrowRight size={15} aria-hidden/>
          </button>}
        </div>
      </div>
    </section>}

    {dialog === "close" && canManage && ready && reviewed && <Modal isOpen className="staff-task-dialog na-dialog"
      title="Close the operating day?" closeOnOverlayClick={false} onClose={dismiss} focusableBody
      footer={<div className="staff-task-actions"><ModalCloseButton>Back</ModalCloseButton>
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => { dismiss(); commit(); }}>Close {currentDay}</button>
      </div>}>
      <div className="na-stack">
        <ModalChange before={{label:"Closing", value:currentDay}} after={{label:"Opens next", value:formatStayDate(shiftDate(businessDate, 1))}}/>
        <ModalRows rows={[["Net receipts",cashMoney(metrics?.netReceipts)],["Outstanding",cashMoney(metrics?.outstanding)],
          ["Room charges to post",roomCharges?.length ?? metrics?.bookedNights ?? "—"]]}/>
        {!!warnings.length && <ModalNote tone="warn" title="Can carry forward">
          {warnings.map((item,i) => <span className="modal-note-line" key={i}>{checkCopy(item.code)[1]}</span>)}
        </ModalNote>}
        <ModalNote title="This close is permanent">Haven checks for blockers again before posting. Guest balances stay unchanged.</ModalNote>
      </div>
    </Modal>}
    {dialog === "report" && <AuditReport data={data} financial={financial} dismiss={dismiss}/>}
    {financial && (dialog === "history" || dialog === "saved") &&
      <FinanceCloseHistory closes={recentCloses} initialDate={dialog === "saved" ? date : ""} allowExport={allowExport} dismiss={dismiss}/>}
    {financial && dialog === "totals" && metrics && <Modal isOpen className="staff-task-dialog na-dialog" title="Reconciliation"
      description={currentDay} onClose={dismiss} focusableBody footer={<ModalCloseButton>Done</ModalCloseButton>}>
      <div className="na-stack"><Totals metrics={metrics}/></div>
    </Modal>}
    {financial && dialog === "rooms" && roomCharges && <Modal isOpen className="staff-task-dialog na-dialog" title="Room charges"
      description={currentDay} onClose={dismiss} focusableBody footer={<ModalCloseButton>Done</ModalCloseButton>}>
      <div className="na-stack">
        <strong>{chargeTitle(data)}</strong><p className="na-note">One charge posts per room for this night. Guest balances stay unchanged.</p>
        <Charges rows={roomCharges}/>
      </div>
    </Modal>}
  </>;
}

function DayClose({ role, onRules, readOnly, ...links }: AuditProps) {
  const { data, error: loadError, loading, refresh } = useHotelResource<NightAudit>("/api/staff/night-audit");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState("");
  const [activation, ask] = useState(false);
  const financial = role === "manager" || role === "owner";
  const canManage = !loading && !loadError && !readOnly && data?.canManage === true && financial;
  const unassigned = !readOnly && role === "manager" && data?.canManage === false;
  const allowExport = role === "owner" && !readOnly;
  const rules = allowExport ? onRules : undefined;
  const pending = useRef<{ businessDate: string; expectedVersion: number; idempotencyKey: string } | null>(null);
  const submitting = useRef(false);

  async function commit(close: boolean) {
    if (!data || !canManage || submitting.current || close !== data.active || (close && data.blockers.length)) return;
    submitting.current = true;
    ask(false);
    setBusy(true);
    setError("");
    setDone("");
    try {
      if (close) {
        if (pending.current?.businessDate !== data.businessDate || pending.current?.expectedVersion !== data.version) {
          pending.current = { businessDate: data.businessDate, expectedVersion: data.version, idempotencyKey: crypto.randomUUID() };
        }
        const result = await hotelRequest<{ business_date: string; snapshot?: { bookedNights: number } }>("/api/staff/night-audit/close", pending.current);
        const posted = result.snapshot?.bookedNights;
        setDone(`Operating day ${result.business_date} closed.${posted ? ` ${posted} room ${posted === 1 ? "charge" : "charges"} posted.` : ""}`);
        pending.current = null;
      } else {
        await hotelRequest("/api/staff/operational-date", {});
        setDone("Operating-day tracking started.");
      }
    } catch (e) {
      setError(userMessage(e, close ? "We couldn't confirm the close. Check the record before trying again." :
        "We couldn't confirm activation. Check the record before trying again."));
    } finally {
      // Re-read the version and actor capability even on ambiguous failures.
      await refresh();
      submitting.current = false;
      setBusy(false);
    }
  }

  function reload() {
    setError("");
    setDone("");
    ask(false);
    void refresh();
  }

  return <section className="na-app" aria-label="Day close">
    {error && <p className="na-notice na-error" role="alert"><CircleAlert size={18} aria-hidden/>{error}</p>}
    {done && <p className="na-notice" role="status"><CircleCheck size={18} aria-hidden/>{done}</p>}
    {busy || loading ? <div className="na-card na-box" role="status">{busy ? data?.active ? "Closing the operating day…" : "Starting tracking…" : "Checking the operating day…"}</div>
      : loadError || !data ? <div className="na-between na-card na-box"><p role="alert">Assessment unavailable. {loadError}</p>
        <button type="button" className="na-button" onClick={reload}>Try again</button></div>
      : data.active ? <Review data={data} financial={financial} canManage={canManage} allowExport={allowExport}
          links={links} unassigned={unassigned} busy={busy} commit={() => void commit(true)} reload={reload} onRules={rules}/>
      : <div className="na-card">
        <div className="na-hero">
          <div><div className="na-kicker"><Moon size={16} aria-hidden/>Night audit</div>
            <h3>Operating-day tracking is off</h3><p>Booking and security clocks continue normally.</p></div>
          <HotelAtNight/>
        </div>
        <div className="na-box na-stack">
          {unassigned && <p>Ask the Owner to assign you as a day-close Manager to start tracking.</p>}
          <div className="na-actions">
            {canManage && <button type="button" className="na-button na-primary" onClick={() => ask(true)}>Start operating-day tracking</button>}
            {rules && <button type="button" className="na-button" onClick={rules}>Open Rules</button>}
            <button type="button" className="na-button" onClick={reload} aria-label="Refresh night audit"><RefreshCw size={16} aria-hidden/>Refresh</button>
          </div>
        </div>
        {activation && canManage && <Modal isOpen className="staff-task-dialog na-dialog" title="Start operating-day tracking?"
          onClose={() => ask(false)} closeOnOverlayClick={false} footer={<div className="staff-task-actions">
            <ModalCloseButton>Back</ModalCloseButton><button className="btn btn-primary" type="button" onClick={() => void commit(false)}>Confirm tracking activation</button>
          </div>}>
          <p>Tracking starts on the current hotel date{data.calendarDate && " (" + formatStayDate(data.calendarDate) + ")"}. Historical records keep their original dates.</p>
        </Modal>}
      </div>}
  </section>;
}

export default function NightAuditPanel(props: AuditProps) {
  return <DayClose key={props.role + ":" + Boolean(props.readOnly)} {...props}/>;
}
