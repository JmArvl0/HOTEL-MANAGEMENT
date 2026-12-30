import { useState } from "react";
import { Banknote, BedDouble, BookOpen, ChevronRight, CircleAlert, CircleCheck, ClipboardCheck,
  Clock3, DoorOpen, Info, LogOut, Moon, Printer, ReceiptText, type LucideIcon } from "lucide-react";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { printDownload } from "@/components/ui/download-menu";
import type { DailyMetrics, NightAudit, RoomChargePreview } from "@/lib/hotel-operations";
import { cashMoney } from "@/lib/cash-shift-display";
import { formatStayDate, formatHotelDateTime } from "@/lib/format";

type Check = NightAudit["blockers"][number];
type CheckCopy = [icon: LucideIcon, title: string, owner: string, detail: string];

const CHECKS: Record<string, CheckCopy> = {
  UNRESOLVED_DEPARTURE: [LogOut, "Departure still open", "Front Desk",
    "A guest due to leave is still checked in. Front Desk checks the guest out or extends the stay."],
  UNRESOLVED_ARRIVAL: [DoorOpen, "Arrival still open", "Front Desk",
    "Confirm the arrival or record a no-show or cancellation in the booking."],
  OPEN_CASH_SHIFT: [Banknote, "Cash drawer left open", "Cashier or assigned Manager",
    "Count and close any drawer opened on or before this operating day. Newer drawers can stay open."],
  CALENDAR_DAY_STILL_OPEN: [Moon, "Day still in progress", "Hotel clock",
    "Wait until the operating day ends at midnight, hotel time."],
  CLOSE_CUTOFF_NOT_REACHED: [Clock3, "No-show cutoff pending", "Hotel clock",
    "Check arrivals again after the hotel’s no-show cutoff."],
  LEDGER_RECONCILIATION_REQUIRED: [ReceiptText, "Folio out of balance", "Assigned Manager",
    "Compare charges, payments and adjustments in Guest Folios. Reconcile the balance before closing."],
  FROZEN_RATES_REQUIRED: [BedDouble, "Missing nightly rate", "Reservations",
    "Check the saved rate for each affected stay before closing."],
  OPERATING_DAY_NOT_ACTIVE: [Moon, "Tracking is off", "Owner or assigned Manager",
    "Start tracking to open the first operating day."],
  UNRECONCILED_CASH_SHIFT: [Banknote, "Drawer review pending", "Assigned Manager",
    "A closed drawer still needs variance review in Drawer & Refund Review."],
  FOLIO_TOTAL_REVIEW: [ReceiptText, "Check folio totals", "Assigned Manager",
    "A folio total differs from the stay. Review the charges and adjustments in Guest Folios."],
  PENDING_INSPECTIONS: [ClipboardCheck, "Rooms awaiting inspection", "Manager",
    "Review pending inspections before releasing these rooms."],
  OPEN_HANDOVER_WORK: [BookOpen, "Open shift follow-ups", "Department leads",
    "Work stays in the follow-up queue until staff resolve it."],
};

export function checkCopy(code: string): CheckCopy {
  // Never drop a check introduced by a newer server.
  return Object.hasOwn(CHECKS, code) ? CHECKS[code] : [CircleAlert, code.replaceAll("_", " ").toLowerCase(), "Hotel team", code];
}

export type AuditLinks = {
  onReservation?: (id: string) => void;
  onCash?: () => void;
  onFolios?: () => void;
  onFollow?: () => void;
};

export function CheckList({ checks, links, advisory = false, charges }: {
  checks: Check[]; links: AuditLinks; advisory?: boolean; charges?: RoomChargePreview[] | null;
}) {
  const [current, select] = useState<Check | null>(null);
  const { onCash, onReservation, onFolios, onFollow } = links;
  const selected = current && checks.includes(current) ? current : null;
  const booking = selected?.reservationId;
  const missing = selected?.code === "FROZEN_RATES_REQUIRED" ? charges?.filter(c => c.amount === null) : null;
  const cash = selected?.code === "OPEN_CASH_SHIFT";
  const folios = selected?.code === "FOLIO_TOTAL_REVIEW" || selected?.code === "LEDGER_RECONCILIATION_REQUIRED";
  const follow = selected?.code === "OPEN_HANDOVER_WORK";
  const dismiss = () => select(null);
  function navigate(action: () => void) {
    dismiss();
    action();
  }
  if (!checks.length) return <p className="na-clear"><CircleCheck size={19} aria-hidden/>
    {advisory ? "No pending checks to carry forward." : "All required checks passed."}</p>;

  return <div className="na-checks">
    {checks.map((item, index) => {
      const [Icon, title, owner] = checkCopy(item.code);
      return <button type="button" key={item.code + index} className="na-check" data-required={!advisory}
        aria-haspopup="dialog" onClick={() => select(item)}>
        <span className="na-icon"><Icon size={19} aria-hidden/></span>
        <span><b>{title}</b><small>{owner}{item.reservationId && " · " + item.reservationId}</small></span>
        <span className="na-target">Details</span><ChevronRight size={17} aria-hidden/>
      </button>;
    })}
    {selected && <Modal isOpen className="staff-task-dialog na-dialog" title={checkCopy(selected.code)[1]}
      onClose={dismiss} description={advisory ? "Can carry forward" : "Required before close"}
      footer={<div className="staff-task-actions">
        <ModalCloseButton>Back</ModalCloseButton>
        {booking && onReservation && <button className="btn btn-primary" type="button" aria-label={"Open booking " + booking}
          onClick={() => navigate(() => onReservation(booking))}>Open booking</button>}
        {cash && onCash && <button className="btn btn-primary" type="button" onClick={() => navigate(onCash)}>View Cash &amp; Shifts</button>}
        {folios && onFolios && <button className="btn btn-primary" type="button" onClick={() => navigate(onFolios)}>View guest folios</button>}
        {follow && onFollow && <button className="btn btn-primary" type="button" onClick={() => navigate(onFollow)}>Open follow-ups</button>}
      </div>}>
      <div className="na-stack">
        <div className="na-note"><Info size={19} aria-hidden/><div><strong>{checkCopy(selected.code)[2]}</strong>
          <p>{checkCopy(selected.code)[3]}</p></div></div>
        {booking && <p>Booking <strong>{booking}</strong></p>}
        {missing && missing.length > 0 && <Charges rows={missing} onReservation={onReservation && (id => navigate(() => onReservation(id)))}/>}
      </div>
    </Modal>}
  </div>;
}

