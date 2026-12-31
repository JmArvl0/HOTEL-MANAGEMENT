"use client";

import { LayoutGrid, Map, Search, X } from "lucide-react";
import { SlidingRail } from "@/components/ui/sliding-rail";
import styles from "./linked-rooms.module.css";

export const matchesRoom = (query: string, ...fields: (string | number | null)[]) => {
  const values = fields.join(" ").toLowerCase();
  return query.toLowerCase().trim().split(/\s+/).every(word => values.includes(word));
};

export function GroupRoomTools({ floorPlan, setFloorPlan, search, setSearch, placeholder }: {
  floorPlan: boolean; setFloorPlan: (next: boolean) => void;
  search: string; setSearch: (next: string) => void; placeholder: string;
}) {
  return <div className={styles.tools}>
    <label className={styles.find}>
      <Search aria-hidden size={17} />
      <input type="search" autoComplete="off" value={search} aria-label="Find a room" placeholder={placeholder}
        onChange={event => setSearch(event.target.value)} onKeyDown={event => {
          if (event.key === "Enter") event.preventDefault();
          if (event.key === "Escape" && search) {
            event.preventDefault();
            event.stopPropagation();
            setSearch("");
          }
        }} />
    </label>
    <SlidingRail data-layout-switch className={styles.rail} role="group" aria-label="Room layout" active={floorPlan ? "floor" : "board"}>
      <button type="button" aria-pressed={!floorPlan} onClick={() => setFloorPlan(false)}><LayoutGrid size={16} aria-hidden />Board</button>
      <button type="button" aria-pressed={floorPlan} onClick={() => setFloorPlan(true)}><Map size={16} aria-hidden />Floor plan</button>
    </SlidingRail>
  </div>;
}

export function NoMatchingRooms({ clear }: { clear: () => void }) {
  return <div className={styles.empty}><span role="status">No matching rooms</span>
    <button type="button" onClick={clear}><X size={16} aria-hidden/>Clear filters</button>
  </div>;
}

/** A room type symbol, not a surveyed layout. Floor and number always come from the hotel. */
export function RoomDiagram({ type }: { type: string }) {
  const twin = /twin/i.test(type);
  return <svg viewBox="0 0 186 99" aria-hidden className={styles.diagram} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
    <path strokeWidth="3" d="M104 95H4V4h178v91h-56M135 95V64m0-18V4"/>
    <path d="M104 95V73a22 22 0 0 1 22 22M135 46a18 18 0 0 1 18 18h-18M9 10h20v8H9zM9 80h20v9H9z"/>
    {(twin ? [20, 52] : [25]).map(y => <g key={y} transform={`translate(10 ${y})`}>
      <rect width="58" height={twin ? 26 : 48} rx="3" fill="currentColor" fillOpacity=".09"/>
      <rect x="4" y="4" width="9" height="18" rx="3"/>
      {!twin && <rect x="4" y="26" width="9" height="18" rx="3"/>}
      <path d={twin ? "M18 0v26m6 0V0" : "M18 0v48m6 0V0"}/>
    </g>)}
    <rect x="142" y="10" width="34" height="22" rx="4"/><circle cx="169" cy="21" r="2"/>
    <rect x="161" y="46" width="14" height="19" rx="6"/><rect x="141" y="72" width="35" height="17" rx="2"/>
    <rect x="90" y="10" width="35" height="10" rx="2"/><circle cx="107" cy="27" r="6"/>
    {/suite/i.test(type) ? <><rect x="82" y="48" width="43" height="17" rx="5"/><rect x="84" y="69" width="16" height="12" rx="2"/></>
      : <><circle cx="106" cy="60" r="11"/><rect transform="rotate(-28 86 70)" x="80" y="60" width="13" height="16" rx="4"/></>}
  </svg>;
}
