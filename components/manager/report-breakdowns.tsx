import { useRef, useState } from "react";
import { BedDouble, ChevronRight, Clock3, Gauge, Wrench } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { MIN_MATCHED_PAIRS } from "@/lib/analytics/evaluation";
import { fmt, money, period, scope, type Filters, type Snapshot } from "./report-display";

const percent = (part: number, total: number) => total ? fmt(part / total * 100, "%") : "—";
const columns = { type: "Room type", bookedNights: "Booked nights", pricedNights: "Priced nights", roomAccrual: "Room accrual", adr: "ADR" };
type Key = keyof typeof columns;
const keys = Object.keys(columns) as Key[];

function RoomTypes({ data }: { data: Snapshot }) {
  const [sort, setSort] = useState<{ key: Key; asc: boolean }>({ key: "roomAccrual", asc: false });
  const rows = [...data.byRoomType].sort((a, b) => {
    const left = a[sort.key], right = b[sort.key];
    if (left === null || right === null) return Number(left === null) - Number(right === null);
    const order = typeof left === "string" ? left.localeCompare(String(right)) : left - Number(right);
    return order * (sort.asc ? 1 : -1);
  });
  if (!rows.length) return <p>{data.current.closedDays ? "No booked room-nights on saved audit dates in this selection." : "Room types are unavailable without saved night audits."}</p>;
  return <>
    <p>{data.current.closedDays} of {data.current.expected} nights audited. Rooms use the current reservation type and frozen rates. A dash means unavailable. Historical supply by type is unavailable.</p>
    <div className="hr-table hr-types">
      <table aria-label="Room type performance"><thead><tr>{keys.map(key => <th key={key} scope="col"
        aria-sort={sort.key !== key ? "none" : sort.asc ? "ascending" : "descending"}>
        <button onClick={() => setSort({ key, asc: sort.key === key ? !sort.asc : key === "type" })}>
          {columns[key]}{sort.key === key ? sort.asc ? " ↑" : " ↓" : ""}</button>
      </th>)}</tr></thead>
        <tbody>{rows.map(row => <tr key={row.type}><th scope="row">{row.type}</th><td>{row.bookedNights}</td><td>{row.pricedNights}</td>
          <td>{money(row.roomAccrual)}</td><td>{money(row.adr)}</td></tr>)}</tbody>
      </table>
    </div>
    <div className="hr-mobile">{rows.map(row => <details key={row.type}><summary>{row.type} · {money(row.roomAccrual)}</summary>
      <dl><div><dt>Booked nights</dt><dd>{row.bookedNights}</dd></div><div><dt>Priced nights</dt><dd>{row.pricedNights}</dd></div>
        <div><dt>ADR</dt><dd>{money(row.adr)}</dd></div></dl>
    </details>)}</div>
  </>;
}

function Bookings({ data, applied }: { data: Snapshot; applied: Filters }) {
  const b = data.booking;
  return <>
    <p>{scope(applied)} · Filters apply only to bookings and rooms.</p>
    <div className="hr-pair">
      <dl>
        <div><dt>Created reservations</dt><dd>{b.count}</dd></div>
        <div><dt>Cancellation rate<small>{b.cancelled} of {b.count} created in this period</small></dt><dd>{percent(b.cancelled, b.count)}</dd></div>
        <div><dt>No-show rate<small>{b.noShows} of {b.arrivalCount} arrivals with observed outcomes</small></dt><dd>{percent(b.noShows, b.arrivalCount)}</dd></div>
        <div><dt>Median lead time</dt><dd>{fmt(b.leadDays, " days")}</dd></div>
        <div><dt>Average actual stay<small>{b.stayCount} checked-out stays with recorded arrival</small></dt><dd>{fmt(b.stayNights, " nights")}</dd></div>
      </dl>
      <div><h3>Booking sources</h3>
        {b.sources.length ? b.sources.map(([name, count]) => <div className="hr-source" key={name}>
          <div className="hr-row"><span>{name}</span><strong>{count} · {percent(count, b.count)}</strong></div>
          <div aria-hidden="true"><i style={{ width: count / b.count * 100 + "%" }} /></div>
        </div>) : <p>No reservations created for these filters.</p>}
      </div>
    </div>
    <h3>Room type performance</h3><RoomTypes data={data} />
  </>;
}

