"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  ArrowLeft, ArrowRight, BellRing, BookOpen, CalendarDays, CarFront, ChevronRight, CircleHelp, Clock3, Coffee,
  Compass, Dumbbell, ExternalLink, Headset, MapPin, Navigation, ParkingSquare, QrCode, RefreshCw, Route, Shirt,
  Waves, Wifi,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { formatStayDate, formatStayDay } from "@/lib/format";
import { guideBreakfast, guideDates, guideTime, type GuideData, type GuideImage, type GuideSection } from "@/lib/stay-guide";
import "./stay-guide.css";

const labels = {
  arrival: "Arrival & departure", directions: "Getting here", breakfast: "Breakfast",
  facilities: "Hotel facilities", rules: "Hotel rules", transportation: "Transportation", contact: "Front Desk",
};
const shortcuts = [
  ["arrival", BellRing], ["facilities", Compass], ["rules", BookOpen], ["transportation", Route], ["contact", Headset],
] as const;
const icons = { wifi: Wifi, parking: ParkingSquare, pool: Waves, fitness: Dumbbell, transfers: CarFront, laundry: Shirt, service: BellRing };
type Facility = GuideData["facilities"][number];
type Section = GuideSection | Facility;
type Show = (item: Section) => void;
type Screen = { data: GuideData; date: string; show: Show };

function Photo({ photo }: { photo?: GuideImage }) {
  if (!photo) return null;
  return <Image className="sg-image" src={photo.src} alt={photo.alt} width={900} height={520}
    sizes="(max-width: 760px) 95vw, 560px" unoptimized={photo.src.startsWith("/api/")} />;
}

function ReservationLink({ data, children }: { data: GuideData; children: ReactNode }) {
  return <Link prefetch={false} className="sg-button" href={data.stay ? "/my-reservations/" + encodeURIComponent(data.stay.id) : "/my-reservations"}>
    {children} <ArrowRight size={17} aria-hidden />
  </Link>;
}

function Pass({ data, date }: Omit<Screen, "show">) {
  return <Link className="sg-button" prefetch={false} href={`/my-reservations/${encodeURIComponent(data.stay!.id)}/breakfast?date=${date}`}>
    <QrCode size={18} aria-hidden />Breakfast pass
  </Link>;
}

function Lead({ data, date, show }: Screen) {
  const { stay, images, location } = data;
  const meal = guideBreakfast(data, date);
  const arrival = stay?.status === "confirmed" && (date === stay.from || date === data.today);
  const departure = stay && date === stay.to;
  const food = meal?.day && meal.pass && !arrival && (!departure || date === data.today);
  const image = food ? images.breakfast : departure ? images.departure : images.arrival;
  const overlay = image?.src === "/website-samples/dining/breakfast.png" && food && (meal.venue?.length ?? 0) < 22;
  return <section className={"sg-hero" + (overlay ? " sg-food" : "")} aria-live="polite">
    <Photo photo={image} />
    <div className="sg-note">
      {food && meal?.day ? <>
        <div className="sg-kicker"><Coffee size={18} aria-hidden />{meal.serving ? "Serving until " + meal.end : meal.label}</div>
        <h2>Breakfast at {meal.venue}</h2>
        <p>{meal.remaining} of {meal.day.allowance} remaining {date === data.today ? "today" : "on " + formatStayDay(date)}.</p>
        <Pass data={data} date={date} />
      </> : arrival ? <>
        <div className="sg-kicker"><CalendarDays size={18} aria-hidden />{formatStayDay(date)}</div>
        <h2>Check in from {guideTime(data.checkIn)}</h2>
        <p>{data.validId ? "Bring a valid government-issued ID." : "Check in at Front Desk."}</p>
        <button className="sg-button" onClick={() => show("directions")}><Navigation size={17} aria-hidden />Get directions</button>
      </> : departure ? <>
        <div className="sg-kicker"><CalendarDays size={18} aria-hidden />{formatStayDay(date)}</div>
        <h2>Check out by {guideTime(data.checkOut)}</h2>
        <p>Review your stay balance and incidentals.</p>
        <Link prefetch={false} className="sg-button" href={"/account/payments" + (stay.reference ? "?q=" + encodeURIComponent(stay.reference) : "")}>
          Payments &amp; Folio <ArrowRight size={17} aria-hidden />
        </Link>
      </> : stay ? <>
        <div className="sg-kicker"><CalendarDays size={18} aria-hidden />{formatStayDay(date)}</div>
        <h2>{stay.room}</h2>
        <p>Check out by {guideTime(data.checkOut)} on {formatStayDay(stay.to)}.</p>
        <ReservationLink data={data}>Stay details</ReservationLink>
      </> : <>
        <div className="sg-kicker"><MapPin size={17} aria-hidden />{location?.name ?? "Plan your visit"}</div>
        <h2>Getting here</h2>
        <p>{location?.demo ? "Demo location. Confirm the address before travelling." : location?.address ?? "Ask Front Desk for the hotel entrance."}</p>
        <button className="sg-button" onClick={() => show(location ? "directions" : "contact")}>
          <Navigation size={16} aria-hidden />{location ? "Get directions" : "Contact Front Desk"}
        </button>
      </>}
    </div>
  </section>;
}

