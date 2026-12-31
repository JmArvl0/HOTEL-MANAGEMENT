"use client";

import { useEffect, useState } from "react";
import { RoomPicker, type RoomChoice } from "@/components/ui/room-picker";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import type { ApprovalRow } from "@/lib/approval-workflow";
import styles from "./staff-booking-dialog.module.css";

type Options = {
  data: RoomChoice[];
  alternativeRoomTypes?: { roomTypeId: string; roomTypeName: string }[];
};

// The inventory covers the booked dates. Execution rechecks the full new window,
// including added nights, under the server's inventory lock.
async function candidates(reservationId: string, upgrade: string, signal: AbortSignal) {
  const url = "/api/front-desk/reservations/" + encodeURIComponent(reservationId) + "/eligible-rooms";
  async function load(path: string): Promise<Options> {
    const response = await fetchPublic(path, { signal });
    const result = await readResponse(response);
    if (!response.ok || !Array.isArray(result.data)) throw new Error("Inventory unavailable");
    return result as Options;
  }
  const inventory = await load(url);
  if (!upgrade) return inventory.data;
  const target = inventory.alternativeRoomTypes?.find(type => type.roomTypeName === upgrade);
  if (!target) return [];
  return (await load(url + "?roomTypeId=" + encodeURIComponent(target.roomTypeId))).data;
}

export function ApprovalRoomPicker({ row, value, onChange, disabled }: {
  row: ApprovalRow; value: string; onChange: (number: string) => void; disabled: boolean;
}) {
  const reservationId = String(row.item.reservation_id || "");
  const current = String(row.item.current_room || row.extension?.roomNumber || "");
  const currentType = String(row.item.current_room_type || row.extension?.roomType || row.proposal.originalRoomType || "");
  const amendment = row.type === "reservation_modification";
  const target = amendment ? row.proposal.roomType || currentType
    : row.type === "room_upgrade" ? row.proposal.requestedRoomType || row.proposal.roomType : row.extension?.roomType;
  const upgrade = target && currentType !== target && !row.extension ? target : "";
  const [manual, setManual] = useState(!reservationId || !target);
  const [attempt, retry] = useState(0);
  const [result, received] = useState<RoomChoice[] | "error" | null>(null);
  useEffect(() => {
    if (manual || !target) return;
    const controller = new AbortController();
    const { signal } = controller;
    candidates(reservationId, upgrade || "", signal).then(rooms => {
      if (!signal.aborted) received(rooms.filter(room => room.type === target && room.number !== current));
    }).catch(() => { if (!signal.aborted) received("error"); });
    return () => controller.abort();
  }, [attempt, current, manual, reservationId, target, upgrade]);

  function reset(useManual: boolean) {
    received(null);
    onChange("");
    setManual(useManual);
    retry(n => n + 1);
  }
  return <div className="ab-room-pick" onKeyDown={event => {
    if (event.key === "Enter" && event.target instanceof HTMLInputElement && event.target.type === "search") event.preventDefault();
  }}>
    {reservationId && target && <div className="ab-room-choice">
      <strong>{manual ? target : value ? "Room " + value : "Choose a " + target + " room"}</strong>
      <button type="button" className="ab-link" disabled={disabled} onClick={() => reset(!manual)}>
        {manual ? "Browse rooms" : "Enter a room instead"}
      </button>
    </div>}
    {manual ? <label className={styles.field}>Room number or ID
      <input required maxLength={100} value={value} disabled={disabled} onChange={event => onChange(event.target.value)}/>
    </label> : result === null ? <p role="status">Checking rooms…</p>
    : result === "error" || !result.length ? <div className="ab-room-choice">
      <p role="status">{result === "error" ? "Could not load rooms." : "No matching rooms right now."}</p>
      <button type="button" className="ab-link" disabled={disabled} onClick={() => reset(false)}>Refresh rooms</button>
    </div> : <>
      <RoomPicker compact candidate rooms={result} selected={value} currentRoom={current}
        currentType={currentType} label="Replacement rooms" onSelect={onChange} disabled={disabled} />
      {amendment && <p>Rooms match the original dates. Haven checks the new dates when you apply the change.</p>}
      {row.extension && <p>Rooms shown match the original stay. Extra nights are checked when you extend.</p>}
    </>}
  </div>;
}
