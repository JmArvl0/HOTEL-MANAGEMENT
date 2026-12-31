"use client";

import { useId, useState, type ReactNode } from "react";
import { ArrowRight, BedDouble, Check, CheckCircle2, ChevronLeft, ChevronRight, Clock3, Columns2, Layers, Search } from "lucide-react";
import { RoomTypeBadge } from "./RoomTypeBadge";
import { SlidingRail } from "./sliding-rail";
import "./room-picker.css";

export type RoomChoice = {
  number: string;
  type: string;
  floor?: unknown;
  id?: string;
  colorKey?: string | null;
  readyNow?: boolean;
  housekeeping?: string;
};

type RoomPickerProps = {
  rooms: RoomChoice[];
  selected: string;
  onSelect: (number: string) => void;
  currentRoom?: string;
  currentType?: string;
  currentFloor?: unknown;
  disabled?: boolean;
  compact?: boolean;
  candidate?: boolean;
  label?: string;
  arrival?: { preferredRoom: string; roomIssue?: string };
  summary?: ReactNode;
};

export function RoomArt({ suite = false, night = false }: { suite?: boolean; night?: boolean }){
 return <svg aria-hidden className="roompick-art" viewBox="0 0 270 132" fill="none">
 <path fill={night?"#19535a":"#d2e5e1"} d="M12 113V25h239v88z"/>
 <path fill={night?"#367175":"#f7e7c5"} d="M15 25h97v88H15z"/>
 <circle fill={night?"#f3c786":"#eba55a"} cx="77" cy="49" r="15"/>
 <path fill={night?"#0c4141":"#528782"} d="M22 96V61h23v26h11V72h22v11h5V56h17v40z"/>
 <path d="M58 25v76M23 64h78" stroke="#fff8e7" strokeWidth="3"/>
 <path fill={night?"#14383e":"#187169"} d="M14 23h25l-7 53 8 37H14zm70 0h29v90H84l9-37z"/>
 <path d="M13 23H115" stroke="#945935" strokeWidth="3"/>
 <path fill="#996746" d="M115 47h120v60H115z"/>
 <path fill="#d09861" d="M115 54h120v47H115z"/>
 <path fill="#fdfaf1" d="m137 61 31 1 5 20-41-2zm43 1 33-1 5 20-41 1z"/>
 <path fill="#6b4533" d="M103 91h129v29H103z"/>
 <path fill="#fffff8" d="m121 74 102 1 13 24v13H97V98z"/>
 <path fill="#abcac3" d="M97 99h139v13H97z"/>
 <path fill={suite?"#c4783d":"#0d695e"} d="m107 87 123 1 6 11v9H97v-9z"/>
 <path d="M99 101h135M115 40h120" stroke="#f4ca81" strokeWidth="2"/>
 <path fill="#764831" d="M228 90h30v30h-30zM68 90h32v30H68z"/>
 <path d="M243 90V69M84 90V69" stroke="#784e37" strokeWidth="3"/>
 <path fill="#ffe3a4" d="m236 54 13 .5 7 17h-27zM77 54h14l6 17H71z"/>
 <path d="M15 120h246" stroke={night?"#d4ece3":"#4c7574"} strokeWidth="2" strokeLinecap="round"/>
 {suite&&<><path d="M8 103q0-20 12-20h32q14 0 12 20v15H8z" fill="#b76140"/><path fill="#e6a270" d="M13 101h45v11H13z"/><path fill="#fae1ac" d="m21 88 17-2 2 14-16 1z"/></>}
 </svg>
}
function Door({active}: { active: boolean }){
 return <svg className="roompick-door" viewBox="0 0 38 50" aria-hidden>
 <path d="M4 46V3h29v43M0 46h38" stroke="currentColor" strokeWidth="1.7" fill="none"/>
 <path d={active?"M7 6h23l-6 39H7z":"M7 6h23v39H7z"} fill={active?"#efbb7e":"#9ccbc0"}/>
 <path d="M11 12h14M12 15h12" stroke="#175755" />
 <path d="M21 27h6" stroke="#134344" strokeWidth="2.3" strokeLinecap="round"/>
 </svg>
}

export function roomFloor(floor: unknown) {
  const level = String(floor ?? "").trim();
  return level ? `Floor ${level}` : "Floor unspecified";
}

function groupByFloor(rooms: RoomChoice[]) {
  const groups = new Map<string, RoomChoice[]>();
  for (const room of rooms) {
    const floor = roomFloor(room.floor);
    if (!groups.has(floor)) groups.set(floor, []);
    groups.get(floor)!.push(room);
  }
  return Array.from(groups.entries());
}

