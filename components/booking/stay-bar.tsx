"use client";

import { CalendarDays } from "lucide-react";
import { CHOOSE_DATES_EVENT } from "./availability-guide";
import { nightsOf, plural, rangeLabel, type PublicStay } from "@/lib/stay-label";
import type { RoomPriceTerms } from "@/lib/public-booking-information";
import "./stay-bar.css";

/** What the prices on this page are for, with one way to change it. The header owns the editor. */
export function StayBar({ stay, terms, problem }: { stay: PublicStay | null; terms: RoomPriceTerms; problem?: string }) {
  const notes = [stay ? "Prices are for the whole stay" : "Add dates to see your stay total", terms.taxes, terms.cancellation].filter(Boolean).join(". ");
  return <div className="stay-bar"><CalendarDays size={22} aria-hidden="true" />
    <div>{problem && <p role="alert">{problem}</p>}
      <p role="status"><b>{stay ? `${rangeLabel(stay)}, ${plural(nightsOf(stay), "night")}, ${plural(stay.guests, "guest")}` : "Prices are per night"}</b><span>{notes}.</span></p></div>
    <button type="button" onClick={() => window.dispatchEvent(new CustomEvent(CHOOSE_DATES_EVENT))}>{stay ? "Change" : "Add dates"}</button></div>;
}
