import { getBookingTimezone } from "@/lib/booking";
import { bookingCheckoutEnabled } from "@/lib/booking-checkout-policy";
import { getOperationalPolicy } from "@/lib/hotel-policy";
import { roomPriceTerms } from "@/lib/public-booking-information";
import { getServerSession } from "next-auth";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, Headphones } from "lucide-react";
import { authOptions } from "@/lib/auth";
import { PublicWebsiteNav } from "@/components/landing/public-website-nav";
import { BookingNoticeToast } from "@/components/booking/booking-notice-toast";
import { StayBar } from "@/components/booking/stay-bar";
import { RoomResults } from "@/components/booking/room-results";
import { RoomFocus } from "@/components/booking/room-focus";
import { stayQuery } from "@/lib/stay-label";
import { isBookable } from "@/lib/stay-rules";
import { bookingGuestCapacity, getDepositPolicy, getAvailability, getRoomCatalog, parseSearchIntent, type AvailableRoomType, type RoomTypeSummary } from "@/lib/booking";
import { GuestReviews, PaymentMethods } from "@/components/booking/booking-trust";
import { getBookingReviews } from "@/lib/stay-reviews";
import "./search.css";
import "@/components/booking/booking-a11y.css";

export default async function SearchPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = await searchParams;
  const session = await getServerSession(authOptions);
  const forwarded = new URLSearchParams();
  for (const key of ["checkIn", "checkOut", "guests", "roomType", "expired", "changed"]) {
    const value = raw[key];
    if (typeof value === "string") forwarded.set(key, value);
  }
  if (typeof raw.roomType === 'string') redirect(`/booking/rooms/${encodeURIComponent(raw.roomType)}?${forwarded}`);
  if (session?.user.role === "guest") redirect(`/account/find-room${forwarded.size ? `?${forwarded}` : ""}`);

  // Intent comes from the URL (see parseSearchIntent): valid dates → availability, otherwise browse.
  const timeZone = await getBookingTimezone();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date());
  const intent = parseSearchIntent(raw, today);
  const [depositPolicy, operationalPolicy, reviews] = await Promise.all([getDepositPolicy(), getOperationalPolicy(), getBookingReviews()]);
  const priceTerms = roomPriceTerms(operationalPolicy, intent.mode === "availability" ? intent.checkIn : undefined, today);
  let rooms: (AvailableRoomType | RoomTypeSummary)[] = [];
  let lookupError: string | undefined;
  let focusNotice: string | undefined;
  let focusRoomType: string | undefined;

  if (intent.mode === "availability") {
    try {
      rooms = await getAvailability(intent);
    } catch (error) {
      const code = error instanceof Error ? error.message.match(/\(([^)]+)\)$/)?.[1] : undefined;
      console.error("Availability lookup failed", { code: code ?? "unknown" });
      lookupError = "Live availability is temporarily unavailable. Please try your search again.";
    }
  } else {
    try {
      rooms = await getRoomCatalog();
    } catch (error) {
      const code = error instanceof Error ? error.message.match(/\(([^)]+)\)$/)?.[1] : undefined;
      console.error("Room catalog lookup failed", { code: code ?? "unknown" });
      lookupError = "The room catalog is temporarily unavailable. Please try your search again.";
    }
  }

  // A ?roomType focus is only honored when the type is public; a valid-but-sold-out type gets a notice.
  if (intent.roomType && !lookupError) {
    if (rooms.some((room) => room.name === intent.roomType)) {
      focusRoomType = intent.roomType;
    } else if (intent.mode === "browse") {
      focusNotice = "We couldn't find that room — here are all our rooms.";
    } else {
      const catalog = await getRoomCatalog().catch(() => [] as RoomTypeSummary[]);
      focusNotice = catalog.some((room) => room.name === intent.roomType)
        ? `${intent.roomType} isn't available for those dates — here's what else is open.`
        : "We couldn't find that room — here are the rooms available for your dates.";
    }
  }
  if (focusRoomType) rooms = [...rooms.filter((room) => room.name === focusRoomType), ...rooms.filter((room) => room.name !== focusRoomType)];

  const capacityCatalog = intent.mode === "browse" ? rooms : await Promise.resolve(getRoomCatalog()).catch(() => []);
  const maxGuests = bookingGuestCapacity(capacityCatalog);
  const availability = intent.mode === "availability" ? intent : undefined;
  const stay = availability ? { checkIn: availability.checkIn, checkOut: availability.checkOut, guests: availability.guests } : null;
  const checkoutOpen = !availability || await bookingCheckoutEnabled();
  const totalUnits = rooms.reduce((sum, room) => sum + ("availableUnits" in room && isBookable(room) ? room.availableUnits : 0), 0);

  const details = (roomType: string) => {
    if (!availability) return "#book-form";
    const query = new URLSearchParams({ roomType, checkIn: availability.checkIn, checkOut: availability.checkOut, guests: String(availability.guests) });
    return `/booking/rooms/${encodeURIComponent(roomType)}?${query}`;
  };
  const count = `${rooms.length} room type${rooms.length !== 1 ? "s" : ""}`;
  const resultSummary = availability
    ? `${count} · ${totalUnits} room${totalUnits !== 1 ? "s" : ""} available`
    : count;

  return (
    <main className="booking-page room-search-page">
      <PublicWebsiteNav page="rooms" stay={stay} maxGuests={maxGuests} />
      <section className="room-search-top" aria-labelledby="search-title">
        <h1 id="search-title">{!availability ? "Rooms & suites" : lookupError || !totalUnits ? "Room availability" : "Rooms for your dates"}</h1>
        <StayBar stay={stay} terms={priceTerms} problem={intent.mode === "browse" ? intent.notice : undefined} />
      </section>

      <div className="booking-content--premium">
        {raw.expired && availability && <BookingNoticeToast text="Your hold expired. Please pick from today’s live rooms." />}
        {raw.changed && availability && <BookingNoticeToast text="Rates or availability changed — here are the latest results." />}
        {focusNotice && <BookingNoticeToast text={focusNotice} />}
        {focusRoomType && <RoomFocus roomType={focusRoomType} searchKey={JSON.stringify(raw)} />}
        {lookupError && <p className="booking-results__count">{availability ? "Availability unavailable" : "Room catalog unavailable"}</p>}
        <RoomResults depositPolicy={depositPolicy} priceTerms={priceTerms} rooms={rooms} error={lookupError}
          retryHref={`/booking/search${forwarded.size ? `?${forwarded}` : ""}`} hrefFor={details}
          resultSummary={resultSummary} focusRoomType={focusRoomType} stay={stay} searchHref="/booking/search" checkoutOpen={checkoutOpen} ratings={reviews.byType}
          severalRoomsHref={availability && `/booking/several-rooms?${stayQuery(availability)}`} />

        <GuestReviews id="search-reviews" title="What guests say" summary={reviews.hotel} reviews={reviews.latest} />

        <aside className="booking-help" aria-label="Booking help">
          <div>
            <h2>Before you book</h2>
            <p>{availability ? "Your room is held only after you submit guest details. You’ll see the deposit and payment terms before you submit." : "Choose your dates and guest count to see available rooms, stay totals and estimated deposits."}</p>
            <PaymentMethods online={depositPolicy.enabled} />
          </div>
          <div>
            <Link href="/booking-policy">Deposit &amp; cancellation terms <ArrowRight size={16} aria-hidden="true" /></Link>
            <Link href="/#contact"><Headphones size={17} aria-hidden="true" /> Contact Front Desk</Link>
          </div>
        </aside>
      </div>
    </main>
  );
}
