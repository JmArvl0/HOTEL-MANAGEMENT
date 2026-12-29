"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import Image from "next/image";
import { ArrowUpDown, BedDouble, Check, ChevronRight, CircleCheck, CircleMinus, CirclePlus, DoorClosed, LayoutGrid, List, LockKeyhole, Pencil, Plus, RefreshCw, SlidersHorizontal, TableProperties } from "lucide-react";
import { HavenSearchInput } from "@/components/ui/haven-data-controls";
import { HavenSelect } from "@/components/ui/haven-select";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { TablePagination, useTablePagination } from "@/components/ui/table-pagination";
import { roomPhotoNeedsDirectUrl, roomPhotosFor } from "@/lib/room-images";
import { resolveRoomAmenities, type RoomAmenitySet } from "@/lib/room-amenities";
import { roomTypeBadgeClass } from "@/lib/room-type-badge";
import "@/components/manager/staff-inbox.css";
import "@/components/manager/staff-task-dialog.css";
import "./spaces.css";

export type PhysicalRoom = {
  id: string; number: string; floor: number; type: string; wing: string | null;
  administrative_designation: string | null; administratively_active: boolean;
  status: string; housekeeping: string; commitments: number; configuration_version: number;
  deactivated_at: string | null; deactivation_reason: string | null;
  amenity_additions: string[]; amenity_exclusions: string[]; amenityDetails?: RoomAmenitySet;
};
export type PhysicalType = {
  id: string; name: string; active: boolean; archived_at?: string | null;
  amenities?: string[]; badge_color_key?: string | null; beds?: string | null; cover?: string | null;
};

export const protectedRoom = (room: PhysicalRoom) => room.commitments > 0 || room.status === "occupied" || room.status === "reserved";
const order = new Intl.Collator(undefined, { numeric: true, sensitivity:"base" });
const values = (list:string[]) => [...new Set(list.filter(Boolean))].sort(order.compare);
const label = (text:string) => (text || "Unknown").replaceAll("_"," ");
const views = [
  {name:"Floor Studio", icon:LayoutGrid},
  {name:"Directory", icon:List},
  {name:"Workshop", icon:TableProperties},
] as const;
const inventory = [
  {value:"",label:"All rooms"}, {value:"active",label:"Active"}, {value:"inactive",label:"Inactive"},
];
const roomFeatures = [
  {value:"",label:"All rooms"}, {value:"held",label:"Stay or hold"}, {value:"custom",label:"Customized amenities"},
];
const options = (all:string, list:string[]) => [{value:"",label:all},...list.map(value=>({value,label:label(value)}))];
const roomCount = (n:number) => n === 1 ? "1 room" : n+" rooms";

function entry(room:PhysicalRoom, type?:PhysicalType) {
  const set = room.amenityDetails ?? resolveRoomAmenities(type?.amenities, room.amenity_additions, room.amenity_exclusions);
  const custom = !!(set.additions.length || set.exclusions.length);
  const search = [room.number,room.floor,room.type,room.wing,room.administrative_designation,
    room.status,room.housekeeping,...set.effective].join(" ").replaceAll("_"," ").toLowerCase();
  return { room, type, set, custom, search };
}
type Entry = ReturnType<typeof entry>;
type Actions = {
  configure:(room:PhysicalRoom)=>void;
  details:(item:Entry)=>void;
  badge:(room:PhysicalRoom)=>ReactNode;
};
function Inventory({room}: {room:PhysicalRoom}) {
  const inactive = !room.administratively_active;
  const Icon = inactive ? DoorClosed : protectedRoom(room) ? LockKeyhole : CircleCheck;
  return <span className="rm-status" data-tone={inactive?"inactive":protectedRoom(room)?"held":"active"}>
    <Icon size={15} aria-hidden/>{inactive?"Inactive":protectedRoom(room)?"Stay or hold":"Active"}
  </span>;
}

