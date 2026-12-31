"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ArrowRightLeft, DoorOpen, KeyRound, RefreshCw, UserRound } from "lucide-react";
import { formatStayDate } from "@/lib/format";
import { Modal } from "./Modal";
import { RoomChange, RoomKey, RoomPicker, type RoomChoice } from "./room-picker";

type Stay = {
  guest: string;
  reference?: string;
  currentRoom?: string;
  currentType?: string;
  currentFloor?: unknown;
  checkIn?: string;
  checkOut?: string;
  transfer: boolean;
  history?: ReactNode;
  onUpgrade?: () => void;
  onApprovals?: () => void;
};

export interface RoomSelectDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (roomNumber: string, reason?: string) => void;
  title: string;
  message?: string;
  rooms: RoomChoice[];
  currentRoom?: string;
  stay?: Stay;
  loadRooms?: (signal: AbortSignal) => Promise<{ rooms: RoomChoice[]; error?: string }>;
  aside?: (room: string) => ReactNode;
  loading?: boolean;
  portal?: boolean;
}

function stayDates(stay: Stay) {
  const dates = [stay.checkIn, stay.checkOut].map(date => date?.slice(0, 10) || "");
  return dates.every(date => Number.isFinite(Date.parse(date + "T00:00:00Z"))) ? dates.map(formatStayDate).join(" – ") : "";
}

export function RoomSelectDialog(props: RoomSelectDialogProps) {
  return props.isOpen ? <OpenRoomSelectDialog key={props.currentRoom || props.rooms[0]?.number} {...props} /> : null;
}

function OpenRoomSelectDialog({
  isOpen, onClose, onSelect, title, message, rooms: initial, currentRoom, stay, loadRooms, aside, loading, portal = true,
}: RoomSelectDialogProps) {
  const [inventory, setInventory] = useState<{ rooms: RoomChoice[]; error?: string } | null>(null);
  const [revision, refresh] = useState(0);
  const [selected, select] = useState(currentRoom ?? initial[0]?.number ?? "");
  const [step, open] = useState<"details" | "review" | null>(null);
  const [note, write] = useState("");
  const [error, warn] = useState("");
  const busy = loading || (!!loadRooms && !inventory);
  const rooms = loadRooms ? inventory?.rooms ?? [] : initial;
  const room = rooms.find(option => option.number === selected);
  const transfer = stay?.transfer;
  const label = transfer ? "transfer" : "assignment";
  const action = transfer ? "Move to" : "Assign";
  const ActionIcon = transfer ? ArrowRightLeft : KeyRound;

  useEffect(() => {
    if (!loadRooms) return;
    const controller = new AbortController();
    loadRooms(controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setInventory(result);
      select(previous => result.rooms.some(option => option.number === previous) ? previous :
        revision === 0 ? result.rooms[0]?.number ?? "" : "");
    }).catch(() => {
      if (!controller.signal.aborted) setInventory({ rooms: [], error: "Unable to load eligible rooms." });
    });
    return () => controller.abort();
  }, [loadRooms, revision]);

  function submit() {
    if (!room || busy) return;
    if (transfer && note.trim().length < 3) {
      warn("Enter a reason of at least 3 characters.");
      return;
    }
    if (stay) onSelect(room.number, note.trim());
    else onSelect(room.number);
    onClose();
  }

  const summary = stay && <div className="roompick-guest"><UserRound size={18} aria-hidden />
    <span><b>{stay.guest}</b><small>{[stay.reference, stayDates(stay)].filter(Boolean).join(" · ")}</small></span>
  </div>;
  const back = () => { open(null); warn(""); };

  return <>
    <Modal isOpen={isOpen} onClose={onClose} title={title} size="xl" portal={portal}
      className="roompick-assignment-dialog" aside={aside?.(selected)} confirmDiscard={false}
      footer={<div className="room-select-actions roompick-actions">
        {room && <span className="roompick-selected" role="status">Room {room.number}</span>}
        <button type="button" className="btn btn-soft" onClick={onClose} disabled={loading}>Cancel</button>
        <button type="button" className="btn btn-accent" disabled={busy || !room}
          onClick={() => stay ? open("review") : submit()}>
          {stay && <ActionIcon size={17} aria-hidden />}
          {stay ? `Review ${label}` : room ? `Assign room ${room.number}` : "Choose a room"}
        </button>
      </div>}>
      <div className="roompick-assignment">
        {message && <div>{message}</div>}
        {busy ? <div role="status" className="roompick-empty">Checking availability…</div> : <>
          {inventory?.error ? <div role="alert">{inventory.error}</div> :
            !rooms.length ? <div className="roompick-empty" role="status">No eligible {stay?.currentType} rooms for this stay.</div> :
            <RoomPicker rooms={rooms} selected={selected} onSelect={select} summary={summary}
              currentRoom={stay?.currentRoom} currentType={stay?.currentType} currentFloor={stay?.currentFloor} />}
        </>}
        {stay && <div className="roompick-context">
          {stay.history && <div>{stay.history}</div>}
          {stay.onUpgrade && <button type="button" className="btn btn-soft" onClick={() => { onClose(); stay.onUpgrade?.(); }}>
            Request upgrade
          </button>}
          {stay.onApprovals && <button type="button" className="btn btn-soft" onClick={() => { onClose(); stay.onApprovals?.(); }}>
            View approvals
          </button>}
          {room && <button type="button" className="btn btn-soft" onClick={() => open("details")}><DoorOpen size={16} aria-hidden />Room details</button>}
          {loadRooms && <button type="button" className="btn btn-soft" disabled={busy}
            onClick={() => { setInventory(null); refresh(value => value + 1); }}>
            <RefreshCw size={16} aria-hidden />Refresh rooms
          </button>}
        </div>}
      </div>
    </Modal>
    {step && stay && room && <Modal isOpen onClose={back} title={step === "details" ? "Room details" : `Review ${label}`}
      size="md" portal={portal} confirmDiscard={false} className="roompick-review-dialog"
      footer={<div className="room-select-actions roompick-actions">
        <button type="button" className="btn btn-soft" onClick={back}>Back</button>
        {step === "details" ?
          <button type="button" className="btn btn-accent" onClick={() => open("review")}>Review {label}</button> :
          <button type="button" className="btn btn-accent" onClick={submit} disabled={busy}><ActionIcon size={16} aria-hidden />{action} room {selected}</button>}
      </div>}>
      <div className="roompick-review">
        <RoomKey room={room} />
        {summary}
        <RoomChange from={stay.currentRoom} to={room.number} />
        {step === "details" ? <p>Clean and available for this stay. Availability is checked again when you confirm.</p> :
          <>
            <label>{transfer ? "Reason for transfer" : "Room history note (optional)"}
              <textarea value={note} required={transfer} maxLength={transfer ? 500 : 300} rows={3}
                aria-invalid={!!error} onChange={event => { write(event.target.value); warn(""); }} />
            </label>
            {error && <span role="alert">{error}</span>}
            <p>{transfer ? "The former room goes to Housekeeping. Do Not Disturb follows this stay." : "Availability is checked again when you assign."}</p>
          </>}
      </div>
    </Modal>}
  </>;
}
