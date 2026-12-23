import { useMemo, useState, type ReactNode } from "react";
import Image from "next/image";
import { FilePenLine, List, Map as MapIcon, MapPin, Pencil, Plus, Route, ScanSearch, Trash2 } from "lucide-react";
import { ModuleSummaryCards } from "@/components/manager/module-summary-cards";
import { HavenSearchInput } from "@/components/ui/haven-data-controls";
import { HavenSelect } from "@/components/ui/haven-select";
import { locationImageUrl, type LocationEditorData, type LocationPlace, type LocationRoute, type LocationCategory, type LocationHotel } from "@/lib/location-content";
import { ExploreMap, validPin } from "./explore-map";

export type Kind = "hotel" | "category" | "place" | "route";
export type ContentRow = LocationHotel | LocationCategory | LocationPlace | LocationRoute;
export const singular = { hotel: "Hotel location", category: "Category", place: "Nearby place", route: "Route guide" };
const tabs = {hotel:"Hotel location",place:"Nearby places",category:"Categories",route:"Route guides",images:"Images"};
type Tab = keyof typeof tabs;
const name = (row:ContentRow) => "origin_name" in row ? row.origin_name : row.name;
const typeOf = (row:ContentRow):Kind => "address" in row ? "hotel" : "slug" in row ? "category" : "origin_name" in row ? "route" : "place";

function needsCheck(row:ContentRow,hotel:LocationHotel|null) {
  if ("slug" in row || "address" in row) return false;
  return !hotel || row.location_revision !== hotel.location_revision ||
    (!hotel.is_demo && (!row.verified_at || !row.verification_source || !validPin(row.latitude,row.longitude) || !!row.sample_image || ("maps_search" in row && !!row.maps_search))) ||
    (row.distance_m !== null && !row.distance_reviewed_at);
}

