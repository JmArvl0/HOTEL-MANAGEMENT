import { ArrowRight, Check, Minus, Plus, Search, ShoppingBag, Trash2, X } from "lucide-react";
import { useState } from "react";
import { Equipment } from "@/components/maintenance/equipment";
import { ServiceArt } from "@/components/shared/service-art";
import { SlidingRail } from "@/components/ui/sliding-rail";
import type { RequestOption } from "@/lib/request-options";
import type { ServiceStay } from "./service-stay";

export const countedItems = new Set(["extra_towels", "extra_pillows"]);
const categories = ["Essentials", "Room care", "Front Desk", "Other"];
const maxServices = 12;

// These are browsing groups only. The live catalog still controls availability,
// names and display order. New services remain visible even without a mapping.
function category(value: string) {
  if (["extra_towels", "extra_pillows", "toiletries", "baby_crib"].includes(value)) return "Essentials";
  if (["housekeeping", "maintenance", "room_assistance"].includes(value)) return "Room care";
  if (["general", "late_check_out", "early_check_in", "room_change", "stay_extension", "celebration", "high_floor_quiet"].includes(value)) return "Front Desk";
  return "Other";
}

export function ServiceDrawing({ kind }: { kind: string }) {
  if (kind === "maintenance") return <span className="gr-illustration">
    <Equipment equipment="air" issue="" />
  </span>;
  return <span className="gr-illustration"><ServiceArt kind={kind === "room_assistance" ? "luggage" : kind} /></span>;
}

export function RequestGallery({ options, selected, toggle, inDialog = false }: {
  options: RequestOption[]; selected: string[]; toggle: (value: string) => void; inDialog?: boolean;
}) {
  const [filter, setFilter] = useState("All");
  const [query, setQuery] = useState("");
  const groups = ["All", ...categories.filter(name => options.some(option => category(option.value) === name))];
  const active = groups.includes(filter) ? filter : "All";
  const search = query.trim().toLowerCase();
  const shown = options.filter(({ value, label }) =>
    (active === "All" || category(value) === active) && label.toLowerCase().includes(search));
  const full = selected.length >= maxServices;
  return <div className="gr-gallery">
    {options.length > 1 && <div className="gr-filters">
      {groups.length > 2 && <SlidingRail active={active} aria-label="Service category" role="group" className="gr-groups" scrollControls>
        {groups.map(name => <button key={name} type="button" aria-pressed={active === name} onClick={() => setFilter(name)}>{name}</button>)}
      </SlidingRail>}
      <div className="gr-find">
        <Search size={17} aria-hidden="true" />
        <input type="search" placeholder="Find a service" aria-label="Find a service" value={query}
          onChange={event => setQuery(event.target.value)}
          onKeyDown={event => { if (event.key === "Enter") event.preventDefault(); }} />
        {query && <button type="button" aria-label="Clear search" onClick={event => {
          event.currentTarget.parentElement?.querySelector("input")?.focus();
          setQuery("");
        }}><X size={16} aria-hidden="true" /></button>}
      </div>
    </div>}
    {options.length > maxServices && <p className="gr-limit" aria-live="polite">
      {full ? "Tray full. Remove a service to add another." : "Choose up to 12 services."}
    </p>}
    <div className="gr-catalog">{shown.map(({ value, label }) => {
      const checked = selected.includes(value);
      const disabled = !checked && full;
      const content = <>
        <span className="gr-tick">{checked ? <Check size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}</span>
        <ServiceDrawing kind={value} />
        <span>{label}</span>
      </>;
      return inDialog
        ? <label key={value} className="gr-tile">
            <input type="checkbox" name="requestType" value={value} checked={checked}
              disabled={disabled} onChange={() => toggle(value)} />
            {content}
          </label>
        : <button key={value} className="gr-tile" type="button" value={value} disabled={disabled}
            aria-pressed={checked} onClick={() => toggle(value)}>{content}</button>;
    })}</div>
    {!shown.length && <div className="gr-empty gr-panel">
      <p role="status">No matching services.</p>
      <button className="gr-link" type="button" onClick={() => { setFilter("All"); setQuery(""); }}>Show all services</button>
    </div>}
  </div>;
}

export function RequestTray({ items, stay, counts, updateCount, remove, review }: {
  items: RequestOption[]; stay?: ServiceStay; counts: Record<string, number>;
  updateCount: (value: string, next: number) => void; remove: (value: string) => void; review: () => void;
}) {
  return <section className="gr-panel gr-tray" aria-label="Your tray">
    <div className="gr-spread">
      <h2><ShoppingBag size={19} aria-hidden="true" />Your tray</h2>
      <small aria-live="polite" aria-atomic="true">{items.length === 1 ? "1 service" : items.length + " services"}</small>
    </div>
    <div className="gr-tray-body">
      {!items.length ? <div className="gr-empty">
        <ServiceDrawing kind="delivery" />
        <p>Choose services to send together.</p>
      </div> : <>
        <small>{!stay ? "Choose your stay at review" : stay.status === "checked_in" && stay.room_number
          ? "Room " + stay.room_number + " · " + stay.room_type : stay.room_type}</small>
        <ul>{items.map(({ value, label }) => {
          const quantity = counts[value] ?? 1;
          return <li key={value}>
            <ServiceDrawing kind={value} />
            <div>
              <b>{label}</b>
              {countedItems.has(value) && <div role="group" className="gr-counter" aria-label={label + " quantity"}>
                <button type="button" aria-label={"Decrease " + label} disabled={quantity <= 1}
                  onClick={() => updateCount(value, quantity - 1)}><Minus size={16} aria-hidden="true" /></button>
                <span aria-live="polite">{quantity}</span>
                <button type="button" aria-label={"Increase " + label}
                  onClick={() => updateCount(value, quantity + 1)}><Plus size={16} aria-hidden="true" /></button>
              </div>}
            </div>
            <button className="gr-remove" type="button" aria-label={"Remove " + label} onClick={event => {
              const line = event.currentTarget.closest("li");
              const sibling = line?.nextElementSibling ?? line?.previousElementSibling;
              const gallery = line?.closest(".gr-service-layout")?.querySelector(".gr-services");
              const tile = Array.from(gallery?.querySelectorAll<HTMLButtonElement>(".gr-tile") ?? [])
                .find(option => option.value === value);
              const target = sibling?.querySelector<HTMLButtonElement>(".gr-remove") ?? tile ?? gallery?.querySelector("input");
              remove(value);
              requestAnimationFrame(() => target?.focus());
            }}>
              <Trash2 size={17} aria-hidden="true" />
            </button>
          </li>;
        })}</ul>
      </>}
    </div>
    <button type="button" disabled={!items.length} className="btn btn-accent" onClick={review}>
      Review tray <ArrowRight size={16} aria-hidden="true" />
    </button>
  </section>;
}
