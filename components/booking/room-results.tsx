import "@/components/booking/gallery.css";
import Link from "next/link";
import { ArrowRight, BedDouble } from "lucide-react";
import { publicDepositEstimate, type RoomPriceTerms as PriceTerms } from "@/lib/public-booking-information";
import type { RatingSummary } from "@/lib/stay-reviews";
import type { AvailableRoomType, RoomTypeSummary, DepositPolicy } from "@/lib/booking";
import type { PublicStay } from "@/lib/stay-label";
import { ChooseDatesButton } from "@/components/booking/choose-dates-button";
import { RoomList } from "@/components/booking/room-list";
import "@/components/booking/group-stay.css";

/** Availability results shared by the public search page and the portal Find a Room module.
 *  Rooms without `availableUnits` are the catalog: a nightly rate and no availability claim. */
export function RoomResults({ rooms, stay = null, error, retryHref, hrefFor, searchHref, focusRoomType, depositPolicy, priceTerms, resultSummary, checkoutOpen = true, contactHref = "/#contact", ratings, severalRoomsHref, inPortal }: {
  rooms: (AvailableRoomType | RoomTypeSummary)[];
  /** The searched stay, or null when the guest is browsing without dates. */
  stay?: PublicStay | null;
  error?: string;
  retryHref?: string;
  hrefFor: (roomType: string) => string;
  /** Page that repeats this search with other dates. */
  searchHref?: string;
  focusRoomType?: string;
  depositPolicy?: DepositPolicy;
  priceTerms?: PriceTerms;
  resultSummary?: string;
  checkoutOpen?: boolean;
  contactHref?: string;
  /** Average rating per room type from completed-stay reviews. */
  ratings?: Record<string, RatingSummary>;
  /** Where a guest can book more than one room for the searched dates. */
  severalRoomsHref?: string;
  inPortal?: boolean;
}) {
  const severalRooms = severalRoomsHref && checkoutOpen && <p className="several-rooms-link">Need more than one room? <Link href={severalRoomsHref}>Book several rooms together <ArrowRight size={15} aria-hidden="true" /></Link></p>;
  if (error) return <div className="booking-empty" role="alert"><h2>Room lookup unavailable</h2><p>{error}</p>{retryHref && <a className="btn btn-accent" href={retryHref}>Retry availability</a>}</div>;
  if (stay && !rooms.some(room => "availableUnits" in room && room.availableUnits > 0)) return (
    <div className="booking-empty" role="status"><BedDouble aria-hidden="true" /><h2>No rooms available for this stay</h2>
      <p>Try different dates or change your party size. Front Desk can help with alternatives.</p>
      <div className="room-actions"><ChooseDatesButton label="Edit stay dates" /><Link className="btn btn-soft" href={contactHref}>Contact Front Desk</Link></div>
      {severalRooms}
    </div>
  );
  if (rooms.length === 0) return <div className="booking-empty"><BedDouble aria-hidden="true" /><h2>No rooms available</h2><p>Front Desk can tell you when rooms open.</p><div className="room-actions"><Link className="btn btn-soft" href={contactHref}>Contact Front Desk</Link></div></div>;
  return <>
    {stay && !checkoutOpen && <p className="booking-checkout-notice" role="status">Online checkout is unavailable. <Link href={contactHref}>Contact Front Desk to book an available room.</Link></p>}
    <RoomList key={JSON.stringify([stay, focusRoomType])} severalRoomsHref={checkoutOpen ? severalRoomsHref : undefined} options={rooms.map(room => ({ room, href: hrefFor(room.name), rating: ratings?.[room.name], deposit: "availableUnits" in room && depositPolicy ? publicDepositEstimate(room.subtotal, depositPolicy) : null }))}
      stay={stay} terms={priceTerms} focusRoomType={focusRoomType} summary={resultSummary} searchHref={searchHref} inPortal={inPortal} />
  </>;
}
