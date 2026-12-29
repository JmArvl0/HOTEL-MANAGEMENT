import { useMemo, useState } from "react";
import { BedDouble, Building2, DoorClosed, Layers, LockKeyhole, Plus, RefreshCw } from "lucide-react";
import { ModuleSummaryCards } from "@/components/manager/module-summary-cards";
import { HavenSearchInput } from "@/components/ui/haven-data-controls";
import { HavenSelect } from "@/components/ui/haven-select";
import "@/components/manager/staff-inbox.css";
import "./spaces.css";

type Space = { id: string; number?: unknown; type?: unknown; wing?: unknown; floor?: unknown;
  administrative_designation?: unknown; administratively_active?: unknown; status?: unknown;
  housekeeping?: unknown; commitments?: number; deactivation_reason?: string | null };
const label = (value: unknown) => String(value ?? "Unknown").replaceAll("_"," ");
export const protectedRoom = (room: Space) => Number(room.commitments) > 0 || room.status === "occupied" || room.status === "reserved";
const order = new Intl.Collator(undefined, { numeric: true });
const choices = (rooms: Space[], key: "type" | "wing" | "floor") =>
  [...new Set(rooms.map(room => String(room[key] ?? "")).filter(Boolean))].sort(order.compare);

export function RoomsView<T extends Space>({ rows, configure, add, refresh, openTypes, embedded = false, initialType, roomInfo }: {
  embedded?: boolean; initialType?: string; roomInfo?: (room: T) => React.ReactNode;
  rows: T[]; configure: (room: T) => void; add?: () => void; refresh?: () => void; openTypes?: () => void;
}) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [type, setType] = useState(initialType ?? "");
  const [wing, setWing] = useState("");
  const [floor, setFloor] = useState("");
  const { types, wings, floors, inactive } = useMemo(() => ({
    types: choices(rows,"type"), wings: choices(rows,"wing"), floors: choices(rows,"floor"),
    inactive: rows.filter(room => !room.administratively_active).length,
  }), [rows]);
  const grouped = useMemo(() => {
    const query = search.trim().toLowerCase();
    const groups = new Map<string,T[]>();
    for (const room of rows) {
      if ((status && (status === "active") !== !!room.administratively_active) ||
          (type && type !== room.type) || (wing && wing !== room.wing) || (floor && floor !== String(room.floor))) continue;
      if (query && ![room.number, room.type, room.wing, room.administrative_designation, room.status, room.housekeeping, room.floor]
        .join(" ").replaceAll("_"," ").toLowerCase().includes(query)) continue;
      const level = label(room.floor);
      const list = groups.get(level) ?? [];
      list.push(room);
      groups.set(level,list);
    }
    return [...groups].sort(([a],[b]) => order.compare(a,b)).map(([level,list]) => ({
      level, list: list.sort((a,b) => order.compare(String(a.number),String(b.number))),
    }));
  },[rows,status,search,type,wing,floor]);
  const total = grouped.reduce((sum, group) => sum + group.list.length, 0);
  const clear = () => { setStatus(""); setType(""); setWing(""); setFloor(""); setSearch(""); };
  const options = (all: string, values: string[]) => [{ value:"", label:all }, ...values.map(value => ({ value, label:label(value) }))];
  return <div className="si-workspace hs-directory">
    {!embedded && <><header className="si-title">
      <div><small>Hotel configuration · Physical rooms</small><h1>Haven Spaces</h1></div>
      <div className="si-actions">
        {refresh && <button className="si-button" onClick={refresh}><RefreshCw size={15}/>Refresh</button>}
        {openTypes && <button className="si-button" onClick={openTypes}><BedDouble size={16}/>Manage room types</button>}
        {openTypes && <button className="si-button primary" disabled={!add} onClick={add}><Plus size={16}/>Add room</button>}
      </div>
    </header>
    <ModuleSummaryCards layout="workload" ariaLabel="Room configuration summary" activeQueue={status || "all"} onSelect={value => setStatus(value === "all" ? "" : value)} cards={[
      { label:"Rooms on record", icon:Building2, value:rows.length, queue:"all", hint:"All physical rooms", tone:"active" },
      { label:"Administratively inactive", icon:DoorClosed, value:inactive, queue:"inactive", hint:"Outside sellable inventory", tone:inactive ? "attention" : "done" },
      { label:"Room types", icon:BedDouble, value:types.length, hint:"Assigned in this building" },
      { label:"Floors", icon:Layers, value:floors.length, hint:"With rooms on record", tone:"today" },
    ]}/></>}
    <div className="si-box hs-tools">
      <HavenSearchInput value={search} onValueChange={setSearch} label="Search rooms" placeholder="Find a room"/>
      <HavenSelect ariaLabel="Filter by floor" value={floor} onChange={setFloor} options={options("All floors",floors)}/>
      <HavenSelect ariaLabel="Filter by room type" value={type} onChange={setType} options={options("All types",type && !types.includes(type) ? [type,...types] : types)}/>
      <HavenSelect ariaLabel="Filter by wing" value={wing} onChange={setWing} options={options("All wings",wings)}/>
      <HavenSelect ariaLabel="Filter by administrative status" value={status} onChange={setStatus} options={[
        {value:"",label:"All statuses"}, {value:"active",label:"Active"}, {value:"inactive",label:"Inactive"},
      ]}/>
    </div>
    <div className="si-heading">
      <span role="status">{embedded
        ? `${total} ${total === 1 ? "room" : "rooms"}`
        : `Showing ${total} of ${rows.length} ${rows.length === 1 ? "room" : "rooms"}`}</span>
      {search || floor || status || type || wing ? <button className="si-button" onClick={clear}>Clear filters</button> :
        <small>Occupancy and housekeeping are read-only.</small>}
    </div>
    {!rows.length ? <p>{add ? "No rooms on record. Add a physical room to begin." : "Create a room type before adding a room."}</p>
     : !total && <h2>{type && !types.includes(type) ? "No rooms assigned to " + label(type) : "No rooms match these filters"}</h2>}
    {grouped.map(({level,list}) => <section className="hs-floor" key={level} aria-label={"Floor " + level}>
      <div className="si-heading"><h2>Floor {level}</h2></div>
      <div className="hs-rooms">{list.map(room => <article key={room.id} className="si-box hs-room" aria-label={"Room " + room.number}>
        <div className="si-heading"><strong>{String(room.number)}</strong>
          <span data-active={!!room.administratively_active}>{room.administratively_active ? "Active" : "Inactive"}</span></div>
        <div className="hs-identity">{roomInfo ? roomInfo(room) : <b>{label(room.type)}</b>}
        {!!room.wing && <small>{label(room.wing)} wing</small>}
        {!!room.administrative_designation && <small>{label(room.administrative_designation)}</small>}
        {!roomInfo && room.deactivation_reason && <small>Retired · {room.deactivation_reason}</small>}
        </div>
        <dl><dt>Room status</dt><dd>{label(room.status)}</dd><dt>Housekeeping</dt><dd>{label(room.housekeeping)}</dd></dl>
        <footer>{protectedRoom(room) && <small><LockKeyhole size={14}/>Stay or hold limits edits</small>}
          <button className="si-button" aria-label={"Configure room " + room.number} onClick={() => configure(room)}>Configure</button></footer>
      </article>)}</div>
    </section>)}
  </div>;
}
