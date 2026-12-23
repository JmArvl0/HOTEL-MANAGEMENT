import Image from "next/image";
import Link from "next/link";
import { ArrowRight, CalendarDays, ReceiptText, Users } from "lucide-react";
import { BookingReference } from "@/components/booking/booking-reference";
import { StatusBadge } from "@/components/ui";
import { calculateNights, type getGuestReservations } from "@/lib/booking";
import { formatStayRange, guestFolioAmounts, reservationCategory, type FolioMoneyInput } from "@/lib/customer";
import { formatPeso } from "@/lib/format";
import { roomOfGroup } from "@/lib/group-booking";
import { roomPhotoNeedsDirectUrl, roomPrimary } from "@/lib/room-images";
import "./guest-finance.css";

export function GuestReservationCard({ reservation, invoice, submittedDeposit, photos, groupSize }: {
  reservation: Awaited<ReturnType<typeof getGuestReservations>>[number];
  invoice: FolioMoneyInput["invoice"];
  submittedDeposit?: number;
  photos?: string[];
  /** Rooms in the same booking. Left out for a single room. */
  groupSize?: number;
}) {
  const { id, room_type: room, guests, status, check_in: arrival, check_out: departure } = reservation;
  const reference = reservation.confirmation_number ?? id;
  const nights = calculateNights(arrival, departure);
  const photo = roomPrimary(photos, room);
  const money = guestFolioAmounts({ ...reservation, invoice });
  const active = ["current", "upcoming"].includes(reservationCategory(reservation));
  const pay = active && status === "pending" && submittedDeposit === undefined;
  const action = pay ? "Check payment" : status === "checked_in" ? "Stay details" : active ? "Manage stay" : "View reservation";
  return (
    <article className="guest-booking-row">
      {photo && <div className="guest-booking-photo">
        <Image src={photo} alt="" fill sizes="(max-width: 700px) 96px, 200px" unoptimized={roomPhotoNeedsDirectUrl(photo)} />
      </div>}
      <div className="guest-booking-copy">
        <div className="guest-booking-states">
          <StatusBadge status={status} size="sm" />
          {submittedDeposit !== undefined && <StatusBadge status="pending_verification" label="Deposit under review" size="sm" />}
        </div>
        <h3>{room}</h3>
        {groupSize && reservation.group_position && <div className="guest-booking-info">{roomOfGroup(reservation.group_position, groupSize)} booked together</div>}
        <div className="guest-booking-info"><CalendarDays aria-hidden="true" size={15} />{formatStayRange(arrival, departure)}</div>
        <div className="guest-booking-info">
          <Users aria-hidden="true" size={15} />
          {guests} guest{guests !== 1 && "s"} · {nights} night{nights !== 1 && "s"}
        </div>
        <BookingReference value={reference} />
        {submittedDeposit !== undefined && <small>{formatPeso(submittedDeposit)} submitted for verification</small>}
      </div>
      <div className="guest-booking-finance">
        <div>
          <small>{money.closed ? "Final balance" : "Remaining balance"}</small>
          <strong>{money.balance == null ? "Unavailable" : formatPeso(money.balance)}</strong>
          {money.total != null && <small>{money.closed ? "Final charges" : "Total"} {formatPeso(money.total)}</small>}
        </div>
        <div>
          <Link className="btn btn-accent" href={pay ? `/booking/confirmation/${id}` : `/my-reservations/${id}`}>
            {action}<ArrowRight size={15} aria-hidden="true" />
          </Link>
          <Link className="guest-bill-link" href={`/account/payments?q=${encodeURIComponent(reference)}`}>
            <ReceiptText size={15} aria-hidden="true" />Bill &amp; receipts
          </Link>
        </div>
      </div>
    </article>
  );
}
