"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowDownUp, ArrowLeftRight, ArrowRight, CalendarX2, ChevronLeft, ChevronRight, Users } from "lucide-react";
import { ChooseDatesButton } from "@/components/booking/choose-dates-button";
import { RatingBadge } from "@/components/booking/booking-trust";
import { RoomDetailsButton } from "@/components/booking/room-details";
import { RoomPhoto } from "@/components/booking/room-photo";
import { RoomPhotoDetails, RoomPhotoLightbox } from "@/components/booking/room-photo-lightbox";
import { Modal } from "@/components/ui/Modal";
import type { AvailableRoomType, RoomTypeSummary } from "@/lib/booking";
import { formatPeso } from "@/lib/format";
import type { RoomPriceTerms as PriceTerms } from "@/lib/public-booking-information";
import { roomPhotosFor } from "@/lib/room-images";
import { nightsOf, plural, rangeLabel, type PublicStay } from "@/lib/stay-label";
import type { RatingSummary } from "@/lib/stay-reviews";
import { isBookable, stayBlockMessage } from "@/lib/stay-rules";
import { bedKind, compareRooms, extras, lower, price, priced, viewOf, whatMoreBuys, type Room } from "./room-compare";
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

function Photos({ room, href, stay, children }: { room: Room; href: string; stay: PublicStay | null; children?: ReactNode }) {
  const strip = useRef<HTMLDivElement>(null), photos = photosOf(room), sample = illustrative(room);
  const [index, setIndex] = useState(0), [viewer, setViewer] = useState<number | null>(null);
  const move = (by: number) => { const node = strip.current!; node.scrollTo({ left: (index + by) * node.clientWidth, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); };
  return <div className="rooms-photos">
    <div className="rooms-strip" ref={strip} onScroll={event => setIndex(Math.round(event.currentTarget.scrollLeft / event.currentTarget.clientWidth))}>
      {photos.map((src, i) => <button type="button" key={src} tabIndex={i === index ? 0 : -1} aria-label={`Open ${room.name} photo ${i + 1} of ${photos.length}`} onClick={() => setViewer(i)}>
        <RoomPhoto src={src} alt={sample ? "Illustrative hotel room" : `${room.name}, photo ${i + 1}`} fill sizes="(max-width: 860px) 100vw, 602px" /></button>)}</div>
    {children}
    <span className="rooms-photo-note">{sample && "Illustrative photo · "}{index + 1} of {photos.length}</span>
    {photos.length > 1 && <div className="rooms-arrows"><button type="button" aria-label={`Previous photo of ${room.name}`} disabled={index === 0} onClick={() => move(-1)}><ChevronLeft size={20} aria-hidden="true" /></button><button type="button" aria-label={`Next photo of ${room.name}`} disabled={index === photos.length - 1} onClick={() => move(1)}><ChevronRight size={20} aria-hidden="true" /></button></div>}
    <RoomPhotoLightbox photos={photos} roomName={room.name} index={viewer} onClose={() => setViewer(null)} onIndexChange={setViewer}
      details={<RoomPhotoDetails room={room} stay={stay ? rangeLabel(stay) : undefined} price={formatPeso(priced(room) ? room.subtotal : room.nightlyRate)}
        note={priced(room) ? `${plural(room.nights, "night")} · ${room.rateVaries ? "from " : ""}${formatPeso(room.nightlyRate)} a night` : "a night, before your dates are chosen"}
        href={priced(room) && open(room) ? href : undefined} />} />
  </div>;
}

function Card({ option, below, largest, stay, focused, terms, longerHref, onCompare }: { option: RoomOption; below?: Room; largest: number; stay: PublicStay | null; focused: boolean; terms?: PriceTerms; longerHref?: (nights: number) => string; onCompare?: () => void }) {
  const { room, href, deposit, rating } = option, gain = whatMoreBuys(room, below), view = viewOf(room);
  const soldOut = priced(room) && room.availableUnits <= 0, block = priced(room) && !soldOut ? room.stayBlock : undefined;
  return <article className={`rooms-card${open(room) ? "" : " is-off"}${focused ? " is-focused" : ""}`} data-room-type={room.name} aria-labelledby={`rooms-${room.id}`}>
    <Photos room={room} href={href} stay={stay}>{priced(room) && <span className={`rooms-state${soldOut || block ? " is-off" : ""}`}>{statusOf(room)}</span>}</Photos>
    <div className="rooms-copy">
      {focused && <p className="room-focus-chip">Selected from homepage</p>}
      <div className="rooms-head"><div><h2 id={`rooms-${room.id}`}>{room.name}</h2><RatingBadge summary={rating} /></div>{!soldOut && <Price room={room} />}</div>
      <ul className="rooms-facts">
        <li><Beds text={room.beds} /><span>{room.beds}</span></li>
        {room.sizeSqm ? <li><Size sqm={room.sizeSqm} largest={largest} /><span>{room.sizeSqm} m²</span></li> : null}
        <li><Users size={22} aria-hidden="true" /><span>Up to {room.maxGuests}</span></li>
      </ul>
      <p className="rooms-step">{view && <b>{view}. </b>}{gain ? <>{soldOut ? `Compared with ${gain.name}: ` : `${gain.more}${priced(room) ? "" : " a night"} more than ${gain.name}: `}{gain.gains}.</>
        : <>{!below && open(room) && (priced(room) ? "Lowest price for your stay. " : "Our lowest price. ")}{room.description}</>}</p>
      {block && <p className="rooms-rule"><CalendarX2 size={17} aria-hidden="true" />{stayBlockMessage(block)}</p>}
      {soldOut && <p className="rooms-rule"><CalendarX2 size={17} aria-hidden="true" />No {room.name} is free{stay ? ` for ${rangeLabel(stay)}` : ""}.</p>}
      {deposit !== null && open(room) && <p className="rooms-deposit">{formatPeso(deposit)} estimated deposit</p>}
      <div className="rooms-actions">
        {onCompare && <button type="button" className="rooms-line" onClick={onCompare}><ArrowLeftRight size={17} aria-hidden="true" />Compare<span className="rooms-sr"> {room.name}</span></button>}
        <RoomDetailsButton room={room} bookHref={href} priceTerms={terms} />
        {!priced(room) ? <ChooseDatesButton /> : soldOut ? <ChooseDatesButton label="Try other dates" />
          : block ? block.reason === "STAY_MIN_NIGHTS" && longerHref && stay && block.minimum > nightsOf(stay) ? <Link className="rooms-solid" href={longerHref(block.minimum)}>Make it {block.minimum} nights</Link> : <ChooseDatesButton label="Change dates" />
          : <Link className="rooms-solid" href={href}>Choose this type<ArrowRight size={17} aria-hidden="true" /></Link>}
      </div>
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
      <label><span className="rooms-sr">{i ? "Second room" : "First room"}</span><select value={room.id} onChange={event => { const id = event.target.value; setPair(id === pair[1 - i] ? [pair[1], pair[0]] : i ? [pair[0], id] : [id, pair[1]]); }}>{options.map(option => <option key={option.room.id} value={option.room.id}>{option.room.name}</option>)}</select></label>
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

/** Room cards with bed filter, order and a two-room comparison. The same list serves the public site and the guest portal. */
export function RoomList({ options, stay, terms, focusRoomType, summary, searchHref, inPortal = false }: {
  options: RoomOption[]; stay: PublicStay | null; terms?: PriceTerms; focusRoomType?: string; summary?: string;
  /** Page that repeats this search with other dates. */ searchHref?: string; inPortal?: boolean;
}) {
  const [order, setOrder] = useState("lowest"), [bed, setBed] = useState("all"), [pair, setPair] = useState<[string, string] | null>(null);
  const byPrice = useMemo(() => [...options].sort((a, b) => price(a.room) - price(b.room)), [options]);
  const kinds = [...new Set(options.map(({ room }) => bedKind(room.beds)))].filter(kind => kind !== "Other").sort(), largest = Math.max(1, ...options.map(({ room }) => room.sizeSqm ?? 0));
  const shown = byPrice.filter(({ room }) => bed === "all" || bedKind(room.beds) === bed).sort(({ room: a }, { room: b }) => Number(open(b)) - Number(open(a))
    || (order === "lowest" ? Number(b.name === focusRoomType) - Number(a.name === focusRoomType) : 0)
    || (order === "size" ? (b.sizeSqm ?? 0) - (a.sizeSqm ?? 0) : order === "guests" ? b.maxGuests - a.maxGuests : order === "highest" ? price(b) - price(a) : 0) || price(a) - price(b));
  // The price step compares with the nearest cheaper room the guest can really book.
  const below = (room: Room) => byPrice.filter(other => open(other.room) && price(other.room) < price(room)).at(-1)?.room;
  const compare = (room: Room) => { const at = byPrice.findIndex(option => option.room.id === room.id), other = byPrice[at + 1] ?? byPrice[at - 1]; setPair([room.id, other.room.id]); };
  const longerHref = stay && searchHref ? (nights: number) => `${searchHref}?${new URLSearchParams({ checkIn: stay.checkIn, checkOut: new Date(Date.parse(stay.checkIn) + nights * 864e5).toISOString().slice(0, 10), guests: String(stay.guests) })}` : undefined;
  return <div className="rooms-list">
    <div className="rooms-tools"><p role="status">{bed === "all" ? summary : `${shown.length} of ${options.length} room types shown`}</p>
      {kinds.length > 1 && <label><span className="rooms-sr">Bed type</span><select value={bed} onChange={event => setBed(event.target.value)}><option value="all">Any bed</option>{kinds.map(kind => <option key={kind} value={kind}>{kind === "Twin" ? "Twin beds" : `${kind} bed`}</option>)}</select></label>}
      {options.length > 1 && <label><ArrowDownUp size={16} aria-hidden="true" /><span className="rooms-sr">Sort rooms by</span><select value={order} onChange={event => setOrder(event.target.value)}><option value="lowest">Lowest price first</option><option value="highest">Highest price first</option><option value="size">Largest first</option><option value="guests">Most guests first</option></select></label>}</div>
    <div className="rooms-grid">{shown.map(option => <Card key={option.room.id} option={option} below={below(option.room)} largest={largest} stay={stay} focused={focusRoomType === option.room.name} terms={terms} longerHref={longerHref} onCompare={options.length > 1 ? () => compare(option.room) : undefined} />)}</div>
    {pair && <Compare options={byPrice} pair={pair} setPair={setPair} largest={largest} inPortal={inPortal} onClose={() => setPair(null)} />}
  </div>;
}
