"use client";

import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowRight, CheckCircle2, ShieldCheck } from "lucide-react";
import { DeskSheet, deskMoney, folioAmount } from "@/components/front-desk/desk-finance";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
import { formatStayDate } from "@/lib/format";
import { canRequestApprovalType } from "@/lib/permissions";
import { ROOM_TYPE_CHANGE_REASONS } from "@/lib/room-type-change-reasons";
import type { RecordItem } from "@/lib/types";
import { useHotelResource } from "./hotel-operations-client";
import { StayComparison } from "@/components/shared/stay-change";
import { changeText } from "@/lib/change-stay";
import { ExtensionCalendar } from "@/components/shared/extension-calendar";
import styles from "./staff-booking-dialog.module.css";
import "./exception-intake.css";

const labels = {
  room_upgrade: "Room upgrade",
  reservation_modification: "Change dates or room type",
  stay_extension: "Stay extension",
  checkout_exception: "Checkout with a balance",
  guest_compensation: "Guest compensation",
  refund_exception: "Refund exception",
};
type Kind = keyof typeof labels;
type Review = {
  type: Kind | "room_type_exception";
  requestedAction: Record<string, string | number | null>;
  facts: [string, ReactNode][];
  effect: ReactNode;
};
const issue = "Unable to send the request. Review the details and try again.";
const unconfirmed = "Submission could not be confirmed. Check Approvals & Escalations before trying again.";

// All three entry points use the same confirmation. Only the arrival wizard
// supplies physical room IDs. Rates and financial responsibility stay server-side.
export function ExceptionReview({ request, reservation, reason, onEdit, onClose, onSent }: {
  request: Review;
  reservation: RecordItem;
  reason: string;
  onEdit: () => void;
  onClose: () => void;
  onSent: (id: string) => void;
}) {
  const { type, requestedAction, facts, effect } = request;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [unknown, setUnknown] = useState(false);
  const lock = useRef(false);
  const high = type === "checkout_exception" || type === "refund_exception";
  async function send() {
    if (lock.current || unknown || !reservation.id || reason.trim().length < 3 || !canRequestApprovalType("front_desk", type)) return;
    lock.current = true;
    setError("");
    setBusy(true);
    let id: string;
    try {
      const response = await fetchPublic("/api/manager/approvals", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type, relatedEntityType: "reservation", relatedEntityId: reservation.id, reservationId: reservation.id,
          department: "front_desk", severity: high ? "high" : "normal", reason: reason.trim(), requestedAction,
        }),
      });
      const body = await readResponse(response);
      if (body.outcome === "unknown" || (response.ok && !body.data?.id)) {
        setUnknown(true);
        return;
      }
      if (!response.ok) {
        setError(userMessage(body.message ?? body.error, issue));
        return;
      }
      id = String(body.data.id);
    } catch {
      setUnknown(true);
      return;
    } finally {
      lock.current = false;
      setBusy(false);
    }
    onSent(id);
  }
  return <DeskSheet title="Review request" busy={busy} onClose={unknown ? onClose : onEdit}
    confirmDiscard={false} className={styles.dialog + " " + styles.editor + " ex-filing"}
    footer={<div className={styles.footer}><div className={styles.footerActions}>
      {unknown ? <button className={styles.back} type="button" onClick={onClose}>Close</button> : <>
        <button className={styles.back} disabled={busy} type="button" onClick={onEdit}>Edit</button>
        <button className="btn desk-primary" disabled={busy} type="button" onClick={send}>
          <CheckCircle2 size={16} aria-hidden />{busy ? "Sending…" : "Send to Manager"}
        </button>
      </>}
    </div></div>}>
    <div className={styles.form} tabIndex={0} role="region" aria-label="Request summary">
      <Stay reservation={reservation} />
      <div className="ex-summary">
        <strong>{type === "room_type_exception" ? "Room change at check-in" : labels[type]}</strong>
        <p>{effect}</p>
      </div>
      {type === "reservation_modification" && <StayComparison
        current={{ roomType: changeText(reservation.room_type), checkIn: changeText(reservation.check_in), checkOut: changeText(reservation.check_out) }}
        requested={{ roomType: changeText(requestedAction.roomType), checkIn: changeText(requestedAction.checkIn), checkOut: changeText(requestedAction.checkOut) }}/>}
      <dl className="ex-facts">
        {facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        <div><dt>{type === "room_type_exception" || type === "room_upgrade" ? "Note" : "Reason"}</dt><dd>{reason.trim()}</dd></div>
        <div><dt>Reviewer</dt><dd><ShieldCheck size={16} aria-hidden />Manager · {high ? "High" : "Normal"} priority</dd></div>
      </dl>
      {(error || unknown) && <div role="alert">{unknown ? unconfirmed : error}</div>}
    </div>
  </DeskSheet>;
}

