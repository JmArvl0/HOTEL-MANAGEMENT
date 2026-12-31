"use client";

import { useRef, useState } from "react";
import { ArrowRight, Check, Minus, Plus } from "lucide-react";
import { GuestSeats } from "@/components/booking/guest-seats";
import { RoomPhoto } from "@/components/booking/room-photo";
import { formatPeso, formatStayDate } from "@/lib/format";
import { encodeGroupRoom, guestCount, MAX_GROUP_ROOMS, nightCount, roomCount, SEVERAL_ROOMS_PATH } from "@/lib/group-booking";
import type { GroupRoomType } from "@/lib/group-offer";
import { roomPhotosFor } from "@/lib/room-images";
import { GroupRoomTools, matchesRoom, NoMatchingRooms, RoomDiagram } from "./group-room-tools";
import { useSeveralRooms, type HouseRoom, type SeveralRoomsOptions } from "./use-several-rooms";
import "./several-rooms.css";

const pesos = (amount: number) => formatPeso(amount).replace(/\.00$/, "");
const nightly = (type: GroupRoomType) => `${type.rateVaries ? "From " : ""}${pesos(type.nightlyRate)}`;
const photoOf = (type: GroupRoomType) => roomPhotosFor(type.photos, type.name, { localSamples: true })[0];
const isSample = (type: GroupRoomType) => !type.photos.some(photo => photo.trim());
const roomIdFor = (roomId: string) => `group-room-${roomId}`;

