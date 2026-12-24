import type { CSSProperties } from "react";
import { Check, Droplets, KeyRound, Lightbulb, Snowflake, Wifi, Wrench, type LucideIcon } from "lucide-react";
import { isWaiting, placeOf, STATUS_TEXT, whyNow, type Repair, type RepairImpact } from "@/lib/repairs";

const ICONS: [RegExp, LucideIcon][] = [
  [/\b(plumb\w*|water|leak\w*|drain\w*|shower|sink|tap|faucet|toilet)\b/, Droplets], [/\b(air ?con\w*|air conditioning|ac|hvac|cooling)\b/, Snowflake],
  [/\b(electric\w*|lights?|lighting|bulbs?|lamps?|power)\b/, Lightbulb], [/\b(locks?|keys?|key ?cards?)\b/, KeyRound], [/\b(wi-?fi|internet|network|tv|television)\b/, Wifi],
];
function iconFor(order: Repair) {
  const match = (text: string | null) => ICONS.find(([words]) => words.test(text?.toLowerCase() ?? ""))?.[1];
  return match(order.category) ?? match(order.issue) ?? Wrench;
}
const KEY = [["bad", "Guest arriving, room blocked or serious problem"], ["warn", "Guest in the room"], ["calm", "No guest affected"], ["hold", "On hold"], ["fixed", "Fixed, not closed"]] as const;
// Map.groupBy is missing on phones older than 2024.
function groupBy<T, K>(list: T[], key: (item: T) => K) {
  const groups = new Map<K, T[]>();
  for (const item of list) { const id = key(item), group = groups.get(id); if (group) group.push(item); else groups.set(id, [item]); }
  return groups;
}
const count = (total: number) => total ? `${total} ${total === 1 ? "repair" : "repairs"}` : "Clear";

/** The hotel floor by floor. `orders` holds the open repairs, most urgent first. */
export function RepairMap({ orders, rooms, facts, onOpen, onList }: {
  orders: Repair[]; rooms: { number: string; floor: number }[]; facts: Map<string, RepairImpact> | null; onOpen: (order: Repair) => void; onList: (room: string) => void;
}) {
  const known = new Set(rooms.map(room => room.number));
  const inRoom = groupBy(orders.filter(order => order.room_number && known.has(order.room_number)), order => order.room_number!);
  // Lobbies, equipment and rooms that left the register still need a place on the map.
  const elsewhere = groupBy(orders.filter(order => !order.room_number || !known.has(order.room_number)), placeOf);
  const floors = [...groupBy(rooms, room => room.floor)].sort(([a], [b]) => b - a);
  // Every floor uses the same columns, so rooms line up from one floor to the next.
  const columns = { "--widest": Math.max(8, ...floors.map(([, list]) => list.length)) } as CSSProperties;
  const look = (order: Repair) => ({ tone: whyNow(order, facts?.get(order.id)).tone ?? "calm", state: order.status === "resolved" ? "fixed" : isWaiting(order) ? "hold" : undefined });
  const used = new Set(orders.flatMap(order => { const { tone, state } = look(order); return state === "fixed" ? [state] : state ? [state, tone] : [tone]; }));
  const words = (order: Repair) => `${order.issue}. ${whyNow(order, facts?.get(order.id)).text}. ${STATUS_TEXT[order.status]}`;

  return <section className="si-box hr-map" aria-label="Repairs by floor">
    <header><h2>Where the work is</h2><p className="gv-muted">Pick a room to see its repair. Plain rooms have nothing open.</p></header>
    <ul>{floors.map(([floor, list]) => { const total = list.reduce((sum, room) => sum + (inRoom.get(room.number)?.length ?? 0), 0);
      return <li key={floor} data-clear={!total || undefined}><div className="hr-floor"><strong>Floor {floor}</strong><small>{count(total)}</small></div>
        <div className="hr-rooms" style={columns}>{list.map(({ number }) => { const here = inRoom.get(number); if (!here) return <span key={number} aria-hidden="true">{number}</span>;
          const { tone, state } = look(here[0]), Icon = state === "fixed" ? Check : iconFor(here[0]);
          return <button key={number} data-key={tone} data-state={state} aria-label={here.length > 1 ? `Room ${number}, ${count(here.length)}. First: ${words(here[0])}` : `Room ${number}: ${words(here[0])}`} onClick={() => here.length > 1 ? onList(number) : onOpen(here[0])}>
            <Icon size={18} aria-hidden /><b>{number}</b>{here.length > 1 && <i aria-hidden="true">{here.length}</i>}</button>; })}</div></li>; })}
      {[...elsewhere].map(([place, list]) => <li key={place}><div className="hr-floor"><strong>{place}</strong><small>{count(list.length)}</small></div>
        <div className="hr-places">{list.map(order => { const { tone, state } = look(order), Icon = state === "fixed" ? Check : iconFor(order);
          return <button key={order.id} data-key={tone} data-state={state} aria-label={`${place}: ${words(order)}`} onClick={() => onOpen(order)}><Icon size={18} aria-hidden /><b>{order.issue}</b></button>; })}</div></li>)}</ul>
    {used.size > 0 && <ul className="hr-key" aria-label="Colors">{KEY.filter(([key]) => used.has(key)).map(([key, label]) => <li key={key} data-key={key}>{key === "calm" && !facts ? "Guests not checked" : label}</li>)}</ul>}
  </section>;
}