function EventRow({ label, text, icon: Icon, onClick }: { label: string; text?: string; icon: typeof Coffee; onClick: () => void }) {
  return <button className="sg-event" onClick={onClick}>
    <span className="sg-symbol"><Icon size={19} aria-hidden /></span>
    <span><strong>{label}</strong>{text && <span className="sg-sub">{text}</span>}</span>
    <ChevronRight size={17} aria-hidden />
  </button>;
}

function FacilityRow({ facility, show }: { facility: Facility; show: Show }) {
  const icon = facility.icon ?? facility.id;
  const Icon = Object.hasOwn(icons, icon) ? icons[icon as keyof typeof icons] : Compass;
  return <EventRow label={facility.name} icon={Icon} onClick={() => show(facility)} />;
}

function Agenda({ data, date, show }: Screen) {
  const { stay, facilities } = data;
  const breakfast = guideBreakfast(data, date);
  const arrival = !stay || (stay.status === "confirmed" && date === stay.from);
  return <div className="sg-list">
    {arrival && <EventRow label="Getting here" icon={MapPin} text={data.location?.demo ? "Demo location" : data.location?.name} onClick={() => show("directions")} />}
    {arrival && <EventRow label="Check-in" icon={BellRing} text={"From " + guideTime(data.checkIn)} onClick={() => show("arrival")} />}
    {breakfast && <EventRow label={"Breakfast at " + breakfast.venue} icon={Coffee} text={breakfast.label} onClick={() => show("breakfast")} />}
    {date === stay?.to && <EventRow label="Check-out" icon={CalendarDays} text={"By " + guideTime(data.checkOut)} onClick={() => show("arrival")} />}
    {!arrival && facilities.slice(0, 2).map(facility => <FacilityRow key={facility.id} facility={facility} show={show} />)}
    <EventRow label="Front Desk" icon={Headset} text={data.deskHours} onClick={() => show("contact")} />
  </div>;
}

