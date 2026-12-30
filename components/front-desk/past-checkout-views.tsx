import type { ReactNode } from "react";
import {
  AlarmClock, ArrowRight, BedDouble, CheckCircle2, ChevronRight, CircleAlert, Clock3, History,
  Info, MessageSquareText, OctagonAlert, PauseCircle, ReceiptText, Timer, type LucideIcon,
} from "lucide-react";
import { fmtStamp, pesoExact } from "@/components/manager/manager-dashboard-shared";
import { HOTEL_TIME_ZONE } from "@/lib/format";
import {
  overstayActions, overstayStageLabel, stayTimeLabel, stayTimeLength,
  type Overstay, type StayTimeFee,
} from "@/lib/stay-time";

type Case = Overstay | StayTimeFee;
type Tone = "red" | "amber" | "green" | "slate";
type Queue = { stays: Overstay[]; fees: StayTimeFee[]; pick: (item: Case) => void };
export const caseKey = (item: Case) => "kind" in item ? "fee-" + item.decisionId : "stay-" + item.reservationId;
const name = (item: Case) => item.guestName || item.reference;
const clock = new Intl.DateTimeFormat("en-PH", { hour: "numeric", minute: "2-digit", timeZone: HOTEL_TIME_ZONE });
const day = new Intl.DateTimeFormat("en-CA", { timeZone: HOTEL_TIME_ZONE });

function status(item: Case): [string, LucideIcon, Tone] {
  if ("kind" in item) {
    if (item.held) return ["Fee on hold", PauseCircle, "amber"];
    return item.charged ? ["On bill", ReceiptText, "green"] : ["Off bill", ReceiptText, "slate"];
  }
  if (item.managerNeeded) return ["Manager needed", OctagonAlert, "red"];
  if (item.decision) return item.decision.checkAgainAt
    ? ["Check at " + fmtStamp(item.decision.checkAgainAt), AlarmClock, "green"]
    : ["Decision saved", CheckCircle2, "green"];
  if (item.stage === "escalated") return ["Escalated", CircleAlert, "amber"];
  return [overstayStageLabel[item.stage], Clock3, "slate"];
}

function Flag({ item }: { item: Case }) {
  const [label, Icon, tone] = status(item);
  return <span className="pc-tag" data-tone={tone}><Icon size={15} aria-hidden/>{label}</span>;
}

function Room({ item }: { item: Case }) {
  if (!item.roomNumber) return null;
  return <span className="pc-key"><BedDouble size={16} aria-hidden/><span className="sr-only">Room </span>{item.roomNumber}</span>;
}

function Note({ icon: Icon, tone, children }: { icon: LucideIcon; tone: Tone; children: ReactNode }) {
  return <div className="pc-note" data-tone={tone}><Icon size={18} aria-hidden/><div>{children}</div></div>;
}

export function CaseDetail({ item, onBooking, onDecision, onFee, locked }: {
  item: Case;
  onBooking?: (id: string) => void;
  onDecision?: (stay: Overstay) => void;
  onFee: (fee: StayTimeFee, action: "waive" | "charge") => void;
  locked: boolean;
}) {
  const fee = "kind" in item ? item : null;
  const stay = "dueAt" in item ? item : null;
  const decision = stay?.decision;
  return <div className="pc-detail">
    <div className="pc-person"><Room item={item}/><h3>{name(item)}</h3><Flag item={item}/></div>
    {stay && <div className="pc-compare">
      <div><span>Checkout due</span><strong>{fmtStamp(stay.dueAt)}</strong></div>
      <span className="pc-trace" data-tone={status(stay)[2]} aria-hidden><Timer size={18}/></span>
      <div><span>Overdue</span><strong>{stayTimeLength(stay.minutes)}</strong></div>
    </div>}
    {fee && <div className="pc-compare">
      <div><span>{stayTimeLabel(fee.kind)}</span><strong>{fmtStamp(fee.requestedFor)}</strong></div>
      <div><span>{fee.charged ? "On bill" : "Off bill"}</span><strong>{pesoExact(fee.amount)}</strong></div>
    </div>}
    {stay && (stay.nextGuest || stay.roomNeeded) && <Note icon={CircleAlert} tone="amber">
      <strong>{stay.nextGuest ? "Next arrival at risk" : "No spare rooms"}</strong>
      <span>{stay.nextGuest ? stay.nextGuest + " needs this room today." : "This room type is full tonight."}</span>
    </Note>}
    {stay?.waiting && <Note icon={History} tone="slate">Change pending</Note>}
    {decision && <Note icon={MessageSquareText} tone="green">
      <strong>{overstayActions[decision.action].label}{decision.checkAgainAt && " · " + fmtStamp(decision.checkAgainAt)}</strong>
      {decision.note}<small>{decision.by} · {fmtStamp(decision.at)}</small>
    </Note>}
    {fee?.held && <Note icon={PauseCircle} tone="amber">Room was not ready{fee.note && " · " + fee.note}</Note>}
    {fee && fee.waiveLimit <= 0 && <Note icon={Info} tone="slate">Only the Owner can waive this fee.</Note>}
    <div className="pc-actions">
      {onBooking && <button type="button" data-primary={!onDecision} onClick={() => onBooking(item.reservationId)}
        aria-label={"View booking · " + name(item)}>View booking<ChevronRight size={16} aria-hidden/></button>}
      {stay && onDecision && <button type="button" data-primary="true" disabled={locked} onClick={() => onDecision(stay)}
        aria-label={(decision ? "Update decision" : "Decide") + " · " + name(item)}>
        {decision ? "Update decision" : "Decide"}<ArrowRight size={16} aria-hidden/>
      </button>}
      {fee?.held && (fee.stayStatus === "checked_in" || fee.stayStatus === "confirmed") &&
        <button type="button" disabled={locked} onClick={() => onFee(fee, "charge")}>Keep the fee</button>}
      {fee && fee.waiveLimit > 0 && <button type="button" data-primary="true" disabled={locked} onClick={() => onFee(fee, "waive")}>Waive fee<ArrowRight size={16} aria-hidden/></button>}
    </div>
    <details className="pc-more">
      <summary>{fee ? "Fee details" : "Stay details"}</summary>
      <dl>
        <div><dt>Reference</dt><dd>{item.reference}</dd></div>
        <div><dt>Stay status</dt><dd>{fee ? fee.stayStatus.replaceAll("_", " ") : "Checked in"}</dd></div>
        {stay && <div><dt>Alert stage</dt><dd>{overstayStageLabel[stay.stage]}</dd></div>}
        {fee && <div><dt>Available to waive</dt><dd>{pesoExact(fee.waiveLimit)}</dd></div>}
      </dl>
    </details>
  </div>;
}

