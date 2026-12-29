"use client";

import { useRef, useState, type ChangeEvent } from "react";
import { Check, ChevronDown, ChevronRight, Clock3, ImagePlus, Search, TriangleAlert } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { byId, common, clean, describe, detect, equipmentKey, groupsList, inventory, unknown, type EquipmentItem } from "@/lib/repair-catalog";
import { assess, holds, impactLabels, IMPACT_FLAGS, type ImpactFlag, type Rating } from "@/lib/repair-priority";
import { Equipment } from "./equipment";
import "./repair-fields.css";

export type RepairDraft = { equipment?: string; flags?: ImpactFlag[]; photo?: string; busy?: boolean; template?: string };

export function repairPayload(draft: RepairDraft, issue: string, category?: string) {
  return { equipment: equipmentKey(issue, category, draft.equipment), flags: draft.flags ?? [], photo: draft.photo };
}

function Library({ active, select, close, guest }: { active?: string; select: (item: EquipmentItem) => void; close: () => void; guest: boolean }) {
  const [query, setQuery] = useState(""), [group, setGroup] = useState("Popular");
  const q = clean(query), best = q && detect(q);
  const matches = q ? inventory.filter(e => (" " + clean([e.name, e.group, ...e.aliases, ...e.issues].join(" "))).includes(" " + q))
    .sort((a,b) => Number(b.id === best) - Number(a.id === best)) :
    group === "Popular" ? common : group === "All" ? inventory : inventory.filter(e => e.group === group);
  return <Modal isOpen onClose={close} title="What needs repair?"
    className={guest ? "repair-library guest-task-panel" : "repair-library"} confirmDiscard={!guest}
    footer={<button type="button" className="rp-choice" onClick={() => select(unknown)}>
      <Equipment issue="" equipment="tools"/><span>Other / not sure</span><ChevronRight size={17} aria-hidden/>
    </button>}>
    <div className="rp-find">
      <label><Search size={17} aria-hidden/><input type="search" aria-label="Find equipment" placeholder="Search all equipment"
        value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => {
          if (e.key === "Enter") { e.preventDefault(); if (matches.length === 1) select(matches[0]); }
        }}/></label>
      <select aria-label="Equipment group" value={q ? "All" : group} onChange={e => { setQuery(""); setGroup(e.target.value); }}>
        {["Popular","All",...groupsList].map(g => <option key={g} value={g}>{g === "All" ? "All equipment" : g}</option>)}
      </select>
    </div>
    <div className="rp-items" key={q + group}>
      {matches.map(item => <button type="button" key={item.id} aria-pressed={item.id === active} onClick={() => select(item)}>
        <Equipment issue="" equipment={item.id}/><span>{item.name}</span>
        {item.id === active && <Check className="rp-check" size={17} aria-hidden/>}
      </button>)}
    </div>
    {!matches.length && <p role="status">No matching equipment.</p>}
    {(!matches.length || (!q && group === "Popular")) && <button type="button" className="rp-all" onClick={() => {
      setQuery(""); setGroup("All");
    }}>Browse all {inventory.length} items <ChevronRight size={16} aria-hidden/></button>}
  </Modal>;
}

