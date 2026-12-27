"use client";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, BedDouble, Check, ChevronLeft, ChevronRight, Users } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { RoomPhotoFigure, RoomPhotoLightbox } from "@/components/booking/room-photo-lightbox";
import { ModalRows } from "@/components/ui/modal-parts";
import { formatPeso } from "@/lib/format";
import { roomPhotosFor } from "@/lib/room-images";
import type { RoomPriceTerms as PriceTerms } from "@/lib/public-booking-information";
import { ChooseDatesButton } from "./choose-dates-button";
import { RoomPriceTerms } from "@/components/booking/room-price-terms";
import type { AvailableRoomType, RoomTypeSummary } from "@/lib/booking";
import { stayBlockMessage } from "@/lib/stay-rules";

/** Shared room-type presentation: photo carousel, facts, description, amenities.
 *  Used by the guest "View details" overlay and the staff catalog preview.
 *  Summary rooms (no `availableUnits`) show catalog copy instead of date-dependent notes. */
export function RoomTypeDetailsBody({ room, note, rateLine, facts = true }: { room: AvailableRoomType | RoomTypeSummary; note?: ReactNode; rateLine?: ReactNode; /** False when the facts already show beside the photos. */ facts?: boolean }) {
  const [pos, setPos] = useState(0);
  const [lightbox, setLightbox] = useState<number | null>(null);
  const [errored, setErrored] = useState<ReadonlySet<string>>(new Set());

  const photos = roomPhotosFor(room.photos, room.name, { localSamples: true });
  // Drop photos that failed to load; show the first remaining one.
  const live = photos.map((url, i) => (errored.has(url) ? -1 : i)).filter((i) => i !== -1);
  const livePhotos = live.map((i) => photos[i]);
  const shownPos = Math.min(pos, live.length - 1);
  const src = live.length ? photos[live[shownPos]] : undefined;

  const onImgError = () => {
    if (!src) return;
    setErrored((prev) => new Set(prev).add(src));
  };

  const step = (delta: number) => {
    if (live.length < 2) return;
    setPos((p) => (p + delta + live.length) % live.length);
  };

  return (
    <>
      <div className="rd-gallery">
        {src ? (
          <>
            <RoomPhotoFigure photos={livePhotos} roomName={room.name} index={shownPos} onOpen={setLightbox} className="rd-photo-open">
              {/* eslint-disable-next-line @next/next/no-img-element -- plain <img>: CDN photos bypass the Next optimizer so they can't fail on allowlist/restart */}
              <img className="rd-photo" src={src} alt={room.photos.some(url => url.trim()) ? `${room.name} — room photo ${shownPos + 1} of ${live.length}` : "Illustrative hotel room"} onError={onImgError} loading="eager" />
              {!room.photos.some(url => url.trim()) && <small className="room-photo-source">Illustrative photo</small>}
            </RoomPhotoFigure>
            {live.length > 1 && (
              <>
                <button type="button" className="rd-arrow rd-arrow--prev" aria-label="Previous photo" onClick={() => step(-1)}>
                  <ChevronLeft size={18} aria-hidden="true" />
                </button>
                <button type="button" className="rd-arrow rd-arrow--next" aria-label="Next photo" onClick={() => step(1)}>
                  <ChevronRight size={18} aria-hidden="true" />
                </button>
                <span className="rd-count">{shownPos + 1} / {live.length}</span>
              </>
            )}
          </>
        ) : (
          <div className="rd-gallery-fallback">{room.name}</div>
        )}
      </div>
      {live.length > 1 && (
        <div className="rd-thumbs">
          {live.map((photoIndex, thumb) => (
            <button
              key={photos[photoIndex]}
              type="button"
              className={`rd-thumb${thumb === shownPos ? " is-active" : ""}`}
              aria-label={`View photo ${thumb + 1} of ${room.name}`}
              onClick={() => setLightbox(thumb)}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photos[photoIndex]} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      )}
      {facts && <ul className="rd-facts">
        <li><Users size={14} aria-hidden="true" /> Up to {room.maxGuests} guest{room.maxGuests !== 1 ? "s" : ""}</li>
        <li><BedDouble size={14} aria-hidden="true" /> {room.beds}</li>
        {room.sizeSqm ? <li>{room.sizeSqm} m²</li> : null}
      </ul>}
      {note !== undefined ? note : <p className="rd-note">{"stayBlock" in room && room.stayBlock ? stayBlockMessage(room.stayBlock) : "availableUnits" in room ? `${room.availableUnits} room${room.availableUnits !== 1 ? "s" : ""} available for your dates` : "Choose your dates to see live availability"}</p>}
      <p className="rd-description">{room.description}</p>
      <h3 className="rd-heading">What this room includes</h3>
      <ul className="rd-amenities">
        {room.amenities.map((amenity) => (
          <li key={amenity}><Check size={13} aria-hidden="true" /> {amenity}</li>
        ))}
      </ul>
      {rateLine !== undefined ? rateLine : (
        <div className="rd-rate">
          <strong>{formatPeso(room.nightlyRate)}</strong>
          <small>{"availableUnits" in room ? `per night · ${room.nights} night${room.nights !== 1 ? "s" : ""} = ${formatPeso(room.subtotal)}` : "per night · choose dates for your total"}</small>
        </div>
      )}
      <RoomPhotoLightbox
        photos={livePhotos}
        roomName={room.name}
        index={lightbox}
        onClose={() => setLightbox(null)}
        onIndexChange={(next) => { setPos(next); setLightbox(next); }}
      />
    </>
  );
}

/** "View details" trigger + room-info overlay, shared by every RoomResults card. */
export function RoomDetailsButton({ room, bookHref, priceTerms, deposit }: { room: AvailableRoomType | RoomTypeSummary; bookHref: string; deposit?: number | null; priceTerms?: PriceTerms }) {
  const [open, setOpen] = useState(false);
  const priced = "availableUnits" in room;

  const footer = (
    <>
      <span className="rd-foot-rate">
        <small>{priced ? "Estimated stay total" : "Nightly base rate"}</small>
        <strong>{formatPeso(priced ? room.subtotal : room.nightlyRate)}</strong>
      </span>
      {priced && room.availableUnits <= 0 ? <p className="room-stay-rule">Unavailable for these dates</p> : priced && room.stayBlock ? <p className="room-stay-rule">{stayBlockMessage(room.stayBlock)}</p> : !priced ? <div className="rd-add-dates" onClick={() => setOpen(false)}><ChooseDatesButton label="Choose your dates" /></div> : <Link href={bookHref} className="btn btn-accent" onClick={() => setOpen(false)}>
        Book this room <ArrowRight size={16} aria-hidden="true" />
      </Link>}
    </>
  );

  const aside = <>
    <h3>{priced ? "Your stay" : "Nightly base rate"}</h3>
    <p className="modal-aside-value">{formatPeso(priced ? room.subtotal : room.nightlyRate)}</p>
    <p>{priced ? `${room.nights} night${room.nights !== 1 ? "s" : ""}, ${room.rateVaries ? "from " : ""}${formatPeso(room.nightlyRate)} a night` : "Choose dates for your total"}</p>
    <ModalRows rows={[
      ["Guests", `Up to ${room.maxGuests}`],
      ["Beds", room.beds],
      room.sizeSqm ? ["Size", `${room.sizeSqm} m²`] : null,
      priced && ["Rooms left", room.availableUnits],
      priced && room.availableUnits > 0 && !room.stayBlock && deposit != null ? ["Estimated deposit", formatPeso(deposit)] : null,
    ]} />
    {priceTerms && <div className="rd-aside-terms"><RoomPriceTerms terms={priceTerms} /></div>}
  </>;

  return (
    <>
      <button type="button" className="btn btn-soft" onClick={() => setOpen(true)}>
        View details
      </button>
      <Modal
        isOpen={open}
        onClose={() => setOpen(false)}
        title={room.name}
        size="full"
        className="room-details-modal"
        aside={aside}
        footer={footer}
        portal
      >
        <RoomTypeDetailsBody room={room} facts={false} rateLine={null} />
      </Modal>
    </>
  );
}