export function TypePhoto({type, name}: {type?:PhysicalType; name:string}) {
  const [failed, setFailed] = useState("");
  const src = type?.cover || roomPhotosFor([],name,{localSamples:true})[0];
  return <span className="rm-photo">
    {src && failed!==src ? <>
      <Image src={src} alt="" width={600} height={300} sizes="(max-width:680px) 86vw, 380px" unoptimized={roomPhotoNeedsDirectUrl(src)} onError={()=>setFailed(src)}/>
      {!type?.cover && <span>Sample photo</span>}
    </> : <BedDouble size={28} aria-hidden/>}
  </span>;
}

function RoomInspector({item, side, adminLine, configure, details, badge}:Actions & {
  item:Entry; side?:boolean; adminLine:(room:PhysicalRoom)=>string;
}) {
  const { room:r, type, set, custom } = item;
  return <div className={side?"si-box rm-inspect":"rm-inspect"}>
    <TypePhoto type={type} name={r.type}/>
    <div className="rm-body">
      <div className="rm-line"><h2>Room {r.number}</h2><Inventory room={r}/></div>
      <p className="rm-location">Floor {r.floor}{r.wing&&" · "+r.wing+" wing"}{r.administrative_designation&&" · "+r.administrative_designation}</p>
      <dl>
        <div><dt>Room type</dt><dd>{badge(r)}</dd></div>
        <div><dt>Room status</dt><dd>{label(r.status)}</dd></div>
        <div><dt>Housekeeping</dt><dd>{label(r.housekeeping)}</dd></div>
        {protectedRoom(r)&&<div><dt>Inventory</dt><dd>{r.administratively_active?"Active":"Inactive"}</dd></div>}
      </dl>
      {!r.administratively_active&&<p className="rm-warning"><DoorClosed size={16} aria-hidden/>{adminLine(r)}</p>}
      {protectedRoom(r)&&<p className="rm-warning"><LockKeyhole size={16} aria-hidden/>A stay or hold limits type changes and retirement.</p>}
      {side?<button type="button" className="rm-link rm-line" onClick={()=>details(item)} aria-label={"Room "+r.number+" details"} aria-haspopup="dialog">
        <span>{set.effective.length} {set.effective.length===1?"amenity":"amenities"} · {custom?"Customized":"Standard"}</span><ChevronRight size={16} aria-hidden/>
      </button>:<>
        <p className="rm-muted">Occupancy and housekeeping are read-only.</p>
        <h3>In this room</h3>
        <Amenities items={set.effective}/>
        {!!set.additions.length&&<p>Added · {set.additions.join(", ")}</p>}
        {!!set.exclusions.length&&<p>Excluded · {set.exclusions.join(", ")}</p>}
      </>}
      {side&&<button type="button" className="si-button primary" aria-label={"Configure room "+r.number} onClick={()=>configure(r)}><Pencil size={16} aria-hidden/>Configure room</button>}
    </div>
  </div>;
}

function Amenities({items}:{items:string[]}) {
  return <div className="rm-tags">{items.length?items.map(a=><span key={a}><Check size={14} aria-hidden/>{a}</span>):"None configured"}</div>;
}

// A schematic by wing, never a claim about physical adjacency or exact room dimensions.
function Blueprint({beds,bottom}:{beds?:string|null;bottom:boolean}) {
  const twin = /twin|\b(two|2)\s+(single|double|queen|king|bed)/i.test(beds??"");
  return <svg className="rm-plan-mark" viewBox="0 0 108 46" fill="none" stroke="currentColor" strokeWidth="1.45" aria-hidden>
    <g transform={bottom?"translate(108 46) rotate(180)":undefined}>
      <path d="M1 16V2h18m70 0h18v14M1 35v9h72V25m0 0a19 19 0 0 1 19 19h15v-9M32 2h44M32 5h44"/>
      {twin ? [19,43].map(x=><g key={x} transform={"translate("+x+" 12)"}><rect width="17" height="24" rx="2"/><path d="M0 8h17M4 4h9"/></g>):
        <g transform="translate(23 11)"><rect width="32" height="26" rx="2"/><path d="M0 9h32M4 5h10m4 0h10M-8 0h5v6h-5zm43 0h5v6h-5z"/></g>}
      {/sofa|lounge/i.test(beds??"")&&<path d="M82 9h18v11H82zM85 9v8h12V9"/>}
    </g>
  </svg>;
}

