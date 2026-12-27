import { useId } from "react";
import { BedDouble, Moon, Users } from "lucide-react";
import { BookingReference } from "@/components/front-desk/booking-reference";
import { deskTime } from "@/lib/haven-today";
import type { RecordItem } from "@/lib/types";
import { label, fmtDate, nights } from "./manager-dashboard-shared";

function Harbor() {
  const artId = useId();
  return <svg className="stay-harbor" viewBox="0 -5 350 160" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" aria-hidden="true">
<defs><clipPath id={artId}><path d="M5 3h350v162H0v-14l35-8-25-6 39-6-22-6 13-5-25-6 19-4-23-7 10-3-16-4Z"/></clipPath></defs><g clipPath={'url(#'+artId+')'}><circle cx="183" cy="63" r="34" fill="#f3ca8b" stroke="none"/>
<g fill="#315b75" stroke="#85b5bc"><path d="M0 97q30-10 47-11l32-11 16-2 23-18 6 1 24 16 10-6 30 21 20-1 38-25 24 3 32-23 60 38v24H0Z"/><path d="M13 101q47-12 69-8l41-11 17 4 9-8 33 13 24-5 9 6 53-18 11 3 29-14 57 15v30H13Z" fill="#174456"/></g>
<path fill="#125966" stroke="none" d="M0 100H350V156H0Z"/>
<g stroke="#83c4c1"><path d="M1 100h349M17 108h115m76-2h119M23 116h35m6 0h82m45 4h85m12-4h50M8 130h78m153 6h82M4 144h193m18-15h36m-117 11h66M0 152h241" opacity=".68"/><path d="M21 57q5-5 13-3 11-12 18-4 15-8 23 7zm206-19h32q-4-5-10-4-5-8-14 0-6-1-8 4zM92 37q7-2 11 4 3-7 10-7m6-11q6-1 8 3 4-5 8-5" /></g>
<path stroke="#f4d599" d="M164 101h38m-26 4h29m-54 5h45m-12 6h23m-29 10h22m-54 7h44m-30 5h22m-8 10h19"/>
<g stroke="#e5f1da"><path fill="#e5f1da" d="M94 118h46l-7 6h-32Z"/><path d="M117 115V73M114 81l-18 32 18-2z" fill="#88ccc9"/><path d="M121 84q2 14 15 29h-15z" fill="#f5d394"/><path d="M92 127h44m-36 4h28" opacity=".7"/></g>
<g stroke="#8ac5b5" fill="#112e40"><path d="M222 157q20-24 52-18 14-11 41-8l35-11v39Z"/>
{[0,1].map(i=><g key={i} transform={i?'translate(525,48) scale(-.72,.69)':''}>
<path d="M288 140q19-70-10-105 38 35 22 104z"/><path d="M281 39q-26-8-44 22 2-32 37-27-15-11-42 0 16-21 43-5-17-17-38-18 28-12 43 16 6-25 31-25l-26 27q29-25 52 0-27-7-50 5 30-4 37 30-16-21-40-25-13 12-17 34-10-20 14-34Z"/><path d="M289 51l-4-2m4 11 7 2m-3 11 7 2m-5 13 7 2m-6 12 6 2m-9 13 7 2"/></g>)}</g></g></svg>;
}

export function TicketBrand({ reference, stay }: { reference: string; stay: RecordItem }) {
  return <>
    <Harbor />
    <div className="stay-caption">
      <span><BedDouble size={16} />{stay.room_number ? "Room " + stay.room_number : "Room unassigned"} · {label(stay.room_type)}</span>
      {stay.guests != null && <span><Users size={15} />{label(stay.guests)} {Number(stay.guests) === 1 ? "guest" : "guests"}</span>}
      <BookingReference code={reference} />
    </div>
  </>;
}

const day = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const hour = new Intl.DateTimeFormat("en-PH", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" });
function actualTime(stamp: unknown) {
  const timestamp = Date.parse(String(stamp ?? ""));
  return Number.isFinite(timestamp) ? hour.format(timestamp) : null;
}

export function StayDates({ stay, today }: { stay: RecordItem; today: string }) {
  const count = nights(stay.check_in, stay.check_out);
  const expected = String(stay.expected_arrival ?? "");
  const eta = /^([01]\d|2[0-3]):[0-5]\d/.test(expected) ? deskTime(expected) : expected;
  const start = String(stay.check_in ?? "").slice(0, 10);
  const end = String(stay.check_out ?? "").slice(0, 10);
  const show = (iso: string) => iso.slice(0, 4) === today.slice(0, 4) && Number.isFinite(Date.parse(iso))
    ? day.format(Date.parse(iso)) : fmtDate(iso) + (iso.length === 10 ? ", " + iso.slice(0, 4) : "");
  const arrival = actualTime(stay.checked_in_at);
  const leave = actualTime(stay.checked_out_at);
  return <div className="stay-journey" aria-label="Reservation at a glance">
    <div><small>Check-in</small><b>{show(start)}</b>
      <span>{arrival || (eta ? eta + " expected" : start === today ? "Today" : "")}</span></div>
    <span><Moon size={15} aria-hidden="true" />{count ? count + (count === 1 ? " night" : " nights") : "Dates unavailable"}</span>
    <div><small>Checkout</small><b>{show(end)}</b><span>{leave || (end === today ? "Today" : "")}</span></div>
  </div>;
}
