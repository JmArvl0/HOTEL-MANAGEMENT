import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { ArrowLeft, ChevronRight, Clock3, Download, Coffee } from "lucide-react";
import { requireCustomerSession } from "@/lib/customer-auth";
import { breakfastDayLabel } from "@/lib/breakfast";
import { canShowBreakfastPass, getGuestBreakfast } from "@/lib/breakfast-server";
import { displayTime } from "@/lib/hotel-policy";
import "@/components/customer/breakfast-pass.css";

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
  return <div className="breakfast-page">
    <nav aria-label="Reservation navigation">
      <Link href="/account"><ArrowLeft size={16} aria-hidden />My Stay</Link>
      <Link href="/my-reservations">My Reservations</Link>
      <Link href={stayUrl}>Stay details<ChevronRight size={16} aria-hidden /></Link>
    </nav>
    <article className="breakfast-ticket">
      <header className="breakfast-ticket-header">
        <h1>Breakfast pass</h1>
        {meal && <div>
          <span><Coffee size={18} aria-hidden />{meal.venue}</span>
          <span><Clock3 size={18} aria-hidden />{displayTime(meal.start)} – {displayTime(meal.end)} hotel time</span>
        </div>}
      </header>
      <div className="breakfast-ticket-body">
        {!booking ? <p role="status">Passes are temporarily unavailable. <Link href={stayUrl + "/breakfast"}>Try again</Link> or <Link href="/account/help#front-desk">contact Front Desk</Link>.</p>
          : !meal || !day ? <p>No breakfast pass is available for this reservation.</p> : <>
          {days.length > 1 && <nav className="breakfast-day-nav" aria-label="Breakfast date">
            {days.map(item => <Link key={item.service_date} prefetch={false} href={`${stayUrl}/breakfast?date=${item.service_date}`}
              aria-current={day.service_date === item.service_date ? "date" : undefined}>{breakfastDayLabel(item.service_date)}</Link>)}
          </nav>}
          <section className="breakfast-day">
            <div>
              <h2>{breakfastDayLabel(day.service_date)}</h2>
              <p>{room ? `Room ${room} · ` : ""}Breakfast for {day.allowance} {day.allowance === 1 ? "guest" : "guests"}</p>
              <p className="breakfast-count">{day.used} of {day.allowance} used · {day.allowance - day.used} remaining</p>
              {qr ? <p className="breakfast-help">Show this pass during breakfast on the selected date. Staff check the remaining servings at the door.</p>
                : <p>{day.used >= day.allowance ? "All breakfasts for this date have been served." : <>This pass is unavailable. <Link href="/account/help#front-desk">Contact Front Desk</Link>.</>}</p>}
            </div>
            {qr && <div className="breakfast-download">
              <Image className="breakfast-qr" src={qr} alt={`Breakfast QR for ${breakfastDayLabel(day.service_date)}`} width={216} height={216} unoptimized />
              <a className="btn" href={`/api/account/reservations/${encodeURIComponent(id)}/breakfast/${day.service_date}`} download><Download size={17} aria-hidden />Download pass image</a>
              <details><summary>Show pass code for manual entry</summary><p className="breakfast-help">{day.pass_code}</p></details>
            </div>}
          </section>
        </>}
      </div>
    </article>
  </div>;
}