export function roomAmount(metrics: DailyMetrics | null) {
  return metrics?.roomAccrual === null ? "Unresolved frozen rates" : cashMoney(metrics?.roomAccrual);
}

export function Totals({ metrics, saved = false }: { metrics: DailyMetrics; saved?: boolean }) {
  const amounts = {
    "Hotel receipts": cashMoney(metrics.received),
    "Refunds": cashMoney(metrics.refunds),
    "Net receipts": cashMoney(metrics.netReceipts),
    [saved ? "Outstanding at close" : "Outstanding at assessment"]: cashMoney(metrics.outstanding),
    "Booked room accrual": roomAmount(metrics),
    "Assessed charges": cashMoney(metrics.assessedCharges),
    "Signed adjustments": cashMoney(metrics.adjustments),
    ...(!saved && {
      "Cancellation fees (net)": cashMoney(metrics.cancellationFees ?? 0),
      "No-show fees (net)": cashMoney(metrics.noShowFees ?? 0),
      "Booked room nights": metrics.bookedNights,
      "Live occupied rooms": metrics.liveOccupiedRooms,
      "Active capacity": metrics.capacity,
      "Serviceable capacity": metrics.serviceableCapacity,
    }),
  };
  return <>
    <dl className="na-lines">
      {Object.entries(amounts).map(([key,value]) => <div key={key} className={key === "Net receipts" ? "na-total" : undefined}>
        <dt>{key}</dt><dd>{value ?? "—"}</dd>
      </div>)}
    </dl>
    {!saved && <small>Capacity uses closing inventory. Occupancy is a snapshot. Receipts follow posting dates after tracking starts and calendar dates before it.</small>}
  </>;
}

export function Charges({ rows, onReservation }: { rows: RoomChargePreview[]; onReservation?: (id: string) => void }) {
  if (!rows.length) return <p>No rooms were booked for this night.</p>;
  return <ul className="na-charges">
    {rows.map(row => <li key={row.reservationId}>
      <div><strong>{row.room ? "Room " + row.room : "No room yet"}</strong>
        <small>{[row.guest, row.roomType].filter(Boolean).join(" · ")}</small></div>
      <b>{row.amount === null ? "No saved rate" : cashMoney(row.amount)}</b>
      {onReservation && <button className="na-button" type="button" aria-label={"Open booking " + row.reservationId}
        onClick={() => onReservation(row.reservationId)}>Open booking</button>}
    </li>)}
  </ul>;
}

export function chargeTitle(data: NightAudit) {
  const count = data.roomCharges?.length ?? 0;
  return "Room charges for this close · " + count + (count === 1 ? " room · " : " rooms · ") + roomAmount(data.metrics);
}

function ReportChecks({ checks, title }: { checks: Check[]; title: string }) {
  return <section><h3>{title}</h3>
    {checks.length ? checks.map(({ code, reservationId }, index) => {
      const [, name, owner, detail] = checkCopy(code);
      return <div className="na-reportline" key={code + index}>
        <b>{name} · {owner}{reservationId && " · " + reservationId}</b><p>{detail}</p>
      </div>;
    }) : <p>None</p>}
  </section>;
}

export function AuditReport({ data, financial, dismiss }: { data: NightAudit; financial: boolean; dismiss: () => void }) {
  return <Modal isOpen className="staff-task-dialog na-dialog na-report" title="Operating-day report"
    size="lg" focusableBody onClose={dismiss}
    footer={<div className="staff-task-actions"><ModalCloseButton>Done</ModalCloseButton>
      <button type="button" className="btn btn-primary" onClick={printDownload.run}>
        <Printer size={17} aria-hidden/>Print / Save as PDF
      </button></div>}>
    <div className="na-stack">
      <div><strong>Operating day {formatStayDate(data.businessDate)}</strong>
        {data.assessedAt && <small>Assessed {formatHotelDateTime(data.assessedAt)} PHT</small>}</div>
      <ReportChecks checks={data.blockers} title="Required before close"/>
      <ReportChecks checks={data.warnings} title="Can carry forward"/>
      {financial && data.metrics && <><h3>Reconciliation</h3><Totals metrics={data.metrics}/></>}
      {financial && data.roomCharges && <><h3>{chargeTitle(data)}</h3><Charges rows={data.roomCharges}/></>}
    </div>
  </Modal>;
}
