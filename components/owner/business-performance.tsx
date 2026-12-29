import { useId, useState, type ReactNode } from "react";
import { BedDouble, CalendarDays, ChartNoAxesCombined, CircleDollarSign, Info, KeyRound } from "lucide-react";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { HavenSelect } from "@/components/ui/haven-select";
import type { BusinessPerformance, Compared, PeriodView, Totals } from "@/lib/analytics/performance";
import { difference, hotelDate, pesos, points, shortDate, signed } from "./executive-display";
import { RevenueExplorer } from "./revenue-explorer";
import styles from "./business-performance.module.css";

type Props = { lead?: ReactNode; data: BusinessPerformance; updated?: string; onOpen: (tab: "revenue" | "occupancy") => void };
type Metric = "revenue" | "occupancy" | "adr" | "revpar";
const metrics = [
  { key: "revenue", title: "Room revenue", icon: CircleDollarSign, hint: "Agreed room prices, including VAT and service charge." },
  { key: "occupancy", title: "Booked occupancy", icon: BedDouble, hint: "Room nights sold divided by active room nights." },
  { key: "adr", title: "Average daily rate", icon: KeyRound, hint: "Room revenue divided by room nights sold." },
  { key: "revpar", title: "RevPAR", icon: ChartNoAxesCombined, hint: "Revenue per available room. Room revenue divided by active room nights." },
] as const;

function figure(key: Metric, totals: Totals | null) {
  const value = totals?.[key];
  return value == null ? "No data" : key === "occupancy" ? value + "%" : pesos(value);
}

function Change({ value, base, label, rate = false, lowerBetter = false }: {
  value: number | null; base: number | null; label: string; rate?: boolean; lowerBetter?: boolean;
}) {
  if (value == null || base == null) return <small>No data {label}</small>;
  const delta = rate ? points(value, base) : base ? Math.round((value - base) / Math.abs(base) * 1000) / 10 : null;
  const sign = Math.sign(delta ?? value);
  const text = delta == null ? value ? "From ₱0" : "No change" : signed(delta) + (rate ? " pp" : "%");
  return <small><b data-change={sign === 0 ? "flat" : (sign > 0) !== lowerBetter ? "good" : "watch"}>{text}</b> {label}</small>;
}

function MetricCards({ compared, period }: { compared: Compared; period: string }) {
  const id = useId();
  const [index, setIndex] = useState("0");
  const { current, previous } = compared;
  const prior = previous[Number(index)];
  const base = prior.totals;
  const label = "vs " + prior.label.replace(/^Same (night|days) /, "");
  return <>
    <div className={styles.compare}>
      <span>{period} · {current.roomsSold} of {current.available} room nights sold</span>
      <div>Compare with <HavenSelect ariaLabel="Comparison period" value={index} onChange={setIndex}
        options={previous.map((item, i) => ({ label: item.label, value: String(i) }))} /></div>
    </div>
    <div className={styles.metrics}>
      {metrics.map(({ key, title, icon: Icon, hint }) => {
        const popover = id + key;
        return <article key={key}>
          <button type="button" className={styles.metric} popoverTarget={popover} aria-describedby={popover + "-value"} aria-label={title + " details"}>
            <span><Icon size={18} aria-hidden />{title}<Info size={15} aria-hidden /></span>
            <strong id={popover + "-value"}>{figure(key, current)}</strong>
            <Change value={current[key]} base={base?.[key] ?? null} rate={key === "occupancy"} label={label} />
          </button>
          <div popover="auto" id={popover} className={styles.popup} aria-label={title + " comparison"}>
            <h2>{title}</h2><p>{hint}</p>
            <div className="he-pair">{period}<b>{figure(key, current)}</b></div>
            <div className="he-pair">{prior.label}<b>{figure(key, base)}</b></div>
            <div className="he-pair">Difference<b>{difference(current[key], base?.[key] ?? null, key === "occupancy")}</b></div>
            <button type="button" className="si-button" popoverTarget={popover} popoverTargetAction="hide">Close</button>
          </div>
        </article>;
      })}
    </div>
  </>;
}

function Ahead({ books, open }: { books: BusinessPerformance["onTheBooks"]; open: () => void }) {
  return <section className={"si-box " + styles.ahead}>
    <header><CalendarDays size={18} aria-hidden /><h2>Next 30 nights</h2></header>
    <small>{hotelDate(books.from)} – {hotelDate(books.through)}</small>
    <div className={styles.booked}><small>Room revenue already booked</small><strong>{pesos(books.revenue)}</strong></div>
    <div className="he-pair">Room nights sold<b>{books.roomsSold.toLocaleString("en-PH")} of {books.available.toLocaleString("en-PH")}</b></div>
    <div className="he-pair">Booked occupancy<b>{figure("occupancy", books)}</b></div>
    <div className="he-pair">Average daily rate<b>{figure("adr", books)}</b></div>
    <button type="button" className="si-button" onClick={open}>Revenue Forecast</button>
  </section>;
}

