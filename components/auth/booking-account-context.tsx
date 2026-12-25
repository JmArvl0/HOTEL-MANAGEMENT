import Image from "next/image";
import Link from "next/link";
import { calculateNights, getBookingTimezone, getRoomCatalog, getRoomType, hotelToday, searchSchemaFor } from "@/lib/booking";
import { breakfastOfferId } from "@/lib/breakfast";
import { getBreakfastChoice } from "@/lib/breakfast-server";
import { formatStayRange } from "@/lib/customer";
import { getExactRooms } from "@/lib/exact-rooms";
import { formatPeso } from "@/lib/format";
import { roomPhotoNeedsDirectUrl, roomPhotosFor } from "@/lib/room-images";

export async function bookingAccountContext(callback: string) {
  const url = new URL(callback, "http://localhost");
  if (url.pathname !== "/booking/details") return null;

  const type = url.searchParams.get("roomType");
  const id = url.searchParams.get("roomId");
  if (!type || !id) return null;
  const stay = searchSchemaFor(hotelToday(await getBookingTimezone())).safeParse(Object.fromEntries(url.searchParams));
  if (!stay.success) return null;

  const room = (await getRoomCatalog()).find(entry => entry.name === type);
  if (!room) return null;

  const [rooms, priced] = await Promise.all([getExactRooms(type, stay.data), getRoomType(type, stay.data)]);
  const selected = rooms.find(entry => entry.id === id);
  if (!selected) return null;

  const { checkIn, checkOut, guests } = stay.data;
  const offer = breakfastOfferId.safeParse(url.searchParams.get("breakfast")).data;
  const breakfast = offer && priced
    ? await getBreakfastChoice(room.id, checkIn, checkOut, guests, priced.subtotal).catch(() => null)
    : null;
  const breakfastTotal = breakfast && breakfast.id === offer ? breakfast.total : null;
  const total = breakfastTotal ?? priced?.subtotal;
  const priceContext = breakfastTotal !== null ? " with breakfast" : offer ? ", room only" : "";
  const nights = calculateNights(checkIn, checkOut);
  const nightLabel = `${nights} ${nights === 1 ? "night" : "nights"}`;
  const photo = roomPhotosFor(room.photos.filter(entry => entry.trim()), room.name)[0];
  const query = new URLSearchParams({ ...stay.data, guests: String(guests) });
  const changeRoom = `/booking/rooms/${encodeURIComponent(type)}?${query}`;

  const card = (
    <article className="booking-account-context" aria-label="Selected stay">
      {photo && <Image src={photo} alt={`${room.name} room`} width={72} height={64} unoptimized={roomPhotoNeedsDirectUrl(photo)} />}
      <div>
        <h2>{room.name}, Floor {selected.floor}</h2>
        <p>{formatStayRange(checkIn, checkOut)}, {nightLabel}, {guests} {guests === 1 ? "guest" : "guests"}</p>
        {total !== undefined && <p><strong>{formatPeso(total)}</strong> estimated total{priceContext}</p>}
        <Link href={changeRoom}>Change room or dates</Link>
      </div>
      <p className="booking-account-hold">Your room hold begins after you submit guest details.</p>
    </article>
  );
  return { photo, card };
}