function Stay({ reservation }: { reservation: RecordItem }) {
  return <div className="ex-stay">
    <strong>{[reservation.guest_name, reservation.room_number && "Room " + reservation.room_number].filter(Boolean).join(" · ") || "Reservation"}</strong>
    <span>{[reservation.confirmation_number, reservation.room_type,
      reservation.check_in && reservation.check_out && formatStayDate(String(reservation.check_in)) + " – " + formatStayDate(String(reservation.check_out))].filter(Boolean).join(" · ")}</span>
  </div>;
}

export function ExceptionIntake({ reservation, checkoutOnly, upgradeInitially, balance, onClose, onSent }: {
  reservation: RecordItem;
  checkoutOnly?: boolean;
  upgradeInitially?: boolean;
  balance: number | null;
  onClose: () => void;
  onSent: () => void;
}) {
  const form = useId();
  const [kind, choose] = useState<Kind | "">(checkoutOnly ? "checkout_exception" :
    upgradeInitially && reservation.status === "checked_in" ? "room_upgrade" : "");
  const [reason, explain] = useState("");
  const [code, setCode] = useState("");
  const [roomType, requestRoom] = useState("");
  const [amount, setAmount] = useState("");
  const [arrangement, arrange] = useState("");
  const originalIn = String(reservation.check_in || "").slice(0, 10);
  const [checkIn, setIn] = useState(originalIn);
  const originalOut = String(reservation.check_out || "").slice(0, 10);
  const [checkOut, setOut] = useState(originalOut);
  const [review, setReview] = useState<Review | null>(null);
  const [discard, setDiscard] = useState(false);
  const upgrade = kind === "room_upgrade";
  const modify = kind === "reservation_modification";
  const extend = kind === "stay_extension";
  const credit = kind === "guest_compensation";
  const refund = kind === "refund_exception";
  const rooms = useHotelResource<RecordItem[]>(upgrade || modify ? "/api/resources/rooms" : null);
  const types = [...new Set((rooms.data || []).map(room => String(room.type || "")).filter(Boolean))].sort();
  const target = ROOM_TYPE_CHANGE_REASONS.find(entry => entry.code === code);
  const value = folioAmount(amount);
  const originalType = String(reservation.room_type || "");
  const inHouse = reservation.status === "checked_in";
  const closed = reservation.status === "cancelled" || reservation.status === "no_show";
  const options = (Object.keys(labels) as Kind[]).filter(type => {
    if (!canRequestApprovalType("front_desk", type)) return false;
    if (type === "refund_exception") return closed;
    if (type === "checkout_exception") return inHouse && (balance === null || balance > 0);
    if (type === "room_upgrade" || type === "stay_extension") return inHouse;
    return type !== "reservation_modification" || (!inHouse && !closed && reservation.status !== "checked_out");
  });
  const validation = (credit || refund) && amount && (!value || !/^\d+(\.\d{1,2})?$/.test(amount.trim()))
    ? "Enter a positive amount with up to two decimal places."
    : extend && checkOut && checkOut <= originalOut ? "Choose a date after the current checkout."
    : modify && checkOut && checkIn && checkOut <= checkIn ? "Checkout must be after check-in."
    : modify && checkIn === originalIn && checkOut === originalOut && roomType.trim() === originalType ? "Change at least one date or the room type."
    : upgrade && roomType && roomType.trim() === originalType ? "Choose a different room type."
    : reason && reason.trim().length < 3 ? "Enter at least 3 characters for the reason." : "";
  const ready = kind && options.includes(kind) && !validation && reason.trim().length >= 3 &&
    (!upgrade || (roomType.trim() && target)) && (!modify || (checkIn && checkOut && roomType.trim())) &&
    (!extend || checkOut) && (!(credit || refund) || value) && (kind !== "checkout_exception" || arrangement.trim());

  function close() {
    if (discard) setDiscard(false);
    else if ((!checkoutOnly && kind && !(upgradeInitially && upgrade && !roomType && !code)) || reason.trim() || arrangement.trim()) setDiscard(true);
    else onClose();
  }
  function preview(e: FormEvent) {
    e.preventDefault();
    if (!kind || !ready || discard) return;
    const requestedAction: Review["requestedAction"] = {};
    const facts: Review["facts"] = [];
    let effect = "";
    if (kind === "room_upgrade" && target) {
      requestedAction.requestedRoomType = roomType.trim();
      requestedAction.reasonCode = code;
      facts.push(["Requested room type", roomType], ["Change reason", target.label]);
      effect = target.responsibility === "guest" ? "The guest must agree to any additional charge before the move." : "The hotel covers any increase. The guest keeps the booked price.";
    } else if (kind === "reservation_modification") {
      Object.assign(requestedAction, { checkIn, checkOut, roomType: roomType.trim() });
      effect = "The current booking stays in place until Front Desk applies the approved change.";
    } else if (kind === "stay_extension") {
      requestedAction.requestedCheckOut = checkOut;
      facts.push(["New checkout", formatStayDate(checkOut)]);
      effect = "Haven checks the extra nights and rates when you send this request.";
    } else if (kind === "checkout_exception") {
      requestedAction.arrangement = arrangement.trim();
      facts.push(["Payment arrangement", arrangement.trim()]);
      effect = (balance === null ? "The unpaid balance" : deskMoney(balance)) + " stays on the folio after departure.";
    } else {
      requestedAction.amount = Number(value);
      facts.push([refund ? "Requested refund" : "Requested credit", deskMoney(value)]);
      if (credit && balance !== null) facts.push(["Current balance", deskMoney(balance)]);
      effect = refund ? "Approval queues the refund. Payment is separate." : "The approved credit must be applied separately.";
    }
    setReview({ type: kind, requestedAction, facts, effect });
  }
  if (review) return <ExceptionReview request={review} reservation={reservation} reason={reason}
    onEdit={() => setReview(null)} onClose={onClose} onSent={onSent} />;

  return <DeskSheet title={checkoutOnly ? "Checkout exception" : "Request an exception"} onClose={close}
    className={styles.dialog + " " + styles.editor + " ex-filing"} busy={false} confirmDiscard={false}
    footer={<div className={styles.footer}>
      {discard && <span className={styles.discardPrompt} role="alert">Discard this request?</span>}
      <div className={styles.footerActions}>
        {discard ? <>
          <button type="button" className={styles.back} onClick={() => setDiscard(false)}>Keep editing</button>
          <button type="button" className={styles.discard} onClick={onClose}>Discard</button>
        </> : <>
          <button type="button" className={styles.back} onClick={close}>Cancel</button>
          <button form={form} disabled={!ready} type="submit" className="btn desk-primary">Review request<ArrowRight size={16}/></button>
        </>}
      </div>
    </div>}>
    <form className={styles.form} id={form} onSubmit={preview}>
      <Stay reservation={reservation} />
      {!checkoutOnly && <label className={styles.field}>Request
        <select value={kind} onChange={e => {
          const type = e.target.value as Kind | "";
          choose(type);
          setIn(originalIn);
          setOut(type === "stay_extension" ? "" : originalOut);
          requestRoom(type === "room_upgrade" ? "" : originalType);
          setAmount(""); setCode(""); arrange("");
        }}>
          <option value="">Choose a request</option>
          {options.map(type => <option key={type} value={type}>{labels[type]}</option>)}
        </select>
      </label>}
      {modify && <div className={styles.fields}>
        <label className={styles.field}>New check-in<input type="date" required value={checkIn} onChange={e => setIn(e.target.value)}/></label>
        <label className={styles.field}>New checkout<input type="date" min={checkIn} required value={checkOut} onChange={e => setOut(e.target.value)}/></label>
      </div>}
      {extend && <>
        <ExtensionCalendar current={originalOut} value={checkOut} onChange={setOut} />
        <label className={styles.field}>New checkout<input type="date" required min={originalOut} value={checkOut} onChange={e => setOut(e.target.value)}/></label>
      </>}
      {(modify || upgrade) && <label className={styles.field}>Requested room type
        {types.length ? <select required value={roomType} onChange={e => requestRoom(e.target.value)}>
          <option value="">Choose a room type</option>
          {modify && originalType && !types.includes(originalType) && <option>{originalType}</option>}
          {types.filter(t => !upgrade || t !== originalType).map(t => <option key={t}>{t}</option>)}
        </select> : <input value={roomType} required onChange={e => requestRoom(e.target.value)} disabled={rooms.loading} placeholder={rooms.loading ? "Loading room types…" : "Enter the room type"}/>}
      </label>}
      {upgrade && <label className={styles.field}>Why change rooms?
        <select value={code} required onChange={e => setCode(e.target.value)}>
          <option value="">Choose a reason</option>
          {(["hotel", "guest"] as const).map(payer => <optgroup label={payer === "hotel" ? "Hotel issue" : "Guest request"} key={payer}>
            {ROOM_TYPE_CHANGE_REASONS.filter(entry => entry.responsibility === payer && entry.code !== "hotel_type_unavailable")
              .map(entry => <option key={entry.code} value={entry.code}>{entry.label}</option>)}
          </optgroup>)}
        </select>
      </label>}
      {(credit || refund) && <label className={styles.field}>{credit ? "Credit" : "Refund"} amount (PHP)
        <input inputMode="decimal" required value={amount} onChange={e => setAmount(e.target.value)} placeholder="0.00"/>
      </label>}
      {kind === "checkout_exception" && <>
        <p className="ex-summary">{balance === null ? "The balance" : deskMoney(balance)} stays on the folio after departure.</p>
        <label className={styles.field}>Payment arrangement<input value={arrangement} required maxLength={500} placeholder="How will the balance be settled?" onChange={e => arrange(e.target.value)} /></label>
      </>}
      {kind && <label className={styles.field}>Reason
        <textarea value={reason} onChange={e => explain(e.target.value)} required minLength={3} maxLength={1000} rows={3} placeholder="Explain why this exception is needed."/>
      </label>}
      {validation && <div role="alert">{validation}</div>}
    </form>
  </DeskSheet>;
}