function Channels({ period }: { period: PeriodView }) {
  const [focus, choose] = useState("");
  const { sources } = period;
  const selected = sources.find(row => row.source === focus) ?? sources[0];
  const hasRevenue = sources.some(source => source.revenue > 0);
  return <section className="si-box">
    <header className="si-heading"><h2>Booking sources</h2><small>Revenue share · Bookings made in period</small></header>
    <div className={styles.sources}>
      {selected ? <>
        {sources.map(row => <button type="button" key={row.source} aria-pressed={selected === row} onClick={() => choose(row.source)}>
          <span>{row.source}</span>
          <i aria-hidden><i style={{ width: Math.max(0, Math.min(100, row.share)) + "%" }} /></i>
          <b>{hasRevenue ? row.share + "%" : "—"}</b>
        </button>)}
        <div className="he-pair" aria-live="polite"><span>{selected.source} · {selected.bookings} of {period.sourceBookings} bookings</span><b>{pesos(selected.revenue, true)}</b></div>
        {!hasRevenue && <small>No revenue recorded for these bookings.</small>}
        {!sources.some(row => /ota|agoda|booking\.com|expedia|airbnb/i.test(row.source)) && <small>Online travel agencies are not recorded as a source for this period.</small>}
      </> : <small>No eligible bookings recorded in this period.</small>}
    </div>
  </section>;
}

function Losses({ losses, open }: { losses: PeriodView["losses"]; open: () => void }) {
  const { current, previous } = losses;
  return <section className="si-box">
    <header className="si-heading"><h2>Cancellations &amp; no-shows</h2><small>Arrivals due in period</small></header>
    {current.bookings ? <div className={styles.losses}>
      {(["cancelled", "noShow"] as const).map(key => {
        const rate = Math.round(current[key] / current.bookings * 1000) / 10;
        const then = previous?.bookings ? Math.round(previous[key] / previous.bookings * 1000) / 10 : null;
        return <div key={key}><span>{key === "cancelled" ? "Cancelled" : "No-show"}</span>
          <strong>{rate}%</strong>
          <Change value={rate} base={then} label="vs previous" rate lowerBetter />
          <small>{current[key]} of {current.bookings} bookings</small>
        </div>;
      })}
    </div> : <p className="he-message">No recorded bookings due to arrive in this period.</p>}
    <footer className={styles.footer}><small>pp = percentage points</small>
      <button type="button" className="si-button" onClick={open}>Cancellation forecast</button>
    </footer>
  </section>;
}

export function BusinessPerformanceView({ data, onOpen, updated, lead }: Props) {
  const [month, setMonth] = useState(false);
  const [days, setDays] = useState<PeriodView["days"]>(30);
  const period = data.periods.find(item => item.days === days) ?? data.periods[0];
  const range = month ? shortDate(data.today.slice(0, 8) + "01") + " – " + hotelDate(data.today) : hotelDate(data.today);
  const chart = period && <div className="he-revenue">
    <div className="he-title"><h2>Completed nights</h2>
      <SlidingRail active={String(days)} role="group" aria-label="Period for revenue, bookings and cancellations" scrollControls>
        {data.periods.map(item => <button key={item.days} type="button" aria-pressed={period === item} onClick={() => setDays(item.days)}>Last {item.days} days</button>)}
      </SlidingRail>
    </div>
    <RevenueExplorer period={period} key={period.days} />
  </div>;
  return <>
    {lead && chart ? <div className="dash-pair he-lead">{lead}{chart}</div> : lead || chart}
    <section className={styles.performance} aria-label="Business performance">
      <div className="he-title"><div><h2>Business performance</h2>{updated && <small>Updated {updated}</small>}</div>
        <SlidingRail active={String(month)} role="group" aria-label="Show figures for">
          <button type="button" aria-pressed={!month} onClick={() => setMonth(false)}>Tonight</button>
          <button type="button" aria-pressed={month} onClick={() => setMonth(true)}>This month</button>
        </SlidingRail>
      </div>
      <MetricCards key={String(month)} compared={month ? data.monthToDate : data.tonight} period={range} />
      {data.withoutNightlyPrice > 0 && <small>Nightly revenue uses an even split of the stay total for {data.withoutNightlyPrice} older {data.withoutNightlyPrice === 1 ? "booking" : "bookings"} without nightly prices.</small>}
    </section>
    <div className={period ? "he-halves" : "he-split"}>
      {period ? <Channels period={period}/> : <p className="si-box he-message">Revenue history unavailable.</p>}
      <Ahead books={data.onTheBooks} open={() => onOpen("revenue")} />
    </div>
    {period && <Losses losses={period.losses} open={() => onOpen("occupancy")} />}
  </>;
}
