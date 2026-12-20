import "@/components/customer/breakfast-pass.css";
import "@/app/(booking)/booking/details/details.css";
import { ArrowLeft } from "lucide-react";
import { BookingHeader } from "@/components/booking/booking-shell";
import { GuestDetailsForm } from "@/components/booking/guest-details-form";
import { calculateReservationDeposit, DEFAULT_DEPOSIT_POLICY } from "@/lib/booking";

type Room = { name: string; photos: string[]; nights: number; subtotal: number; nightlyRate: number; rateVaries: boolean };

/** The same form and stay card as app/(booking)/booking/details/page.tsx, as a visitor without an account. */
export function DetailsPreview({ room, stay, onBack }: { room: Room; stay: { checkIn: string; checkOut: string; guests: number }; onBack: () => void }) {
  const { requiredDeposit } = calculateReservationDeposit(room.subtotal, DEFAULT_DEPOSIT_POLICY);
  const booked = { roomType: room.name, ...stay };
  return <main className="booking-page guest-entry">
    <BookingHeader />
    <div className="booking-flow-navigation booking-flow-navigation--public">
      <button type="button" className="btn btn-soft" onClick={onBack}><ArrowLeft size={16} aria-hidden="true" /> Back to rooms</button>
    </div>
    <section id="guest-details" className="booking-stage customer-booking-stage-inner">
      <GuestDetailsForm {...booked} verifyEmail checkInFrom="2:00 PM" defaults={{}} breakfast={null} depositPolicy={DEFAULT_DEPOSIT_POLICY}
        intro={<><h1>Guest details</h1><p>Book without an account. We’ll send a verification code to your email.</p></>}
        summary={{ id: "stay-summary", ...booked, nights: room.nights, rate: room.nightlyRate, rateVaries: room.rateVaries, total: room.subtotal, photos: room.photos,
          depositDue: { label: "Estimated deposit", amount: requiredDeposit }, remainingBalance: Math.max(0, room.subtotal - requiredDeposit) }} />
    </section>
  </main>;
}