function GuideDetails({ data, date, show, section, children }: Screen & { section: Section; children: ReactNode }) {
  const { location, stay, images, dining } = data;
  const breakfast = guideBreakfast(data, date);
  const active = stay && stay.status !== "checked_out";
  const scope = active ? "?reservation=" + encodeURIComponent(stay.id) : "";
  const contact = <button className="sg-button" onClick={() => show("contact")}><Headset size={17} aria-hidden />Contact Front Desk</button>;
  const ride = <Link className="sg-button" prefetch={false} href={"/account/transportation" + scope}>
    <CarFront size={17} aria-hidden />Transportation
  </Link>;
  if (typeof section === "object") return <>
    {(section.icon ?? section.id) === "pool" && <Photo photo={images.pool} />}
    <p>{section.description}</p>
    {(section.icon ?? section.id) === "transfers" ? ride : active
      ? <Link className="sg-button" prefetch={false} href={"/account/requests" + scope}>My Requests <ArrowRight size={16} aria-hidden /></Link>
      : contact}
  </>;
  switch (section) {
    case "directions": return location ? <>
      <Photo photo={images.directions} />
      {location.demo && <p className="sg-alert">Demo location. Confirm the address with Front Desk before travelling.</p>}
      <h3>{location.name}</h3><p>{location.address}</p>
      {location.notes && <p>{location.notes}</p>}
      <div className="sg-actions">
        {location.directions ? <a className="sg-button" href={location.directions} target="_blank" rel="noopener noreferrer">
          Open directions <ExternalLink size={17} aria-hidden /></a> : contact}
        {ride}
      </div>
    </> : <><p>Directions are unavailable. Confirm the address before travelling.</p>{contact}</>;
    case "breakfast": return breakfast ? <>
      <Photo photo={images.breakfast} />
      <h3>{breakfast.venue}</h3>
      <p>{breakfast.label} · {breakfast.day ? formatStayDate(date) : dining?.schedule || data.timeZone}</p>
      {breakfast.day ? <>
        <p>{breakfast.remaining} of {breakfast.day.allowance} remaining.</p>
        {breakfast.pass ? <Pass data={data} date={date} /> : <p>{!breakfast.remaining ? "All breakfasts for this date have been served." : breakfast.ended ? "Breakfast service has ended for this date." : "The pass is unavailable."}</p>}
      </> : <>
        {dining?.description && <p>{dining.description}</p>}
        <p>{stay?.mealUnavailable ? "Breakfast passes are temporarily unavailable." : "Check your reservation for breakfast inclusions."}</p>
        <ReservationLink data={data}>{stay ? "Stay details" : "My reservations"}</ReservationLink>
      </>}
    </> : <><p>Breakfast hours are unavailable.</p>{contact}</>;
    case "arrival": return <>
      <Photo photo={images.arrival} />
      <dl className="sg-times">
        <div><dt>Check-in from</dt><dd>{guideTime(data.checkIn)}{stay && <small>{formatStayDate(stay.from)}</small>}</dd></div>
        <div><dt>Check-out by</dt><dd>{guideTime(data.checkOut)}{stay && <small>{formatStayDate(stay.to)}</small>}</dd></div>
      </dl>
      <p>Hotel time · {data.timeZone}</p>
      <p>{data.validId ? "Bring a valid government-issued ID to Front Desk." : "Check with Front Desk about arrival documents."}</p>
      <button className="sg-button" onClick={() => show("directions")}><Navigation size={17} aria-hidden />Get directions</button>
    </>;
    case "facilities": return <>
      {data.demo && <p className="sg-alert">Demo information. Confirm facilities with Front Desk.</p>}
      <div className="sg-list">
        {breakfast && <EventRow label="Breakfast" icon={Coffee} text={breakfast.label} onClick={() => show("breakfast")} />}
        {data.facilities.map(item => <FacilityRow key={item.id} facility={item} show={show} />)}
      </div>
      {!data.facilities.length && <p>Facility information is unavailable.</p>}
      <p>Ask Front Desk for hours not listed.</p>{contact}
    </>;
    case "rules": return <>
      <h3>On the property</h3>
      <p>{data.pets ? "Pets are welcome under the hotel’s guidelines." : "Pets are not permitted."} {data.smoking ? "Ask Front Desk about designated smoking areas." : "Smoking is not permitted."}</p>
      <p>Room preferences and special requests need hotel confirmation.</p>
      <h3>Payments &amp; changes</h3>
      <p>Balance and incidentals due {data.due.toLowerCase()}. See your reservation for saved terms, refund rules and cancellation deadlines.</p>
      <ReservationLink data={data}>{stay ? "Stay details" : "Manage reservations"}</ReservationLink>
    </>;
    case "transportation": return <>
      <Photo photo={images.directions} />
      <p>{active ? "Arrange a ride for your stay or check your pickup and driver details." : "A confirmed or current stay is needed for a new ride."}</p>
      {ride}
    </>;
    case "contact": return <>{children}</>;
  }
}

