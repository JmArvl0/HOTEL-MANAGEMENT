"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { BedDouble, Building2, Check, Maximize, Sun, ArrowDownUp, ArrowLeftRight, ArrowRight, CalendarX2, ChevronDown, ChevronLeft, ChevronRight, Users } from "lucide-react";
import { ChooseDatesButton } from "@/components/booking/choose-dates-button";
import { RatingBadge } from "@/components/booking/booking-trust";
import { RoomDetailsButton } from "@/components/booking/room-details";
import { RoomPhoto } from "@/components/booking/room-photo";
import { RoomPhotoDetails, RoomPhotoLightbox } from "@/components/booking/room-photo-lightbox";
import { Modal } from "@/components/ui/Modal";
import type { AvailableRoomType } from "@/lib/booking";
import { formatPeso } from "@/lib/format";
import type { RoomPriceTerms as PriceTerms } from "@/lib/public-booking-information";
import { roomPhotosFor } from "@/lib/room-images";
import { nightsOf, plural, rangeLabel, type PublicStay } from "@/lib/stay-label";
import type { RatingSummary } from "@/lib/stay-reviews";
import { isBookable, stayBlockMessage } from "@/lib/stay-rules";
import { bedKind, compareRooms, lower, price, priced, viewOf, whatMoreBuys, type Room } from "./room-compare";
import "./room-list.css";

export type RoomOption = { room: Room; href: string; deposit: number | null; rating?: RatingSummary };
const open = (room: Room) => !priced(room) || isBookable(room);
const illustrative = (room: Room) => !room.photos.some(url => url.trim());
const photosOf = (room: Room) => roomPhotosFor(room.photos, room.name, { localSamples: true });
const statusOf = (room: AvailableRoomType) => room.availableUnits <= 0 ? "Unavailable" : room.stayBlock ? "Date limit" : `${room.availableUnits} available`;

/** The bed text, drawn: a wide block for king, two narrow ones for twin, a low one for a sofa bed. */
function Beds({ text }: { text: string }) {
  const blocks = text.split(/ and |, /).flatMap(part => Array.from({ length: Math.min(4, parseInt(part) || 1) }, () => /sofa/i.test(part) ? "sofa" : /twin|single/i.test(part) ? "twin" : "king"));
  return <span className="rooms-beds" aria-hidden="true">{blocks.map((kind, i) => <i key={i} className={`is-${kind}`} />)}</span>;
}
/** Floor area to scale: the filled square against the largest room in the list. */
function Size({ sqm, largest }: { sqm: number; largest: number }) {
  return <span className="rooms-size" aria-hidden="true"><i style={{ transform: `scale(${Math.sqrt(sqm / largest)})` }} /></span>;
}
function Price({ room }: { room: Room }) {
  return priced(room) ? <p className="rooms-price"><strong>{formatPeso(room.subtotal)}</strong><span>{plural(room.nights, "night")} · {room.rateVaries && "from "}{formatPeso(room.nightlyRate)} a night</span></p>
    : <p className="rooms-price"><strong><small>From </small>{formatPeso(room.nightlyRate)}</strong><span>a night</span></p>;
}

