import type { ReactNode } from "react";
import { BadgePercent, CreditCard, LogIn, LogOut, Moon, ReceiptText, Wallet } from "lucide-react";
import { formatPeso, formatStayDate } from "@/lib/format";
import { guestCount, nightCount, roomCount } from "@/lib/group-booking";
import type { StayLine } from "./booking-stay-summary";
import "./group-stay.css";

export type GroupStayRoom = {
  roomType: string; roomNumber?: string | null; guests: number;
  /** What this room costs for the whole stay, and its own part of the deposit. */
  total: number; deposit: number; lines?: StayLine[];
};

/** The stay card for several rooms booked together. Same look as the single-room card, with one
 *  line for each room, so the guest can see what every room costs. Shows amounts it is given. */
export function GroupStaySummary({ id, checkIn, checkOut, nights, rooms, total, depositDue, remainingBalance, paymentBreakdown, footnote }: {
  id?: string; checkIn: string; checkOut: string; nights: number; rooms: GroupStayRoom[]; total: number;
  depositDue?: { label: string; amount: number }; remainingBalance?: number; paymentBreakdown?: ReactNode; footnote?: ReactNode;
}) {
  return (
    <aside id={id} className="review-stay-card" aria-label={`Your ${roomCount(rooms.length)}`}>
      <div className="review-stay-body">
        <h2 className="room-title">Your {roomCount(rooms.length)}</h2>
        <dl>
          <div><dt><LogIn size={14} aria-hidden="true" /> Check-in</dt><dd>{formatStayDate(checkIn)}</dd></div>
          <div><dt><LogOut size={14} aria-hidden="true" /> Check-out</dt><dd>{formatStayDate(checkOut)}</dd></div>
          <div><dt><Moon size={14} aria-hidden="true" /> Stay</dt><dd>{nightCount(nights)}</dd></div>
        </dl>
        <ol className="group-stay-rooms">
          {rooms.map((room, index) => <li key={index}>
            <div>
              <strong>{room.roomType}</strong>
              <span className="group-stay-amount">{formatPeso(room.total)}</span>
            </div>
            <span>{room.roomNumber ? "Room " + room.roomNumber : `Room ${index + 1} of ${rooms.length}`} · {guestCount(room.guests)}</span>
            {room.lines?.map(line => <div key={line.label} className="group-stay-line">
              <span>{line.amount < 0 ? <BadgePercent size={14} aria-hidden="true" /> : <ReceiptText size={14} aria-hidden="true" />} {line.label}</span>
              <span className="group-stay-amount">{formatPeso(line.amount)}</span>
            </div>)}
            <div className="group-stay-line"><span>Deposit</span><span className="group-stay-amount">{formatPeso(room.deposit)}</span></div>
          </li>)}
        </ol>
        <dl>
          <div className="review-stay-total"><dt>Total for {roomCount(rooms.length)}</dt><dd className="review-stay-amount">{formatPeso(total)}</dd></div>
          {depositDue && <div className="review-stay-deposit">
            <dt><CreditCard size={14} aria-hidden="true" /> {depositDue.label}</dt><dd className="review-stay-amount">{formatPeso(depositDue.amount)}</dd>
          </div>}
          {remainingBalance != null && <div>
            <dt><Wallet size={14} aria-hidden="true" /> Remaining balance</dt><dd className="review-stay-amount">{formatPeso(remainingBalance)}</dd>
          </div>}
          {paymentBreakdown}
        </dl>
        <small>Rates include applicable taxes and service charges under the hotel policy.</small>
        {footnote && <div className="review-stay-footnote">{footnote}</div>}
      </div>
    </aside>
  );
}