function FloorStudio({list, levels, level, move, pick, selected, ...props}:Actions & {
  list:Entry[]; levels:string[]; level:string; move:(level:string)=>void; pick:(id:string)=>void;
  selected:string; adminLine:(room:PhysicalRoom)=>string;
}) {
  const studio = useRef<HTMLDivElement>(null);
  const floor = list.filter(x=>String(x.room.floor)===level);
  const current = floor.find(x=>x.room.id===selected)??floor[0];
  const wings = new Map<string,Entry[]>();
  for (const row of floor) {
    const wing = row.room.wing||"";
    if (!wings.has(wing)) wings.set(wing,[]);
    wings.get(wing)!.push(row);
  }
  function choose(x:Entry){
    pick(x.room.id);
    if(studio.current&&studio.current.clientWidth<840) props.details(x);
  }
  return <div className="rm-split" ref={studio}>
    <section className="si-box rm-board">
      <div className="rm-line rm-map-head">
        <SlidingRail active={level} role="group" aria-label="Floor" scrollControls>
          {levels.map(f=><button type="button" key={f} aria-pressed={level===f} onClick={()=>move(f)}>Floor {f}</button>)}
        </SlidingRail>
        <span className="rm-muted">{roomCount(floor.length)}</span>
      </div>
      <div className="rm-plan">
        {[...wings].map(([wing,rooms],i)=><div key={wing}>
          {i>0&&<div className="rm-passage" aria-hidden><span className="rm-stairs"/><span>Floor {level}</span><span className="rm-lift"><ArrowUpDown size={15}/></span></div>}
          <div className="rm-wing">
            <h3 className={"rm-wing-label"+(i%2?" rm-gap":"")}>{wing?wing+" wing":"No wing assigned"}</h3>
            <div className="rm-cells">{rooms.map(x=>{
              const r=x.room, inactive=!r.administratively_active;
              return <button key={r.id} type="button" aria-label={"Room "+r.number+" · "+label(r.type)+(inactive?" · Inactive":protectedRoom(r)?" · Stay or hold":"")}
                aria-pressed={current.room.id===r.id} onClick={()=>choose(x)}
                className="rm-cell" data-active={r.administratively_active}>
                <span className={roomTypeBadgeClass(x.type?.badge_color_key)+" rm-sketch"}><Blueprint beds={x.type?.beds} bottom={i%2===1}/></span>
                <strong className="rm-number">{r.number}</strong><span className="rm-kind">{label(r.type)}</span>
                {(inactive||protectedRoom(r))&&<span className="rm-float">{inactive?<DoorClosed size={14} aria-hidden/>:<LockKeyhole size={14} aria-hidden/>}</span>}
              </button>;
            })}</div>
          </div>
        </div>)}
      </div>
      <div className="rm-key"><span><LockKeyhole size={14} aria-hidden/>Stay or hold</span><span><DoorClosed size={14} aria-hidden/>Inactive</span><span>Diagram only</span></div>
    </section>
    <aside className="rm-side" aria-label="Selected room" aria-live="polite">
      <RoomInspector side item={current} {...props}/>
    </aside>
  </div>;
}

