import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Bath, BedDouble, BellRing, CalendarDays, CarTaxiFront, ChevronRight, Clock, Coffee, Compass, Hammer, ListChecks, Mail, MapPin, MessageSquareText, PenLine, Phone, ReceiptText, ShowerHead, type LucideIcon } from "lucide-react";
import { GUEST_PLACES, type ConciergeDesk, type ConciergeRequest } from "@/lib/concierge-guide";
import { clock, serviceName } from "./concierge-ticket";

export const topics = {
  stay: "Stay details", breakfast: "Breakfast", guide: "Hotel facilities", places: "Places nearby",
  services: "Room services", requests: "My requests", rides: "Transportation", desk: "Front Desk", more: "More options",
};
export type Topic = keyof typeof topics;
export const day = (date: string) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" }).format(new Date(date));
const shortDay = (date: string) => day(date).split(", ")[1];
const concise = (time: string) => clock(time).replace(":00 ", " ");
const icons: Record<string, LucideIcon> = { extra_towels: Bath, extra_pillows: BedDouble, toiletries: ShowerHead, housekeeping: BellRing, maintenance: Hammer, late_check_out: Clock, stay_extension: CalendarDays, general: PenLine };
export const requestLabel = (item: ConciergeRequest, desk: ConciergeDesk) => item.type ? serviceName(item.type, desk.services) : item.text;
export const requestState = (item: ConciergeRequest) => item.status === "in_progress" ? "In progress" : item.canWithdraw ? "Awaiting review" : "With the team";
export const requestTime = (item: ConciergeRequest, desk: ConciergeDesk) => {
  const at = new Date(item.at), timeZone = desk.timeZone;
  return new Intl.DateTimeFormat("en-CA", { timeZone, month: "2-digit", day: "2-digit", year: "numeric" }).format(at) === desk.today
    ? new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" }).format(at)
    : new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric" }).format(at);
};

type Navigation = {
  desk: ConciergeDesk;
  show: (topic: Topic) => void;
  inspect: (item: ConciergeRequest) => void;
  leave: () => void;
};

function Event({ time, title, detail, photo, onClick }: {
  time: string; title: string; detail?: string; photo?: string; onClick: () => void;
}) {
  return <li><button type="button" className="cg-event" aria-label={[time, title, detail].filter(Boolean).join(" ")} onClick={onClick}>
    <span>{time}</span><i aria-hidden />
    <span className="cg-card">{photo && <Image src={photo} alt="" width={76} height={76} unoptimized={photo.startsWith("/api/")} />}
      <span><strong>{title}</strong>{detail && <small>{detail}</small>}</span><ChevronRight size={16} aria-hidden />
    </span>
  </button></li>;
}

export function Timeline({ desk, show, inspect, leave }: Navigation) {
  const { stay, breakfast, images, requests } = desk;
  const arrival = stay?.status === "confirmed";
  if (!stay?.ready) return <div className="cg-plan">
    <h3>{stay ? "Awaiting confirmation" : "Plan your visit"}</h3>
    <p>Room services become available after confirmation.</p>
    <Link className="cg-row" href={stay ? "/my-reservations/" + encodeURIComponent(stay.id) : "/account/find-room"} onNavigate={leave}>
      <CalendarDays size={18} aria-hidden />{stay ? "View reservation" : "Find a room"}<ChevronRight size={16} aria-hidden />
    </Link>
    <Action label="Hotel facilities" icon={Compass} onClick={() => show("guide")} />
    <Action label="Places nearby" icon={MapPin} onClick={() => show("places")} />
    <Action label="Transportation" icon={CarTaxiFront} onClick={() => show("rides")} />
  </div>;
  const food = breakfast?.date && <Event title="Breakfast" time={breakfast.date === desk.today ? breakfast.hours.split(" to ")[0].replace(":00 ", " ") : shortDay(breakfast.date)}
    detail={breakfast.venue + " · " + (breakfast.date === desk.today ? "Until " + breakfast.hours.split(" to ").at(-1)?.replace(":00 ", " ") : breakfast.hours.replaceAll(":00 ", " "))} onClick={() => show("breakfast")} photo={images?.breakfast} />;
  return <>
    <div className="cg-date"><h3>{arrival ? "Arrival day" : "Today"}</h3><span>{day(arrival ? stay.checkIn : desk.today)}</span></div>
    <ol className="cg-track">
      {arrival && <Event time={concise(stay.checkInTime)} title="Check-in" detail={stay.type ?? undefined} onClick={() => show("stay")} photo={images?.arrival} />}
      {breakfast?.date === desk.today && food}
      {requests.slice(0, 3).reverse().map(item =>
        <Event key={item.id} time={requestTime(item, desk)} title={requestLabel(item, desk)} detail={requestState(item)} onClick={() => inspect(item)} />)}
      {requests.length > 3 && <Event time="More" title="All open requests" onClick={() => show("requests")} />}
      {breakfast?.date !== desk.today && food}
      <Event time="Explore" title="Hotel facilities" detail={desk.facilities?.slice(0, 2).join(" · ")} photo={images?.facilities} onClick={() => show("guide")} />
      <Event time={shortDay(stay.checkOut)} title="Check-out" detail={"By " + concise(stay.checkOutTime) + " · Front Desk"} onClick={() => show("stay")} />
    </ol>
  </>;
}

export function Action({ label, icon: Icon, onClick, detail }: { label: string; icon: LucideIcon; onClick: () => void; detail?: string }) {
  return <button type="button" className="cg-row" aria-label={detail ? label + " " + detail : label} onClick={onClick}>
    <Icon size={18} aria-hidden /><span>{label}{detail && <small>{detail}</small>}</span><ChevronRight size={16} aria-hidden />
  </button>;
}

