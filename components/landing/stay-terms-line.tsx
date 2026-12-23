"use client";

import { useSyncExternalStore } from "react";
import { ShieldCheck } from "lucide-react";
import { CHOOSE_DATES_EVENT } from "@/components/booking/availability-guide";
import type { OperationalPolicy } from "@/lib/hotel-policy";
import { roomPriceTerms } from "@/lib/public-booking-information";
import { usePublicStay } from "@/lib/public-stay";
import { rangeLabel } from "@/lib/stay-label";

const never = () => () => {};
/** Answers "what are the terms for my dates?" at the top of the policy page. */
export function StayTermsLine({ policy }: { policy: OperationalPolicy }) {
  const { stay } = usePublicStay();
  // The page is cached, so today's hotel date is read in the browser.
  const today = useSyncExternalStore(never, () => new Intl.DateTimeFormat("sv-SE", { timeZone: policy.hotelTimezone }).format(new Date()), () => "");
  const terms = stay && today ? roomPriceTerms(policy, stay.checkIn, today).cancellation : null;
  return <div className="public-answer"><ShieldCheck size={18} aria-hidden="true" /><p>{stay && terms ? <><b>For {rangeLabel(stay)}:</b> {terms}.</> : "Add your dates to see the exact cancellation terms for your stay."}</p>
    <button type="button" onClick={() => window.dispatchEvent(new CustomEvent(CHOOSE_DATES_EVENT))}>{terms ? "Change dates" : "Add dates"}</button></div>;
}