export function ExploreDirectory({data,open,remove,children}:{
  data:LocationEditorData; open:(kind:Kind,row?:ContentRow)=>void;
  remove:(kind:Kind,row:ContentRow)=>void; children:ReactNode;
}) {
  const [tab,setTab] = useState<Tab>("hotel");
  const [status,setStatus] = useState("all");
  const [category,setCategory] = useState("");
  const [search,setSearch] = useState("");
  const [selected,setSelected] = useState("");
  const [mapOnly,setMapOnly] = useState(false);
  const {hotel,places,routes,categories} = data;
  const reviewing = status === "review";
  const mapped = tab !== "category" && tab !== "images";
  const records = useMemo(() => {
    const rows:ContentRow[] = status === "review" ? [...places,...routes].filter(row => needsCheck(row,hotel))
      : tab === "hotel" ? hotel ? [hotel] : [] : tab === "place" ? places : tab === "route" ? routes : categories;
    const term = search.trim().toLowerCase();
    return rows.filter(row => (status === "all" || status === "review" || row.status === status) &&
      (!category || ("category_id" in row && row.category_id === category)) &&
      (!term || [name(row),"description" in row ? row.description : "","slug" in row ? row.slug : ""].join(" ").toLowerCase().includes(term)));
  },[status,tab,places,routes,categories,hotel,search,category]);
  const points = useMemo(() => [...records,...(tab !== "hotel" && hotel ? [hotel] : [])].flatMap(row =>
    "latitude" in row && validPin(row.latitude,row.longitude) ? [{ id:row.id,label:name(row),latitude:row.latitude,longitude:row.longitude,hotel:"address" in row }] : []),[records,hotel,tab]);
  const active = records.find(row => row.id === selected) ?? (selected === hotel?.id ? hotel : records[0]);
  const change = (next:Tab,filter="all") => {
    setTab(next); setStatus(filter); setSearch(""); setCategory(""); setSelected(""); setMapOnly(false);
  };
  const checkCount = [...places,...routes].filter(row => needsCheck(row,hotel)).length;
  const focus = (key:string) => change(key === "routes" ? "route" : "place",key === "routes" ? "published" : key);
  const queue = reviewing ? "review" : tab === "place" ? status : tab === "route" && status === "published" ? "routes" : "";
  const title = reviewing ? "Needs verification" : tabs[tab];
  const rowActions = (row:ContentRow) => <div className="si-actions">
    <button className="si-button" type="button" onClick={() => open(typeOf(row),row)}><Pencil size={14}/>Edit</button>
    <button className="si-button danger" type="button" onClick={() => remove(typeOf(row),row)}><Trash2 size={14}/>{"address" in row ? "Clear location" : "Delete"}</button>
  </div>;
  return <>
    <ModuleSummaryCards layout="workload" ariaLabel="Location filters" activeQueue={queue} onSelect={focus} cards={[
      {queue:"published",icon:MapPin,label:"Published places",value:places.filter(x=>x.status==="published").length,hint:"Nearby destinations",tone:"done"},
      {queue:"draft",icon:FilePenLine,label:"Draft places",value:places.filter(x=>x.status==="draft").length,hint:"Private records",tone:"active"},
      {queue:"review",icon:ScanSearch,label:"Needs verification",value:checkCount,hint:"Places and routes",tone:checkCount?"attention":"done"},
      {queue:"routes",icon:Route,label:"Published routes",value:routes.filter(x=>x.status==="published").length,hint:"Arrival guides",tone:"today"},
    ]}/>
    <nav className="le-tabs" aria-label="Location management">
      {(Object.keys(tabs) as Tab[]).map(key => <button key={key} className="si-button" aria-pressed={!reviewing && key===tab} onClick={()=>change(key)}>{tabs[key]}</button>)}
    </nav>
    {hotel?.is_demo && <small className="explore-mode">Sample location · Sample photos and distances are illustrative.</small>}
    <div className="si-heading"><h3>{title}</h3>
      <div className="si-actions">
        {mapped && !!points.length && <button className="si-button explore-switch" onClick={()=>setMapOnly(!mapOnly)}>{mapOnly ? <><List size={16}/>List</> : <><MapIcon size={16}/>Map</>}</button>}
        {!reviewing && tab !== "hotel" && tab !== "images" && <button className="si-button primary" onClick={()=>open(tab)}><Plus size={15}/>Add {singular[tab].toLowerCase()}</button>}
      </div>
    </div>
    {tab === "images" ? children : <>
      {tab !== "hotel" && <div className="explore-filters">
        <HavenSearchInput value={search} label="Search guide" placeholder="Search by name or description" onValueChange={value=>{setSearch(value);setSelected("");}}/>
        {!reviewing && <HavenSelect ariaLabel="Publication filter" value={status} onChange={value=>{setStatus(value);setSelected("");}}
          options={[{value:"all",label:"All statuses"},{value:"published",label:"Published"},{value:"draft",label:"Draft"}]}/>}
        {tab === "place" && !reviewing && <HavenSelect ariaLabel="Filter by category" value={category} onChange={value=>{setCategory(value);setSelected("");}}
          options={[{value:"",label:"All categories"},...categories.map(c=>({value:c.id,label:c.name}))]}/>}
        {(category || search || status !== "all") && <button className="si-button" onClick={()=>change(tab)}>Clear filters</button>}
      </div>}
      <div className="explore-layout" data-map={mapped} data-focus={mapOnly && points.length>0 && !!records.length}>
        <div className="si-box explore-list">
          {!records.length && <p role="status">{tab==="hotel" ? "Hotel location unavailable. Refresh to check configuration." : "No matching records in this view."}</p>}
          {records.map(row=>{
            const image = "image_id" in row ? locationImageUrl(row,true) : null;
            const pin = points.findIndex(p=>p.id===row.id);
            return <article className="explore-row" key={row.id} data-active={mapped && row.id===active?.id}>
              <div className="explore-name">
                {image && <Image src={image} width={64} height={64} unoptimized alt={"image_alt" in row ? row.image_alt : ""}/>}
                <div><h3>{mapped ? <button aria-pressed={active?.id===row.id} onClick={()=>{setSelected(row.id);setMapOnly(pin>=0);}}>
                  {pin>=0 && <span aria-hidden="true">{"address" in row ? "H" : pin+1}</span>}{name(row)}</button> : name(row)}</h3>
                  <small>{row.status === "published" ? "Published" : "Draft"}{"sort_order" in row && " · Order " + row.sort_order}
                    {"featured" in row && row.featured && " · Featured"}{needsCheck(row,hotel) && " · Verification required"}</small>
                </div>
              </div>
              <p>{"address" in row ? row.address || "Address not configured" : "slug" in row ? row.slug : row.description}</p>
              {"distance_m" in row && row.distance_m !== null && <small>{row.distance_m.toLocaleString()} m · {row.distance_basis.replace("_"," ")}{row.distance_reviewed_at ? " · Reviewed " + row.distance_reviewed_at : " · Unverified"}</small>}
              {mapped && pin < 0 && <small>No map pin</small>}
              {rowActions(row)}
            </article>;
          })}
        </div>
        {mapped && !!records.length && <aside className="si-box explore-preview">
          {points.length ? <ExploreMap points={points} selected={active?.id} choose={setSelected}/> : <div className="explore-blank">Add coordinates to preview the map.</div>}
          {active && <div className="explore-readout">
            <strong>{name(active)}</strong>
            <small>{"latitude" in active && validPin(active.latitude,active.longitude) ? [active.latitude,active.longitude].join(", ") : "Coordinates unavailable"}</small>
            {"verified_at" in active && <small>{active.verified_at ? "Verified " + active.verified_at : "No verification date"}</small>}
            <div className="explore-active-actions"><button className="si-button" onClick={() => open(typeOf(active),active)}>Edit selected {singular[typeOf(active)].toLowerCase()}</button></div>
          </div>}
        </aside>}
      </div>
    </>}
  </>;
}
