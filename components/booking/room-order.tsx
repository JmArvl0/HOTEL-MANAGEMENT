"use client";

import { useState, type ReactNode } from "react";
import { ArrowDownUp, ChevronDown } from "lucide-react";

type RoomOption = { price: number; capacity: number; soldOut: boolean; card: ReactNode };

/** Reorder the existing server-rendered cards without re-fetching inventory or losing stay links. */
export function RoomOrder({ options, summary }: { options: RoomOption[]; summary: string }) {
  const [order, setOrder] = useState("lowest");
  const sorted = [...options].sort((a, b) => {
    if (a.soldOut !== b.soldOut) return a.soldOut ? 1 : -1;
    if (order === "capacity") return b.capacity - a.capacity || a.price - b.price;
    return order === "highest" ? b.price - a.price : a.price - b.price;
  });

  return <>
    <div className="booking-results__head">
      <span className="booking-results__count">{summary}</span>
      {options.length > 1 && <label className="room-sort">
        <ArrowDownUp size={15} aria-hidden="true" />
        <select aria-label="Sort rooms by" value={order} onChange={event => setOrder(event.target.value)}>
          <option value="lowest">Lowest price first</option>
          <option value="highest">Highest price first</option>
          <option value="capacity">Most guests first</option>
        </select>
        <ChevronDown size={15} aria-hidden="true" />
      </label>}
    </div>
    <div className="availability-grid">{sorted.map(option => option.card)}</div>
  </>;
}
