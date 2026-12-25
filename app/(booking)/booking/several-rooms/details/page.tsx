import { getServerSession } from "next-auth";
import { ArrowDown, ArrowUp } from "lucide-react";
import { redirect } from "next/navigation";
import { z } from "zod";
import { BookingPageFrame } from "@/components/booking/booking-page-frame";
import { GuestDetailsForm } from "@/components/booking/guest-details-form";
import { PaymentRecovery } from "@/components/booking/payment-recovery";
import { authOptions } from "@/lib/auth";
import { bookingCheckoutEnabled } from "@/lib/booking-checkout-policy";
import { calculateNights, getBookingTimezone, getDepositPolicy, hotelToday, searchSchemaFor } from "@/lib/booking";
import { groupEstimate, groupListText, groupQuery, readGroupRooms, roomBreakfast, roomCount, roomEstimate, SEVERAL_ROOMS_PATH } from "@/lib/group-booking";
import { getEditableGroup, keepBookableRooms, loadGroupOffer } from "@/lib/group-offer";
import { guestFormDefaults } from "@/lib/guest-form-defaults";
import { displayTime, getOperationalPolicy } from "@/lib/hotel-policy";
import { clockTime } from "@/lib/request-workspace";
import { getPreArrivalOptions } from "@/lib/inventory-request-options";
import { bookedPromo } from "@/lib/promo-codes";
import "@/components/customer/breakfast-pass.css";
import "../../details/details.css";

/** Guest details for several rooms. One form, one promo code and one payment for all of them. */
export default async function SeveralRoomsDetailsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = await searchParams;
  const search = searchSchemaFor(hotelToday(await getBookingTimezone())).safeParse({ checkIn: raw.checkIn, checkOut: raw.checkOut, guests: 1 });
  if (!search.success) redirect("/booking/search");
  const stay = { checkIn: search.data.checkIn, checkOut: search.data.checkOut };
  const chosen = readGroupRooms(raw.room);
  const holdFromSearch = z.string().uuid().safeParse(raw.hold).data;
  const returnPath = `${SEVERAL_ROOMS_PATH}/details?${groupQuery(stay, chosen, holdFromSearch)}`;
  const current = await getServerSession(authOptions);
  if (current?.user.otpPending) redirect(`/verify?callbackUrl=${encodeURIComponent(returnPath)}`);
  const session = current && !current.user.disabled ? current : null;
  if (session && session.user.role !== "guest") redirect("/manager_dashboard");
  const signInPath = `/login?booking=1&callbackUrl=${encodeURIComponent(returnPath)}`;
  if (!session && holdFromSearch) redirect(signInPath);

  const held = await getEditableGroup(holdFromSearch, session?.user.id);
  const types = await loadGroupOffer(stay, held, session?.user.id);
  const rooms = keepBookableRooms(types, chosen);
  const choosePath = `${SEVERAL_ROOMS_PATH}?${groupQuery(stay, chosen, holdFromSearch)}`;
  if (rooms.length < 2 || rooms.length < chosen.length) redirect(`${choosePath}&changed=1`);

  const [policy, preArrival, depositPolicy, checkoutOpen, form] = await Promise.all([
    getOperationalPolicy(), getPreArrivalOptions(), getDepositPolicy(), bookingCheckoutEnabled(), guestFormDefaults(session, held?.[0] ?? null),
  ]);
  const priced = rooms.map(room => ({ room, type: types.find(type => type.name === room.roomType)! }));
  const totals = priced.map(({ room, type }) => roomEstimate(type, room));
  const quote = groupEstimate(totals, depositPolicy);
  if (!checkoutOpen || quote.deposits.some(deposit => deposit <= 0)) {
    return <BookingPageFrame session={session}><PaymentRecovery title="Online checkout unavailable" detail="Contact Front Desk for help reserving these rooms." /></BookingPageFrame>;
  }

  // The saving stays on screen while the rooms are the ones it was worked out for.
  const promoRoom = held?.find(hold => bookedPromo(hold));
  const promo = promoRoom ? bookedPromo(promoRoom) : null;
  const sameRooms = held?.length === rooms.length && held.every((hold, index) => hold.selected_room_id === rooms[index].roomId
    && hold.check_in === stay.checkIn && hold.check_out === stay.checkOut);
  const draftOwner = session ? session.activityId : "visitor";
  const draftScope = draftOwner ? JSON.stringify([draftOwner, returnPath, held?.[0].token]) : undefined;
  const summary = groupListText(rooms.map(room => room.roomType));
  return <BookingPageFrame session={session} signInHref={signInPath}
    breadcrumb={[{ label: "Your rooms", href: choosePath }, { label: "Guest details", current: true }]}>
    <section id="guest-details" className="booking-stage customer-booking-stage-inner bk-focus bk-form">
      <GuestDetailsForm key={draftScope} draftScope={draftScope} draftExpiresAt={session?.sessionExpiresAt} verifyEmail={!session}
        holdToken={held?.[0].token} holdExpiresAt={held?.[0].expires_at} roomType={summary} checkIn={stay.checkIn} checkOut={stay.checkOut}
        guests={rooms.reduce((sum, room) => sum + room.guests, 0)} checkInFrom={displayTime(policy.checkInTime)} {...form}
        preArrival={preArrival} depositPolicy={depositPolicy}
        initialPromo={sameRooms ? promo : null} recheckPromo={sameRooms ? undefined : promo?.code}
        intro={<>
          <h1>Who is staying?</h1>
          <p>{session ? `These details cover all ${roomCount(rooms.length)}. ${held ? `Your rooms are held until ${clockTime.format(new Date(held[0].expires_at))}. Select Review booking to save your changes.` : "Select Review booking to hold them."}`
            : `These details cover all ${roomCount(rooms.length)}. Book without an account. We’ll send a verification code to your email.`}</p>
          <a href="#stay-summary" className="guest-stay-jump"><span>{summary}</span>{" "}<span>View stay <ArrowDown size={15} aria-hidden="true" /></span></a>
        </>}
        group={{
          rooms,
          promoPosition: promoRoom?.group_position ?? undefined,
          summary: {
            id: "stay-summary", ...stay, nights: calculateNights(stay.checkIn, stay.checkOut),
            rooms: priced.map(({ room, type }, index) => ({
              roomType: room.roomType, roomNumber: type.rooms.find(item => item.id === room.roomId)?.number, guests: room.guests,
              total: totals[index], deposit: quote.deposits[index],
              lines: roomBreakfast(type, room) > 0 ? [{ label: "Breakfast", amount: roomBreakfast(type, room) }] : [],
            })),
            footnote: <a className="guest-stay-jump" href="#guest-details">Back to guest details <ArrowUp size={15} aria-hidden="true" /></a>,
          },
        }}
      />
    </section>
  </BookingPageFrame>;
}