function Photos({ room, href, stay }: { room: Room; href: string; stay: PublicStay | null }) {
  const strip = useRef<HTMLDivElement>(null), photos = photosOf(room), sample = illustrative(room);
  const [index, setIndex] = useState(0), [viewer, setViewer] = useState<number | null>(null);
  const move = (by: number) => { const node = strip.current!; node.scrollTo({ left: (index + by) * node.clientWidth, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); };
  return <div className={open(room) ? 'rooms-photos' : 'rooms-photos is-off'}>
    <div className="rooms-strip" ref={strip} onScroll={event => setIndex(Math.round(event.currentTarget.scrollLeft / event.currentTarget.clientWidth))}>
      {photos.map((src, i) => <button type="button" key={src} tabIndex={i === index ? 0 : -1} aria-label={`Open ${room.name} photo ${i + 1} of ${photos.length}`} onClick={() => setViewer(i)}>
        <RoomPhoto src={src} alt={sample ? "Illustrative hotel room" : `${room.name}, photo ${i + 1}`} fill sizes="(max-width: 840px) 100vw, 750px" /></button>)}</div>
    <span className="rooms-photo-note">{sample && "Illustrative photo · "}{index + 1} of {photos.length}</span>
    {photos.length > 1 && <div className="rooms-arrows"><button type="button" aria-label={`Previous photo of ${room.name}`} disabled={index === 0} onClick={() => move(-1)}><ChevronLeft size={20} aria-hidden="true" /></button><button type="button" aria-label={`Next photo of ${room.name}`} disabled={index === photos.length - 1} onClick={() => move(1)}><ChevronRight size={20} aria-hidden="true" /></button></div>}
    <RoomPhotoLightbox photos={photos} roomName={room.name} index={viewer} onClose={() => setViewer(null)} onIndexChange={setViewer}
      details={<RoomPhotoDetails room={room} stay={stay ? rangeLabel(stay) : undefined} price={formatPeso(priced(room) ? room.subtotal : room.nightlyRate)}
        note={priced(room) ? `${plural(room.nights, "night")} · ${room.rateVaries ? "from " : ""}${formatPeso(room.nightlyRate)} a night` : "a night, before your dates are chosen"}
        href={priced(room) && open(room) ? href : undefined} />} />
  </div>;
}

function FeaturedRoom({ option, below, stay, focused, terms, longerHref }: {
  option: RoomOption; below?: Room; stay: PublicStay | null; focused: boolean;
  terms?: PriceTerms; longerHref?: (nights: number) => string;
}) {
  const { room, href, deposit, rating } = option;
  const gain = whatMoreBuys(room, below), view = viewOf(room);
  const soldOut = priced(room) && room.availableUnits <= 0;
  const block = priced(room) && !soldOut ? room.stayBlock : undefined;
  return <article className="rooms-feature" data-room-type={room.name} aria-labelledby="featured-room-name">
    <Photos room={room} href={href} stay={stay} />
    <div className="rooms-copy">
      <div className="rooms-caption">
        {priced(room) ? <span className={open(room) ? "" : "rooms-warning"}>{statusOf(room)}</span> : <span>Rooms & suites</span>}
        <RatingBadge summary={rating} />
      </div>
      <div>
        <h2 id="featured-room-name">{room.name}</h2>
        {focused && <span className="room-focus-chip">Selected from homepage</span>}
        {room.description && <p className="rooms-description">{room.description}</p>}
      </div>
      <ul className="rooms-facts">
        <li><BedDouble size={18} aria-hidden="true" />{room.beds}</li>
        {room.sizeSqm ? <li><Maximize size={17} aria-hidden="true" />{room.sizeSqm} m²</li> : null}
        <li><Users size={18} aria-hidden="true" />Up to {room.maxGuests}</li>
        {view && <li><Sun size={18} aria-hidden="true" />{view}</li>}
      </ul>
      {block && <p className="rooms-rule"><CalendarX2 size={17} aria-hidden="true" />{stayBlockMessage(block)}</p>}
      {soldOut ? <p className="rooms-rule"><CalendarX2 size={17} aria-hidden="true" />No {room.name} is free{stay ? ` for ${rangeLabel(stay)}` : ""}.</p>
        : <div className="rooms-quote"><Price room={room} />
          {deposit !== null && !block && <span>{formatPeso(deposit)} estimated deposit</span>}
        </div>}
      <div className="rooms-actions">
        <RoomDetailsButton room={room} bookHref={href} priceTerms={terms} deposit={deposit} />
        {!priced(room) ? <ChooseDatesButton /> : soldOut ? <ChooseDatesButton label="Try other dates" />
          : block ? block.reason === "STAY_MIN_NIGHTS" && longerHref && stay && block.minimum > nightsOf(stay) ? <Link className="rooms-solid" href={longerHref(block.minimum)}>Make it {block.minimum} nights</Link> : <ChooseDatesButton label="Change dates" />
          : <Link className="rooms-solid" href={href}>Choose this type<ArrowRight size={17} aria-hidden="true" /></Link>}
      </div>
      {open(room) && (gain || !below) && <p className="rooms-step">{gain
        ? <>{gain.more}{priced(room) ? "" : " a night"} more than {gain.name} · {gain.gains}.</>
        : priced(room) ? "Lowest price for your stay." : "Our lowest price."}</p>}
    </div>
  </article>;
}

function Compare({ options, pair, setPair, largest, inPortal, onClose }: { options: RoomOption[]; pair: [string, string]; setPair: (pair: [string, string]) => void; largest: number; inPortal: boolean; onClose: () => void }) {
  const two = pair.map(id => options.find(option => option.room.id === id)!), [a, b] = two.map(option => option.room), { differ, same } = compareRooms(a, b);
  const gap = Math.abs(price(a) - price(b)), cheaper = price(a) < price(b) ? a : b;
  const footer = <div className="rooms-duo rooms-pick">{priced(a) ? two.map(({ room, href }) => open(room) ? <Link key={room.id} className="rooms-solid" href={href}>Choose {room.name}</Link> : <button type="button" key={room.id} className="rooms-solid" disabled>{statusOf(room as AvailableRoomType)}</button>)
    : <div className="is-wide" onClick={onClose}><ChooseDatesButton label="Add dates to see stay totals" /></div>}</div>;
  return <Modal isOpen onClose={onClose} confirmDiscard={false} title="Compare two rooms" size="lg" className={`rooms-compare${inPortal ? " is-portal" : ""}`} footer={footer}>
    <div className="rooms-duo">{two.map(({ room }, i) => <div key={i} className="rooms-col">
      <div className="rooms-col-photo"><RoomPhoto src={photosOf(room)[0]} alt={illustrative(room) ? `Illustrative photo for ${room.name}` : room.name} fill sizes="(max-width: 700px) 50vw, 400px" /></div>
      <div className="rooms-compare-choice"><span aria-hidden="true">{room.name}<ChevronDown size={16}/></span><select aria-label={i ? "Second room" : "First room"} value={room.id} onChange={event => { const id = event.target.value; setPair(id === pair[1 - i] ? [pair[1], pair[0]] : i ? [pair[0], id] : [id, pair[1]]); }}>{options.map(option => <option key={option.room.id} value={option.room.id}>{option.room.name}</option>)}</select></div>
      {priced(room) && !open(room) ? <p className="rooms-price"><strong className="is-text">{statusOf(room)}</strong><span>{room.stayBlock && room.availableUnits > 0 ? stayBlockMessage(room.stayBlock) : "for your dates"}</span></p> : <Price room={room} />}
    </div>)}</div>
    {open(a) && open(b) && gap > 0 && <p className="rooms-gap" role="status"><b>{cheaper.name}</b> costs {formatPeso(gap)} less {priced(a) ? "for your stay" : "a night"}.</p>}
    <div role="table" aria-label={`Differences between ${a.name} and ${b.name}`} className="rooms-table">
      <div role="row" className="rooms-sr"><span role="columnheader">Detail</span><span role="columnheader">{a.name}</span><span role="columnheader">{b.name}</span></div>
      {differ.map(row => <div role="row" key={row.label}><span role="rowheader">{row.label}</span>{[a, b].map((room, i) => <span role="cell" key={i}>{row.label === "Size" && room.sizeSqm ? <Size sqm={room.sizeSqm} largest={largest} /> : row.label === "Beds" ? <Beds text={room.beds} /> : null}{row.values[i]}</span>)}</div>)}
    </div>
    {same.length > 0 && <p className="rooms-same"><b>Same in both:</b> {same.map((item, i) => i ? lower(item) : item).join(", ")}.</p>}
    {(illustrative(a) || illustrative(b)) && <p className="rooms-same">Some photos are illustrative.</p>}
  </Modal>;
}

/** A single featured room with an instant type switcher, shared by public and signed-in searches. */
export function RoomList({ options, stay, terms, focusRoomType, summary, searchHref, severalRoomsHref, inPortal = false }: {
  options: RoomOption[]; stay: PublicStay | null; terms?: PriceTerms; focusRoomType?: string; summary?: string;
  /** Page that repeats this search with other dates. */ searchHref?: string; severalRoomsHref?: string; inPortal?: boolean;
}) {
  const [order, setOrder] = useState(focusRoomType ? "focused" : "lowest"), [bed, setBed] = useState("all"), [pair, setPair] = useState<[string, string] | null>(null);
  const byPrice = useMemo(() => [...options].sort((a, b) => price(a.room) - price(b.room)), [options]);
  const kinds = [...new Set(options.map(({ room }) => bedKind(room.beds)))].filter(kind => kind !== "Other").sort(), largest = Math.max(1, ...options.map(({ room }) => room.sizeSqm ?? 0));
  const shown = byPrice.filter(({ room }) => bed === "all" || bedKind(room.beds) === bed).sort(({ room: a }, { room: b }) => Number(open(b)) - Number(open(a))
    || (order === "focused" ? Number(b.name === focusRoomType) - Number(a.name === focusRoomType) : 0)
    || (order === "size" ? (b.sizeSqm ?? 0) - (a.sizeSqm ?? 0) : order === "guests" ? b.maxGuests - a.maxGuests : order === "highest" ? price(b) - price(a) : 0) || price(a) - price(b));
  // The price step compares with the nearest cheaper room the guest can really book.
  const below = (room: Room) => byPrice.filter(other => open(other.room) && price(other.room) < price(room)).at(-1)?.room;
  const compare = (room: Room) => {
    const alternatives = byPrice.filter(({ room: other }) => other.id !== room.id && open(other));
    const other = alternatives.find(option => price(option.room) >= price(room))
      ?? alternatives.at(-1) ?? byPrice.find(option => option.room.id !== room.id);
    if (other) setPair([room.id, other.room.id]);
  };
  const longerHref = stay && searchHref ? (nights: number) => `${searchHref}?${new URLSearchParams({ checkIn: stay.checkIn, checkOut: new Date(Date.parse(stay.checkIn) + nights * 864e5).toISOString().slice(0, 10), guests: String(stay.guests) })}` : undefined;
  const [selectedId, selectRoom] = useState<string | undefined>(() => options.find(({ room }) => room.name === focusRoomType)?.room.id);
  // A change of dates can remove the selected room type or the active comparison.
  const active = shown.find(({ room }) => room.id === selectedId) ?? shown[0];
  const safePair = pair && pair.every(id => options.some(({ room }) => room.id === id)) ? pair : null;
  return <div className="rooms-list">
    <div className="rooms-tools">
      <p role="status">{bed === "all" ? summary ?? plural(options.length, "room type") : `${shown.length} of ${options.length} room types shown`}</p>
      {kinds.length > 1 && <label><span className="rooms-sr">Bed type</span><select value={bed} onChange={event => { setBed(event.target.value); selectRoom(undefined); }}>
        <option value="all">Any bed</option>{kinds.map(kind => <option key={kind} value={kind}>{kind === "Twin" ? "Twin beds" : `${kind} bed`}</option>)}
      </select></label>}
      {options.length > 1 && <label><ArrowDownUp size={16} aria-hidden="true" /><span className="rooms-sr">Sort rooms by</span><select value={order} onChange={event => { setOrder(event.target.value); selectRoom(event.target.value === "focused" ? options.find(({ room }) => room.name === focusRoomType)?.room.id : undefined); }}>
        {focusRoomType && <option value="focused">Selected first</option>}<option value="lowest">Lowest price</option><option value="highest">Highest price</option><option value="size">Largest first</option><option value="guests">Most guests</option>
      </select></label>}
    </div>
    {inPortal && terms && <p className="rooms-portal-terms">{[terms.taxes, terms.cancellation].filter(Boolean).join(" · ")}</p>}
    {active ? <>
      <div className="rooms-gallery">
        <FeaturedRoom key={active.room.id} option={active} below={below(active.room)} stay={stay} focused={focusRoomType === active.room.name} terms={terms} longerHref={longerHref} />
        {shown.length > 1 && <div className="rooms-choices" role="group" aria-label="Room types">
          {shown.map(({ room }) => {
            const selected = room.id === active.room.id;
            return <button type="button" key={room.id} aria-pressed={selected} data-choice={room.name}
              onClick={() => selectRoom(room.id)}>
              <span className="rooms-thumb"><RoomPhoto src={photosOf(room)[0]} alt="" fill sizes="80px" /></span>
              <span><b>{room.name}</b><small>{open(room) ? priced(room) ? `${formatPeso(room.subtotal)} · ${plural(room.nights, "night")}` : `From ${formatPeso(room.nightlyRate)}` : statusOf(room as AvailableRoomType)}</small></span>
              {selected ? <Check size={18} aria-hidden="true" /> : <ChevronRight size={17} aria-hidden="true" />}
            </button>;
          })}
        </div>}
      </div>
      <div className="rooms-links">
        {options.length > 1 && <button type="button" aria-label={`Compare rooms with ${active.room.name}`} onClick={() => compare(active.room)}><ArrowLeftRight size={17} aria-hidden="true" />Compare rooms</button>}
        {severalRoomsHref && <Link href={severalRoomsHref}><Building2 size={17} aria-hidden="true"/>Book several rooms together</Link>}
      </div>
    </> : <button type="button" className="rooms-solid" onClick={() => setBed("all")}>Show all beds</button>}
    {safePair && <Compare options={byPrice} pair={safePair} setPair={setPair} largest={largest} inPortal={inPortal} onClose={() => setPair(null)} />}
  </div>;
}
