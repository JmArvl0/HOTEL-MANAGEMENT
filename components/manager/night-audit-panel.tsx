"use client";
import { ArrowRight, CircleAlert, CircleCheck, Info, Moon, Printer, RefreshCw } from "lucide-react";
import { CloseStatus } from "./close-status";
import { userMessage } from "@/lib/errors";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import type { Role } from "@/lib/types";
import "./operation-closing.css";
import { useRef, useState } from "react";
import type {NightAudit} from "@/lib/hotel-operations";
import {hotelRequest,useHotelResource} from "./hotel-operations-client";
import { printDownload } from "@/components/ui/download-menu";
import {formatHotelDateTime,formatStayDate} from "@/lib/format";
import {cashMoney as formatPeso} from "@/lib/cash-shift-display";
import {OperationsConfirm} from "./operations-confirm";
import {ModalChange,ModalNote,ModalRows} from "@/components/ui/modal-parts";
import {shiftDate} from "@/lib/analytics/types";
import FinanceCloseHistory from "./finance-close-history";

// Plain-language close checks: what is wrong and who fixes it. Unknown codes fall back
// to the code itself so a new server check is never hidden.
const CLOSE_CHECKS: Record<string, string> = {
  UNRESOLVED_DEPARTURE: "A guest due to leave is still checked in. Front Desk checks the guest out or extends the stay.",
  UNRESOLVED_ARRIVAL: "An arrival is still waiting. Front Desk checks the guest in, or records a no-show or cancellation.",
  OPEN_CASH_SHIFT: "A cash drawer from this day is still open. Its cashier closes it, or the day-close Manager closes it in Cash & Shifts.",
  CALENDAR_DAY_STILL_OPEN: "This calendar day has not ended yet. Close it after midnight hotel time.",
  CLOSE_CUTOFF_NOT_REACHED: "The no-show cutoff for this day has not passed yet.",
  LEDGER_RECONCILIATION_REQUIRED: "A guest folio does not add up. The day-close Manager reviews it in Guest Folios.",
  FROZEN_RATES_REQUIRED: "A stay is missing its saved nightly rate. Review the booking before closing.",
  OPERATING_DAY_NOT_ACTIVE: "Operating-day tracking is not on yet.",
  UNRECONCILED_CASH_SHIFT: "A closed drawer still needs variance review in Drawer & Refund Review.",
  FOLIO_TOTAL_REVIEW: "A folio total looks different from its stay. Check it when you can.",
  PENDING_INSPECTIONS: "Rooms are waiting for a Manager inspection.",
  OPEN_HANDOVER_WORK: "Department follow-ups are still open.",
};
const closeCheck = (code: string) => CLOSE_CHECKS[code] ?? code.replaceAll("_", " ").toLowerCase();
type AuditProps = {
  role: Role;
  onReservation?: (id: string) => void;
  onCash?: () => void;
  onFolios?: () => void;
  onRules?: () => void;
  readOnly?: boolean;
};

function AuditChecks({ data, onReservation, onCash, onFolios }: { data: NightAudit } & Pick<AuditProps, "onReservation" | "onCash" | "onFolios">) {
  return <>
    <div className="oc-row">
      <div>
        <h3>Operating day {data.businessDate}</h3>
        <small>{data.calendarDate && data.calendarDate !== data.businessDate && `Calendar day ${data.calendarDate} · `}
          {data.assessedAt && `Assessed ${formatHotelDateTime(data.assessedAt)} PHT`}</small>
      </div>
      <CloseStatus blockers={data.blockers.length}/>
    </div>
    <h4>Required before close</h4>
    <ul className="oc-lines">
      {data.blockers.length ? data.blockers.map((blocker, index) => <li key={blocker.code + index} className="oc-line">
        <span className="oc-icon" data-tone="amber"><CircleAlert aria-hidden size={18}/></span>
        <span>{closeCheck(blocker.code)}</span>
        {blocker.code === "OPEN_CASH_SHIFT" && onCash && <button type="button" className="oc-button" onClick={onCash}>View Cash &amp; Shifts</button>}
        {blocker.code === "LEDGER_RECONCILIATION_REQUIRED" && onFolios && <button type="button" className="oc-button" onClick={onFolios}>View guest folios</button>}
        {blocker.reservationId && onReservation && <button type="button" className="oc-button" aria-label={`Open booking ${blocker.reservationId}`} onClick={() => onReservation(blocker.reservationId!)}>Open booking</button>}
      </li>) : <li className="oc-line"><span className="oc-icon" data-tone="green"><CircleCheck size={17} aria-hidden/></span>No current close blockers.</li>}
    </ul>
    {!!data.warnings.length && <>
      <div className="oc-row oc-carry"><h4>Can carry forward</h4><small>{data.warnings.length} advisory {data.warnings.length === 1 ? "check" : "checks"}</small></div>
      <ul className="oc-lines">{data.warnings.map((warning, index) => <li key={warning.code + index} className="oc-line">
        <span className="oc-icon"><Info size={17} aria-hidden/></span><span>{closeCheck(warning.code)}</span>
        {warning.code === "FOLIO_TOTAL_REVIEW" && onFolios && <button type="button" className="oc-button" onClick={onFolios}>View guest folios</button>}
      </li>)}</ul>
    </>}
  </>;
}