export function Desk({ stays, fees, selected, pick, children }: Queue & { selected: Case; children: ReactNode }) {
  function group(title: string, items: Case[]) {
    if (!items.length) return null;
    return <section>
      <h3>{title}</h3>
      {items.map(item => <button type="button" className="pc-row" key={caseKey(item)}
        aria-current={caseKey(item) === caseKey(selected) ? "true" : undefined} onClick={() => pick(item)}>
        <Room item={item}/>
        <span className="pc-item"><strong>{name(item)}</strong><span>{status(item)[0]}</span></span>
        <b>{"kind" in item ? pesoExact(item.amount) : stayTimeLength(item.minutes)}</b>
        <ChevronRight size={16} aria-hidden/>
      </button>)}
    </section>;
  }
  return <div className="pc-desk">
    <div className="pc-list">{group("Past checkout", stays)}{group("Stay fees", fees)}</div>
    <div className="pc-inspect" aria-live="polite">{children}</div>
  </div>;
}

function ClockRows({ stays, pick }: Pick<Queue, "stays" | "pick">) {
  // Use the server's elapsed minutes so the axis and the displayed times agree
  // even when the workstation clock is wrong or the feed is paused.
  const max = stays.reduce((a, b) => b.minutes > a.minutes ? b : a);
  const end = Date.parse(max.dueAt) + max.minutes * 60_000;
  const interval = max.minutes > 240 ? 60 : max.minutes > 60 ? 30 : 15;
  const span = Math.max(interval * 2, Math.ceil(max.minutes / interval) * interval);
  const start = end - span * 60_000;
  const tick = (at: number) => day.format(start) === day.format(end) ? clock.format(at) : fmtStamp(new Date(at).toISOString());
  return <div className="pc-plot">
    <div className="pc-axis pc-plotrow" aria-hidden>
      <span>Guest</span>
      <div className="pc-ticks"><span>{tick(start)}</span><span>{tick((start + end) / 2)}</span><b>As of {tick(end)}</b></div>
      <span>Overdue</span>
    </div>
    {stays.map(item => <button type="button" className="pc-plotrow" onClick={() => pick(item)} key={caseKey(item)}>
      <span className="pc-plotname"><Room item={item}/><span className="pc-item"><strong>{name(item)}</strong><span>Due {fmtStamp(item.dueAt)}</span></span></span>
      <span className="pc-track" aria-hidden><span data-tone={status(item)[2]} style={{ width: (item.minutes / span) * 100 + "%" }}/></span>
      <span className="pc-plotstatus"><b>{stayTimeLength(item.minutes)}</b><Flag item={item}/><ChevronRight size={16} aria-hidden/></span>
    </button>)}
  </div>;
}

export function Clock({ stays, fees, pick }: Queue) {
  return <div className="pc-clock">
    {stays.length > 0 && <ClockRows stays={stays} pick={pick}/>}
    {fees.length > 0 && <section className="pc-fees">
      <h3><ReceiptText size={17} aria-hidden/>Stay fees</h3>
      <div>{fees.map(item => <button key={caseKey(item)} type="button" onClick={() => pick(item)}>
        <span><strong>{item.roomNumber && item.roomNumber + " · "}{name(item)}</strong><ChevronRight size={16} aria-hidden/></span>
        <span><b>{pesoExact(item.amount)}</b><Flag item={item}/></span>
      </button>)}</div>
    </section>}
  </div>;
}
