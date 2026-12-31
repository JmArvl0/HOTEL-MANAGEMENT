import { ChangePrice, StayComparison } from "@/components/shared/stay-change";
import { changeAmount, changeRates, changeText } from "@/lib/change-stay";
import type { ReactNode } from "react";
import { ExtensionCalendar } from "@/components/shared/extension-calendar";
import { ArrowRight, BookOpen, ChevronDown, TriangleAlert } from "lucide-react";
import { formatDetail } from "@/lib/approval-display";
import type { ApprovalRow } from "@/lib/approval-workflow";
import { cashCountVariance, cashMoney, cashNumber } from "@/lib/cash-shift-display";
import { formatHotelDateTime, formatStayDate, HOTEL_TIME_ZONE } from "@/lib/format";
import { roomTypeChangeReasonLabel } from "@/lib/room-type-change-reasons";
import { clockLabel, feeOutcomeLabel, stayTimeLength } from "@/lib/stay-time";

type Fact = [string, ReactNode];
type Policy = {
  policySnapshot?: { checkInTime?: string; checkOutTime?: string };
  normalPolicyRefund?: number; settledDeposit?: number; checkIn?: string; checkOut?: string; roomType?: string;
};

function date(value?: string) {
  return value && Number.isFinite(Date.parse(value)) ? formatStayDate(value) : "Date unavailable";
}
function requestedTime(value: string | undefined, zone: string) {
  if (!value) return "Not recorded";
  if (/^\d{2}:\d{2}/.test(value)) return value.slice(0, 5);
  if (/(Z|[+-]\d{2}:?\d{2})$/.test(value)) return formatHotelDateTime(value, zone);
  return value.replace("T", " ");
}

