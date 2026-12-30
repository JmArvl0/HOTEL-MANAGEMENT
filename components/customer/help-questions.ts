import { displayTime, type OperationalPolicy } from "@/lib/hotel-policy";
import type { LocationHotel } from "@/lib/location-content";
import type { WebsiteContent } from "@/lib/website-content";

export type HelpQuestion = {
  id: "times" | "room" | "balance" | "change" | "cancel" | "late" | "breakfast" | "travel" | "rules";
  question: string;
  terms: string;
  facts?: [string, string][];
  answer: string;
  actions: [label: string, href: string][];
  retry?: boolean;
};

const days = (n: number) => n + (n === 1 ? " day" : " days");
const bookings: [string, string] = ["My Reservations", "/my-reservations"];
const desk: [string, string] = ["Contact Front Desk", "#front-desk"];
const guide = "/account/stay-guide";

/** Current house rules only. Reservation-specific amounts, deadlines and actions
 * stay with the authenticated reservation and its saved policy snapshot. */
export function helpQuestions(policy: OperationalPolicy, content: WebsiteContent | null, hotel: Pick<LocationHotel, "address" | "entrance_notes" | "is_demo"> | null): HelpQuestion[] {
  const full = policy.cancellationFullRefundDays;
  const partial = policy.cancellationPartialRefundDays;
  const refunds: [string, string][] = [[`At least ${days(full)} before arrival`, "100%"]];
  if (partial < full) {
    const range = partial === full - 1 ? days(partial) : `${partial}–${full - 1} days`;
    refunds.push([`${range} before arrival`, policy.cancellationPartialRefundBasisPoints / 100 + "%"]);
  }
  if (partial > 0) refunds.push([`Fewer than ${days(partial)} before arrival`, "No refund"]);
  const meal = content?.dining;
  return [
    {
      id: "times", question: "When can I check in and check out?",
      terms: "arrival departure time hours ID document early key passport checkout checkin",
      facts: [["Check in from", displayTime(policy.checkInTime)], ["Check out by", displayTime(policy.checkOutTime)]],
      answer: `Hotel time (${policy.hotelTimezone}). ${policy.validIdRequired ? "Bring a valid government-issued ID to Front Desk." : "A valid ID is not required."}`,
      actions: [["Arrival & departure", guide + "?detail=arrival"], ["Directions", guide + "?detail=directions"]],
    },
    {
      id: "room", question: "How do I get room assistance?",
      terms: "help request towels fresh linens pillows housekeeping repair cleaning aircon maintenance service broken leak extra bed issue",
      answer: "Send a request for a confirmed or checked-in stay. The hotel reviews each request and confirms what’s available.",
      actions: [["My Requests", "/account/requests"], desk],
    },
    {
      id: "balance", question: "When do I pay?",
      terms: "payments deposit charges credit card verification pending invoice receipt folio bill final balance checkout money",
      facts: [["Online confirmation", "After deposit verification"], ["Balance & incidentals", policy.incidentalsDue]],
      answer: "Check your saved payment terms in My Reservations. Find charges, payments, refunds and receipts in Payments & Folio.",
      actions: [["Payments & Folio", "/account/payments"], bookings],
    },
    {
      id: "change", question: "Can I change my booking?",
      terms: "date modify reschedule adjust edit extend move reservation room type",
      facts: [["Request a change", `At least ${days(policy.selfServiceModificationDays)} before arrival`]],
      answer: "Open your reservation to check the exact deadline. Changes depend on availability, the new rate and hotel approval.",
      actions: [bookings, desk],
    },
    {
      id: "cancel", question: "How much of my deposit is refundable?",
      terms: "refund money back cost cancellation cancel percentage rules days policy deadline",
      facts: refunds,
      answer: "Current rates apply to a verified deposit. Your saved booking terms determine your actual refund.",
      actions: [bookings, ["Payments & Folio", "/account/payments"]],
    },
    {
      id: "late", question: "What if I can’t arrive on time?",
      terms: "late arrival flight delay no show forgot missed arrive night cutoff midnight deposit cancelled",
      facts: [["Arrival cutoff", displayTime(policy.noShowCutoffTime)]],
      answer: `Contact Front Desk before the cutoff on arrival day (${policy.hotelTimezone}). After this, the hotel may mark your booking as a no-show and keep your verified deposit.`,
      actions: [desk, bookings],
    },
    {
      id: "breakfast", question: "Where is breakfast served?",
      terms: "breakfast food dining hours meal restaurant qr pass gym pool swimming facilities amenities",
      facts: meal ? [["Location", meal.name], ["Hours", [displayTime(meal.breakfastStart) + " – " + displayTime(meal.breakfastEnd), meal.breakfastSchedule].filter(Boolean).join(" · ")]] : undefined,
      answer: meal ? (content?.isDemo ? "Demo dining information. " : "") + "Check your reservation for breakfast inclusions and daily servings."
        : "Dining details are unavailable. Check your booking or ask Front Desk.",
      actions: meal ? [["Breakfast details", guide + "?detail=breakfast"], ["Hotel facilities", guide + "?detail=facilities"]] : [desk, bookings],
      retry: !meal,
    },
    {
      id: "travel", question: "How do I get to the hotel?",
      terms: "directions rides transportation transfer car pickup airport map taxi ride address entrance location parking",
      facts: hotel ? [["Address", hotel.address], ...(hotel.entrance_notes ? [["Entrance", hotel.entrance_notes] as [string, string]] : [])] : undefined,
      answer: (hotel ? hotel.is_demo ? "Demo location. Confirm the address before travelling. " : "" : "Directions are unavailable. Check with Front Desk. ")
        + "You can request transportation for a confirmed or checked-in stay.",
      actions: [hotel ? ["Get directions", guide + "?detail=directions"] : desk, ["Transportation", "/account/transportation"]],
      retry: !hotel,
    },
    {
      id: "rules", question: "What are the hotel rules?",
      terms: "policies policy pets dog animal cat smoking smoke special requests room preference",
      facts: [["Pets", policy.petsAllowed ? "Allowed under hotel guidelines" : "Not permitted"],
        ["Smoking", policy.smokingAllowed ? "Ask about designated areas" : "Not permitted"]],
      answer: "Check your reservation for saved policies. Ask Front Desk to confirm room preferences and special requests.",
      actions: [["Hotel rules", guide + "?detail=rules"], bookings],
    },
  ];
}
