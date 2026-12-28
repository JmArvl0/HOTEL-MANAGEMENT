import { useState } from "react";
import { BedDouble, Layers, LockKeyhole, TriangleAlert, Droplets, KeyRound, Lightbulb, Snowflake, Wifi, Wrench, type LucideIcon } from "lucide-react";
import { blocksRoom, isCritical, isWaiting, placeOf, STATUS_TEXT, whyNow, type Repair, type RepairImpact } from "@/lib/repairs";

const ICONS: [RegExp, LucideIcon][] = [
  [/\b(plumb\w*|water|leak\w*|drain\w*|shower|sink|tap|faucet|toilet)\b/, Droplets], [/\b(air ?con\w*|air conditioning|ac|hvac|cooling)\b/, Snowflake],
  [/\b(electric\w*|lights?|lighting|bulbs?|lamps?|power)\b/, Lightbulb], [/\b(locks?|keys?|key ?cards?)\b/, KeyRound], [/\b(wi-?fi|internet|network|tv|television)\b/, Wifi],
];
export function iconFor(order: Repair) {
  const match = (text: string | null) => ICONS.find(([words]) => words.test(text?.toLowerCase() ?? ""))?.[1];
  return match(order.category) ?? match(order.issue) ?? Wrench;
}
// Map.groupBy is missing on phones older than 2024.
function groupBy<T, K>(list: T[], key: (item: T) => K) {
  const groups = new Map<K, T[]>();
  for (const item of list) { const id = key(item), group = groups.get(id); if (group) group.push(item); else groups.set(id, [item]); }
  return groups;
}
const count = (total: number) => total ? `${total} ${total === 1 ? "repair" : "repairs"}` : "Clear";

/** The hotel floor by floor. `orders` holds the open repairs, most urgent first. */
export function RepairMap({ orders, rooms, facts, onOpen, onList, filtered }: {
  orders: Repair[]; filtered: boolean; rooms: { number: string; floor: number }[]; facts: Map<string, RepairImpact> | null; onOpen: (order: Repair) => void; onList: (room: string) => void;
}) {
  const known = new Set(rooms.map(room => room.number));
  const inRoom = groupBy(orders.filter(order => order.room_number && known.has(order.room_number)), order => order.room_number!);
  // Lobbies, equipment and rooms that left the register still need a place on the map.
  const elsewhere = groupBy(orders.filter(order => !order.room_number || !known.has(order.room_number)), placeOf);
  const floors = [...groupBy(rooms, room => room.floor)].sort(([a], [b]) => b - a);
  const [workOnly, setWorkOnly] = useState(false);
  const critical = orders.find(isCritical);
  const words = (order: Repair) => `${order.issue}. ${whyNow(order, facts?.get(order.id)).text}. ${STATUS_TEXT[order.status]}`;
  const tone = (o: Repair) => blocksRoom(o) || isCritical(o) ? "red" : isWaiting(o) ? "amber" : ["completed", "resolved"].includes(o.status) ? "green" : "blue";
  return <section className="si-box rd-map" aria-label="Repairs by floor">
    <header><h2>Room map</h2>
      {!filtered && <label><input type="checkbox" checked={workOnly} onChange={e => setWorkOnly(e.target.checked)} />Only repairs</label>}
    </header>
    {!facts && !rooms.length && <p>Floor information unavailable. Repairs are listed by location.</p>}
    {critical && <button className="rd-hot" type="button" onClick={() => onOpen(critical)}>
      <span className="rd-tag" data-color="red"><TriangleAlert size={14} aria-hidden />Critical</span>
      <strong>{placeOf(critical)} · {critical.issue}</strong><small>{whyNow(critical, facts?.get(critical.id)).text}</small>
    </button>}
    {floors.map(([floor, list]) => {
      const roomsHere = workOnly || filtered ? list.filter(room => inRoom.has(room.number)) : list;
      if (!roomsHere.length) return null;
      return <div className="rd-deck" key={floor}><h3><Layers size={16} aria-hidden />Floor {floor}</h3>
        <div className="rd-rooms">{roomsHere.map(({ number }) => {
          const here = inRoom.get(number);
          if (!here) return <span key={number} className="rd-tile" aria-label={`Room ${number}, no open repairs`}><strong>{number}</strong><BedDouble size={20} aria-hidden /></span>;
          const order = here[0], Icon = iconFor(order);
          const blocked = here.some(blocksRoom);
          return <button key={number} type="button" className="rd-tile" data-color={blocked ? "red" : tone(order)}
            aria-label={here.length > 1 ? `Room ${number}, ${count(here.length)}. First: ${words(order)}` : `Room ${number}: ${words(order)}`}
            onClick={() => here.length > 1 ? onList(number) : onOpen(order)}>
            <span className="rd-between"><strong>{number}</strong><Icon size={16} aria-hidden /></span>
            <span className="rd-issue">{order.issue}</span>
            <small>{blocked && <LockKeyhole size={13} aria-label="Room blocked" />}{here.length > 1 ? count(here.length) : blocked ? "Blocked" : STATUS_TEXT[order.status]}</small>
          </button>;
        })}</div>
      </div>;
    })}
    {elsewhere.size > 0 && <div className="rd-deck"><h3>Other locations</h3><div className="rd-elsewhere">{[...elsewhere].flatMap(([place, list]) => list.map(order => {
      const Icon = iconFor(order);
      return <button type="button" key={order.id} className="rd-hot" onClick={() => onOpen(order)} aria-label={`${place}: ${words(order)}`}>
        <Icon size={19} aria-hidden /><strong>{place}</strong><span>{order.issue}</span><span className="rd-tag" data-color={tone(order)}>{STATUS_TEXT[order.status]}</span>
      </button>;
    }))}</div></div>}
    {workOnly && !orders.length && <p>No open repairs</p>}
  </section>;
}
