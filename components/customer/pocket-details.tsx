"use client";

import { useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ChevronLeft, ChevronRight, Coffee, Images, WalletCards } from "lucide-react";
import { BookingReference } from "@/components/booking/booking-reference";
import { Modal } from "@/components/ui/Modal";
import { formatStayDate } from "@/lib/format";
import { roomPhotoNeedsDirectUrl } from "@/lib/room-images";
import type { ActiveStay } from "./my-stay-card";

type DetailsProps = {
  stay: ActiveStay;
  bill: string;
  breakfast?: string;
  children: ReactNode;
};

function RoomPhotos({ stay }: { stay: ActiveStay }) {
  const [index, setIndex] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const photos = stay.photos?.length ? stay.photos : stay.photo ? [stay.photo] : [];
  const current = index < photos.length ? index : 0;
  const photo = photos[current];
  if (!photo) return null;
  return <div className="pocket-photos">
    <button type="button" aria-expanded={expanded} className="pocket-photo" onClick={() => setExpanded(!expanded)}>
      <span><Image src={photo} alt={stay.roomType + " representative room photo"} fill
        sizes={expanded ? "(max-width: 620px) 92vw, 560px" : "88px"} unoptimized={roomPhotoNeedsDirectUrl(photo)} /></span>
      <strong>{expanded ? "Hide photos" : "Room photos"}</strong>
      <Images size={18} aria-hidden />
    </button>
    {expanded && <div className="pocket-photo-controls">
      {photos.length > 1 && <button type="button" aria-label="Previous photo" onClick={() => setIndex((current + photos.length - 1) % photos.length)}><ChevronLeft aria-hidden size={18} /></button>}
      <span aria-live="polite">Representative photo · {current + 1} / {photos.length}</span>
      {photos.length > 1 && <button type="button" aria-label="Next photo" onClick={() => setIndex((current + 1) % photos.length)}><ChevronRight aria-hidden size={18} /></button>}
    </div>}
  </div>;
}

export function PocketDetails({ stay, bill, breakfast, children }: DetailsProps) {
  const [open, setOpen] = useState(false);
  const checkedIn = stay.stage === "checked_in";
  return <>
    <Link href={stay.detailsHref} aria-haspopup="dialog" className="pocket-open"
      onClick={event => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        setOpen(true);
      }}>
      Stay details<ChevronRight size={16} aria-hidden />
    </Link>
    {open && <Modal isOpen onClose={() => setOpen(false)} title="Stay details"
      className="pocket-dialog" size="md" description={stay.status + " · " + stay.roomType}
      footer={<div className="pocket-footer">
        <Link href={bill}><WalletCards aria-hidden size={17} />View bill</Link>
        <Link href={stay.detailsHref}>Manage reservation<ArrowRight aria-hidden size={17} /></Link>
      </div>}>
      <div className="pocket-summary">
        <RoomPhotos stay={stay} />
        <dl>
          <div><dt>Room</dt><dd>{checkedIn ? stay.roomNumber || stay.roomType : "Assigned at check-in"}</dd></div>
          <div><dt>Check-in</dt><dd><time dateTime={stay.checkIn}>{formatStayDate(stay.checkIn)}</time>{!checkedIn && " · " + stay.arrivalTime}</dd></div>
          {!checkedIn && stay.validIdRequired != null && <div><dt>Government ID</dt><dd>{stay.validIdRequired ? "Required at check-in" : "Not required"}</dd></div>}
          <div><dt>Check-out</dt><dd><time dateTime={stay.checkOut}>{formatStayDate(stay.checkOut)}</time> · {stay.departureTime}</dd></div>
          <div><dt>Stay</dt><dd>{stay.guests} guest{stay.guests === 1 ? "" : "s"} · {stay.nights} night{stay.nights === 1 ? "" : "s"}</dd></div>
        </dl>
        <BookingReference value={stay.reference} />
        {breakfast && <Link href={breakfast} prefetch={false}><Coffee size={18} aria-hidden />Breakfast pass<ChevronRight size={16} aria-hidden /></Link>}
        {children}
      </div>
    </Modal>}
  </>;
}
