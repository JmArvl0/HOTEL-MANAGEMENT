"use client";

import { useRef, useState } from "react";
import { ArrowRight, Minus, Plus } from "lucide-react";
import { GuestSeats } from "@/components/booking/guest-seats";
import { RoomPhoto } from "@/components/booking/room-photo";
import { formatPeso, formatStayDate } from "@/lib/format";
import { encodeGroupRoom, guestCount, MAX_GROUP_ROOMS, nightCount, roomCount, SEVERAL_ROOMS_PATH } from "@/lib/group-booking";
import type { GroupRoomType } from "@/lib/group-offer";
import { roomPhotosFor } from "@/lib/room-images";
import { useSeveralRooms, type HouseRoom, type SeveralRoomsOptions } from "./use-several-rooms";
import "./several-rooms.css";

const pesos = (amount: number) => formatPeso(amount).replace(/\.00$/, "");
const nightly = (type: GroupRoomType) => `${type.rateVaries ? "From " : ""}${pesos(type.nightlyRate)}`;
const photoOf = (type: GroupRoomType) => roomPhotosFor(type.photos, type.name)[0];
const altOf = (type: GroupRoomType) => type.photos.length ? `${type.name} room type` : `Illustrative ${type.name}`;
const windowId = (roomId: string) => `window-${roomId}`;

