import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { ArrowLeft, ChevronRight, Clock3, Coffee, Download, MapPinned, QrCode } from "lucide-react";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { requireCustomerSession } from "@/lib/customer-auth";
import { breakfastDayLabel } from "@/lib/breakfast";
import { canShowBreakfastPass, getGuestBreakfast } from "@/lib/breakfast-server";
import { displayTime } from "@/lib/hotel-policy";
import "@/components/customer/breakfast-pass.css";

const dateTab = new Intl.DateTimeFormat("en-PH", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

export default async function BreakfastPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ date?: string }> }) {
  const [session, { id }, { date }] = await Promise.all([requireCustomerSession(), params, searchParams]);
  const booking = await getGuestBreakfast(session.user.id, id).catch(() => undefined);
  if (booking === null) notFound();
  const stayUrl = `/my-reservations/${encodeURIComponent(id)}`;
  const meal = booking?.snapshot;
  const days = booking?.days ?? [];
  const stay = booking?.stay;
  const eligible = (day: (typeof days)[number]) => Boolean(meal && stay && day.used < day.allowance
    && canShowBreakfastPass(stay, day.service_date, meal.timezone, meal.end));
  const day = days.find(item => item.service_date === date) ?? days.find(eligible) ?? days.at(-1);
  const qr = day && eligible(day) ? await QRCode.toDataURL(day.pass_code, { width: 360, margin: 4 }) : null;
  const room = stay?.status === "checked_in" || stay?.status === "checked_out" ? stay.room_number : null;
  const guide = new URLSearchParams({ reservation: id });
  if (day) guide.set("date", day.service_date);
  return <div className="breakfast-page">
    <nav aria-label="Reservation navigation">
      <Link href={stayUrl}><ArrowLeft size={16} aria-hidden />Stay details</Link>
      <Link href="/account">My Stay</Link>
      <Link href="/my-reservations">My Reservations<ChevronRight size={16} aria-hidden /></Link>
    </nav>
    <header className="breakfast-heading">
      <h1>Breakfast pass</h1>
      {stay && (stay.status === "checked_in" || stay.status === "confirmed") &&
        <Link href={`/account/stay-guide?${guide}`} prefetch={false}><MapPinned size={17} aria-hidden />Stay guide</Link>}
    </header>
    <article className="breakfast-ticket">
      {!booking ? <div className="breakfast-empty" role="status">
        <p>Breakfast passes couldn’t load.</p>
        <Link href={stayUrl + "/breakfast" + (date ? "?date=" + encodeURIComponent(date) : "")}>Try again</Link>
        <Link href="/account/help#front-desk">Contact Front Desk</Link>
      </div> : !meal || !day ? <div className="breakfast-empty">
        <p>No breakfast pass is available for this reservation.</p>
        <Link href="/account/help#front-desk">Contact Front Desk</Link>
      </div> : <>
        {days.length > 1 && <nav className="breakfast-picker" aria-label="Breakfast date">
          <SlidingRail active={day.service_date} scrollControls className="breakfast-dates">
            {days.map(item => <Link key={item.service_date} prefetch={false} scroll={false}
              href={`${stayUrl}/breakfast?date=${item.service_date}`}
              aria-current={day.service_date === item.service_date ? "page" : undefined}>
              {dateTab.format(new Date(item.service_date + "T00:00:00Z"))}
            </Link>)}
          </SlidingRail>
        </nav>}
        <section className="breakfast-day" aria-label={breakfastDayLabel(day.service_date)}>
          <div className="breakfast-venue">
            <span><Coffee size={19} aria-hidden />{meal.venue}</span>
            <h2><time dateTime={day.service_date}>{breakfastDayLabel(day.service_date)}</time></h2>
            <p><Clock3 size={16} aria-hidden />{displayTime(meal.start)} – {displayTime(meal.end)} hotel time</p>
            <div className="breakfast-count" aria-live="polite">
              {qr ? <strong>{day.allowance - day.used} of {day.allowance} remaining</strong>
                : <strong>{day.used >= day.allowance ? "All breakfasts served" : "Pass unavailable"}</strong>}
              <p>{room ? `Room ${room} · ` : ""}Breakfast for {day.allowance} {day.allowance === 1 ? "guest" : "guests"} · {day.used} used</p>
            </div>
            {qr ? <p className="breakfast-hint">Show the QR code at breakfast on this date.</p> :
              <Link href="/account/help#front-desk">Contact Front Desk<ChevronRight size={16} aria-hidden /></Link>}
          </div>
          {qr && <div className="breakfast-download">
            <Image className="breakfast-qr" src={qr} alt={`Breakfast QR for ${breakfastDayLabel(day.service_date)}`} width={224} height={224} unoptimized />
            <details key={day.service_date}>
              <summary><QrCode size={16} aria-hidden />Show pass code</summary>
              <code>{day.pass_code}</code>
            </details>
            <a href={`/api/account/reservations/${encodeURIComponent(id)}/breakfast/${day.service_date}`} download><Download size={17} aria-hidden />Download pass image</a>
          </div>}
        </section>
      </>}
    </article>
  </div>;
}