function RoomRows({ list, workshop, configure, details, badge }:Actions & {list:Entry[];workshop?:boolean}) {
  const [sort,setSort] = useState("floor");
  const ordered = useMemo(()=>[...list].sort((a,b)=>{
    if(workshop)return Number(b.custom)-Number(a.custom);
    if(sort==="type")return order.compare(a.room.type,b.room.type);
    if(sort==="wing")return order.compare(a.room.wing||"",b.room.wing||"");
    return 0;
  }),[list,workshop,sort]);
  const page=useTablePagination(ordered,20);
  return <div className={workshop?"rm-compare":"si-box rm-dir"}>
    {!workshop&&<div className="rm-line rm-head">
      <h2>{roomCount(list.length)}</h2>
      <HavenSelect ariaLabel="Sort rooms" leadingIcon={<ArrowUpDown size={15}/>} value={sort} onChange={value=>{setSort(value);page.setPage(1);}}
        options={[{value:"floor",label:"By floor"},{value:"type",label:"By type"},{value:"wing",label:"By wing"}]}/>
    </div>}
    <div className="rm-row rm-row-head" aria-hidden>
      <span>Room</span>{workshop?<><span>Added</span><span>Excluded</span></>:<>
      <span>Room type</span><span>Operations</span><span>Amenities</span><span>Inventory</span></>}
    </div>
    {page.rows.map(x=>{
      const {room:r,set,custom} = x;
      return <div key={r.id} className="rm-row">
        <button type="button" aria-label={"Room "+r.number+" details"} className="rm-row-open" onClick={()=>details(x)} aria-haspopup="dialog">
          <span className="rm-ident"><b>{r.number} {workshop&&protectedRoom(r)&&<LockKeyhole size={14} aria-hidden/>}</b>
            <small>{workshop&&!r.administratively_active?"Inactive":"Floor "+r.floor+(r.wing?" · "+r.wing:"")}</small></span>
          {workshop?custom?<><span className="rm-yes">{set.additions.length?<><CirclePlus size={16} aria-hidden/>{set.additions.join(", ")}</>:"—"}</span>
            <span className="rm-no">{set.exclusions.length?<><CircleMinus size={16} aria-hidden/>{set.exclusions.join(", ")}</>:"—"}</span></>:
            <span className="rm-inherit">Matches type</span>:<>
            <span className="rm-ident">{badge(r)}{r.administrative_designation&&<small>{r.administrative_designation}</small>}</span>
            <span className="rm-ident rm-ops">{label(r.status)}<small>{label(r.housekeeping)}</small></span>
            <span className="rm-ident rm-count">{custom?"Customized":"Standard"}<small>{set.effective.length} included</small></span>
            <span><Inventory room={r}/></span>
          </>}
        </button>
        <button type="button" aria-label={"Configure room "+r.number} className="rm-round" onClick={()=>configure(r)}><Pencil size={16} aria-hidden/></button>
      </div>;
    })}
    {page.pageCount>1&&<TablePagination {...page} onPageChange={page.setPage} noun="rooms"/>}
  </div>;
}

function Workshop({ list,...actions }:Actions & {list:Entry[]}) {
  const [type,select] = useState("");
  const groups = useMemo(()=>{
    const grouped = new Map<string,Entry[]>();
    for(const item of list){
      if(!grouped.has(item.room.type)) grouped.set(item.room.type,[]);
      grouped.get(item.room.type)!.push(item);
    }
    return grouped;
  },[list]);
  const name=groups.has(type)?type:list[0].room.type;
  const rows=groups.get(name)!;
  return <div className="rm-workshop">
    <div className="rm-picks" role="group" aria-label="Compare rooms by type">
      {[...groups].map(([title,items])=><button className="si-box rm-pick" type="button" key={title}
        aria-pressed={name===title} onClick={()=>select(title)}>
        <TypePhoto type={items[0].type} name={title}/>
        <span><strong>{label(title)}</strong><small>{roomCount(items.length)}</small></span>
        {title===name&&<CircleCheck size={18} aria-hidden/>}
      </button>)}
    </div>
    <section className="si-box rm-workspace">
      <div className="rm-line rm-head"><h2>{label(name)}</h2><span className="rm-muted">{rows[0].type?.beds}</span></div>
      <div className="rm-work-body">
        <div className="rm-standard"><h3>Standard amenities</h3><Amenities items={rows[0].set.standard}/></div>
        <RoomRows key={name} list={rows} workshop {...actions}/>
      </div>
    </section>
  </div>;
}

