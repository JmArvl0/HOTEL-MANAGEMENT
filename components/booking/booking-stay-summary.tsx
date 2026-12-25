import type { ReactNode } from "react";
import { BadgePercent, CreditCard, LogIn, LogOut, Moon, ReceiptText, Tag, Users, Wallet } from "lucide-react";
import { formatPeso, formatStayDate } from "@/lib/format";
import { roomPhotosFor } from "@/lib/room-images";
import type { NightlyRate } from "@/lib/rate-plans";
import { RoomPhotoTrigger } from "@/components/booking/room-photo-lightbox";
import { RoomPhoto } from "@/components/booking/room-photo";

/** A negative amount is a reduction, such as a promo code. */
export type StayLine = { label: string; amount: number };

/** The room's cover photo, opening its gallery. */
export function StayPhoto({ photos, roomType }: { photos: string[]; roomType: string }) {
  // Authoritative gallery: DB photo_urls order (first = cover) with the
  // verified stock map as fallback — the same resolver Find a Room uses, so
  // the card always shows the same image. HAVEN fallback only when neither
  // source has a usable photo.
  const gallery = roomPhotosFor(photos.filter((url) => url.trim() !== ""), roomType);
  const photo = gallery.length > 0 ? gallery[0] : undefined;
  return (
    <div className={`review-stay-photo${photo ? "" : " review-stay-photo--fallback"}`}>
      {photo ? (
        <>
          <RoomPhoto src={photo} alt="" />
          <small className="room-photo-source">{photos.some(url => url.trim()) ? "Room type photo" : "Illustrative photo"}</small>
          <RoomPhotoTrigger photos={gallery} roomName={roomType} className="review-stay-photo-open" />
        </>
      ) : (
        <span className="review-stay-fallback-mark" aria-hidden="true">
          Haven
        </span>
      )}
    </div>
  );
}

/** Shared customer booking stay-summary card (authoritative: Booking Review visual).
 *  Presentation only — every figure is passed in from the page's existing
 *  authoritative data (availability selection, hold, or reservation snapshot).
 *  Nothing here fetches, recalculates nights/rates/totals/deposits, or reads policy.
 *  Used by Review and Reservation Deposit (via depositDue + remainingBalance).
 *  Guest Details shows the live card in booking-pass.tsx. */
export function BookingStaySummary({
  id,
  roomNumber,
  roomType,
  checkIn,
  checkOut,
  guests,
  nights,
  rate,
  rateVaries,
  total,
  lines,
  nightly,
  photos,
  depositDue,
  remainingBalance,
  paymentBreakdown,
  footnote,
}: {
  id?: string;
  roomNumber?: string;
  roomType: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  nights: number;
  rate: number | null;
  rateVaries?: boolean;
  total: number;
  lines?: StayLine[];
  nightly?: NightlyRate[];
  photos: string[];
  depositDue?: { label: string; amount: number };
  remainingBalance?: number;
  paymentBreakdown?: ReactNode;
  footnote?: ReactNode;
}) {
  const varied = nightly && nightly.length > 0 && nightly.some((night) => night.rate !== nightly[0].rate);
  return (
    <aside id={id} className="review-stay-card" aria-label={`Your stay in the ${roomType}`}>
      <StayPhoto photos={photos} roomType={roomType} />
      <div className="review-stay-body">
        <p className="review-stay-eyebrow">Your stay</p>
        <h2 className="room-title">{roomType}</h2>{roomNumber&&<p><strong>Room {roomNumber}</strong></p>}
        <dl>
          <div>
            <dt>
              <LogIn size={14} aria-hidden="true" /> Check-in
            </dt>
            <dd>{formatStayDate(checkIn)}</dd>
          </div>
          <div>
            <dt>
              <LogOut size={14} aria-hidden="true" /> Check-out
            </dt>
            <dd>{formatStayDate(checkOut)}</dd>
          </div>
          <div>
            <dt>
              <Users size={14} aria-hidden="true" /> Guests
            </dt>
            <dd>{guests}</dd>
          </div>
          <div>
            <dt>
              <Moon size={14} aria-hidden="true" /> Nights
            </dt>
            <dd>{nights}</dd>
          </div>
          {varied
            ? nightly!.map((night) => (
                <div key={night.date}>
                  <dt>
                    <Tag size={14} aria-hidden="true" /> {formatStayDate(night.date)}
                  </dt>
                  <dd className="review-stay-amount">{formatPeso(night.rate)}</dd>
                </div>
              ))
            : rate != null && (
                <div>
                  <dt>
                    <Tag size={14} aria-hidden="true" /> {rateVaries ? "Nightly rate from" : "Nightly rate"}
                  </dt>
                  <dd className="review-stay-amount">{formatPeso(rate)}</dd>
                </div>
              )}
          {(lines ?? []).map((line) => (
            <div key={line.label}>
              <dt>
                {line.amount < 0 ? <BadgePercent size={14} aria-hidden="true" /> : <ReceiptText size={14} aria-hidden="true" />} {line.label}
              </dt>
              <dd className="review-stay-amount">{formatPeso(line.amount)}</dd>
            </div>
          ))}
          <div className="review-stay-total">
            <dt>Stay total</dt>
            <dd className="review-stay-amount">{formatPeso(total)}</dd>
          </div>
          {depositDue && (
            <div className="review-stay-deposit">
              <dt>
                <CreditCard size={14} aria-hidden="true" /> {depositDue.label}
              </dt>
              <dd className="review-stay-amount">{formatPeso(depositDue.amount)}</dd>
            </div>
          )}
          {remainingBalance != null && (
            <div>
              <dt>
                <Wallet size={14} aria-hidden="true" /> Remaining balance
              </dt>
              <dd className="review-stay-amount">{formatPeso(remainingBalance)}</dd>
            </div>
          )}
          {paymentBreakdown}
        </dl>
        <small>Rates include applicable taxes and service charges under the hotel policy.</small>
        {footnote && <div className="review-stay-footnote">{footnote}</div>}
      </div>
    </aside>
  );
}
