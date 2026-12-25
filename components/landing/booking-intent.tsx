"use client";
import Link from "next/link";
import { LandingImage } from "./landing-image";
import { createContext, useContext, useState, type ReactNode } from "react";
import { ArrowRight, Expand } from "lucide-react";
import { BookingSearchForm } from "@/components/booking/booking-search-form";
import { formatPeso } from "@/lib/format";
import { RoomPhotoDetails, RoomPhotoFigure, RoomPhotoLightbox } from "@/components/booking/room-photo-lightbox";
import { roomPhotosFor, roomPhotoNeedsDirectUrl } from "@/lib/room-images";
import { isFeaturedRoomList, type FeaturedRoom } from "@/lib/featured-rooms";
import { usePublicRecovery } from "./use-public-recovery";

import { savePublicStay, usePublicStay } from "@/lib/public-stay";
import { stayQuery, type PublicStay } from "@/lib/stay-label";

const BookingLimits = createContext({ maxGuests: 8, timeZone: "Asia/Manila" });

export function BookingIntentProvider({ children, maxGuests = 8, timeZone = "Asia/Manila" }: {
  children: ReactNode; maxGuests?: number; timeZone?: string;
}) {
  return <BookingLimits.Provider value={{ maxGuests, timeZone }}>{children}</BookingLimits.Provider>;
}

const report = (stay: PublicStay) => savePublicStay(stay, true);
/** Hero search form. It shares one stay with the header, in both directions. */
export function HeroBookingForm() {
  const { maxGuests, timeZone } = useContext(BookingLimits), { stay, edits } = usePublicStay();
  return <BookingSearchForm key={edits} hero emptyDates initial={stay ? { ...stay, guests: Math.min(stay.guests, maxGuests) } : undefined} onIntentChange={report} maxGuests={maxGuests} timeZone={timeZone} />;
}

export type { FeaturedRoom } from "@/lib/featured-rooms";

export function HomeBooking({ children, rooms: initialRooms, unavailable: failed, timeZone }: {
  children: ReactNode; rooms: FeaturedRoom[]; unavailable: boolean; timeZone: string;
}) {
  const { content: rooms, retrying, unavailable, retry } = usePublicRecovery(initialRooms, failed, "/api/featured-rooms", isFeaturedRoomList);
  const maxGuests = rooms.length ? Math.min(8, Math.max(...rooms.map(room => room.max_guests))) : 4;
  return <BookingIntentProvider maxGuests={maxGuests} timeZone={timeZone}>
    {children}
    <section className="hotel-section" id="stay" aria-labelledby="stays-title">
      <header><h2 id="stays-title">Rooms & suites</h2><p>Compare beds, space and nightly rates, then choose your exact room.</p></header>
      {rooms.length ? <FeaturedStays rooms={rooms} /> : <div className="coast-catalog-empty">
        <h3 role="status">{retrying ? "Loading room types…" : "Find a room for your stay"}</h3>
        <p>Search your dates for the latest room information.</p>
        <div className="hotel-actions">
          <Link href="/booking/search" className="coast-button">Search rooms</Link>
          {unavailable && <button type="button" className="coast-button" onClick={retry}>Try again</button>}
        </div>
      </div>}
      {rooms.length > 0 && <p className="hotel-caption">Rates and availability vary by date. Photos show the room type.</p>}
    </section>
  </BookingIntentProvider>;
}

/** Every active catalog type is visible in the grid. Room links retain the hero's
 * dates/guests; the shared photo viewer never navigates away from that intent. */
export function FeaturedStays({ rooms }: { rooms: FeaturedRoom[] }) {
  const { stay } = usePublicStay();
  return <div className="coast-room-grid" role="region" aria-label="Featured stays" tabIndex={0}>{rooms.map((room) => {
    const href = `/booking/rooms/${encodeURIComponent(room.name)}?${new URLSearchParams({ roomType: room.name })}${stay ? `&${stayQuery(stay)}` : ""}`;
    return <FeaturedStayCard room={room} href={href} key={room.id} />;
  })}</div>;
}