const initialFilters = { floor:"", wing:"", type:"", status:"", flag:"" };

export function RoomsView({ rows, types, configure, add, refresh, openTypes, initialType, badge, adminLine }: {
  rows:PhysicalRoom[]; types:PhysicalType[]; configure:Actions["configure"]; badge:Actions["badge"];
  add?:(type?:string, floor?:string, wing?:string)=>void; refresh?:()=>void;
  openTypes?:()=>void; initialType?:string; adminLine:(room:PhysicalRoom)=>string;
}) {
  const [view,setView]=useState<typeof views[number]["name"]>("Floor Studio");
  const [filter,setFilter]=useState({...initialFilters,type:initialType??""});
  const [expanded,show]=useState(false);
  const [search,setSearch]=useState("");
  const [floor,setFloor]=useState("");
  const [selected,select]=useState("");
  const [detail,setDetail]=useState<string>();
  const update=(key:keyof typeof filter,value:string)=>setFilter(prev=>({...prev,[key]:value}));
  const {entries, wings, floors, names, inactive} = useMemo(()=>{
    const byType=new Map(types.map(t=>[t.name,t]));
    const entries=rows.map(r=>entry(r,byType.get(r.type))).sort((a,b)=>a.room.floor-b.room.floor||order.compare(a.room.number,b.room.number));
    return { entries, wings:values(rows.map(r=>r.wing??"")), floors:values(rows.map(r=>String(r.floor))),
      names:values(rows.map(r=>r.type)), inactive:rows.filter(r=>!r.administratively_active).length };
  },[rows,types]);
  const list=useMemo(()=>{
    const q=search.trim().toLowerCase();
    return entries.filter(({room:r,custom,search})=>
      (!filter.wing||r.wing===filter.wing)&&(!filter.floor||String(r.floor)===filter.floor)&&
      (!filter.type||filter.type===r.type)&&(!filter.status||r.administratively_active===(filter.status==="active"))&&
      (!filter.flag||(filter.flag==="held"?protectedRoom(r):custom))&&(!q||search.includes(q)));
  },[entries,filter,search]);
  const levels=values(list.map(x=>String(x.room.floor)));
  const level=levels.includes(floor)?floor:levels[0];
  const info=detail?list.find(x=>x.room.id===detail):undefined;
  const actions={configure, details:(x:Entry)=>setDetail(x.room.id),badge};
  const applied=[filter.type, filter.floor&&"Floor "+filter.floor, filter.wing&&filter.wing+" wing",
    filter.status&&inventory.find(x=>x.value===filter.status)?.label,
    filter.flag&&roomFeatures.find(x=>x.value===filter.flag)?.label].filter(Boolean);
  function clear(){setFilter(initialFilters);setSearch("");}
  return <div className="si-workspace rm-app">
    <div className="rm-line rm-bar">
      <SlidingRail active={view} role="group" aria-label="Room view" scrollControls>
        {views.map(({name,icon:Icon})=><button key={name} type="button" aria-pressed={view===name} onClick={()=>setView(name)}><Icon size={16} aria-hidden/>{name}</button>)}
      </SlidingRail>
      <div className="si-actions">
        <button type="button" className="si-button rm-refresh" aria-label="Refresh" title="Refresh" onClick={refresh} disabled={!refresh}><RefreshCw size={16} aria-hidden/></button>
        {openTypes&&<button type="button" className="si-button" onClick={openTypes}><BedDouble size={16} aria-hidden/>Room types</button>}
        <button type="button" className="si-button primary" disabled={!add} onClick={()=>add?.(filter.type,filter.floor||(view==="Floor Studio"?level:""),filter.wing)}><Plus size={16} aria-hidden/>Add room</button>
      </div>
    </div>
    <div className="rm-toolbar">
      <HavenSearchInput label="Search rooms" placeholder="Search" value={search} onValueChange={setSearch}/>
      <button type="button" className="si-button" aria-expanded={expanded} onClick={()=>show(x=>!x)}><SlidersHorizontal size={16} aria-hidden/>Filters</button>
      {view==="Directory"&&<SlidingRail role="group" aria-label="Inventory filter" active={filter.flag||filter.status} scrollControls>
        {[...inventory,...roomFeatures.slice(1)].map(({value,label})=><button type="button" key={value} aria-pressed={(filter.flag||filter.status)===value}
          onClick={()=>setFilter({...filter,flag:["held","custom"].includes(value)?value:"",status:["active","inactive"].includes(value)?value:""})}>
          {value==="custom"?"Customized":label}</button>)}
      </SlidingRail>}
    </div>
    {expanded&&<div className="si-box rm-filter">
      <div className="rm-filters">
        <HavenSelect ariaLabel="Filter by floor" value={filter.floor} onChange={v=>update("floor",v)} options={options("All floors",floors)}/>
        <HavenSelect ariaLabel="Filter by room type" value={filter.type} onChange={v=>update("type",v)} options={options("All types",filter.type&&!names.includes(filter.type)?[filter.type,...names]:names)}/>
        <HavenSelect ariaLabel="Filter by wing" value={filter.wing} onChange={v=>update("wing",v)} options={options("All wings",wings)}/>
        <HavenSelect ariaLabel="Filter by administrative status" value={filter.status} onChange={v=>update("status",v)} options={[{value:"",label:"All statuses"},...inventory.slice(1)]}/>
        <HavenSelect ariaLabel="Filter by room details" value={filter.flag} onChange={v=>update("flag",v)} options={[{value:"",label:"All details"},...roomFeatures.slice(1)]}/>
      </div>
      <div className="rm-summary" role="group" aria-label="Room configuration summary">
        <button type="button" className="si-link" onClick={clear}><span>Rooms on record</span> <b>{rows.length}</b></button>
        <button type="button" className="si-link" aria-pressed={filter.status==="inactive"} onClick={()=>update("status",filter.status==="inactive"?"":"inactive")}>Administratively inactive <b>{inactive}</b></button>
        <span><span>Room types</span> <b>{names.length}</b></span>
        <span><span>Floors</span> <b>{floors.length}</b></span>
      </div>
    </div>}
    {(expanded||applied.length>0||search)&&<div className="rm-applied">
      <span role="status">Showing {list.length} of {roomCount(rows.length)}</span>
      {!expanded&&applied.map((word,i)=><span key={i} className="rm-chip">{word}</span>)}
      {(applied.length>0||search)&&<button type="button" className="si-link" onClick={clear}>Clear filters</button>}
    </div>}
    {!rows.length?<p className="si-box si-empty">{add?"No rooms on record. Add a physical room to begin.":"Create a room type before adding a room."}</p>:
      !list.length?<div className="si-box si-empty"><h2>{filter.type&&!names.includes(filter.type)?"No rooms assigned to "+label(filter.type):"No rooms match these filters"}</h2></div>:
      view==="Floor Studio"?<FloorStudio {...actions} list={list} levels={levels} level={level} move={setFloor} selected={selected} pick={select} adminLine={adminLine}/>:
      view==="Directory"?<RoomRows {...actions} list={list} key={JSON.stringify([search,filter])}/>:<Workshop {...actions} list={list}/>}
    {info&&<Modal isOpen focusableBody className="staff-task-dialog rm-detail" title="Room details" onClose={()=>setDetail(undefined)}
      footer={<div className="staff-task-actions"><ModalCloseButton/><button type="button" className="btn btn-accent" onClick={()=>{setDetail(undefined);configure(info.room);}}>Configure room</button></div>}>
      <RoomInspector {...actions} item={info} adminLine={adminLine}/>
    </Modal>}
  </div>;
}
