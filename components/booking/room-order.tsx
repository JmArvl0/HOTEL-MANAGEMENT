"use client";

import { useState, type ReactNode } from "react";
import { ArrowDownUp, ChevronDown } from "lucide-react";

type RoomOption = { price: number; capacity: number; soldOut: boolean; beds?: string; card: ReactNode };

/** Bed family from the catalog's bed text ("1 king bed", "2 twin beds"), for the bed filter. */
export function bedKind(beds: string | undefined): string {
  const text = (beds ?? "").toLowerCase();
  if (/king/.test(text)) return "King";
  if (/queen/.test(text)) return "Queen";
  if (/twin|single/.test(text)) return "Twin";
  if (/double/.test(text)) return "Double";
  return "Other";
}

/** Reorder and filter the existing server-rendered cards without re-fetching inventory or losing
 *  stay links. On phones the bar sticks under the site header so sorting stays in reach. */
export function RoomOrder({ options, summary }: { options: RoomOption[]; summary: string }) {
  const [order, setOrder] = useState("lowest");
  const [bed, setBed] = useState("all");
  const [hideSoldOut, setHideSoldOut] = useState(false);
  const kinds = [...new Set(options.map(option => bedKind(option.beds)))].filter(kind => kind !== "Other").sort();
  const anySoldOut = options.some(option => option.soldOut);
  const visible = options.filter(option => (bed === "all" || bedKind(option.beds) === bed) && !(hideSoldOut && option.soldOut));
  const sorted = [...visible].sort((a, b) => {
    if (a.soldOut !== b.soldOut) return a.soldOut ? 1 : -1;
    if (order === "capacity") return b.capacity - a.capacity || a.price - b.price;
    return order === "highest" ? b.price - a.price : a.price - b.price;
  });
  const filtered = bed !== "all" || hideSoldOut;
  const clear = () => { setBed("all"); setHideSoldOut(false); };

  return <>
    <div className="booking-results__head booking-results__bar">
      <span className="booking-results__count" aria-live="polite">{filtered ? `${visible.length} of ${options.length} room types shown` : summary}</span>
      {options.length > 1 && <label className="room-sort">
        <ArrowDownUp size={15} aria-hidden="true" />
        <select aria-label="Sort rooms by" value={order} onChange={event => setOrder(event.target.value)}>
          <option value="lowest">Lowest price first</option>
          <option value="highest">Highest price first</option>
          <option value="capacity">Most guests first</option>
        </select>
        <ChevronDown size={15} aria-hidden="true" />
      </label>}
      {(kinds.length > 1 || anySoldOut) && <div className="room-filters" role="group" aria-label="Filter rooms">
        {kinds.length > 1 && <>
          <button type="button" aria-pressed={bed === "all"} onClick={() => setBed("all")}>All beds</button>
          {kinds.map(kind => <button key={kind} type="button" aria-pressed={bed === kind} onClick={() => setBed(current => current === kind ? "all" : kind)}>{kind}</button>)}
        </>}
        {anySoldOut && <button type="button" aria-pressed={hideSoldOut} onClick={() => setHideSoldOut(value => !value)}>Available only</button>}
      </div>}
    </div>
    {sorted.length ? <div className="availability-grid">{sorted.map(option => option.card)}</div>
      : <div className="booking-empty" role="status"><h2>No rooms match these filters</h2><p>Your dates and guests are kept.</p>
        <div className="room-actions"><button type="button" className="btn btn-soft" onClick={clear}>Clear filters</button></div></div>}
  </>;
}