// Cover crops can scale a landscape source wider than the visible photo panel.
const roomCoverSizes = "(max-width: 480px) calc(140vw - 56px), (max-width: 900px) 640px, 720px";

function FeaturedStayCard({ room, href }: { room: FeaturedRoom; href: string }) {
  const [selected, setSelected] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<number | null>(null);
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
  const working = (photo: string) => !failed.has(photo);
  const uploads = room.photo_urls?.filter(url => url.trim() && working(url)) ?? [];
  const illustrative = !uploads.length;
  const photos = roomPhotosFor(uploads, room.name, { localSamples: true }).filter(working);
  const index = Math.max(0, photos.indexOf(selected ?? ""));
  const src = photos[index];
  const highlights = Array.isArray(room.amenities)
    ? room.amenities.filter((value): value is string => typeof value === "string" && value.trim().length > 0).slice(0, 4)
    : [];
  const onPhotoError = (photo: string) => setFailed((previous) => new Set(previous).add(photo));

  return <article className="coast-room">
    {src ? <RoomPhotoFigure photos={photos} roomName={room.name} index={index} onOpen={setLightbox}
      className="coast-room-photo" label={`Open ${room.name} photo gallery`}>
      <LandingImage
        src={src}
        alt={illustrative ? "Illustrative hotel room" : `${room.name} — room photo ${index + 1}`}
        fill
        sizes={roomCoverSizes}
        quality={85}
        unoptimized={roomPhotoNeedsDirectUrl(src)}
        onError={() => onPhotoError(src)}
      />
      <span className="coast-room-photo-hint"><Expand size={12} aria-hidden="true" /> {photos.length > 1 ? `View ${photos.length} photos` : "View photo"}</span>
      {illustrative && <span className="room-photo-source">Illustrative photo</span>}
    </RoomPhotoFigure> : <div className="coast-room-photo coast-room-photo-empty"><span>Room photos are currently unavailable.</span></div>}
    <div className="coast-room-copy">
      <h3 className="room-title"><Link href={href}>{room.name}</Link></h3>
      <p className="coast-room-facts">{room.beds}{room.size_sqm ? ` · ${room.size_sqm} m²` : ""} · Up to {room.max_guests} guests</p>
      <p className="coast-room-description">{room.description}</p>
      {highlights.length > 0 && <ul className="coast-room-highlights" aria-label={`${room.name} highlights`}>{highlights.map((highlight, i) => <li key={`${highlight}-${i}`}>{highlight}</li>)}</ul>}
      {photos.length > 1 && <div className="coast-room-thumbs" role="group" aria-label={`${room.name} photos`}>
        {photos.slice(0, 3).map((photo, i) => <button key={photo} type="button" aria-label={`View photo ${i + 1} of ${room.name}`}
          aria-pressed={index === i} onClick={() => setSelected(photo)}>
          <LandingImage src={photo} alt="" width={88} height={60} sizes="(min-width: 701px) and (max-width: 900px) 130px, 100px" unoptimized={roomPhotoNeedsDirectUrl(photo)} onError={() => onPhotoError(photo)} />
          {i === 2 && photos.length > 3 && <span>+{photos.length - 3}</span>}
        </button>)}
      </div>}
      <div className="coast-room-price-row"><span className="coast-room-price">From <strong>{new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP", maximumFractionDigits: 0 }).format(Number(room.base_rate))}</strong><small>per night</small></span>
        <Link href={href} className="coast-room-action" aria-label={`Choose ${room.name} type`}>Choose this type <ArrowRight size={16} aria-hidden="true" /></Link>
      </div>
    </div>
    <RoomPhotoLightbox photos={photos} roomName={room.name} index={lightbox} onClose={() => setLightbox(null)}
      onIndexChange={(next) => { setSelected(photos[next]); setLightbox(next); }}
      details={<RoomPhotoDetails room={{ name: room.name, maxGuests: room.max_guests, beds: room.beds }} price={formatPeso(Number(room.base_rate))} note="a night, before your dates are chosen" href={href} action="Choose this type" />} />
  </article>;
}