function AuditTotals({ data, report = false }: { data: NightAudit; report?: boolean }) {
  const { metrics, roomCharges } = data;
  return <>
    {metrics && <details className="oc-details" open={report}>
      <summary>Reconciliation · {formatPeso(metrics.netReceipts)} net</summary>
      <dl className="oc-metrics">
        {Object.entries({
          "Booked room nights": metrics.bookedNights, "Live occupied rooms": metrics.liveOccupiedRooms,
          "Active capacity": metrics.capacity, "Serviceable capacity": metrics.serviceableCapacity,
        }).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? "—"}</dd></div>)}
        {Object.entries({
          "Booked room accrual": metrics.roomAccrual, "Hotel receipts": metrics.received, "Refunds paid": metrics.refunds,
          "Net receipts": metrics.netReceipts, "Assessed charges": metrics.assessedCharges,
          "Cancellation fees (net)": metrics.cancellationFees ?? 0, "No-show fees (net)": metrics.noShowFees ?? 0,
          "Signed adjustments": metrics.adjustments, "Outstanding at assessment": metrics.outstanding,
        }).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value === null ? "Unresolved frozen rates" : formatPeso(value)}</dd></div>)}
      </dl>
      <p className="oc-subtle">Capacity uses closing inventory. Occupied rooms reflect the physical rack at assessment. Booked nights are separate.</p>
      <p className="oc-subtle">Receipts use server postings after tracking starts. Earlier payments keep their original calendar timestamps.</p>
    </details>}
    {roomCharges && <details className="oc-details" open={report}>
      <summary>Room charges for this close · {roomCharges.length} {roomCharges.length === 1 ? "room" : "rooms"} · {metrics?.roomAccrual == null ? "Unresolved frozen rates" : formatPeso(metrics.roomAccrual)}</summary>
      {roomCharges.length ? <>
        <p>One charge posts per room for this night. Each stay total already includes it, so guest balances stay the same.</p>
        <ul className="oc-lines">{roomCharges.map(charge => <li className="oc-row" key={charge.reservationId}>
          <div><strong>{charge.room ? `Room ${charge.room}` : "No room yet"}</strong>
            <small>{[charge.guest, charge.roomType].filter(Boolean).join(" · ")}</small></div>
          <b>{charge.amount === null ? "No saved rate" : formatPeso(charge.amount)}</b>
        </li>)}</ul>
      </> : <p>No rooms were booked for this night.</p>}
    </details>}
  </>;
}