export function Details({ topic, desk, show, inspect, leave, request }: Navigation & {
  topic: Topic; request: (type: string) => void;
}) {
  const { stay, services, breakfast, contact } = desk;
  const query = stay?.ready ? "?reservation=" + encodeURIComponent(stay.id) : "";
  const guide = "/account/stay-guide" + query;
  const link = (href: string, text: string, Icon: LucideIcon) =>
    <Link className="cg-row" prefetch={false} href={href} onNavigate={leave}><Icon size={18} aria-hidden />{text}<ArrowRight size={16} aria-hidden /></Link>;
  const go = (id: Topic, icon: LucideIcon) => <Action label={topics[id]} icon={icon} onClick={() => show(id)} />;
  const available = (type: string) => stay?.ready && services.some(item => item.value === type);
  switch (topic) {
    case "desk": return <>
      {contact?.demo && <p>Demo contact details</p>}
      {contact ? <><p>{contact.hours}</p>
        <a className="cg-row" href={"tel:" + contact.phone.replace(/[^+\d]/g, "")}><Phone size={18} aria-hidden />Call {contact.phone}</a>
        <a className="cg-row" href={"mailto:" + contact.email}><Mail size={18} aria-hidden />Email {contact.email}</a>
      </> : <p>Contact details are unavailable.</p>}
      {available("general") && <Action label="Write a note" icon={PenLine} onClick={() => request("general")} />}
      {link("/account/help", "Help & Support", MessageSquareText)}
    </>;
    case "stay": return stay && <>
      <h3>{stay.type}{stay.room && " · Room " + stay.room}</h3>
      <dl><div><dt>Check-in</dt><dd>{day(stay.checkIn)} · {clock(stay.checkInTime)}</dd></div>
        <div><dt>Check-out</dt><dd>{day(stay.checkOut)} · {clock(stay.checkOutTime)}</dd></div>
        <div><dt>Stay</dt><dd>{stay.night ? "Night " + stay.night + " of " + stay.nights : stay.nights + (stay.nights === 1 ? " night" : " nights")}</dd></div>
      </dl>
      {stay.status === "checked_in" && available("late_check_out") && <Action label="Late check-out" icon={Clock} onClick={() => request("late_check_out")} />}
      {available("stay_extension") && <Action label="Extend my stay" icon={CalendarDays} onClick={() => request("stay_extension")} />}
      {link("/my-reservations/" + encodeURIComponent(stay.id), "View reservation", BedDouble)}
      {link("/account/payments" + (stay.reference ? "?q=" + encodeURIComponent(stay.reference) : ""), "Payments & Folio", ReceiptText)}
    </>;
    case "breakfast": return breakfast && <>
      <h3>{breakfast.venue}</h3><p>{breakfast.hours} · {breakfast.guests} {breakfast.guests === 1 ? "guest" : "guests"}</p>
      {breakfast.date && <p>{breakfast.remaining} remaining on {day(breakfast.date)}.</p>}
      {link(breakfast.href, breakfast.date ? "Show breakfast pass" : "Breakfast history", Coffee)}
      {go("desk", Phone)}
    </>;
    case "services": return <>
      {services.map(({ value }) => <Action key={value} label={serviceName(value, services)} icon={icons[value] ?? BellRing} onClick={() => request(value)} />)}
      {!services.length && <p>Ask Front Desk for assistance.</p>}
      {link("/account/requests" + query + (query ? "&arrange=1" : ""), "Request several services or add a repair photo", ListChecks)}
    </>;
    case "requests": return <>
      {desk.requests.length === 0 && <p>No open requests for this stay.</p>}
      {desk.requests.map(item => <Action key={item.id} label={requestLabel(item, desk)} detail={requestState(item) + " · Sent " + requestTime(item, desk)}
        icon={icons[item.type ?? ""] ?? BellRing} onClick={() => inspect(item)} />)}
      {link("/account/requests" + query, "Request history", ListChecks)}
    </>;
    case "rides": return <>
      <p>Allow 30–45 minutes by car to the airport, depending on traffic.</p>
      {query ? link("/account/transportation" + query + "&arrange=1", "Arrange a ride", CarTaxiFront) : <p>A confirmed or current stay is required to arrange a ride.</p>}
      {link("/account/transportation" + query, "View rides", CarTaxiFront)}
    </>;
    case "places": return <>
      {GUEST_PLACES.map(place => <div key={place.name}><strong>{place.name}</strong><p>{place.what} · {place.far}</p></div>)}
      {go("desk", Phone)}
    </>;
    case "guide": return <>
      {desk.facilities?.length ? <p>{desk.facilities.join(" · ")}</p> : <p>Ask Front Desk about available facilities.</p>}
      {link(guide + (query ? "&" : "?") + "detail=facilities", "Facilities & hours", Compass)}
      {link(guide + (query ? "&" : "?") + "detail=directions", "Getting here", MapPin)}
      {go("places", MapPin)}{link(guide, "Stay guide", CalendarDays)}
    </>;
    case "more": return <>
      {stay && go("stay", BedDouble)}{breakfast && go("breakfast", Coffee)}
      {stay?.ready && go("services", BellRing)}{stay?.ready && go("requests", ListChecks)}
      {go("rides", CarTaxiFront)}{go("guide", Compass)}{go("places", MapPin)}
      {link("/account/payments", "Payments & Folio", ReceiptText)}
      {link("/account/help", "Help & Support", MessageSquareText)}
    </>;
  }
}