type Props = {
  updating: boolean; data: Snapshot; applied: Filters; printing: boolean; filters: () => void;
  maintenance: () => void; accuracy: (button: HTMLElement | null) => void;
};
export function ReportBreakdowns({ updating, data, applied, printing, filters, maintenance, accuracy }: Props) {
  const [selected, select] = useState<number>();
  const trigger = useRef<HTMLButtonElement | null>(null);
  const { service: s, forecast: f } = data;
  const enough = f.observations >= MIN_MATCHED_PAIRS && f.meanError !== null && f.baselineError !== null;
  const items = [
    { title: "Bookings & rooms", hint: applied.roomType || applied.source ? scope(applied) : "Sources and room types",
      icon: BedDouble, action: "Change filters", run: filters, body: () => <Bookings data={data} applied={applied} /> },
    { title: "Service", icon: Clock3, hint: s.turnaround === null ? "Service turnaround" : fmt(s.turnaround, " min to room ready"),
      body: () => <>
      <p>Hotel-wide averages exclude incomplete timestamps.</p>
      <dl>
        <div><dt>Checkout to room ready<small>{s.readyCount} linked checkouts ready in this period, including inspection</small></dt><dd>{fmt(s.turnaround, " min")}</dd></div>
        <div><dt>First response<small>{s.responseCount} of {s.requestsOpened} requests with a recorded start</small></dt><dd>{fmt(s.firstResponse, " min")}</dd></div>
        <div><dt>Guest request completion<small>{s.completionCount} of {s.requestsOpened} opened requests completed by period end</small></dt><dd>{fmt(s.completion, " min")}</dd></div>
      </dl>
      {!s.readyCount && !s.responseCount && !s.completionCount && <p>No traceable service times in this period.</p>}
    </> },
    { title: "Maintenance", icon: Wrench, hint: data.recurring.length + (data.recurring.length === 1 ? " repeat issue" : " repeat issues"),
      action: "Review current maintenance", run: maintenance, body: () => <>
      <p>Repeated work orders by issue and location.</p>
      {data.recurring.length ? <ol>{data.recurring.map((row, i) => <li key={i}><div className="hr-row">
        <span>{row.category.replaceAll("_", " ")} · {row.location}</span><strong>{row.count} orders</strong>
      </div></li>)}</ol> : <p>No repeated room or asset issues recorded.</p>}
    </> },
    { title: "Forecast accuracy", icon: Gauge, hint: enough ? fmt(f.meanError, " pp average error") : "Occupancy forecast",
      action: "View forecast accuracy", run: accuracy, body: () => <>
      <p>1 day ahead · {f.observations} matched forecasts{f.model && " · " + f.model}</p>
      {enough ? <>
        <p>Average absolute error in percentage points (pp). Lower is closer to recorded occupancy.</p>
        <dl><div><dt>HAVEN</dt><dd>{fmt(f.meanError, " pp")}</dd></div>
          <div><dt>7-day average</dt><dd>{fmt(f.baselineError, " pp")}</dd></div></dl>
      </> : <p>Comparison unavailable. At least {MIN_MATCHED_PAIRS} matched days with both estimates and a recorded outcome are required.</p>}
    </> },
  ];
  const current = selected === undefined ? undefined : items[selected];
  return <>
    <div className="hr-links hr-screen" role="group" aria-label="Report breakdown">
      {items.map(({ title, hint, icon: Icon }, i) =>
        <button key={title} className="si-box" aria-label={title} aria-haspopup="dialog"
          onClick={event => { trigger.current = event.currentTarget; select(i); }}>
          <Icon size={19} /><span><strong>{title}</strong><small>{hint}</small></span><ChevronRight size={16} />
        </button>)}
    </div>
    {printing && <div className="hr-print">{items.map(item => <div className="hr-piece" key={item.title}><h2>{item.title}</h2>{item.body()}</div>)}</div>}
    {current && <Modal isOpen title={current.title} className="hr-dialog" returnFocusRef={trigger} onClose={() => select(undefined)}
      size={selected === 0 ? "xl" : "md"} description={period(data.range)}
      footer={current.action && <button className="btn btn-primary" disabled={updating}
        onClick={() => { select(undefined); current.run?.(trigger.current); }}>{current.action}</button>}>
      <div className="hr-piece">{current.body()}</div>
    </Modal>}
  </>;
}
