import { ArrowRight, LogIn, LogOut, Moon, Users } from "lucide-react";
import { formatStayDate } from "@/lib/format";
import { RoomPhoto } from "./room-photo";
import "./booking-result.css";

type StayProps = {
  roomType: string;
  roomNumber?: string | null;
  photo?: string;
  illustrativePhoto?: boolean;
  assignmentNote?: string;
  checkIn: string;
  checkOut: string;
  checkInTime: string;
  checkOutTime: string;
  nights: number;
  guests: number;
  className?: string;
};

export function ReservationStay({
  roomType, roomNumber, photo, illustrativePhoto, assignmentNote, checkIn, checkOut, checkInTime, checkOutTime, nights, guests, className = "",
}: StayProps) {
  return (
    <section className={`result-stay ${className}`} aria-label="Stay details">
      <div className="result-room">
        {photo && <figure className="stay-thumbnail">
          <RoomPhoto src={photo} alt={`${roomType} interior`} fill sizes="(max-width: 640px) 96px, 144px" />
          {illustrativePhoto && <figcaption>Illustrative</figcaption>}
        </figure>}
        <div className="stay-room-name">
          <h2>{roomType}</h2>
          {assignmentNote && <p>{assignmentNote}</p>}
        </div>
        {roomNumber && <span>{/^room\s/i.test(roomNumber) ? roomNumber : `Room ${roomNumber}`}</span>}
      </div>
      <div className="result-dates">
        <div>
          <span><LogIn size={16} aria-hidden="true" /> Check-in</span>
          <strong>{formatStayDate(checkIn)}</strong>
          <small>From {checkInTime}</small>
        </div>
        <ArrowRight size={18} aria-hidden="true" />
        <div>
          <span><LogOut size={16} aria-hidden="true" /> Check-out</span>
          <strong>{formatStayDate(checkOut)}</strong>
          <small>By {checkOutTime}</small>
        </div>
      </div>
      <div className="result-party">
        <span><Moon size={16} aria-hidden="true" />{nights} {nights === 1 ? "night" : "nights"}</span>
        <span><Users size={16} aria-hidden="true" />{guests} {guests === 1 ? "guest" : "guests"}</span>
      </div>
    </section>
  );
}