export function StayGuide({ data: snapshot, initialDate, initialDetail, children }: {
  data: GuideData; initialDate?: string; initialDetail?: GuideSection; children: ReactNode;
}) {
  const router = useRouter();
  const [localTime, setLocalTime] = useState<string>();
  const data = localTime ? { ...snapshot, clock: localTime } : snapshot;
  const dates = guideDates(data.stay, data.today);
  const [date, setDate] = useState(initialDate && dates.includes(initialDate) ? initialDate : dates[0] ?? data.today);
  const [history, setHistory] = useState<Section[]>(initialDetail ? [initialDetail] : []);
  const current = history.at(-1);
  const show: Show = section => setHistory(items => [...items, section]);
  const screen = { data, date, show };
  function close() {
    setHistory([]);
    if (initialDetail) {
      const url = new URL(window.location.href);
      url.searchParams.delete("detail");
      window.history.replaceState(null, "", url);
    }
  }
  // Tick locally. Only a hotel day rollover needs fresh server dates.
  useEffect(() => {
    const clock = new Intl.DateTimeFormat("en-GB", { timeZone: data.timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    const calendar = new Intl.DateTimeFormat("en-CA", { timeZone: data.timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
    const tick = () => {
      if (document.visibilityState !== "visible") return;
      const now = new Date();
      if (calendar.format(now) !== data.today) router.refresh();
      else setLocalTime(clock.format(now));
    };
    const timer = window.setInterval(tick, 60_000);
    document.addEventListener("visibilitychange", tick);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", tick); };
  }, [data.timeZone, data.today, router]);
  return <div className="sg-page">
    <header className="sg-top">
      <div><h1>Stay guide</h1>
        <span className="sg-sub"><Clock3 size={15} aria-hidden />{formatStayDay(data.today)} · {guideTime(data.clock)} {data.timeZone.split("/").at(-1)?.replaceAll("_", " ")}</span>
      </div>
      <div className="sg-actions">
        <button className="sg-button" onClick={() => show("directions")}><Navigation size={17} aria-hidden />Directions</button>
        <Link className="sg-button" href="/account/help"><CircleHelp size={17} aria-hidden />Help</Link>
      </div>
    </header>
    {data.stays.length > 1 && <label className="sg-switch">Stay
      <select value={data.stay?.id} onChange={event => router.replace("/account/stay-guide?reservation=" + encodeURIComponent(event.target.value))}>
        {data.stays.map(item => <option key={item.id} value={item.id}>{item.room} · {formatStayDate(item.from)} · {item.reference}</option>)}
      </select>
    </label>}
    {(data.stayUnavailable || !data.dining || data.stay?.mealUnavailable) && <div className="sg-alert" role="status">
      {data.stayUnavailable ? "Stay details are unavailable." : data.stay?.mealUnavailable ? "Breakfast passes are unavailable." : "Facility information is unavailable."}
      <button className="sg-button" onClick={() => router.refresh()}><RefreshCw size={15} aria-hidden />Try again</button>
    </div>}
    <div className="sg-today">
      <Lead {...screen} />
      <section className="sg-agenda" aria-label="Daily guide">
        {dates.length ? <SlidingRail role="group" aria-label="Stay date" className="sg-days" active={date} scrollControls>
          {dates.map((item, i) => <button key={item} aria-pressed={item === date} onClick={() => setDate(item)} title={formatStayDate(item)}>
            {item === data.today ? "Today" : !i ? "Arrival" : formatStayDay(item).replace(",", "")}
          </button>)}
        </SlidingRail> : <h2>Hotel hours</h2>}
        <Agenda {...screen} />
      </section>
    </div>
    <nav className="sg-links" aria-label="Hotel information">
      {shortcuts.map(([id, Icon]) => <button key={id} onClick={() => show(id)}><Icon size={18} aria-hidden />
        <span>{labels[id]}</span><ChevronRight size={16} aria-hidden /></button>)}
    </nav>
    {data.demo && <p className="sg-disclosure">Demo hotel information and illustrative photos. Check your reservation for included services.</p>}
    {current && <Modal key={typeof current === "object" ? current.id : current} isOpen
      title={typeof current === "object" ? current.name : labels[current]} onClose={close}
      className="sg-modal" size="sm" focusableBody>
      <div className="sg-detail">
        {history.length > 1 && <button className="sg-back" onClick={() => setHistory(items => items.slice(0, -1))}>
          <ArrowLeft size={16} aria-hidden />Back
        </button>}
        <GuideDetails {...screen} section={current}>{children}</GuideDetails>
      </div>
    </Modal>}
  </div>;
}