function roomStatus(room: RoomChoice, candidate: boolean, blocked: boolean) {
  if (room.readyNow === false) return room.housekeeping === "dirty" ? "Needs cleaning" : "Not ready yet";
  if (blocked) return "Recheck room";
  return candidate ? "Candidate" : "Ready";
}

/** The inventory and the selected room belong to the caller. Filtering only affects browsing. */
export function RoomPicker({
  rooms, selected, onSelect, currentRoom, currentType, currentFloor,
  disabled = false, compact = false, candidate = false, label = "Available rooms", arrival, summary,
}: RoomPickerProps) {
  const name = useId();
  const [view, switchView] = useState<"floors" | "compare">("floors");
  const [query, search] = useState("");
  const [floor, filter] = useState("");
  const [expanded, expand] = useState(false);
  const selectedRoom = rooms.find(room => room.number === selected);
  const floors = [...new Set(rooms.map(room => roomFloor(room.floor)))];
  const activeFloor = floors.includes(floor) ? floor : "";
  const term = query.trim().toLowerCase();
  const filtered = rooms.filter(room => (!activeFloor || roomFloor(room.floor) === activeFloor) &&
    `Room ${room.number} ${roomFloor(room.floor)} ${room.type}`.toLowerCase().includes(term));
  const waiting = filtered.filter(room => room.readyNow === false);
  const ready = filtered.filter(room => room.readyNow !== false);
  const forcedOpen = !ready.length || waiting.some(room => room.number === selected);
  const showWaiting = expanded || forcedOpen;
  const visible = showWaiting ? [...ready, ...waiting] : ready;
  const index = visible.findIndex(room => room.number === selected);
  const isBlocked = Boolean(arrival?.roomIssue);
  const multipleTypes = rooms.some(room => rooms[0].type !== room.type);

  function move(delta: number) {
    if (!visible.length) return;
    const next = index < 0 ? (delta < 0 ? visible.length - 1 : 0) : (index + delta + visible.length) % visible.length;
    onSelect(visible[next].number);
  }

  function tiles(options: RoomChoice[]) {
    return groupByFloor(options).map(([level, list]) => <section className="roompick-floor" key={level}>
      <div className="roompick-level"><Layers size={16} aria-hidden />{level}</div>
      <div className="roompick-tiles">
        {list.map(room => {
          const checked = room.number === selected;
          const designation = arrival && (room.number === currentRoom ? "Assigned room" :
            room.number === arrival.preferredRoom ? "Suggested room" : "");
          const status = roomStatus(room, candidate, checked && isBlocked);
          const needsCare = room.readyNow === false || (checked && isBlocked);
          return <label key={room.id || room.number} className="roompick-tile" data-wait={needsCare}>
            <input name={name} type="radio" checked={checked} value={room.number} disabled={disabled}
              aria-label={[`Room ${room.number}`, designation, room.type, level, status].filter(Boolean).join(", ")}
              onChange={() => onSelect(room.number)} />
            <span className="roompick-number"><Door active={checked} />
              <strong>{arrival ? `Room ${room.number}` : room.number}</strong>
            </span>
            {checked && <Check className="roompick-check" size={15} aria-hidden />}
            {(multipleTypes || !summary && !compact) && <RoomTypeBadge name={room.type} colorKey={room.colorKey} />}
            {designation && <small>{designation}</small>}
            {(arrival || needsCare) && <span className="roompick-state">
              {needsCare ? <Clock3 size={14} aria-hidden /> : <CheckCircle2 size={14} aria-hidden />}{status}
            </span>}
          </label>;
        })}
      </div>
    </section>);
  }

  const clear = <button type="button" className="roompick-link" onClick={() => { search(""); filter(""); }}>Clear filters</button>;
  const previousFloor = currentFloor ?? rooms.find(room => room.number === currentRoom)?.floor;
  const status = selectedRoom && roomStatus(selectedRoom, candidate, isBlocked);
  return <div className="roompick-picker" data-compact={compact}>
    <div className="roompick-bar">
      <SlidingRail active={view} role="group" aria-label="Room view" className="roompick-rail">
        <button type="button" aria-pressed={view === "floors"} onClick={() => switchView("floors")}><Layers size={16} aria-hidden />Floors</button>
        <button type="button" aria-pressed={view === "compare"} onClick={() => switchView("compare")}><Columns2 size={16} aria-hidden />Compare</button>
      </SlidingRail>
      {view === "compare" && summary}
    </div>
    <div className="roompick-body" data-split={view === "floors" && !compact && !!summary && !!selectedRoom}>
      <div className="roompick-browser">
        <div className="roompick-filters">
          <label><Search aria-hidden size={17}/><input aria-label="Search eligible rooms" type="search" value={query}
            placeholder="Room or floor" onChange={event => search(event.target.value)} /></label>
          <select aria-label="Floor" value={activeFloor} onChange={event => filter(event.target.value)}>
            <option value="">All floors</option>
            {floors.map(level => <option key={level} value={level}>{level}</option>)}
          </select>
        </div>
        {selectedRoom && index === -1 && <div className="roompick-filter-note" role="status">
          Room {selected} is still selected. {filtered.length > 0 && clear}
        </div>}
        {!filtered.length ? <div className="roompick-empty" role="status">
          {rooms.length ? <>No matching rooms. {clear}</> : "No eligible rooms."}
        </div> : <>
          {view === "floors" ? <div className="roompick-groups" role="radiogroup" aria-label={label} aria-busy={disabled}>
            {tiles(ready)}
            {!!waiting.length && <button type="button" className="roompick-link" aria-expanded={showWaiting}
              disabled={disabled || forcedOpen} onClick={() => expand(!expanded)}>
              <Clock3 size={16} aria-hidden/>Awaiting room care ({waiting.length})<ChevronRight size={16} aria-hidden />
            </button>}
            {showWaiting && tiles(waiting)}
          </div> : <div className="roompick-compare">
            <section className="roompick-wing">
              <div className="roompick-caption"><span><BedDouble size={16} aria-hidden />{currentRoom ? "Current" : "Booked type"}</span>
                {currentRoom && previousFloor != null && <span>{roomFloor(previousFloor)}</span>}
              </div>
              <RoomArt night />
              <strong>{currentRoom ? `Room ${currentRoom}` : "No room yet"}</strong>
              {currentType && <span>{currentType}</span>}
            </section>
            <section className="roompick-wing" data-wait={isBlocked || selectedRoom?.readyNow === false}>
              <div className="roompick-caption">
                <span>{status === "Ready" ? <CheckCircle2 size={16} aria-hidden /> : <BedDouble size={16} aria-hidden />}{status || "Choose room"}</span>
                {selectedRoom && <span>{roomFloor(selectedRoom.floor)}</span>}
              </div>
              <RoomArt />
              <strong aria-live="polite">{selectedRoom ? `Room ${selectedRoom.number}` : "Not selected"}</strong>
              {selectedRoom && <span>{selectedRoom.type}</span>}
              <div className="roompick-choose">
                <button type="button" disabled={disabled || visible.length === 1 && index === 0} aria-label="Previous room" onClick={() => move(-1)}><ChevronLeft size={18} aria-hidden /></button>
                <select aria-label="Choose room" disabled={disabled} value={selectedRoom?.number ?? ""} onChange={event => onSelect(event.target.value)}>
                  {!selectedRoom && <option value="" disabled>Choose room</option>}
                  {selectedRoom && index === -1 && <option value={selected}>{selected}</option>}
                  {visible.map(room => <option key={room.number} value={room.number}>Room {room.number}{room.readyNow === false ? " · " + roomStatus(room, candidate, false) : ""}</option>)}
                </select>
                <button type="button" disabled={disabled || visible.length === 1 && index === 0} aria-label="Next room" onClick={() => move(1)}><ChevronRight size={18} aria-hidden /></button>
              </div>
            </section>
            <span className="roompick-arrow"><ArrowRight size={20} aria-hidden /></span>
          </div>}
        </>}
      </div>
      {view === "floors" && !compact && summary && selectedRoom && <aside className="roompick-card" aria-live="polite">
        <RoomKey room={selectedRoom} />
        <div className="roompick-facts">
          {summary}
          <RoomChange from={currentRoom} to={selected} />
          <span className="roompick-state"><CheckCircle2 size={16} aria-hidden />{candidate ? status : "Ready for the stay"}</span>
        </div>
      </aside>}
    </div>
  </div>;
}

export function RoomKey({ room }: { room: RoomChoice }) {
  return <div className="roompick-key">
    <div><small>{roomFloor(room.floor)}</small><strong>{room.number}</strong><b>{room.type}</b></div>
    <RoomArt night />
  </div>;
}

export function RoomChange({ from, to }: { from?: string; to: string }) {
  return <div className="roompick-change">
    <span><small>Current</small><strong>{from ? `Room ${from}` : "Unassigned"}</strong></span>
    <ArrowRight size={18} aria-hidden />
    <span><small>Selected</small><strong>Room {to}</strong></span>
  </div>;
}
