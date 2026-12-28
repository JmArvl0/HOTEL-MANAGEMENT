import { useId, useRef, useState } from "react";
import { ArrowRight, ChevronLeft, ChevronRight, MapPin, TriangleAlert, Wrench } from "lucide-react";
import { Equipment } from "@/components/maintenance/equipment";
import { RepairLayouts } from "@/components/maintenance/repair-layouts";
import type { ReviewItem } from "@/lib/owner-oversight";
import "@/components/maintenance/repair-dispatch.css";

const pageSize = 5;
const place = (row: ReviewItem) => row.room ? "Room " + row.room : "No room linked";
const readable = (value: string) => value.replaceAll("_", " ").replace(/^./, first => first.toUpperCase());

/** This view operates entirely on the owner's filtered oversight snapshot. */
export function OwnerRepairs({ rows, linked, format, review, view, onChange }: {
  rows: ReviewItem[]; linked: Map<string, ReviewItem[]>; format: Intl.DateTimeFormat; review: (id: string) => void;
  view: number; onChange: (index: number) => void;
}) {
  const uid = useId();
  const [selected, pick] = useState("");
  const shell = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const index = Math.max(0, rows.findIndex(row => row.id === selected));
  const row = rows[index];
  const start = Math.floor(index / pageSize) * pageSize;
  const group = (item: ReviewItem) => item.roomId ? linked.get(item.roomId) ?? [] : [];
  const floor = (item: ReviewItem) => group(item).find(other => other.queue === "rooms")?.floor;
  const here = floor(row);
  const blocked = group(row).some(other => other.blocked);
  const decks = new Map<string, ReviewItem[]>();
  if (view === 1) for (const item of rows) {
    const level = floor(item);
    const key = level == null ? "No floor set" : "Floor " + level;
    if (!decks.has(key)) decks.set(key, []);
    decks.get(key)!.push(item);
  }
  function select(item: ReviewItem) {
    pick(item.id);
    const width = shell.current?.clientWidth;
    if (view === 1 || (view === 0 && width && width < 760)) review(item.id);
    if (view === 2) {
      top.current?.focus({ preventScroll: true });
      top.current?.scrollIntoView?.({ block: "nearest" });
    }
  }
  const location = <p className="rd-address"><MapPin size={16} aria-hidden />{place(row)}{here != null && " · Floor " + here}</p>;
  const art = <Equipment issue={row.title} className="rd-art" />;
  const detail = <article className="si-box rd-details" aria-label="Selected repair">
    {view === 2 && <div className="rd-route-banner">{location}{art}</div>}
    <div className="rd-inner">
      <header className="rd-hero">
        <div className="rd-intro">
          <div className="rd-tags">
            <span className="rd-tag" data-color="blue">{readable(row.status)}</span>
            {row.critical && <span className="rd-tag" data-color="red"><TriangleAlert size={14} aria-hidden />Critical</span>}
            {view === 2 && rows.length > 1 && <div className="rd-arrows">
              <button className="si-button" aria-label="Previous stop" disabled={index === 0} onClick={() => select(rows[index-1])}><ChevronLeft size={18} /></button>
              <button className="si-button" aria-label="Next stop" onClick={() => select(rows[(index+1) % rows.length])}><ChevronRight size={18} /></button>
            </div>}
          </div>
          <h2>{readable(row.title)}</h2>
          {view !== 2 && location}
        </div>
        {view !== 2 && art}
      </header>
      <dl className="rd-facts">
        <div><dt>Priority</dt><dd>{row.priority ? readable(row.priority) : "Not set"}</dd></div>
        <div><dt>Room</dt><dd data-blocked={blocked}>{blocked ? "Blocked" : group(row).find(item => item.queue === "rooms")?.status ?? "Unlinked"}</dd></div>
        <div><dt>Reported</dt><dd>{row.created ? format.format(new Date(row.created)) : "Unknown"}</dd></div>
      </dl>
      <div className="rd-decision">
        <button className="si-button primary" onClick={() => review(row.id)}>Review issue<ArrowRight size={17} aria-hidden /></button>
        {blocked && <small>Unavailable for assignment</small>}
      </div>
    </div>
  </article>;
  return <div className="si-workspace repair-desk ho-repairs" ref={shell}>
    <header className="rd-header"><RepairLayouts uid={uid} view={view} onChange={onChange} /></header>
    <div key={view} className="rd-stage" role="tabpanel" id={uid} aria-labelledby={`${uid}-tab-${view}`}>
      {view === 0 ? <div className="rd-split">
        <section className="si-box rd-queue" aria-label="Repairs">
          <header><h2>Work orders</h2>{rows.length > pageSize && <small>{start + 1}–{Math.min(start + pageSize, rows.length)} of {rows.length}</small>}</header>
          {rows.slice(start, start + pageSize).map(item => <button type="button" className="rd-row" key={item.id} aria-current={item.id === row.id || undefined} onClick={() => select(item)}>
            <span className="rd-symbol"><Wrench size={20} aria-hidden /></span>
            <span className="rd-description">
              <span className="rd-between"><strong>{place(item)}</strong>
                <span className="rd-tag" data-color={item.critical ? "red" : "blue"}>{item.critical ? "Critical" : readable(item.status)}</span></span>
              <span className="rd-issue">{readable(item.title)}</span>
              <span className="rd-between rd-meta">{item.critical ? readable(item.status) : item.priority && readable(item.priority) + " priority"}
                {group(item).some(other => other.blocked) && <span>Blocked</span>}</span>
            </span>
          </button>)}
          {rows.length > pageSize && <div className="rd-pager">
            <button className="si-link" disabled={!start} onClick={() => pick(rows[start - pageSize].id)}><ChevronLeft size={16} />Previous</button>
            <button className="si-link" disabled={start + pageSize >= rows.length} onClick={() => pick(rows[start + pageSize].id)}>Next<ChevronRight size={16} /></button>
          </div>}
        </section>
        {detail}
      </div> : view === 1 ? <section className="si-box rd-map" aria-label="Repairs by floor">
        {[...decks].sort(([a],[b]) => a.localeCompare(b, "en", { numeric:true })).map(([label, items]) => <div className="rd-deck" key={label}>
          <h3>{label}</h3><div className="rd-rooms">{items.map(item => <button className="rd-tile" key={item.id}
            data-color={item.critical ? "red" : item.attention ? "amber" : "blue"} onClick={() => select(item)}>
            <span className="rd-between"><strong>{place(item)}</strong></span><span className="rd-issue">{readable(item.title)}</span>
            <small>{item.critical ? "Critical · " : ""}{readable(item.status)}</small>
          </button>)}</div>
        </div>)}
      </section> : <div className="rd-route">
        <div tabIndex={-1} ref={top}>{detail}</div>
        <section className="si-box rd-itinerary" aria-label="Other repairs">
          <header><h2>Up next</h2></header>
          {rows.length === 1 && <p>No other repairs in this view.</p>}
          {[...rows.slice(index + 1), ...rows.slice(0, index)].map((item, i) => <button className="rd-stop" key={item.id} onClick={() => select(item)}>
            <span className="rd-marker">{i + 1}</span>
            <span className="rd-description"><strong>{place(item)}</strong>
              <span className="rd-issue">{readable(item.title)}</span><small>{item.critical ? "Critical · " : ""}{readable(item.status)}</small></span>
            <ChevronRight size={17} aria-hidden />
          </button>)}
        </section>
      </div>}
    </div>
  </div>;
}