/** Choosing 2 to 4 rooms for the same dates, on the floors where they really are. useSeveralRooms keeps the choice. */
export function SeveralRooms({ nights, today, notice, taxNote, ...options }: SeveralRoomsOptions & {
  nights: number; today: string; notice?: string; taxNote: string;
}) {
  const { stay, types, holdToken } = options;
  const { party, minParty, maxParty, setParty, rooms, chosen, choices, floors, problem, opening, price, toggle, choose, seat, setBreakfast, next } = useSeveralRooms(options);
  const [dates, setDates] = useState(stay);
  const [only, setOnly] = useState<string | null>(null);
  const house = useRef<HTMLDivElement>(null);

  const singleRoom = `/booking/search?${new URLSearchParams({ ...stay, guests: String(Math.max(1, party)) })}`;
  const state = problem ?? `All ${party} guests have a place`;
  const current = rooms.map(room => room.roomId).join();
  const proceed = (label: string) => <button type="button" className="btn btn-accent several-next" disabled={Boolean(problem) || opening} onClick={next}>
    {opening ? "Opening…" : label} <ArrowRight size={17} aria-hidden="true" />
  </button>;
  /** The Remove button goes away with its card, so focus returns to the room's window. */
  const remove = (type: GroupRoomType, roomId: string) => {
    toggle(type, roomId);
    house.current?.querySelector<HTMLElement>(`#${CSS.escape(windowId(roomId))}`)?.focus({ preventScroll: true });
  };

  return <div className="several-rooms">
    <h1>We are <span className="several-party" role="group" aria-label="Number of guests">
      <button type="button" aria-label="Fewer guests" disabled={party <= minParty} onClick={() => setParty(party - 1)}><Minus size={20} aria-hidden="true" /></button>
      <output aria-live="polite">{party}</output>
      <button type="button" aria-label="More guests" disabled={party >= maxParty} onClick={() => setParty(party + 1)}><Plus size={20} aria-hidden="true" /></button>
    </span> guests and need a few rooms.</h1>
    <details className="several-when">
      <summary><span>{formatStayDate(stay.checkIn)} to {formatStayDate(stay.checkOut)}, {nightCount(nights)}</span> <b>Edit dates</b></summary>
      <form action={SEVERAL_ROOMS_PATH}>
        <label>Check-in<input type="date" name="checkIn" min={today} required value={dates.checkIn} onChange={event => setDates({ ...dates, checkIn: event.target.value })} /></label>
        <label>Check-out<input type="date" name="checkOut" min={dates.checkIn || today} required value={dates.checkOut} onChange={event => setDates({ ...dates, checkOut: event.target.value })} /></label>
        {rooms.map(room => <input key={room.roomId} type="hidden" name="room" value={encodeGroupRoom(room)} />)}
        <input type="hidden" name="party" value={party} />
        {holdToken && <input type="hidden" name="hold" value={holdToken} />}
        <button className="btn btn-soft" disabled={dates.checkIn === stay.checkIn && dates.checkOut === stay.checkOut}>Update dates</button>
      </form>
    </details>
    {notice && <p className="several-notice" role="status">{notice}</p>}
    {maxParty < 2 && <p className="several-notice">Fewer than two rooms are free for these dates. Try other dates, or <a href={singleRoom}>search for one room</a>.</p>}

    {choices.length > 0 && <section aria-label="Ready-made choices" className="several-fits">
      {choices.map(choice => <button key={choice.labels[0]} type="button" aria-pressed={choice.rooms.map(room => room.id).join() === current} onClick={() => choose(choice)}>
        <strong>{choice.labels.length === 3 ? "Best for price and distance" : choice.labels.map((label, index) => index ? label.toLowerCase() : label).join(", ")}</strong>
        <span className="several-number">{pesos(choice.total)}</span>
        <small>{choice.rooms.map(room => room.number).join(" + ")}, {choice.floors.length === 1 ? `floor ${choice.floors[0]}` : `${choice.floors.length} floors`}</small>
      </button>)}
    </section>}

    <div className="several-plan">
      <div>
        <div className="several-types" role="group" aria-label="Show one room type">
          {types.map(type => <button key={type.name} type="button" aria-pressed={only === type.name} onClick={() => setOnly(only === type.name ? null : type.name)}>
            {photoOf(type) && <span className="several-type-photo"><RoomPhoto src={photoOf(type)} alt="" fill sizes="(max-width: 700px) 60px, 260px" /></span>}
            <span><strong>{type.name}</strong><small>{type.beds}</small><small>{type.closed ?? `Sleeps ${type.maxGuests}, ${type.units} free`}</small></span>
          </button>)}
        </div>
        <section className="several-house" aria-labelledby="several-house" ref={house}>
          <header>
            <h2 id="several-house">Pick your windows</h2>
            <p className="several-key" aria-hidden="true"><span><i />Free</span><span><i data-key="yours" />Yours</span><span><i data-key="taken" />Taken</span></p>
          </header>
          {floors.map(({ floor, rooms }) => <div key={floor} className="several-floor">
            <h3><span className="sr-only">Floor </span>{floor}</h3>
            <div>{rooms.map(room => <RoomWindow key={room.id} room={room} dim={Boolean(only) && room.type.name !== only && room.guests === null} onToggle={() => toggle(room.type, room.id)} />)}</div>
          </div>)}
          <p className="several-street">Rooms on one row are on the same floor. Prices are per night.</p>
        </section>
      </div>

      <aside className="several-side" aria-labelledby="your-rooms-title" id="your-rooms">
        <header><h2 id="your-rooms-title">Your rooms</h2><span>{rooms.length} of {MAX_GROUP_ROOMS}</span></header>
        {!rooms.length && <p className="several-empty">Tap a window to turn on its light{choices.length > 0 && ", or start with a ready-made choice"}.</p>}
        <ol>{chosen.map(({ room, type, number, floor, estimate, canAddGuest, canRemoveGuest }, index) => <li key={room.roomId}>
          <span className="several-side-photo">{photoOf(type) && <RoomPhoto src={photoOf(type)} alt={altOf(type)} fill sizes="92px" />}</span>
          <div>
            <h3><span className="sr-only">Room </span>{number}<span className="several-number">{pesos(estimate)}</span></h3>
            <p>{type.name}, floor {floor}, {guestCount(room.guests)}</p>
            {type.breakfast && (type.breakfast.mode === "included" ? <p>Breakfast included</p>
              : <label><input type="checkbox" checked={Boolean(room.breakfastOfferId)} onChange={event => setBreakfast(index, event.target.checked ? type.breakfast!.id : undefined)} />
                <span>Breakfast, {pesos(type.breakfast.pricePerGuest * room.guests)}<span className="sr-only"> for room {number}</span></span></label>)}
            <div className="several-side-foot">
              <GuestSeats label={`room ${number}`} guests={room.guests} capacity={type.maxGuests} canAdd={canAddGuest} canRemove={canRemoveGuest} onMove={step => seat(index, step)} />
              <button type="button" onClick={() => remove(type, room.roomId)}>Remove<span className="sr-only"> room {number}</span></button>
            </div>
          </div>
        </li>)}</ol>
        <footer>
          <p className="several-state" data-need={problem ? true : undefined} role="status">{state}</p>
          <dl>
            <div><dt>Estimated total</dt><dd className="several-number">{formatPeso(price.total)}</dd></div>
            <div><dt>Deposit, paid once</dt><dd className="several-number">{formatPeso(price.deposit)}</dd></div>
          </dl>
          {proceed("Continue to guest details")}
          <small>{taxNote} Rooms are held after you enter your details. Your exact room is confirmed at check-in.{rooms.length === 1 && <> Need only one? <a href={singleRoom}>Book a single room</a>.</>}</small>
        </footer>
      </aside>
    </div>

    <div className="several-dock">
      <a href="#your-rooms"><span>{problem ?? `${roomCount(rooms.length)}, everyone placed`}</span><strong className="several-number">{formatPeso(price.total)}</strong></a>
      {proceed("Continue")}
    </div>
  </div>;
}

/** One numbered room. Choosing it opens the curtains on the room photo; a room that can't be had is shuttered. */
function RoomWindow({ room, dim, onToggle }: { room: HouseRoom; dim: boolean; onToggle: () => void }) {
  const { type, number, state, guests } = room;
  const chosen = guests !== null;
  const shut = state === "taken" ? "Taken" : state === "closed" ? "Closed" : null;
  return <button id={windowId(room.id)} type="button" className="several-window" data-shut={shut ? true : undefined} data-dim={dim || undefined}
    disabled={!room.canPick} onClick={onToggle} aria-pressed={shut ? undefined : chosen}
    aria-label={`Room ${number}, ${type.name}, ${shut ? shut.toLowerCase() : `sleeps ${type.maxGuests}, ${nightly(type)} a night`}${chosen ? `, ${guestCount(guests)}` : ""}`}>
    {!shut && photoOf(type) && <span className="several-view"><RoomPhoto src={photoOf(type)} alt="" fill sizes="180px" /></span>}
    {chosen && <span className="several-who">{guestCount(guests)}</span>}
    <span className="several-window-text"><b>{number}</b><small>{type.name}</small><small className="several-number">{shut ?? nightly(type)}</small></span>
  </button>;
}
