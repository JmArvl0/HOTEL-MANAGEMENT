"use client";

import { useEffect, useRef, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { ModalNote } from "@/components/ui/modal-parts";
import { CancellationRooms, SettlementPreview, type DeskPreview } from "@/components/reservations/cancellation-desk";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { formatStayDate } from "@/lib/format";
import { closureReasonGiven, closureReasons } from "@/lib/reservation-closure";
import { cancellableRooms, roomCount, sumPesos } from "@/lib/group-booking";
import type { BookingGroup } from "@/lib/booking-groups";
import type { ReservationDetail } from "./manager-dashboard-shared";
import styles from "@/components/reservations/cancellation-desk.module.css";

type Quote = DeskPreview & { id: string; cutoff: string; cutoffReached: boolean };

function combined(rows: Quote[], noShow: boolean): DeskPreview | null {
  if (!rows.length) return null;
  const total = (field: "depositPaid" | "netPaid" | "feeAmount" | "eligibleAmount" | "retainedCharges") =>
    sumPesos(rows.map(row => row[field]));
  const feeAmount = total(noShow ? "depositPaid" : "feeAmount");
  const netPaid = total("netPaid"), retainedCharges = total("retainedCharges");
  return { ...rows[0], rooms: rows, feeAmount, netPaid, retainedCharges, depositPaid: total("depositPaid"),
    eligibleAmount: noShow ? Math.max(0, sumPesos([netPaid, -retainedCharges, -feeAmount])) : total("eligibleAmount") };
}

export function StaffCancellationDesk({ detail, status, group, canManage, onClose, onDone }: {
  detail: Pick<ReservationDetail, "reservation" | "group">; status: "cancelled" | "no_show"; group?: BookingGroup; canManage: boolean;
  onClose: () => void; onDone: (message: string) => void;
}) {
  const booking = detail.reservation;
  const id = String(booking.id);
  const open = group ? cancellableRooms(group.rooms) : [];
  const together = open.some(room => room.status !== "confirmed");
  const noShow = status === "no_show";
  const [picked, setPicked] = useState(() => !group ? [id] : together || !canManage ? open.map(r => r.id) : [open.find(r => r.id === id)?.id ?? open[0]?.id].filter(Boolean));
  const [code, setCode] = useState("");
  const [note, setNote] = useState("");
  const [attempt, retry] = useState(0);
  const [quotes, setQuotes] = useState<Quote[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);
  const base = "/api/staff/reservations/" + encodeURIComponent(id);
  const url = base + "/cancellation-preview" + (group ? "?groupId=" + encodeURIComponent(group.id) : "");
  useEffect(() => {
    const controller = new AbortController();
    fetchPublic(url, { cache: "no-store", signal: controller.signal }).then(async response => {
      const body = await readResponse(response);
      if (!controller.signal.aborted) setQuotes(response.ok && Array.isArray(body.data) ? body.data : []);
    }).catch(() => { if (!controller.signal.aborted) setQuotes([]); });
    return () => controller.abort();
  }, [url, attempt]);

  const rows = (quotes ?? []).filter(row => picked.includes(row.id));
  const estimate = rows.length === picked.length ? combined(rows.map(row => ({
    ...row, roomType: open.find(room => room.id === row.id)?.roomType,
  })), noShow) : null;
  const cutoff = noShow ? rows[0] : null;
  const early = cutoff && !cutoff.cutoffReached;
  const canConfirm = canManage && picked.length > 0 && quotes !== null && (!noShow || cutoff?.cutoffReached === true) && closureReasonGiven(status, code, note.trim());
  const title = !canManage ? "Cancellation preview" : noShow ? "Mark reservation as no-show"
    : group ? together ? "Cancel all rooms" : "Cancel rooms" : detail.group ? "Cancel this room" : "Cancel reservation";
  const when = booking.check_in && booking.check_out
    ? formatStayDate(String(booking.check_in).slice(0, 10)) + " – " + formatStayDate(String(booking.check_out).slice(0, 10)) : "";
  const description = [booking.guest_name || "Guest", group ? group.reference : booking.confirmation_number,
    !group && [booking.room_number ? "Room " + booking.room_number : "No room number yet", booking.room_type].filter(Boolean).join(", "), when].filter(Boolean).join(" · ");

  async function submit() {
    if (!canConfirm || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const response = await fetchPublic(group ? "/api/front-desk/booking-groups/" + group.id + "/cancel" : base, {
        method: group ? "POST" : "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...(group ? together ? {} : { rooms: picked } : { status }), reasonCode: code, reason: note.trim() }),
      });
      const body = await readResponse(response);
      if (!response.ok) {
        setError(body.error ?? "Unable to update reservation.");
        return;
      }
      onDone(group ? roomCount(picked.length) + " cancelled." : noShow ? "Reservation marked as no-show."
        : detail.group ? "Room cancelled. The other rooms stay booked." : "Reservation cancelled.");
    } catch {
      setError("Check the booking status before trying again. The update could not be confirmed.");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return <Modal isOpen title={title} description={description} size={canManage || group ? "xl" : "md"}
    onClose={() => { if (!busy) onClose(); }} footer={<div className={styles.footer}>
      {error && <p role="alert" className="prompt-error">{error}</p>}
      <div className={styles.buttons}>
        <button type="button" className="btn btn-soft" disabled={busy} onClick={onClose}>{!canManage ? "Close" : group ? "Keep all rooms" : "Keep reservation"}</button>
        {canManage && <button type="button" className="btn btn-accent danger-action" onClick={submit} disabled={busy || !canConfirm}>
          {busy ? "Saving…" : group && !together && picked.length ? "Cancel " + roomCount(picked.length) : title}
        </button>}
      </div>
    </div>}>
    <div className={styles.desk} data-preview={!canManage && !group}>
      <div className={styles.summary}>
        {group && <CancellationRooms rooms={open} picked={picked} onPick={setPicked} together={together} locked={busy} readOnly={!canManage} preview={estimate ?? undefined}/>}
        {!picked.length ? null : quotes === null ? <p role="status">Checking the folio…</p>
          : estimate ? <SettlementPreview data={estimate} noShow={noShow}/> : <ModalNote tone="warn" title="Estimate unavailable">
            {noShow ? "Retry to verify the no-show cutoff." : "The hotel checks the fee and refund when saving."} <button type="button" className="btn btn-soft" onClick={() => { setQuotes(null); retry(n => n + 1); }}>Retry</button>
          </ModalNote>}
        {cutoff && <ModalNote tone={early ? "warn" : "ok"} title={early ? "No-show cutoff pending" : "No-show cutoff reached"}>
          {cutoff.checkIn && formatStayDate(cutoff.checkIn)} · {cutoff.cutoff.slice(0,5)} {cutoff.policy?.hotelTimezone}
          {early && <button type="button" className="btn btn-soft" onClick={() => { setQuotes(null); retry(n => n + 1); }}>Refresh cutoff</button>}
        </ModalNote>}
        {!canManage && <p>Only Front Desk can close this reservation.</p>}
      </div>
      {canManage && <div className={styles.fields}>
        <fieldset disabled={busy}>
          <legend>Reason</legend>
          <div className={styles.reasons}>{closureReasons[status].map(item => <label key={item.value}>
            <input type="radio" name="closure-reason" value={item.value} checked={code === item.value} onChange={() => setCode(item.value)}/>{item.label}
          </label>)}</div>
        </fieldset>
        <div className="modal-field">
          <label htmlFor="closure-note">{code === "other" ? "Reason (at least 3 characters)" : "Note (optional)"}</label>
          <textarea id="closure-note" rows={2} maxLength={500} disabled={busy} value={note} onChange={event => setNote(event.target.value)}/>
        </div>
        <ModalNote tone="warn" title={noShow ? "Will be a no-show" : "Will be cancelled"}>
          {group ? "Selected rooms are released immediately." : "This room is released immediately."}
        </ModalNote>
      </div>}
    </div>
  </Modal>;
}
