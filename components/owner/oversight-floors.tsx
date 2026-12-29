import { useMemo, useState } from "react";
import { BedDouble, Brush, CalendarCheck, Check, ChevronRight, DoorClosed, Layers, TriangleAlert } from "lucide-react";
import { SlidingRail } from "@/components/ui/sliding-rail";
import type { ReviewItem } from "@/lib/owner-oversight";

type Context = {
  linked: Map<string, ReviewItem[]>;
  review: (row: ReviewItem) => void;
};
const order = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
const floorOf = (room: ReviewItem) => String(room.floor ?? "").trim();
const labelOf = (floor: string) => floor ? "Floor " + floor : "No floor set";
const roomName = (room: ReviewItem) => "Room " + room.room;
const associated = (room: ReviewItem, linked: Context["linked"]) =>
  room.roomId ? (linked.get(room.roomId) ?? []).filter(item => item.queue !== "rooms") : [];

function byFloor(rooms: ReviewItem[]) {
  const floors = new Map<string, ReviewItem[]>();
  for (const room of rooms) {
    const floor = floorOf(room);
    if (!floors.has(floor)) floors.set(floor, []);
    floors.get(floor)!.push(room);
  }
  return [...floors].sort(([a], [b]) => Number(!a) - Number(!b) || order.compare(a, b))
    .map(([floor, group]) => ({ floor, rooms: group.sort((a, b) => order.compare(a.room ?? "", b.room ?? "")) }));
}

// Only a linked room from the current board can establish a floor, including floor zero.
export function DepartmentFloors({ rows, linked, review, name }: Context & { rows: ReviewItem[]; name: string }) {
  const [all, expand] = useState(false);
  const groups = useMemo(() => {
    const rooms = new Map<string, ReviewItem>();
    const flagged = new Set<string>();
    for (const item of rows) {
      if (!item.roomId) continue;
      if (item.attention) flagged.add(item.roomId);
      if (rooms.has(item.roomId)) continue;
      const room = linked.get(item.roomId)?.find(record => record.queue === "rooms");
      if (room) rooms.set(item.roomId, room);
    }
    return { floors: byFloor([...rooms.values()]), flagged };
  }, [rows, linked]);
  if (!groups.floors.length) return null;
  return <section className="si-box ho-team-floors" aria-label={name + " rooms with open work"}>
    <div className="ho-floor-title"><Layers size={18} aria-hidden /><h2>Rooms with open work</h2>
      <small>{name}</small></div>
    {(all ? groups.floors : groups.floors.slice(0, 4)).map(({ floor, rooms }) =>
      <div key={floor} className="ho-floor-row" role="group" aria-label={labelOf(floor)}>
        <span className="ho-floor-label">{labelOf(floor)}</span>
        <div className="ho-chips">{rooms.map(room => {
          const attention = room.blocked || !!(room.roomId && groups.flagged.has(room.roomId));
          const Icon = attention ? TriangleAlert : BedDouble;
          return <button key={room.id} className="ho-room-link" type="button" data-alert={attention}
            aria-label={roomName(room) + (attention ? " · Needs attention" : "")} onClick={() => review(room)}>
            <Icon size={16} aria-hidden />{roomName(room)}<ChevronRight size={15} aria-hidden />
          </button>;
        })}</div>
      </div>)}
    {groups.floors.length > 4 && <button type="button" className="si-link" aria-expanded={all} onClick={() => expand(!all)}>
      {all ? "Show fewer floors" : "Show all " + groups.floors.length + " floors"}
    </button>}
  </section>;
}

const stateIcons = { Blocked: DoorClosed, Occupied: BedDouble, Ready: Check, Reserved: CalendarCheck, "Room care": Brush, Review: TriangleAlert };
export const roomState = (room: ReviewItem): keyof typeof stateIcons => room.blocked ? "Blocked" : room.occupied || room.status === "occupied" ? "Occupied" : room.ready ? "Ready"
  : room.status === "reserved" ? "Reserved" : room.status === "dirty" ? "Room care" : "Review";

