import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { z } from "zod";
import { BookingPageFrame } from "@/components/booking/booking-page-frame";
import { PaymentRecovery } from "@/components/booking/payment-recovery";
import { SeveralRooms } from "@/components/booking/several-rooms";
import { authOptions } from "@/lib/auth";
import { bookingCheckoutEnabled } from "@/lib/booking-checkout-policy";
import { calculateNights, getBookingTimezone, getDepositPolicy, hotelToday, searchSchemaFor } from "@/lib/booking";
import { groupQuery, readGroupRooms, SEVERAL_ROOMS_PATH } from "@/lib/group-booking";
import { getEditableGroup, keepBookableRooms, loadGroupOffer } from "@/lib/group-offer";
import { getOperationalPolicy } from "@/lib/hotel-policy";
import { integerInput } from "@/lib/input-validation";
import { roomPriceTerms } from "@/lib/public-booking-information";
import "../details/details.css";

export default async function SeveralRoomsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = await searchParams;
  const today = hotelToday(await getBookingTimezone());
  const search = searchSchemaFor(today).safeParse({ checkIn: raw.checkIn, checkOut: raw.checkOut, guests: 1 });
  if (!search.success) redirect("/booking/search");
  const stay = { checkIn: search.data.checkIn, checkOut: search.data.checkOut };
  const current = await getServerSession(authOptions);
  const session = current && !current.user.disabled && !current.user.otpPending ? current : null;
  if (session && session.user.role !== "guest") redirect("/manager_dashboard");

  const chosen = readGroupRooms(raw.room);
  const holdToken = z.string().uuid().safeParse(raw.hold).data;
  const [held, depositPolicy, policy, checkoutOpen] = await Promise.all([
    getEditableGroup(holdToken, session?.user.id), getDepositPolicy(), getOperationalPolicy(), bookingCheckoutEnabled(),
  ]);
  const types = await loadGroupOffer(stay, held, session?.user.id);
  const rooms = keepBookableRooms(types, chosen);
  const asked = [raw.party, raw.guests].map(value => integerInput(1, 32).safeParse(value).data).find(Boolean) ?? 4;
  const party = Math.max(2, raw.party || !chosen.length ? asked : 0, rooms.reduce((sum, room) => sum + room.guests, 0));
  const signInHref = `/login?booking=1&callbackUrl=${encodeURIComponent(`${SEVERAL_ROOMS_PATH}?${groupQuery(stay, rooms, holdToken)}`)}`;
  const breadcrumb = [
    { label: "Find a Room", href: `/booking/search?${new URLSearchParams({ ...stay, guests: "2" })}` },
    { label: "Several rooms", current: true },
  ];
  const terms = roomPriceTerms(policy, stay.checkIn, today);
  return <BookingPageFrame session={session} breadcrumb={breadcrumb} signInHref={signInHref}>
    {!checkoutOpen ? <PaymentRecovery title="Online checkout unavailable" detail="Contact Front Desk for help reserving these rooms." />
      : <SeveralRooms key={`${stay.checkIn}:${stay.checkOut}`} stay={stay} nights={calculateNights(stay.checkIn, stay.checkOut)} types={types} initialRooms={rooms} initialParty={party}
          holdToken={held?.[0].token} depositPolicy={depositPolicy} today={today} taxNote={terms.taxes ? `${terms.taxes}.` : ""}
          notice={rooms.length < chosen.length ? "Some rooms you chose are no longer free for these dates, so we took them out."
            : raw.changed ? "Your rooms changed. Check them and continue." : undefined} />}
  </BookingPageFrame>;
}