/** Choosing 2 to 4 rooms for the same dates, on the floors where they really are. useSeveralRooms keeps the choice. */
export function SeveralRooms({ nights, today, notice, taxNote, ...options }: SeveralRoomsOptions & {
  nights: number; today: string; notice?: string; taxNote: string;
}) {
  const { stay, types, holdToken } = options;
  const { party, minParty, maxParty, setParty, rooms, chosen, choices, floors, problem, opening, price, toggle, choose, seat, setBreakfast, next } = useSeveralRooms(options);
  const [dates, setDates] = useState(stay);
  const [only, setOnly] = useState<string | null>(null);
  const [floorPlan, setFloorPlan] = useState(false);
  const [search, setSearch] = useState("");
  const grid = useRef<HTMLElement>(null);
  const visibleFloors = floors.map(({ floor, rooms }) => ({
    floor, rooms: rooms.filter(room => (!only || room.type.name === only) && matchesRoom(search,
      "Room " + room.number, "Floor " + floor, room.type.name, room.type.beds,
      room.guests !== null ? "selected" : room.canPick ? "available" : room.state === "free" ? "limit reached" : room.state)),
  })).filter(({ rooms }) => rooms.length);
  const available = types.reduce((count, type) => count + (type.closed ? 0 : type.units), 0);
  const roomLimit = Math.min(party, MAX_GROUP_ROOMS, available);

  const tile = (room: HouseRoom) => <RoomTile key={room.id} room={room} floorPlan={floorPlan} atLimit={rooms.length >= roomLimit} onToggle={() => toggle(room.type, room.id)} />;
  const singleRoom = `/booking/search?${new URLSearchParams({ ...stay, guests: String(Math.max(1, party)) })}`;
  const state = problem ?? `All ${party} guests have a place`;
  const current = rooms.map(room => room.roomId).join();
  const proceed = (label: string) => <button type="button" className="btn btn-accent several-next" disabled={Boolean(problem) || opening} onClick={next}>
    {opening ? "Opening…" : label} <ArrowRight size={17} aria-hidden="true" />
  </button>;
  /** Restore keyboard focus even if the removed room is outside the current filter. */
  const remove = (type: GroupRoomType, roomId: string) => {
    toggle(type, roomId);
    const tile = document.getElementById(roomIdFor(roomId));
    (tile ?? grid.current)?.focus();
  };

  return <div className="several-rooms">
    <div className="several-title">
      <h1>Book several rooms</h1>
      <div className="several-party" role="group" aria-label="Number of guests">
        Guests
        <button type="button" aria-label="Fewer guests" disabled={party <= minParty} onClick={() => setParty(party - 1)}><Minus size={20} aria-hidden="true" /></button>
        <output aria-live="polite">{party}</output>
        <button type="button" aria-label="More guests" disabled={party >= maxParty} onClick={() => setParty(party + 1)}><Plus size={20} aria-hidden="true" /></button>
      </div>
    </div>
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
    {available < 2 && <p className="several-notice">Fewer than two rooms are free for these dates. Try other dates, or <a href={singleRoom}>search for one room</a>.</p>}

    {choices.length > 0 && <section aria-label="Ready-made choices" className="several-fits">
      {choices.map(choice => <button key={choice.labels[0]} type="button" aria-pressed={choice.rooms.map(room => room.id).join() === current} onClick={() => { setOnly(null); setSearch(""); choose(choice); }}>
        <strong>{choice.labels.length === 3 ? "Best for price and distance" : choice.labels.map((label, index) => index ? label.toLowerCase() : label).join(", ")}</strong>
        <span className="several-number">{pesos(choice.total)} total</span>
        <small>Rooms {choice.rooms.map(room => room.number).join(" + ")}, {choice.floors.length === 1 ? `floor ${choice.floors[0]}` : `${choice.floors.length} floors`}</small>
      </button>)}
    </section>}

    <div className="several-plan">
      <section className="several-grid" aria-labelledby="several-by-floor" ref={grid} tabIndex={-1}>
        <header>
          <h2 id="several-by-floor">Choose rooms</h2>
          <span>Nightly rates</span>
        </header>
        <GroupRoomTools {...{ floorPlan, setFloorPlan, search, setSearch }} placeholder="Room, type, floor or beds" />
        <div className="several-types" role="group" aria-label="Show one room type">
          <button type="button" aria-pressed={only === null} onClick={() => setOnly(null)}>All types</button>
          {types.map(type => <button key={type.name} type="button" aria-pressed={only === type.name} onClick={() => setOnly(only === type.name ? null : type.name)}>
            <strong>{type.name}</strong><small>{type.beds}</small><small>{type.closed ?? `Sleeps ${type.maxGuests}, ${type.units} available`}</small>
          </button>)}
        </div>
        {!visibleFloors.length ? <NoMatchingRooms clear={() => { setSearch(""); setOnly(null); }}/> : floorPlan ? <>
          <p className="several-caption">Illustrative layouts · Grouped by floor</p>
          {visibleFloors.map(({ floor, rooms: floorRooms }) => <div key={floor} className="several-floor">
            <h3>Floor {floor}</h3>
            <div>{floorRooms.map(tile)}</div>
          </div>)}
        </> : <div className="several-floor"><div>{visibleFloors.flatMap(row => row.rooms).map(tile)}</div></div>}
      </section>

      <aside className="several-side" aria-labelledby="your-rooms-title" id="your-rooms">
        <header><h2 id="your-rooms-title">Your rooms</h2>{available >= 2 && <span>{rooms.length} of {roomLimit}</span>}</header>
        {!rooms.length && available >= 2 && <p className="several-empty">Choose {roomLimit > 2 ? `2 to ${roomLimit}` : "2"} rooms for your group.</p>}
        <ol>{chosen.map(({ room, type, number, floor, estimate, canAddGuest, canRemoveGuest }, index) => <li key={room.roomId}>
          <span className="several-side-photo"><RoomPhoto src={photoOf(type)} alt="" fill sizes="92px" />{isSample(type) && <small>Sample</small>}</span>
          <div>
            <h3 aria-label={`Room ${number}, ${pesos(estimate)}`}>{number}<span className="several-number">{pesos(estimate)}</span></h3>
            <p>{type.name}, floor {floor}, {guestCount(room.guests)}</p>
            {type.breakfast && (type.breakfast.mode === "included" ? <p>Breakfast included</p>
              : <label><input type="checkbox" checked={Boolean(room.breakfastOfferId)} onChange={event => setBreakfast(index, event.target.checked ? type.breakfast!.id : undefined)} />
                <span>Breakfast, {pesos(type.breakfast.pricePerGuest * room.guests)}<span className="sr-only"> for room {number}</span></span></label>)}
            <div className="several-side-foot">
              <GuestSeats label={`room ${number}`} guests={room.guests} capacity={type.maxGuests} canAdd={canAddGuest} canRemove={canRemoveGuest} onMove={step => seat(index, step)} />
              <button type="button" aria-label={`Remove room ${number}`} onClick={() => remove(type, room.roomId)}>Remove</button>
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

function RoomTile({ room, floorPlan, atLimit, onToggle }: { room: HouseRoom; floorPlan: boolean; atLimit: boolean; onToggle: () => void }) {
  const { type, number, state, guests } = room;
  const chosen = guests !== null;
  const status = state === "taken" ? "Taken" : state === "closed" ? "Closed"
    : chosen ? guestCount(guests) : room.canPick ? "Available" : atLimit ? "Room limit reached" : "No more of this type";
  return <button id={roomIdFor(room.id)} type="button" className="several-tile"
    disabled={!room.canPick} onClick={onToggle} aria-pressed={state === "free" ? chosen : undefined}
    aria-label={`Room ${number}, ${type.name}, ${status}${state === "free" ? `, sleeps ${type.maxGuests}, ${nightly(type)} a night` : ""}`}>
    {floorPlan ? <span className="several-view several-diagram"><RoomDiagram type={type.name}/></span> : <span className="several-view">
      <RoomPhoto src={photoOf(type)} alt="" fill sizes="(max-width: 480px) 50vw, 215px" />
      {isSample(type) && <small>Sample</small>}
    </span>}
    <span className="several-tile-copy">
      <b>{number}</b>
      <span className="several-status">{chosen && <Check size={15} aria-hidden="true" />}{status}</span>
      <span>{type.name}{!floorPlan && " · Floor " + room.floor}</span>
      {state === "free" && <strong className="several-number">{nightly(type)}</strong>}
    </span>
  </button>;
}
