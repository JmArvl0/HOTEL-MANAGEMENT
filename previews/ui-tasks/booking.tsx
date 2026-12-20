import "./app-styles";
import "@/app/(booking)/booking/search/search.css";
import "@/components/booking/booking-a11y.css";
import { useState, type FormEvent } from "react";
import { ArrowRight, ChevronRight, Headphones } from "lucide-react";
import Link from "next/link";
import { LandingNav } from "@/components/landing/landing-nav";
import { StaySearchPanel } from "@/components/booking/stay-search-panel";
import { BookingProgress } from "@/components/booking/booking-progress";
import { RoomResults } from "@/components/booking/room-results";
import { GuestReviews, PaymentMethods } from "@/components/booking/booking-trust";
import { calculateNights, countAvailableUnits, DEFAULT_DEPOSIT_POLICY } from "@/lib/booking";
import { DEFAULT_OPERATIONAL_POLICY } from "@/lib/hotel-policy";
import { roomPriceTerms } from "@/lib/public-booking-information";
import { nightlyRates, stayTotal, uniformRate } from "@/lib/rate-plans";
import { buildBookingReviews } from "@/lib/stay-reviews";
import { shiftDate } from "@/lib/analytics/types";
import { DEFAULT_WEBSITE_CONTENT } from "@/lib/website-content";
import { calendarStays } from "./api";
import { mount } from "./shell";
import * as hotel from "./sample";

type Search = { checkIn: string; checkOut: string; guests: number };
const reviews = buildBookingReviews(hotel.reviews);
const content = DEFAULT_WEBSITE_CONTENT;

function roomsFor({ checkIn, checkOut, guests }: Search) {
  return hotel.roomTypes.filter(type => type.max_guests >= guests).map(type => {
    const perNight = nightlyRates(type.base_rate, hotel.ratePlans.filter(plan => plan.room_type_id === type.id), checkIn, checkOut);
    const uniform = uniformRate(perNight);
    return { id: type.id, name: type.name, description: type.description, maxGuests: type.max_guests, beds: type.beds, sizeSqm: type.size_sqm, amenities: [...type.amenities], photos: type.photos.map(hotel.photoUrl),
      nightlyRate: uniform ?? Math.min(...perNight.map(night => night.rate)), rateVaries: uniform == null, nights: perNight.length, subtotal: stayTotal(perNight),
      availableUnits: countAvailableUnits(type.name, { checkIn, checkOut, now: hotel.now, today: hotel.today }, { rooms: hotel.rooms, reservations: calendarStays, holds: [] }) };
  }).sort((a, b) => Number(b.availableUnits > 0) - Number(a.availableUnits > 0) || a.nightlyRate - b.nightlyRate);
}

/** The same sections, in the same order, as app/(booking)/booking/search/page.tsx with dates chosen. */
function BookingPreview() {
  const [search, setSearch] = useState<Search>({ checkIn: shiftDate(hotel.today, 3), checkOut: shiftDate(hotel.today, 5), guests: 2 });
  const rooms = roomsFor(search);
  const units = rooms.reduce((sum, room) => sum + room.availableUnits, 0);
  function submit(event: FormEvent) {
    if (event.defaultPrevented) return;
    event.preventDefault();
    const form = new FormData(event.target as HTMLFormElement);
    setSearch({ checkIn: String(form.get("checkIn")), checkOut: String(form.get("checkOut")), guests: Number(form.get("guests")) });
  }
  return <main className="booking-page room-search-page" onSubmit={submit}>
    <LandingNav active="Rooms" rootLinks bookingHref="#book-form" stayAction="Edit stay" identity={content.identity} contact={{ ...content.contact, isDemo: content.isDemo }} visibleSections={content.pageVisibility} />
    <section className="booking-hero--search" aria-labelledby="search-title">
      <nav className="booking-breadcrumbs" aria-label="Breadcrumb">
        <Link href="/">Home</Link><ChevronRight size={13} aria-hidden="true" />
        <Link href="/#stay">Rooms &amp; suites</Link><ChevronRight size={13} aria-hidden="true" />
        <span aria-current="page">Select room</span>
      </nav>
      <div className="booking-search-heading">
        <h1 id="search-title">{units ? "Rooms for your dates" : "Room availability"}</h1>
        <BookingProgress current="Select room" verifyEmail />
      </div>
      <StaySearchPanel key={JSON.stringify(search)} className="booking-search-summary" initial={search} maxGuests={4} searched={search} nights={calculateNights(search.checkIn, search.checkOut)} emptyDates timeZone="Asia/Manila" />
    </section>
    <div className="booking-content--premium">
      <RoomResults depositPolicy={DEFAULT_DEPOSIT_POLICY} priceTerms={roomPriceTerms(DEFAULT_OPERATIONAL_POLICY, search.checkIn, hotel.today)} rooms={rooms} retryHref="/booking/search"
        hrefFor={name => `/booking/rooms/${encodeURIComponent(name)}`} resultSummary={`${rooms.length} room types · ${units} rooms available`} searched checkoutOpen ratings={reviews.byType} />
      <GuestReviews id="search-reviews" title="What guests say" scope="Sample reviews for this preview." summary={reviews.hotel} reviews={reviews.latest} />
      <aside className="booking-help" aria-label="Booking help">
        <div>
          <h2>Before you book</h2>
          <p>Your room is held only after you submit guest details. You’ll see the deposit and payment terms before you submit.</p>
          <PaymentMethods online />
        </div>
        <div>
          <Link href="/booking-policy">Deposit &amp; cancellation terms <ArrowRight size={16} aria-hidden="true" /></Link>
          <Link href="/#contact"><Headphones size={17} aria-hidden="true" /> Contact Front Desk</Link>
        </div>
      </aside>
    </div>
  </main>;
}

mount("Guest booking", <BookingPreview />);
