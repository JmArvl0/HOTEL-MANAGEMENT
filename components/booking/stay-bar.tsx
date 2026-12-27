"use client";

import { CalendarDays, ChevronDown, UsersRound } from "lucide-react";
import { CHOOSE_DATES_EVENT } from "./availability-guide";
import { nightsOf, plural, rangeLabel, type PublicStay } from "@/lib/stay-label";
import type { RoomPriceTerms } from "@/lib/public-booking-information";
import "./stay-bar.css";

/** The public header owns the calendar and keeps the current search on edit. */
export function StayBar({ stay, terms, problem }: { stay: PublicStay | null; terms: RoomPriceTerms; problem?: string }) {
  return <div className="stay-bar">
    {problem && <p role="alert">{problem}</p>}
    <button id="book-form" type="button" aria-haspopup="dialog" onClick={() => window.dispatchEvent(new CustomEvent(CHOOSE_DATES_EVENT))}>
      <CalendarDays size={18} aria-hidden="true" />
      {stay ? <><span>{rangeLabel(stay)}</span><span className="stay-guests"><UsersRound size={17} aria-hidden="true" />{plural(stay.guests, "guest")}</span></> : "Add dates"}
      <ChevronDown size={16} aria-hidden="true" />
    </button>
    <p role="status">{[stay ? plural(nightsOf(stay), "night") : "Prices per night", terms.taxes, terms.cancellation].filter(Boolean).join(" · ")}</p>
  </div>;
}
