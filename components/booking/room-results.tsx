import Link from "next/link";
import { ArrowRight, BedDouble, CalendarX2, Check, Ruler, Users } from "lucide-react";
import { publicDepositEstimate, type RoomPriceTerms as PriceTerms } from "@/lib/public-booking-information";
import { RoomPriceTerms } from "@/components/booking/room-price-terms";
import { formatPeso } from "@/lib/format";
import { RatingBadge } from "@/components/booking/booking-trust";
import type { RatingSummary } from "@/lib/stay-reviews";
import { type AvailableRoomType, type RoomTypeSummary, type DepositPolicy } from "@/lib/booking";
import { isBookable, stayBlockMessage } from "@/lib/stay-rules";
import { RoomDetailsButton } from "@/components/booking/room-details";
import { ChooseDatesButton } from "@/components/booking/choose-dates-button";
import { RoomPhotoTrigger } from "@/components/booking/room-photo-lightbox";
import { roomPhotosFor, roomPrimary } from "@/lib/room-images";
import { RoomPhoto } from "@/components/booking/room-photo";
import { RoomOrder } from "@/components/booking/room-order";
import "@/components/booking/group-stay.css";

/** Max amenities shown on the card; overflow collapses to a "+N more" note. */
const CARD_AMENITY_LIMIT = 4;

/** Availability results shared by the public search page and the portal Find a Room module.
 *  Summary rooms (no `availableUnits`) render as browse cards: catalog rate, no fabricated
 *  availability — the CTA sends the guest to the date form instead of /booking/details. */