export function PhotoInput({ value, onChange, disabled }: {
  value: Pick<RepairDraft,"photo"|"busy">; onChange: (patch: Pick<RepairDraft,"photo"|"busy">) => void; disabled?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  async function changed(e: ChangeEvent<HTMLInputElement>) {
    const file = e.currentTarget.files?.[0];
    if (!file) return;
    e.currentTarget.value = "";
    if (!["image/jpeg","image/png","image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
      setError("Choose a JPG, PNG or WebP image up to 5 MB."); return;
    }
    setError(""); onChange({busy:true});
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const scale = Math.min(1, 1800 / Math.max(image.width, image.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.width * scale)); canvas.height = Math.max(1, Math.round(image.height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) throw Error();
      ctx.drawImage(image,0,0,canvas.width,canvas.height);
      const photo = canvas.toDataURL("image/webp",.84);
      if (photo.length > 3900000 || !photo.startsWith("data:image/")) throw Error();
      onChange({busy:false,photo});
    } catch { setError("Could not read this photo. Choose a smaller image."); onChange({busy:false}); }
    finally { URL.revokeObjectURL(url); }
  }
  return <div className="rp-attachment">
    <input ref={input} type="file" hidden accept="image/jpeg,image/png,image/webp" disabled={disabled || value.busy} aria-label="Repair photo" onChange={changed}/>
    {value.photo ? <>
      {/* eslint-disable-next-line @next/next/no-img-element -- Client-only preview before submission. */}
      <img alt="Selected repair" width={68} height={48} src={value.photo}/>
      <button type="button" disabled={disabled} onClick={() => onChange({photo:undefined})}>Remove photo</button></>
      : <button type="button" disabled={disabled || value.busy} onClick={() => input.current?.click()}><ImagePlus size={17} aria-hidden/>{value.busy ? "Reading photo…" : "Add photo"}</button>}
    <small>Avoid faces, IDs and personal items.</small>
    {error && <span role="alert">{error}</span>}
  </div>;
}

export function PriorityNotice({ rating, inRoom=true, approval=false }: { rating: Rating; inRoom?: boolean; approval?: boolean }) {
  const urgent=holds(rating.priority), Icon = urgent ? TriangleAlert : Clock3;
  return <div className="rp-assignment" data-level={rating.priority} role="status">
    <div><Icon size={17} aria-hidden/><strong>{rating.priority[0].toUpperCase()+rating.priority.slice(1)} priority</strong><small>Automatic</small></div>
    <p>{rating.reason}</p>
    {(rating.restricted || rating.priority==="critical") && <p>Follow the hotel emergency procedure now.</p>}
    <p>{!inRoom ? "No guest room will be blocked." : urgent ? (approval ? "Approval blocks the room." : "Sending blocks the room.")+" Current bookings stay assigned." : "No new room hold."}</p>
  </div>;
}

export function RepairFields({ draft, setDraft, issue, setIssue, role, setCategory, inRoom=true, disabled=false, children }: {
  draft: RepairDraft; setDraft: React.Dispatch<React.SetStateAction<RepairDraft>>;
  issue: string; setIssue: (s:string)=>void; role: string; setCategory?: (c:string)=>void;
  inRoom?: boolean; disabled?: boolean; children: React.ReactNode;
}) {
  const [open,setOpen]=useState(false);
  const current=draft.equipment || detect(issue), selected=current && byId[current];
  const flags = draft.flags ?? [];
  const box=useRef<HTMLDivElement>(null);
  const update = (patch: Partial<RepairDraft>) => setDraft(old=>({...old,...patch}));
  const rating=assess({issue,key:current,role,inRoom,flags});
  function select(item: EquipmentItem) {
    setOpen(false);
    if (draft.equipment===item.id) return;
    if (draft.template && draft.template === issue) setIssue("");
    update({equipment:item.id,template:""});
    setCategory?.(item.category);
  }
  return <div className="rp-fields" ref={box}>
    <button type="button" className="rp-choice" disabled={disabled} aria-haspopup="dialog" onClick={()=>setOpen(true)}>
      <Equipment issue={issue} equipment={current || "tools"}/>
      <span><small>{selected && !draft.equipment ? "Suggested equipment" : "Equipment"}</small>{selected ? selected.name : "Choose equipment"}</span>
      {selected && <small>Change</small>}<ChevronRight size={17} aria-hidden/>
    </button>
    {open && <Library active={current} select={select} close={()=>setOpen(false)} guest={role === "guest"}/>}
    {draft.equipment && selected && selected.issues.length>0 && <div className="rp-symptoms" role="group" aria-label="Common problems">
      {selected.issues.map(text=>{ const title=describe(selected,text);
        return <button key={text} type="button" disabled={disabled} aria-pressed={issue===title} onClick={()=>{setIssue(title);update({template:title});}}>{text}</button>;
      })}
      <button type="button" disabled={disabled} aria-pressed={!!issue && issue!==draft.template} onClick={()=>{
        if(issue===draft.template)setIssue(""); update({template:""}); box.current?.querySelector("textarea")?.focus();
      }}>Other</button>
    </div>}
    {children}
    <div className="rp-extra">
      <PhotoInput value={draft} onChange={update} disabled={disabled}/>
      <details><summary>{flags.length ? "Reported impact" : "Add impact, if any"} <ChevronDown size={16} aria-hidden/></summary>
        {IMPACT_FLAGS.map(k=><label key={k}><input type="checkbox" checked={flags.includes(k)} disabled={disabled}
          onChange={e=>update({flags:e.target.checked?[...flags,k]:flags.filter(x=>x!==k)})}/>
          {k==="access" && !inRoom?"Area is inaccessible":impactLabels[k]}</label>)}
      </details>
    </div>
    {role==="guest" && rating.restricted && <div className="rp-assignment" data-level="critical" role="alert">If anyone is in danger, contact emergency services and Front Desk now.</div>}
    {role!=="guest" && (issue.trim().length>=3 || flags.length>0) && <PriorityNotice rating={rating} inRoom={inRoom}/>}
  </div>;
}
