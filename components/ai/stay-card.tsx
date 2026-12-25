"use client";

import { ArrowRightLeft, BellRing, CalendarPlus, LogIn, LogOut, Wallet, type LucideIcon } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { shiftDate } from "@/lib/analytics/types";
import { REASON_MIN, REPORT_MAX, REQUEST_TEAMS, type RequestTeam, type StayStep, type StayStepName } from "@/lib/ai/actions";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { STAY_EXTENSION_HOLD_MESSAGE } from "@/lib/error-messages";
import { formatPeso, formatStayDate } from "@/lib/format";
import { nightCount } from "@/lib/group-booking";
import { isCalendarDate } from "@/lib/input-validation";
import { URGENCY, useSend } from "./confirm-action";
import { checkRoom, useLookup } from "./use-lookup";

/** The page behind can open a guest's booking, or start the check-in or the payment there. */
export type OpenStay = (step: "booking" | "check-in" | "check-out" | "payment", stay: { id: string; guest: string }) => void;
interface Props { step: StayStep; today: string; /** What happened, kept by the conversation so a closed card is never sent again. */ onDone: (outcome: string) => void; onOpen: OpenStay }

const TEAMS: Record<RequestTeam, string> = { housekeeping: "Housekeeping", maintenance: "Maintenance", front_desk: "Front Desk" };
const FIXED_REASON = "Asked through HAVEN AI";
const nightsBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
const send = (step: StayStep, path: string, body: object) => ({ url: `/api/front-desk/reservations/${encodeURIComponent(step.reservationId)}/${path}`, body });

/** The parts every step shares: what it is, who it is for, and the buttons. */
function Frame({ icon: Icon, title, step, lines, children, problem, main, onOpen, onDone, busy }: Pick<Props, "step" | "onDone" | "onOpen"> & { icon: LucideIcon; title: string; lines: [string, string, string?][]; children?: ReactNode; problem?: string; main?: ReactNode; busy?: boolean }) {
  const id = useId();
  return <div className="ab-confirm" role="group" aria-labelledby={id}>
    <b id={id}><Icon size={18} aria-hidden="true" />{title}</b>
    <dl><div><dt>Guest</dt><dd>{step.guest}<small>Room {step.room}, {step.roomType}</small></dd></div>
      {lines.map(([name, value, detail]) => <div key={name}><dt>{name}</dt><dd>{value}{detail && <small>{detail}</small>}</dd></div>)}</dl>
    {children}
    {problem && <p role="alert">{problem}</p>}
    <div className="ab-actions">{main}
      {problem && <button type="button" disabled={busy} onClick={() => onOpen("booking", { id: step.reservationId, guest: step.guest })}>Open booking</button>}
      <button type="button" disabled={busy} onClick={() => onDone("")}>Cancel</button></div></div>;
}

type Preview = { nights: number; additionalAmount: number; projectedTotal: number; roomConflict: boolean; roomHeld: boolean };
function Extend(props: Props) {
  const { step, onDone } = props, [until, setUntil] = useState(step.newCheckOut ?? ""), [reason, setReason] = useState(step.reason || FIXED_REASON);
  const { busy, problem, unsure, run } = useSend(), [keys] = useState(() => new Map<string, string>());
  const later = isCalendarDate(until) && until > step.checkOut, more = later ? nightsBetween(step.checkOut, until) : 0;
  const preview = useLookup(later ? until : "", async (signal): Promise<{ ok?: Preview; problem?: string }> => {
    const response = await fetchPublic(`/api/front-desk/reservations/${encodeURIComponent(step.reservationId)}/extend-preview?checkOut=${until}`, { signal, cache: "no-store" }), body = await readResponse(response);
    return response.ok ? { ok: body.data as Preview } : { problem: body.error ?? "This could not be checked." };
  });
  const cost = preview?.ok, blocked = !later ? "Choose a date after the current check-out." : preview === null ? "This could not be checked. Try again in the booking." : preview?.problem
    ?? (cost?.roomHeld ? STAY_EXTENSION_HOLD_MESSAGE : cost?.roomConflict ? `Room ${step.room} is booked by another guest on these nights. The Manager can approve another room.` : "");
  function confirm() {
    // The same date and reason always go with the same key, so a second press never adds the nights twice.
    const details = JSON.stringify([until, reason.trim()]), key = keys.get(details) ?? crypto.randomUUID();
    keys.set(details, key);
    void run(send(step, "extend", { checkOut: until, reason: reason.trim(), idempotencyKey: key }), () => onDone(`Room ${step.room} now stays until ${formatStayDate(until)}. ${formatPeso(cost!.additionalAmount)} was added to the bill.`));
  }
  return <Frame {...props} icon={CalendarPlus} title="Extend this stay?" busy={busy} problem={blocked || problem}
    lines={[["Current check-out", formatStayDate(step.checkOut)], ["Added", cost ? formatPeso(cost.additionalAmount) : later && !blocked ? "Checking" : "Not ready", more ? nightCount(more) : undefined], ...(cost ? [["New bill total", formatPeso(cost.projectedTotal)] as [string, string]] : [])]}
    main={<button type="button" className="ab-main" disabled={busy || !cost || Boolean(blocked) || reason.trim().length < REASON_MIN} onClick={confirm}>{busy ? "Saving" : unsure ? "Check and send again" : "Confirm"}</button>}>
    <div className="ab-fields"><label data-wide>New check-out<input type="date" min={shiftDate(step.checkOut, 1)} value={until} disabled={busy || unsure} onChange={event => setUntil(event.target.value)} /></label>
      <label data-wide>Reason<input value={reason} maxLength={500} disabled={busy || unsure} onChange={event => setReason(event.target.value)} /></label></div></Frame>;
}

