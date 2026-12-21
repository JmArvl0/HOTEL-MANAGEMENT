import { useState } from "react";
import { MIN_MATCHED_PAIRS } from "@/lib/analytics/evaluation";
import { fmt, money, scope, type Filters, type Snapshot } from "./report-display";

const percent = (part: number, total: number) => total ? fmt(part / total * 100, "%") : "—";
const sections = ["Bookings & rooms", "Service", "Maintenance", "Forecast accuracy"];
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
    <p>Current reservation type · {data.current.closedDays}/{data.current.expected} nights audited. ADR uses frozen rates. A dash marks unavailable amounts. Historical supply by type is unavailable.</p>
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
    <h2>Bookings &amp; rooms</h2><p>{scope(applied)} · Filters apply only to this section.</p>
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
  updating: boolean; data: Snapshot; applied: Filters; section: string; select: (name: string) => void;
  maintenance: () => void; accuracy: () => void;
};
export function ReportBreakdowns({ updating, data, applied, section, select, maintenance, accuracy }: Props) {
  const { service: s, forecast: f } = data;
  const enough = f.observations >= MIN_MATCHED_PAIRS && f.meanError !== null && f.baselineError !== null;
  return <>
    <div className="hr-switch hr-screen" role="group" aria-label="Report breakdown">
      {sections.map(name => <button key={name} aria-pressed={section === name} onClick={() => select(name)}>{name}</button>)}
    </div>
    <div className="hr-piece" hidden={section !== sections[0]}><Bookings data={data} applied={applied} /></div>
    <div className="hr-piece" hidden={section !== sections[1]}>
      <h2>Service turnaround</h2><p>Average elapsed time · Hotel-wide · Missing timestamps are excluded.</p>
      <dl>
        <div><dt>Checkout to housekeeping ready<small>{s.readyCount} linked checkouts ready in this period, including required inspection</small></dt><dd>{fmt(s.turnaround, " min")}</dd></div>
        <div><dt>First recorded department start<small>{s.responseCount} of {s.requestsOpened} requests opened</small></dt><dd>{fmt(s.firstResponse, " min")}</dd></div>
        <div><dt>Guest request completion<small>{s.completionCount} of {s.requestsOpened} opened requests completed by period end</small></dt><dd>{fmt(s.completion, " min")}</dd></div>
      </dl>
      {!s.readyCount && !s.responseCount && !s.completionCount && <p>No traceable service times in this period.</p>}
    </div>
    <div className="hr-piece" hidden={section !== sections[2]}>
      <div className="hr-row"><h2>Repeat maintenance</h2><button className="si-button hr-screen" onClick={maintenance}>Review current maintenance</button></div>
      <p>Work orders recorded in this period, grouped by issue and location across the hotel.</p>
      {data.recurring.length ? <ol>{data.recurring.map((row, i) => <li key={i}><div className="hr-row">
        <span>{row.category.replaceAll("_", " ")} · {row.location}</span><strong>{row.count} orders</strong>
      </div></li>)}</ol> : <p>No repeated room or asset issues recorded.</p>}
    </div>
    <div className="hr-piece" hidden={section !== sections[3]}>
      <div className="hr-row"><h2>Occupancy forecast accuracy</h2><button className="si-button hr-screen" disabled={updating} onClick={accuracy}>View forecast accuracy</button></div>
      <p>1 day ahead · {f.observations} matched forecasts{f.model && " · " + f.model}</p>
      {enough ? <>
        <p>Average absolute error in percentage points (pp). Lower is closer to recorded occupancy.</p>
        <dl><div><dt>HAVEN</dt><dd>{fmt(f.meanError, " pp")}</dd></div>
          <div><dt>7-day average</dt><dd>{fmt(f.baselineError, " pp")}</dd></div></dl>
      </> : <p>Comparison unavailable. At least {MIN_MATCHED_PAIRS} matched days with both estimates and a recorded outcome are required.</p>}
    </div>
  </>;
}
