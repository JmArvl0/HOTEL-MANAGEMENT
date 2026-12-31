import { CheckCheck, CircleSlash2, Clock3, CornerDownLeft, FileText, Handshake, Search, Send, type LucideIcon } from "lucide-react";
import { HOTEL_TIME_ZONE } from "@/lib/format";
import type { RefundStage } from "@/lib/cash-review";
import "./refund-tracker.css";

export type RefundProgress = RefundStage | "pending" | "review" | "cancelled";
type Step = [label: string, icon: LucideIcon, at?: string | null];
type Props = { timeZone?: string; stage: RefundProgress; requestedAt?: string | null; sentAt?: string | null; updatedAt?: string | null; guest?: boolean };
// Reuse formatters when the ledger has many entries from the same hotel.
const dates = new Map<string, Intl.DateTimeFormat>();
export function refundDate(at: string, timeZone = HOTEL_TIME_ZONE, short = false) {
  if (!Number.isFinite(Date.parse(at))) return "Not recorded";
  const key = timeZone + (short ? ":day" : ":stamp");
  let format = dates.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat("en-PH", short
      ? { timeZone, month: "short", day: "numeric" }
      : { timeZone, dateStyle: "medium", timeStyle: "short" });
    dates.set(key, format);
  }
  return format.format(new Date(at));
}

/** Paid can follow sent directly. Never infer an acceptance or its date from a payment. */
export function RefundTracker({ stage, requestedAt, sentAt, updatedAt, guest, timeZone }: Props) {
  const paid = stage === "paid", cancelled = stage === "cancelled";
  const review = stage === "back" || stage === "review";
  const steps: Step[] = [["Requested", FileText, requestedAt]];
  let current = 0;
  if (cancelled) {
    steps.push(["Cancelled", CircleSlash2, updatedAt]);
    current = 1;
  } else {
    if (guest || stage === "pending" || stage === "review" || (paid && !sentAt)) {
      if (!paid) {
        steps.push(review ? ["Under review", Search, updatedAt] : ["In process", Clock3, updatedAt]);
        current = 1;
      }
    } else {
      steps.push(["Sent", Send, sentAt ?? (stage === "sent" ? updatedAt : null)]);
      if (!paid) steps.push(review ? ["Returned", CornerDownLeft, updatedAt] : ["Accepted", Handshake, stage === "accepted" ? updatedAt : null]);
      current = stage === "unsent" ? 0 : stage === "sent" ? 1 : 2;
    }
    if (paid) current = steps.length;
    steps.push([paid ? "Paid" : "Payout", CheckCheck, paid ? updatedAt : null]);
  }
  return <div className="haven-refund-tracker">
    <ol aria-label="Refund progress">{steps.map(([label, Icon, at], index) => {
      const here = current === index;
      return <li key={label} aria-current={here ? "step" : undefined}
        data-state={index > current ? "future" : index < current || paid ? "done" : cancelled || review || stage === "unsent" ? "hold" : "active"}>
        <span aria-hidden><Icon size={18} /></span>
        <div>{index > current && <span className="rt-future">Pending · </span>}<b>{label}</b>
          {at && Number.isFinite(Date.parse(at)) && <time dateTime={at}>{refundDate(at, timeZone, true)}</time>}</div>
      </li>;
    })}</ol>
  </div>;
}
