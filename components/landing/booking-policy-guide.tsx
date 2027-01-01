import { useState } from "react";
import Link from "next/link";
import { ArrowRight, ChevronRight, Minus, Plus, Search, X } from "lucide-react";
import { hotelQuestions } from "@/lib/hotel-questions";
import { publicDepositLabel, publicHotelTime, type PublicBookingInformation } from "@/lib/public-booking-information";
import { dayLabel, stayQuery, type PublicStay } from "@/lib/stay-label";
import type { WebsiteContent } from "@/lib/website-content";
import { LandingImage } from "./landing-image";

type Details = { information: PublicBookingInformation; content: WebsiteContent };
const stages = [
  ["booking-guide", "Booking"], ["arrival-departure", "Arrival"], ["at-hotel", "At the hotel"], ["departure", "Departure"],
];

export function ArrivalGuide({ information, content, current, photo, stay }: Details & {
  current: string; photo?: string; stay: PublicStay | null;
}) {
  const { operations: policy, deposit } = information;
  const { dining } = content;
  const index = stages.findIndex(([id]) => current === id);
  const step = index < 0 ? 1 : index;
  const next = stages[step + 1];
  const rooms = stay ? "/booking/search?" + stayQuery(stay) : "/booking/search";
  const showTime = (value: string) => <p className="bp-local">{value} · <span>Hotel time ({policy.hotelTimezone})</span></p>;
  return <div className="bp-guide" data-photo={!!photo}>
    {photo && <div className="bp-arch"><LandingImage src={photo} alt="" fill sizes="(max-width: 780px) 100vw, 460px" /></div>}
    <div>
      <nav className="bp-stages" aria-label="Stay stages">{stages.map(([id, text], i) =>
        <a key={id} href={`#${id}`} id={id} aria-current={step === i ? "step" : undefined}>{text}</a>)}</nav>
      <div className="bp-chapter" aria-live="polite">
        {step === 0 && <section aria-label="Booking guide">
          <h2>Before you book</h2>
          <ul>
            <li>Choose a room that fits everyone, including children.</li>
            {deposit.enabled ? <li>Pay the {publicDepositLabel(deposit)} deposit during the {deposit.holdMinutes}-minute hold. The hotel confirms your booking after verifying payment.</li>
              : <li>Ask Front Desk about booking options.</li>}
            <li>Check your cancellation deadline before you pay.</li>
          </ul>
          <Link className="bp-link" href={rooms}>Check rooms <ArrowRight size={16} /></Link>
        </section>}
        {step === 1 && <section aria-label="Arriving">
          <h2>Ready for check-in{stay ? ` · ${dayLabel(stay.checkIn)}` : ""}</h2>
          {showTime("From " + publicHotelTime(policy.checkInTime))}
          <ul>
            <li>Bring your reservation details{policy.validIdRequired && " and a valid government-issued ID"}. The lead guest must be aged {policy.minimumBookingAge} or older.</li>
            <li>Ask before arriving early. Early check-in needs confirmation and may cost extra.</li>
            <li>If you do not arrive, the deposit is not returned.</li>
          </ul>
          <Link className="bp-link" href="/#how-to-go">Get directions <ArrowRight size={16} /></Link>
        </section>}
        {step === 2 && <section aria-label="At the hotel">
          <h2>During your stay</h2>
          <ul>
            {content.pageVisibility.amenities && <li>Breakfast at {dining.name} · {publicHotelTime(dining.breakfastStart)} – {publicHotelTime(dining.breakfastEnd)}. {dining.breakfastIncluded ? "Included in your stay." : "Optional, charged per person."}</li>}
            <li>{policy.petsAllowed ? "Ask Front Desk about pet arrangements." : "Ask Front Desk about assistance animals. Pets cannot stay in guest rooms."}</li>
            <li>{policy.smokingAllowed ? "Ask Front Desk where smoking is allowed." : "Guest rooms and indoor shared spaces are smoke-free."}</li>
          </ul>
          {content.pageVisibility.amenities && <Link href="/#amenities" className="bp-link">Amenities & dining <ArrowRight size={16} /></Link>}
        </section>}
        {step === 3 && <section aria-label="Leaving">
          <h2>Checkout{stay ? ` · ${dayLabel(stay.checkOut)}` : ""}</h2>
          {showTime("By " + publicHotelTime(policy.checkOutTime))}
          <ul>
            <li>Extra charges · {policy.incidentalsDue}</li>
            <li>Ask first for late checkout. It needs confirmation and may cost extra.</li>
            <li>Early departures are reviewed under the policy saved with your booking.</li>
          </ul>
        </section>}
      </div>
      <div className="bp-row bp-next">
        <a className="bp-link" href="#faq">Guest questions</a>
        <a className="bp-action" href={next ? "#" + next[0] : "#before-you-reserve"}>{next?.[1] ?? "Back to policy"} <ChevronRight size={17} /></a>
      </div>
    </div>
  </div>;
}

