"use client";

import { useState } from "react";
import { ArrowRight, Minus, Plus } from "lucide-react";
import { RoomPhoto } from "@/components/booking/room-photo";
import { formatPeso, formatStayDate } from "@/lib/format";
import { encodeGroupRoom, guestCount, MAX_GROUP_ROOMS, nightCount, roomCount, SEVERAL_ROOMS_PATH } from "@/lib/group-booking";
import { roomPhotosFor } from "@/lib/room-images";
import { useSeveralRooms, type SeveralRoomsOptions } from "./use-several-rooms";
import "./several-rooms.css";

/** Choosing 2 to 4 rooms for the same dates. The choice itself is kept by useSeveralRooms. */
export function SeveralRooms({ nights, today, notice, taxNote, ...options }: SeveralRoomsOptions & {
  nights: number; today: string; notice?: string; taxNote: string;
}) {
  const { stay, holdToken } = options;
  const { rooms, missing, opening, offers, chosen, price, add, remove, setGuests, setRoomNumber, setBreakfast, next } = useSeveralRooms(options);
  const [dates, setDates] = useState(stay);

  const proceed = <button type="button" className="btn btn-accent" disabled={missing > 0 || opening} onClick={next}>
    {opening ? "Opening…" : "Continue"} <ArrowRight size={17} aria-hidden="true" />
  </button>;
  return <div className="several-rooms">
    <header className="several-heading">
      <h1>Book several rooms</h1>
      <p>Choose up to {MAX_GROUP_ROOMS} rooms for the same dates. You pay once for all of them.</p>
    </header>
    {notice && <p className="several-notice" role="status">{notice}</p>}
    <form className="several-dates" action={SEVERAL_ROOMS_PATH}>
      <label>Check-in<input type="date" name="checkIn" min={today} required value={dates.checkIn} onChange={event => setDates({ ...dates, checkIn: event.target.value })} /></label>
      <label>Check-out<input type="date" name="checkOut" min={dates.checkIn || today} required value={dates.checkOut} onChange={event => setDates({ ...dates, checkOut: event.target.value })} /></label>
      {rooms.map(room => <input key={room.roomId} type="hidden" name="room" value={encodeGroupRoom(room)} />)}
      {holdToken && <input type="hidden" name="hold" value={holdToken} />}
      <button className="btn btn-soft" disabled={dates.checkIn === stay.checkIn && dates.checkOut === stay.checkOut}>Update dates</button>
      <span>{nightCount(nights)}</span>
    </form>

    <div className="several-layout">
      <section aria-labelledby="several-types">
        <h2 id="several-types">Add a room</h2>
        <ul className="several-types">
          {offers.map(({ type, left, soldOut, canAdd }) => {
            const photos = roomPhotosFor(type.photos, type.name);
            return <li key={type.name} className="several-type">
              {photos[0] && <figure><RoomPhoto src={photos[0]} alt={type.photos.length ? `${type.name} room type` : "Illustrative hotel room"} fill sizes="(max-width: 640px) 88px, 132px" /></figure>}
              <div className="several-type-copy">
                <h3>{type.name}</h3>
                <p>{type.beds} · sleeps {type.maxGuests}</p>
                <p className="several-left" data-none={type.closed || soldOut || undefined}>
                  {type.closed ?? (soldOut ? "All free rooms added" : `${left} left for your dates`)}
                </p>
              </div>
              <div className="several-type-price">
                <strong>{formatPeso(type.subtotal)}</strong>
                <span>{type.rateVaries && "From "}{formatPeso(type.nightlyRate)} a night</span>
              </div>
              <button type="button" className="btn btn-soft" aria-label={`Add room, ${type.name}`} disabled={!canAdd} onClick={() => add(type)}>
                <Plus size={16} aria-hidden="true" /> Add room
              </button>
            </li>;
          })}
        </ul>
      </section>

      <section className="several-chosen" aria-labelledby="several-chosen" id="your-rooms">
        <header><h2 id="several-chosen">Your rooms</h2><span role="status">{rooms.length} of {MAX_GROUP_ROOMS} rooms</span></header>
        {!rooms.length && <p className="several-empty">Add your first room from the list.</p>}
        <ol>
          {chosen.map(({ room, type, estimate, numbers }, index) => {
            const place = `room ${index + 1}`;
            return <li key={room.roomId}>
              <div className="several-room-title"><h3><small>Room {index + 1}</small>{type.name}</h3><strong>{formatPeso(estimate)}</strong></div>
              <div className="several-room-controls">
                <div role="group" aria-label={`Guests in ${place}`}>
                  <span>Guests</span>
                  <div className="several-stepper">
                    <button type="button" aria-label={`Fewer guests in ${place}`} disabled={room.guests <= 1} onClick={() => setGuests(index, room.guests - 1)}><Minus size={16} aria-hidden="true" /></button>
                    <output aria-label={guestCount(room.guests)}>{room.guests}</output>
                    <button type="button" aria-label={`More guests in ${place}`} disabled={room.guests >= type.maxGuests} onClick={() => setGuests(index, room.guests + 1)}><Plus size={16} aria-hidden="true" /></button>
                  </div>
                </div>
                <label>Room number
                  <select value={room.roomId} onChange={event => setRoomNumber(index, event.target.value)}>
                    {numbers.map(item => <option key={item.id} value={item.id}>{item.number}</option>)}
                  </select>
                </label>
              </div>
              {type.breakfast && (type.breakfast.mode === "included" ? <p className="several-breakfast">Breakfast included</p>
                : <label className="several-breakfast"><input type="checkbox" checked={Boolean(room.breakfastOfferId)}
                    onChange={event => setBreakfast(index, event.target.checked ? type.breakfast!.id : undefined)} />
                  Add breakfast for {guestCount(room.guests)} · {formatPeso(type.breakfast.pricePerGuest * room.guests)}</label>)}
              <button type="button" className="several-remove" onClick={() => remove(index)}>Remove {place}</button>
            </li>;
          })}
        </ol>
        {rooms.length > 0 && <dl>
          <div><dt>Estimated total</dt><dd>{formatPeso(price.total)}</dd></div>
          <div><dt>Deposit, paid once</dt><dd>{formatPeso(price.deposit)}</dd></div>
        </dl>}
        <footer>
          {missing > 0 && rooms.length > 0 && <p>Add one more room to continue. To book one room only, <a href={`/booking/search?${new URLSearchParams({ ...stay, guests: "2" })}`}>search for a room</a>.</p>}
          {proceed}
          <small>{taxNote} Your rooms are held after you enter your details.</small>
        </footer>
      </section>
    </div>

    {rooms.length > 0 && <div className="several-dock">
      <a href="#your-rooms"><span>{roomCount(rooms.length)}, {nightCount(nights)}</span><strong>{formatPeso(price.total)}</strong></a>
      {missing ? <span>Add one more room</span> : proceed}
    </div>}
    <p className="sr-only">Stay from {formatStayDate(stay.checkIn)} to {formatStayDate(stay.checkOut)}</p>
  </div>;
}