function ChangeRoom(props: Props) {
  const { step, today, onDone } = props, [room, setRoom] = useState(step.newRoom ?? ""), [reason, setReason] = useState(step.reason ?? "");
  const { busy, problem, unsure, run } = useSend(), until = step.checkOut > today ? step.checkOut : shiftDate(today, 1), number = room.trim();
  // The guest's own room is taken, so its answer names the ready rooms of the same type.
  const same = useLookup(`same:${step.room}`, signal => checkRoom(step.room, today, until, signal));
  const check = useLookup(number ? number : "", signal => checkRoom(number, today, until, signal));
  const blocked = !number ? "" : number === step.room ? "The guest is already in this room." : check === null ? "The room could not be checked." : check?.problem
    ?? (check && check.roomType !== step.roomType ? `Room ${number} is a ${check.roomType}. The Manager must approve a different room type.` : "");
  const ready = Boolean(number && check && !blocked), others = same?.others.filter(other => other !== number) ?? [];
  return <Frame {...props} icon={ArrowRightLeft} title="Move this guest?" busy={busy} problem={blocked || problem}
    lines={[["New room", number || "Not chosen", ready ? check!.roomType ?? undefined : number && check === undefined ? "Checking" : undefined]]}
    main={!unsure && <button type="button" className="ab-main" disabled={busy || !ready || reason.trim().length < REASON_MIN} onClick={() => void run(send(step, "change-room", { room: number, reason: reason.trim() }), () => onDone(`The guest in room ${step.room} moved to room ${number}.`))}>{busy ? "Saving" : "Confirm"}</button>}>
    {!ready && <>{others.length > 0 ? <p>These {step.roomType} rooms are ready:</p> : same && <p>No other {step.roomType} room is ready now.</p>}
      {others.length > 0 && <div className="ab-actions">{others.map(other => <button key={other} type="button" disabled={busy || unsure} onClick={() => setRoom(other)}>Room {other}</button>)}</div>}</>}
    <div className="ab-fields"><label data-wide>New room number<input value={room} maxLength={20} autoComplete="off" disabled={busy || unsure} onChange={event => setRoom(event.target.value)} /></label>
      <label data-wide>Why are they moving?<input value={reason} maxLength={500} disabled={busy || unsure} onChange={event => setReason(event.target.value)} /></label></div></Frame>;
}

function Request(props: Props) {
  const { step, onDone } = props, [text, setText] = useState(step.request ?? ""), [team, setTeam] = useState<RequestTeam>(step.team ?? "housekeeping"), [priority, setPriority] = useState<"normal" | "high" | "urgent">("normal");
  const { busy, problem, unsure, run } = useSend(), id = useId(), locked = busy || unsure;
  return <Frame {...props} icon={BellRing} title="Add this request?" busy={busy} problem={problem} lines={[]}
    main={!unsure && <button type="button" className="ab-main" disabled={busy || text.trim().length < REASON_MIN} onClick={() => void run(send(step, "requests", { department: team, description: text.trim(), priority }), () => onDone(`Sent to ${TEAMS[team]} for room ${step.room}.`))}>{busy ? "Sending" : "Send request"}</button>}>
    <label>What the guest needs<textarea rows={2} value={text} maxLength={REPORT_MAX} disabled={locked} onChange={event => setText(event.target.value)} /></label>
    <fieldset disabled={locked}><legend>Who handles it</legend>{REQUEST_TEAMS.map(value => <label key={value}><input type="radio" name={`${id}team`} checked={team === value} onChange={() => setTeam(value)} />{TEAMS[value]}</label>)}</fieldset>
    <fieldset disabled={locked}><legend>How soon</legend>{(["normal", "high", "urgent"] as const).map(value => <label key={value}><input type="radio" name={`${id}soon`} checked={priority === value} onChange={() => setPriority(value)} />{value === "urgent" ? "Now" : URGENCY[value]}</label>)}</fieldset></Frame>;
}

/** Money, an ID or the bill is involved, so the real screen opens and nothing is saved from here. */
const SCREENS: Record<"check-in" | "check-out" | "payment", { icon: LucideIcon; title: string; button: string }> = {
  "check-in": { icon: LogIn, title: "Check in this guest", button: "Open check-in" },
  "check-out": { icon: LogOut, title: "Check out this guest", button: "Open checkout" },
  payment: { icon: Wallet, title: "Take a payment", button: "Open payment" },
};
function Screen({ name, ...props }: Props & { name: keyof typeof SCREENS }) {
  const { step } = props, { icon, title, button } = SCREENS[name];
  return <Frame {...props} icon={icon} title={title} lines={[["Stay", `${formatStayDate(step.checkIn)} to ${formatStayDate(step.checkOut)}`]]}
    main={<button type="button" className="ab-main" onClick={() => props.onOpen(name, { id: step.reservationId, guest: step.guest })}>{button}</button>} />;
}

const FORMS: Partial<Record<StayStepName, (props: Props) => ReactNode>> = { extend: Extend, "change-room": ChangeRoom, request: Request };
export function StayCard(props: Props) {
  const Form = FORMS[props.step.step];
  return Form ? <Form {...props} /> : <Screen {...props} name={props.step.step as keyof typeof SCREENS} />;
}