export function RoomResults({
  rooms,
  error,
  retryHref,
  hrefFor,
  focusRoomType,
  depositPolicy,
  priceTerms,
  searched,
  resultSummary,
  checkoutOpen = true,
  contactHref = "/#contact",
  ratings,
  severalRoomsHref,
}: {
  rooms: (AvailableRoomType | RoomTypeSummary)[];
  /** Average rating per room type from completed-stay reviews. */
  ratings?: Record<string, RatingSummary>;
  error?: string;
  retryHref?: string;
  hrefFor: (roomType: string) => string;
  focusRoomType?: string;
  depositPolicy?: DepositPolicy;
  priceTerms?: PriceTerms;
  searched?: boolean;
  resultSummary?: string;
  checkoutOpen?: boolean;
  contactHref?: string;
  /** Where a guest can book more than one room for the searched dates. */
  severalRoomsHref?: string;
}) {
  const severalRooms = severalRoomsHref && checkoutOpen && <p className="several-rooms-link">Need more than one room? <Link href={severalRoomsHref}>Book several rooms together <ArrowRight size={15} aria-hidden="true" /></Link></p>;
  if (error) return <div className="booking-empty" role="alert"><h2>Room lookup unavailable</h2><p>{error}</p>{retryHref && <a className="btn btn-accent" href={retryHref}>Retry availability</a>}</div>;
  if (searched && !rooms.some(room => "availableUnits" in room && room.availableUnits > 0)) return (
    <div className="booking-empty" role="status"><BedDouble aria-hidden="true" /><h2>No rooms available for this stay</h2>
      <p>Try different dates or change your party size. Front Desk can help with alternatives.</p>
      <div className="room-actions"><ChooseDatesButton label="Edit stay dates" /><Link className="btn btn-soft" href={contactHref}>Contact Front Desk</Link></div>
      {severalRooms}
    </div>
  );
  if (rooms.length === 0) return <div className="booking-empty"><BedDouble/><h2>No rooms available</h2><p>Try different dates or fewer guests. Your search details have been preserved.</p></div>;
  const cards = rooms.map((room, index) => {
    const priced = "availableUnits" in room;
    const deposit = priced && depositPolicy ? publicDepositEstimate(room.subtotal, depositPolicy) : null;
    const soldOut = priced && room.availableUnits <= 0;
    const ruleText = priced && !soldOut && room.stayBlock ? stayBlockMessage(room.stayBlock) : "";
    const isLow = priced && !soldOut && room.availableUnits <= 2;
    const chipModifier = !priced ? " is-browse" : soldOut || ruleText ? " is-off" : isLow ? " is-low" : "";
    const photo = roomPrimary(room.photos, room.name);
    const focused = focusRoomType === room.name;
    const extraAmenities = Math.max(0, room.amenities.length - CARD_AMENITY_LIMIT);
    return <article
      className={`available-room room-${(index % 3) + 1}${focused ? " is-focused" : ""}`}
      key={room.id}
      data-room-type={room.name}
    >
      <div className={`available-room-image${photo ? " room-photo" : ""}`}>
        {photo ? <RoomPhoto src={photo} alt={room.photos.length ? `${room.name} room type` : "Illustrative hotel room"} fill sizes="(max-width: 820px) 100vw, 480px" /> : null}
        {photo ? <RoomPhotoTrigger photos={roomPhotosFor(room.photos, room.name)} roomName={room.name} /> : null}
        {photo && room.photos.length === 0 && <small className="room-photo-source">Illustrative photo</small>}
        <span className={`room-availability-chip${chipModifier}`}>{priced ? (soldOut ? "Unavailable" : ruleText ? "Date limit" : `${room.availableUnits} available`) : "Check dates"}</span>
        {room.photos.length > 1 ? <small className="room-photo-count">{room.photos.length} photos</small> : null}
      </div>
      <div className="available-room-copy">
        {focused && <p className="room-focus-chip">Selected from homepage</p>}
        <h2 className="room-title">{room.name}</h2>
        <RatingBadge summary={ratings?.[room.name]} />
        <p className="room-description">{room.description}</p>
        <div className="room-facts"><span><Users size={15} aria-hidden="true" />Up to {room.maxGuests}</span><span><BedDouble size={15} aria-hidden="true" />{room.beds}</span>{room.sizeSqm && <span><Ruler size={15} aria-hidden="true" />{room.sizeSqm} m²</span>}</div>
        <ul className="room-amenities" aria-label={`${room.name} amenities preview`}>{room.amenities.slice(0, CARD_AMENITY_LIMIT).map((amenity) => <li key={amenity}><Check size={13} aria-hidden="true" />{amenity}</li>)}{extraAmenities > 0 && <li className="room-amenities-more">+{extraAmenities} more</li>}</ul>
        {ruleText && <p className="room-stay-rule"><CalendarX2 size={15} aria-hidden="true" />{ruleText}</p>}
        <div className="room-rate">
          {priced ? (
            <span className="room-price">
              <em className="room-price-total">{resultSummary ? <strong>{formatPeso(room.subtotal)}</strong> : formatPeso(room.subtotal)} estimated total</em>
              <small className="room-price-nights">{room.nights} {room.nights === 1 ? "night" : "nights"} · {room.rateVaries && "From "}<span>{formatPeso(room.nightlyRate)}</span> / night</small>
              {deposit !== null && <small className="room-deposit-estimate">{formatPeso(deposit)} estimated deposit</small>}
              <RoomPriceTerms terms={priceTerms} />
            </span>
          ) : (
            <span className="room-price"><small className="room-price-nights">From</small><strong className="room-price-nightly">{formatPeso(room.nightlyRate)}</strong> / night<RoomPriceTerms terms={priceTerms} /></span>
          )}
          <div className="room-actions">
            <RoomDetailsButton room={room} priceTerms={priceTerms} bookHref={hrefFor(room.name)} />
            {priced ? (
              soldOut ? (
                <button type="button" className="btn btn-accent" disabled>Unavailable</button>
              ) : ruleText ? (
                <ChooseDatesButton label="Change dates" />
              ) : (
                <Link className="btn btn-accent" href={hrefFor(room.name)}>Choose this type <ArrowRight size={16} aria-hidden="true"/></Link>
              )
            ) : (
              <ChooseDatesButton />
            )}
          </div>
        </div>
      </div>
    </article>;
  });
  return <>
    {searched && !checkoutOpen && <p className="booking-checkout-notice" role="status">Online checkout is unavailable. <Link href={contactHref}>Contact Front Desk to book an available room.</Link></p>}
    {severalRooms}
    {resultSummary ? <RoomOrder summary={resultSummary} options={rooms.map((room, i) => ({
      price: "availableUnits" in room ? room.subtotal : room.nightlyRate,
      capacity: room.maxGuests,
      soldOut: "availableUnits" in room && !isBookable(room),
      beds: room.beds,
      card: cards[i],
    }))} /> : <div className="availability-grid">{cards}</div>}
  </>;
}
