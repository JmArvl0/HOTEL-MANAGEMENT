import { CheckCheck, Clock3, CornerDownLeft, Handshake, Printer, Send } from "lucide-react";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { STAGES, type RefundTrack } from "@/lib/cash-review";
import { canResend, withFinance, type FinanceRecord } from "@/lib/owner-money";
import { refundDate, RefundTracker } from "./refund-tracker";
import "./refunds.css";

export type RefundRow = Omit<RefundTrack, "recent" | "exception"> & { exception?: boolean; record?: FinanceRecord };
export function rowOf(record: FinanceRecord): RefundRow {
  return {
    id: record.sourceId, timeZone: record.timeZone, guest: record.who, booking: record.booking || record.reservationId, amount: record.amount,
    stage: record.state, at: record.updatedAt || record.sentAt, requestedAt: record.requestedAt, sentAt: record.sentAt,
    updatedAt: record.updatedAt, reason: record.about, reference: record.reference, note: record.note, record,
  };
}

const formatter = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });
export const amountText = (value: number) => formatter.format(value);
export const actionLabel = (record: FinanceRecord) => canResend(record) ? "Correct & resend" : withFinance(record) ? "Record outcome" : "";
export const basis = (row: RefundRow) => row.exception ? "Approved exception" : row.reason || "Hotel refund policy";
const icons = { back: CornerDownLeft, unsent: Clock3, sent: Send, accepted: Handshake, paid: CheckCheck };
export function RefundBadge({ stage }: Pick<RefundRow, "stage">) {
  const Icon = icons[stage];
  return <span className="rf-badge" data-stage={stage}><Icon size={15} aria-hidden />{STAGES.find(([s]) => s === stage)?.[1]}</span>;
}
export function RefundAdvice({ row, owner }: { row: RefundRow; owner: boolean }) {
  const copy = {
    back: !row.sentAt ? owner ? "Check refund delivery with the system administrator." : "Check the failed refund with the Owner." : owner ? "Confirm the correction with Finance before resending." : "The Owner can correct this and resend it to Finance.",
    unsent: owner ? "No Finance record yet. Ask the system administrator to check delivery." : "No Finance record yet. Tell the Owner.",
    sent: "Waiting for Finance to respond.",
    accepted: "Finance accepted the request. Payment is still pending.",
    paid: "The refund has been recorded as paid.",
  };
  const Icon = icons[row.stage];
  return <div className="rf-advice" data-stage={row.stage}><Icon size={19} aria-hidden />
    <div>{row.note && <strong>{row.note}</strong>}{copy[row.stage]}</div>
  </div>;
}

export function RefundFacts({ row }: { row: RefundRow }) {
  return <dl className="rf-facts">
    <div><dt>Basis</dt><dd>{basis(row)}</dd></div>
    {row.exception && row.reason && <div><dt>Reason</dt><dd>{row.reason}</dd></div>}
    {row.requestedAt && <div><dt>Requested</dt><dd>{refundDate(row.requestedAt, row.timeZone)}</dd></div>}
    {row.sentAt && <div><dt>{row.record?.resent ? "Sent again" : "Sent"}</dt><dd>{refundDate(row.sentAt, row.timeZone)}</dd></div>}
    {row.updatedAt && row.stage !== "sent" && <div><dt>{row.stage === "paid" ? "Paid" : row.stage === "accepted" ? "Accepted" : "Returned"}</dt><dd>{refundDate(row.updatedAt, row.timeZone)}</dd></div>}
    {(row.reference || row.stage === "paid") && <div><dt>Finance reference</dt><dd>{row.reference || "Not recorded"}</dd></div>}
    {row.record?.resent && <div><dt>Last correction · {row.record.resent.count} {row.record.resent.count === 1 ? "resend" : "resends"}</dt><dd>{row.record.resent.note}</dd></div>}
  </dl>;
}

export function RefundDetails({ row, owner, onEdit, onClose }: { row: RefundRow; owner: boolean; onEdit?: () => void; onClose: () => void }) {
  const action = row.record && actionLabel(row.record);
  return <Modal isOpen title={row.stage === "paid" ? "Payout record" : "Refund details"} description={[row.guest, row.booking].filter(Boolean).join(" · ")}
    onClose={onClose} className="staff-task-dialog rf-dialog" footer={<div className="staff-task-actions">
      <ModalCloseButton>Close</ModalCloseButton>
      {row.stage === "paid" && <button type="button" className="btn btn-accent" onClick={() => window.print()}><Printer size={16} aria-hidden />Print record</button>}
      {action && onEdit && <button type="button" className="btn btn-accent" onClick={onEdit}>{action}</button>}
    </div>}>
    <div className="rf-info">
      <div className="rf-strip"><RefundBadge stage={row.stage} /><strong>{amountText(row.amount)}</strong></div>
      <RefundTracker timeZone={row.timeZone} stage={row.stage} requestedAt={row.requestedAt} sentAt={row.sentAt} updatedAt={row.updatedAt} />
      <RefundFacts row={row} />
      <RefundAdvice row={row} owner={owner} />
      <small>Refund ID · {row.id}</small>
    </div>
  </Modal>;
}
