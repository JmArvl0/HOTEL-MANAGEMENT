"use client";

import type { ReactNode } from "react";
import { formatPeso, formatStayDate } from "@/lib/format";
import { guestCount, nightCount, roomCount, sumPesos } from "@/lib/group-booking";
import type { GroupStayRoom } from "./group-stay-summary";
import { usePaymentChoice } from "./xendit-checkout";
import "./group-receipt.css";

/** One payment, one stub for each room. The stubs follow the chosen amount and always add up to the charge. */
export function GroupReceipt({ id, checkIn, checkOut, nights, rooms, total, deposit, footnote }: {
  id?: string; checkIn: string; checkOut: string; nights: number; rooms: GroupStayRoom[]; total: number; deposit: number; footnote?: ReactNode;
}) {
  const full = usePaymentChoice()?.choice === "full";
  const now = (room: GroupStayRoom) => full ? room.total : room.deposit;
  const due = sumPesos(rooms.map(now));
  return <aside id={id} className="group-receipt" aria-label={`Receipt for ${roomCount(rooms.length)}`}>
    <p className="group-receipt-stay">{formatStayDate(checkIn)} to {formatStayDate(checkOut)}, {nightCount(nights)}</p>
    <div className="group-receipt-paper">
      <ol>{rooms.map((room, index) => <li key={index}>
        <b><span className="sr-only">Room </span>{room.roomNumber ?? index + 1}</b>
        <div>
          <strong>{room.roomType}</strong>
          <span>{guestCount(room.guests)}</span>
          {room.lines?.map(line => <span key={line.label} data-saving={line.amount < 0 || undefined}>{line.label}, {formatPeso(line.amount)}</span>)}
        </div>
        <p><strong>{formatPeso(now(room))}</strong>{!full && <span>of {formatPeso(room.total)}</span>}</p>
      </li>)}</ol>
      <p className="group-receipt-total"><span>You pay today</span><strong>{formatPeso(due)}</strong></p>
    </div>
    <p className="group-receipt-rest"><span>Remaining balance</span><strong>{formatPeso(full ? 0 : sumPesos([total, -deposit]))}</strong></p>
    {footnote && <div className="group-receipt-notes">{footnote}</div>}
  </aside>;
}