export function OversightFloors({ linked, review, rooms, active, select }: Context & {
  rooms: ReviewItem[]; active: ReviewItem; select: (row: ReviewItem) => void;
}) {
  const floors = useMemo(() => byFloor(rooms), [rooms]);
  const current = floors.find(group => group.floor === floorOf(active)) ?? floors[0];
  const cells = current.rooms.map(room => {
    const work = associated(room, linked);
    return { room, state: roomState(room), work, alert: work.some(item => item.attention) };
  });
  const tasks = cells.flatMap(cell => cell.work).sort((a, b) =>
    Number(!!b.critical) - Number(!!a.critical) || Number(b.attention) - Number(a.attention));
  const upper = Math.ceil(cells.length / 2);
  const change = (value: string) => {
    // The board's ranked order is independent of the physical order of the room buttons.
    const target = rooms.find(room => floorOf(room) === value);
    if (target) select(target);
  };
  return <section className="si-box ho-floor-map" aria-label="Rooms by floor">
    <div className="ho-floor-head">
      <h2>Room impact</h2>
      <SlidingRail active={current.floor} role="group" aria-label="Floor" scrollControls>
        {floors.map(({ floor }) => <button type="button" key={floor} aria-pressed={floor === current.floor}
          onClick={() => change(floor)}>{labelOf(floor)}</button>)}
      </SlidingRail>
    </div>
    <div className="ho-diagram">
      {[cells.slice(0, upper), cells.slice(upper)].map((bank, i) => bank.length > 0 && <div key={i} className="ho-bank">
        {i === 1 && <div className="ho-corridor" aria-hidden><Layers size={15} /><span>{labelOf(current.floor)}</span></div>}
        <div className="ho-cells" style={{ "--columns": Math.min(5, upper) } as React.CSSProperties}>
          {bank.map(({ room, state, alert }) => {
            const Icon = stateIcons[state];
            const selected = room.roomId === active.roomId;
            return <button key={room.id} type="button" className="ho-map-room" data-state={state} aria-pressed={selected}
              aria-label={[roomName(room), state, alert && "Needs attention"].filter(Boolean).join(" · ")}
              onClick={event => {
                select(room);
                const width = event.currentTarget.closest(".ho")?.clientWidth;
                if (selected || (width && width <= 810)) review(room);
              }}>
              <Icon size={18} aria-hidden /><strong>{room.room}</strong><span>{state}</span>
              {alert && <TriangleAlert size={15} className="ho-marker" aria-hidden />}
            </button>;
          })}
        </div>
      </div>)}
    </div>
    <div className="ho-legend">
      {Object.keys(stateIcons).map(state => {
        const count = cells.filter(cell => cell.state === state).length;
        return count > 0 && <span key={state}>{count} {state.toLowerCase()}</span>;
      })}
      {cells.some(cell => cell.alert) && <span><TriangleAlert size={14} aria-hidden />Needs attention</span>}
    </div>
    {tasks.length > 0 && <FloorWork key={current.floor} tasks={tasks} review={review} />}
  </section>;
}

function FloorWork({ tasks, review }: Pick<Context, "review"> & { tasks: ReviewItem[] }) {
  const [all, expand] = useState(false);
  const limit = 4;
  return <div className="ho-floor-work">
    <h3>Open work on this floor</h3>
    {(all ? tasks : tasks.slice(0, limit)).map(item => <button key={item.id} type="button" onClick={() => review(item)}>
      <span><strong>{item.title.replaceAll("_", " ")}</strong><small>{roomName(item)} · {item.status.replaceAll("_", " ")}</small></span>
      {item.attention && <TriangleAlert size={16} aria-label="Needs attention" />}<ChevronRight size={17} aria-hidden />
    </button>)}
    {tasks.length > limit && <button className="si-link" type="button" aria-expanded={all} onClick={() => expand(!all)}>
      {all ? "Show less" : "Show all " + tasks.length + " items"}
    </button>}
  </div>;
}
