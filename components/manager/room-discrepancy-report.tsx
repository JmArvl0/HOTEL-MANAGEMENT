"use client";

import { useId, useRef, useState } from "react";
import { LockKeyhole, Monitor, Plus, ScanEye } from "lucide-react";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { ModalChips } from "@/components/ui/modal-parts";
import { userMessage } from "@/lib/errors";
import type { RoomDiscrepancyRooms } from "@/lib/room-discrepancies";
import { hotelRequest } from "./hotel-operations-client";

type Room = Pick<RoomDiscrepancyRooms["rooms"][number], "id" | "number" | "status">;
type Target =
  | { roomId: string; roomNumber: string; roomStatus?: string; taskId?: string }
  | { rooms: Room[]; disabled: boolean; onReported: (room: Room, issueId: string) => void };

export function RoomDiscrepancyReporter(props: Target & {role: string}) {
  const formId = useId();
  const retry = useRef<{ body: string; key: string } | null>(null);
  const [show, open] = useState(false);
  const [roomId, choose] = useState("");
  const [observed, setObserved] = useState("uncertain");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const picker = "rooms" in props;
  if (props.role !== "front_desk" && (props.role !== "housekeeping" || picker)) return null;

  const room = picker ? props.rooms.find(item => item.id === roomId)
    : {id: props.roomId, number: props.roomNumber, status: props.roomStatus ?? ""};
  const disabled = busy || (picker && props.disabled) || !room || reason.trim().length < 3;
  function reset() {
    choose("");
    setObserved("uncertain");
    setReason("");
    setError("");
    open(false);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!room || disabled) return;
    setBusy(true);
    setError("");
    const payload = { observedOccupancy: observed, reason: reason.trim(), taskId: picker ? null : props.taskId ?? null };
    const body = JSON.stringify([room.id, payload]);
    if (retry.current?.body !== body) retry.current = { body, key: crypto.randomUUID() };
    try {
      const result = await hotelRequest<{id:string}>("/api/housekeeping/rooms/" + encodeURIComponent(room.id) + "/discrepancies", {
        ...payload, idempotencyKey: retry.current.key,
      });
      retry.current = null;
      reset();
      if (picker) props.onReported(room, result.id);
      else setNotice("Room " + room.number + " reported to Front Desk.");
    } catch (e) {
      setError(userMessage(e, "Unable to report room discrepancy."));
    } finally {
      setBusy(false);
    }
  }

  return <>
    <button type="button" aria-haspopup="dialog" disabled={picker && (props.disabled || !props.rooms.length)}
      className={picker ? "si-button primary ri-add" : "btn btn-soft ri-report"}
      onClick={() => {setNotice(""); open(true);}}>
      {picker ? <><Plus size={17} aria-hidden/>Report issue</> : <><ScanEye size={17} aria-hidden/>Report occupancy discrepancy</>}
    </button>
    {notice && <p role="status">{notice}</p>}
    {show && <Modal isOpen title={picker ? "Report occupancy" : "Report room " + props.roomNumber}
      className="staff-task-dialog ri-dialog" onClose={() => { if (!busy) reset(); }}
      showCloseButton={!busy} closeOnEscape={!busy} closeOnOverlayClick={!busy}
      footer={<div className="staff-task-actions">
        <ModalCloseButton disabled={busy}>Cancel</ModalCloseButton>
        <button type="submit" form={formId} className="btn btn-primary" disabled={disabled}>
          {busy ? "Sending…" : "Send to Front Desk"}
        </button>
      </div>}>
      <form id={formId} className="modal-stack ri-form" onSubmit={submit}>
        {picker && <label className="modal-field">Room
          <select required value={roomId} disabled={busy} onChange={event => {
            choose(event.target.value); setError(""); setReason(""); setObserved("uncertain");
          }}>
            <option value="">Select a room</option>
            {props.rooms.map(item => <option key={item.id} value={item.id}>Room {item.number}</option>)}
          </select>
        </label>}
        {room?.status && <p className="ri-meta"><Monitor size={17} aria-hidden/>Room status <b>{room.status.replaceAll("_", " ")}</b></p>}
        <ModalChips label="Observed occupancy" value={observed} disabled={busy} onChange={value => {setObserved(value);setError("");}}
          options={[{value:"vacant",label:"Vacant"}, {value:"occupied",label:"Occupied"}, {value:"uncertain",label:"Uncertain"}]}/>
        <label className="modal-field">What did you notice?
          <textarea required disabled={busy} rows={3} minLength={3} maxLength={500} value={reason} placeholder="For example, luggage by the door"
            aria-describedby={formId + "-hint"} onChange={event => setReason(event.target.value)}/>
          <small id={formId + "-hint"}>3–500 characters. Omit guest names and private details.</small>
        </label>
        <p className="ri-impact"><LockKeyhole size={16} aria-hidden/>Reporting pauses new check-ins and assignments until Front Desk resolves the issue.</p>
        {error && <p role="alert">{error}</p>}
      </form>
    </Modal>}
  </>;
}