export function Facts({ rows }: { rows: Fact[] }) {
  return <dl className="ab-facts">{rows.map(([label, value]) => value != null && value !== "" &&
    <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

function Compare({ from, to, impact }: { from: Fact; to: Fact; impact?: Fact }) {
  const cell = ([label, value]: Fact) => <div><dt>{label}</dt><dd>{value}</dd></div>;
  return <dl className="ab-diff" data-pair={!impact}>
    {cell(from)}<div className="ab-next" aria-hidden="true"><dt><ArrowRight size={17}/></dt><dd/></div>
    {cell(to)}{impact && cell(impact)}
  </dl>;
}

function More({ children, title = "Request details" }: { children: ReactNode; title?: string }) {
  return <details className="ab-more"><summary><BookOpen size={16} />{title}<ChevronDown size={16} /></summary>{children}</details>;
}

/** Compare the terms stamped at submission. Never rebuild a quote from today's prices. */
export function ChangeSummary({ row, timeZone = HOTEL_TIME_ZONE }: { row: ApprovalRow; timeZone?: string }) {
  const { item, proposal, financials: fin, extension, roomChange, type } = row;
  const policy = item.normal_policy_result as Policy | null;
  if (type === "reservation_modification") {
    const proposed = item.requested_action as Record<string, unknown> | null;
    const stamped = !!(policy?.checkIn || policy?.checkOut || policy?.roomType);
    const [checkIn, checkOut] = changeText(item.stay_dates)?.split(" to ") ?? [];
    const roomType = changeText(item.current_room_type);
    // Guest amendments can contain only the policy window. Never present a later stay as the original.
    const current = stamped ? policy : (row.pending || item.execution_status === "awaiting_execution") && (checkIn || roomType)
      ? { checkIn, checkOut, roomType } : undefined;
    return <>
      <StayComparison current={current ?? undefined} currentLabel={stamped ? "Stay at request" : "Current stay"}
        requested={{ checkIn: changeText(proposed?.checkIn), checkOut: changeText(proposed?.checkOut),
          roomType: changeText(proposed?.roomType), nightlyRates: changeRates(proposed?.nightlyRates) }}/>
      <ChangePrice total={changeAmount(proposed?.calculatedTotal)} difference={changeAmount(proposed?.paymentDifference)} saved/>
    </>;
  }
  if (type === "late_checkout" || type === "early_check_in") {
    const late = type === "late_checkout";
    const original = late ? policy?.policySnapshot?.checkOutTime : policy?.policySnapshot?.checkInTime;
    const terms = proposal.stayTime;
    const name = late ? "checkout" : "check-in";
    if (!terms) return <Compare from={["Standard " + name, original?.slice(0, 5) || "Not recorded"]}
      to={["Requested time", requestedTime(late ? proposal.requestedUntil : proposal.requestedTime, timeZone)]} />;
    const waived = terms.feeOutcome === "waiver_requested";
    const waiver = terms.waivedAmount ?? terms.feeAmount;
    return <>
      <Compare from={["Normal " + name, clockLabel(terms.standardTime)]}
        to={["Requested time", clockLabel(terms.time) + " (" + stayTimeLength(terms.minutes) + (late ? " late)" : " early)")]}
        impact={["Fee", terms.feeAmount > 0 ? cashMoney(terms.feeAmount) : feeOutcomeLabel[terms.feeOutcome]]} />
      {terms.feeAmount > 0 && <p>{waived ? (row.pending ? "Approving this also waives " + cashMoney(waiver) + " of the fee." : "Requested waiver · " + cashMoney(waiver))
        : terms.postToBill ? "The fee posts when the change is applied." : "Recorded only. Nothing is added to the bill."}</p>}
      {terms.feeState === "no_rate" && <p>No nightly rate was saved. Nothing will be charged.</p>}
      {waived && <Facts rows={[["Guest agreed to pay", cashMoney(cashCountVariance(terms.feeAmount, waiver))], ["Waiver reason", terms.waiverReason]]}/>}
      <More><Facts rows={[["Room at request", terms.roomNumber], ["Fee terms", feeOutcomeLabel[terms.feeOutcome]]]}/>
        <p>Room availability is checked at approval and again when applied.</p></More>
    </>;
  }
  if (type === "refund_exception") return <>
    <Compare from={["Policy refund", cashMoney(policy?.normalPolicyRefund)]} to={["Requested refund", cashMoney(proposal.amount)]}
      impact={["Difference", cashMoney(cashCountVariance(proposal.amount, policy?.normalPolicyRefund))]}/>
    <More><Facts rows={[["Settled deposit", cashMoney(policy?.settledDeposit)]]}/></More>
  </>;
  if (extension) return <>
    <Compare from={["Current checkout", date(extension.currentCheckOut)]} to={["Requested checkout", date(extension.requestedCheckOut)]}
      impact={[extension.nights + (extension.nights === 1 ? " added night" : " added nights"), cashMoney(extension.additionalAmount)]}/>
    {extension.roomConflict && <p className="ab-warning"><strong>Conflict during added nights.</strong> Room {extension.roomNumber} was booked. A move to the same room type may be needed.</p>}
    <More title="Room & rate details">
      <ExtensionCalendar current={extension.currentCheckOut} value={extension.requestedCheckOut} />
      <Facts rows={[["Room at request", [extension.roomNumber, extension.roomType].filter(Boolean).join(" · ")],
        ["Nightly rate", extension.rate != null ? cashMoney(extension.rate) : null],
        ["Projected folio total", cashMoney(extension.projectedTotal)]]}/>
      {extension.rate == null && !!extension.nightlyRates?.length &&
        <Facts rows={extension.nightlyRates.map(night => [date(night.date), cashMoney(night.rate)])}/>}
      {!extension.roomConflict && <p>The room was available at request time. It will be checked again.</p>}
    </More>
  </>;
  if (roomChange) {
    const original = policy?.roomType || proposal.originalRoomType;
    const delta = cashNumber(fin?.difference);
    const payer = fin?.responsibility === "guest" ? "Guest pays" : fin?.responsibility === "hotel" ? "Hotel covers" : "Difference";
    return <>
      <Compare from={[original ? "Room at request" : "Current room", original || item.current_room_type || "Type unavailable"]}
        to={["Requested room", [proposal.requestedRoomType || proposal.roomType || "Type unavailable", proposal.requestedRoomNumber].filter(Boolean).join(" · ")]}
        impact={delta == null ? undefined : [delta > 0 ? payer : "Difference", delta === 0 ? "No change" : cashMoney(delta)]} />
      {delta != null && delta < 0 && <p className="ab-warning">A lower rate does not trigger an automatic refund.</p>}
      {!fin && formatDetail(proposal) && <More title="Original request"><p>{formatDetail(proposal)}</p></More>}
      {fin && <More title="Room & rate details"><Facts rows={[
        ["Responsibility", fin.responsibility === "hotel" ? "Hotel absorbs the difference" : fin.responsibility === "guest" ? "Guest pays the difference" : "Not recorded"],
        ["Reason", fin.reasonCode && roomTypeChangeReasonLabel(fin.reasonCode)], ["Original total", cashMoney(fin.originalTotal)],
        ["Target stay total", <>{fin.targetRate != null && fin.nights != null && <>{cashMoney(fin.targetRate)} × {fin.nights} = </>}{cashMoney(fin.targetTotal)}</>],
      ]}/></More>}
    </>;
  }
  if (type === "guest_compensation") return <Compare from={["Requested folio credit", cashMoney(proposal.amount)]}
    to={["Financial action", row.completed ? "Completed" : row.pending ? "Apply after approval" : row.step]}
    impact={item.manager_limit == null ? undefined : ["Manager limit", cashMoney(item.manager_limit)]}/>;
  const details = formatDetail(proposal);
  return details ? <div className="ab-proposal">{details}</div> : null;
}

export function MissingTerms({ row }: { row: ApprovalRow }) {
  return row.missingSnapshot ? <p className="ab-warning"><TriangleAlert size={16}/>
    {row.roomChange ? "Original rate and payer unavailable." : "Original extension figures unavailable."}
    {row.pending && " Request a new submission before approval."}</p> : null;
}