export default function NightAuditPanel({ role, onReservation, onCash, onFolios, onRules, readOnly = false }: AuditProps) {
  const { data, error: loadError, loading, refresh } = useHotelResource<NightAudit>("/api/staff/night-audit");
  const [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const [reviewed, setReviewed] = useState(false), [done, setDone] = useState("");
  const [dialog, open] = useState<"close" | "activate" | "report" | null>(null);
  const financial = role === "manager" || role === "owner";
  const canManage = !loading && !loadError && !readOnly && data?.canManage === true && financial;
  const pending = useRef<{ businessDate: string; expectedVersion: number; idempotencyKey: string } | null>(null);
  async function close() {
    if (!data?.active || !canManage || !reviewed || busy || data.blockers.length) return;
    open(null);
    setReviewed(false);
    setBusy(true);
    setError("");
    setDone("");
    if (pending.current?.businessDate !== data.businessDate || pending.current?.expectedVersion !== data.version) {
      pending.current = { businessDate: data.businessDate, expectedVersion: data.version, idempotencyKey: crypto.randomUUID() };
    }
    try {
      const result = await hotelRequest<{ business_date: string; snapshot?: { bookedNights: number } }>("/api/staff/night-audit/close", pending.current);
      const posted = result.snapshot?.bookedNights;
      setDone(`Operating day ${result.business_date} closed.${posted ? ` ${posted} room ${posted === 1 ? "charge" : "charges"} posted.` : ""}`);
      pending.current = null;
      await refresh();
    } catch (e) {
      setError(userMessage(e, "We couldn't confirm the close. Check the record before trying again."));
    } finally {
      setBusy(false);
    }
  }
  async function activate() {
    if (!canManage || busy || data?.active) return;
    open(null);
    setBusy(true);
    setError("");
    try {
      await hotelRequest("/api/staff/operational-date", {});
      await refresh();
    } catch (e) {
      setError(userMessage(e, "We couldn't confirm activation. Check the record before trying again."));
    } finally {
      setBusy(false);
    }
  }
  function reload() {
    open(null);
    setReviewed(false);
    setError("");
    setDone("");
    void refresh();
  }
  const ownerRules = role === "owner" && !readOnly && onRules;
  return <section className="oc-section oc-audit">
    <header className="oc-row">
      <h2>Day close</h2>
      <div className="oc-actions">
        <button type="button" className="oc-button" aria-label="Refresh night audit" disabled={loading || busy} onClick={reload}><RefreshCw size={16} aria-hidden/>Refresh</button>
        {!loading && !loadError && data?.active && <button type="button" className="oc-button" disabled={busy} onClick={() => open("report")}><Printer size={16} aria-hidden/>Report</button>}
        {ownerRules && <button type="button" className="oc-button" onClick={ownerRules}>Open Rules<ArrowRight size={16} aria-hidden/></button>}
      </div>
    </header>
    {error && <p role="alert">{error}</p>}
    {done && <p className="oc-note" role="status" data-tone="green"><CircleCheck size={18} aria-hidden/><strong>{done}</strong></p>}
    {loadError ? <p role="alert">Assessment unavailable. {loadError} Refresh before taking action.</p>
      : loading ? <p role="status">Checking the operating day…</p>
        : data?.active ? <>
          <div className="oc-audit-grid">
            <section className="oc-card">
              <AuditChecks data={data} onCash={onCash} onReservation={onReservation} onFolios={onFolios}/>
            </section>
            {financial && <section className="oc-card oc-signoff">
              <div className="oc-row"><h3>{canManage ? "Sign-off" : "Day summary"}</h3><Moon size={20} aria-hidden/></div>
              <AuditTotals data={data}/>
              {!readOnly && role === "manager" && data.canManage === false && <p>Only the Owner or a designated day-close Manager can close the day. Ask the Owner to assign you.</p>}
              {canManage && <>
                {data.blockers.length > 0 && <p className="oc-subtle">Clear the required checks to continue.</p>}
                <label className="oc-check"><input type="checkbox" disabled={busy || !!data.blockers.length} checked={reviewed} onChange={e => setReviewed(e.target.checked)}/>
                  I reviewed the assessment, ledger and carry-forward work.</label>
                <button type="button" className="oc-button oc-primary" disabled={busy || !reviewed || data.blockers.length > 0} onClick={() => open("close")}>
                  {busy ? "Closing…" : "Close operating day"}<ArrowRight size={16} aria-hidden/>
                </button>
              </>}
            </section>}
          </div>
          {financial && <FinanceCloseHistory closes={data.recentCloses ?? []} allowExport={role === "owner" && !readOnly}/>}
          {dialog === "close" && canManage && <OperationsConfirm title="Close the hotel day?" action={"Close " + formatStayDate(data.businessDate)}
            cancel={() => open(null)} confirm={() => void close()} aside={<>
              <h3>The hotel day after this</h3>
              <ModalChange before={{ label: "Now", value: formatStayDate(data.businessDate), text: "Open" }}
                after={{ label: "After you close", value: formatStayDate(shiftDate(data.businessDate, 1)), text: "Open" }}/>
            </>}>
            {data.metrics && <ModalRows rows={[["Net receipts", formatPeso(data.metrics.netReceipts)], ["Outstanding", formatPeso(data.metrics.outstanding)]]}/>}
            {!!data.warnings.length && <ModalNote tone="warn" title={data.warnings.length + " carry-forward " + (data.warnings.length === 1 ? "check" : "checks")}>
              {data.warnings.map((w, i) => <span className="modal-note-line" key={i}>{closeCheck(w.code)}</span>)}
            </ModalNote>}
            <ModalNote title="You can’t undo this">The closed record is permanent. Haven checks for blockers again before it closes.</ModalNote>
          </OperationsConfirm>}
          {dialog === "report" && <Modal isOpen className="staff-task-dialog oc-dialog oc-report" title="Operating-day report" size="lg" onClose={() => open(null)}
            footer={<div className="staff-task-actions">
              <ModalCloseButton>Done</ModalCloseButton>
              <button type="button" className="btn btn-primary" onClick={printDownload.run}><Printer size={18} aria-hidden/>Print / Save as PDF</button>
            </div>}>
            <div className="oc-report-content">
              <AuditChecks data={data}/>
              {financial && <AuditTotals data={data} report/>}
            </div>
          </Modal>}
        </> : data ? <div className="oc-card oc-stack">
          <h3>Operating-day tracking is off</h3>
          <p>Booking and security clocks continue normally.</p>
          {!readOnly && role === "manager" && data.canManage === false && <p>Ask the Owner to assign you as a day-close Manager to start tracking.</p>}
          {canManage && <div><button type="button" className="oc-button oc-primary" disabled={busy} onClick={() => open("activate")}>Start operating-day tracking</button></div>}
          {dialog === "activate" && canManage && <OperationsConfirm title="Start operating-day tracking?" action="Confirm tracking activation"
            cancel={() => open(null)} confirm={() => void activate()}>
            <p>Tracking starts with the current hotel-local date. Historical records keep their original dates.</p>
          </OperationsConfirm>}
        </div> : null}
  </section>;
}