function terms(text: string) {
  return text.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function PolicyQuestions({ information, content }: Details) {
  const [query, setQuery] = useState("");
  const [topic, setTopic] = useState("All topics");
  const { deposit } = information;
  const [arrival, breakfast, family, access, confirmation, cancellation, documents, pets, ...custom] = hotelQuestions(content, information);
  // Policy questions remain available when the optional website FAQ is hidden.
  const questions = [
    { row: arrival, topic: "Arrival", aliases: "checkin checkout late early" },
    { row: documents, topic: "Arrival", aliases: "identification age documents" },
    { row: deposit.enabled ? confirmation : ["Can I pay a deposit online?", "Online deposits are unavailable. Contact Front Desk for help."], topic: "Payment", aliases: "booking hold deposit" },
    { row: ["When is the balance due?", deposit.remainingBalanceDue], topic: "Payment", aliases: "pay remaining" },
    { row: cancellation, topic: "Refunds", aliases: "cancel cancellation refund" },
    { row: ["What happens if I miss check-in?", "The hotel keeps your deposit if you do not arrive. Contact Front Desk as soon as your plans change."], topic: "Refunds", aliases: "no show noshow" },
    ...(content.pageVisibility.faq ? [
      { row: breakfast, topic: "Hotel", aliases: "dining breakfast" },
      { row: family, topic: "Hotel", aliases: "family kids" },
      { row: access, topic: "Hotel", aliases: "accessibility wheelchair" },
      { row: pets, topic: "Hotel", aliases: "pet smoke" },
      ...custom.map(row => ({ row, topic: "Hotel", aliases: "" })),
    ] : []),
  ];
  const words = terms(query).split(" ");
  const results = questions.filter(({ row, topic: section, aliases }) => {
    if (topic !== "All topics" && topic !== section) return false;
    const text = terms([section, ...row, aliases].join(" "));
    return words.every(word => text.includes(word));
  });
  function search(value: string) {
    setQuery(value);
    setTopic("All topics");
  }
  return <section className="bp-answers" id="faq" aria-labelledby="bp-questions-title">
    <div className="bp-find">
      <h2 id="bp-questions-title">Guest questions</h2>
      <div className="bp-search">
        <Search size={19} />
        <input type="text" aria-label="Search questions" placeholder="Search questions" value={query} onChange={e => search(e.target.value)} />
        {query && <button type="button" aria-label="Clear search" onClick={e => {
          e.currentTarget.parentElement?.querySelector("input")?.focus();
          search("");
        }}><X size={18} /></button>}
      </div>
      <div className="bp-topics" role="group" aria-label="Question topics">
        {["All topics", ...new Set(questions.map(q => q.topic))].map(label =>
          <button type="button" key={label} aria-pressed={!query && topic === label}
            onClick={() => { setQuery(""); setTopic(label); }}>{label}</button>)}
      </div>
    </div>
    <div className="bp-results">
      <p role="status">{query || topic !== "All topics" ? results.length === 1 ? "1 result" : `${results.length} results` : "Frequently asked questions"}</p>
      {results.map(({ row: [question, answer] }, index) =>
        <details key={topic + ":" + query + ":" + index} open={index === 0}>
          <summary>{question}<Plus size={19} /><Minus size={19} /></summary>
          <p>{answer}</p>
        </details>)}
      {!results.length && <div className="bp-empty"><p>No matching questions. Try another word or contact Front Desk.</p>
        <button type="button" className="bp-link" onClick={() => search("")}>Show all questions</button></div>}
      {content.pageVisibility.faq && <Link className="bp-link" href="/#faq">Read the FAQ <ArrowRight size={16} /></Link>}
    </div>
  </section>;
}
