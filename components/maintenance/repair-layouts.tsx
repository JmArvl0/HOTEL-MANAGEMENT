import { SlidingRail } from "@/components/ui/sliding-rail";
import type { KeyboardEvent } from "react";
import { Layers, PanelLeft, Route } from "lucide-react";

const layouts = [["Dispatch", PanelLeft], ["Floors", Layers], ["Route", Route]] as const;

export function RepairLayouts({ uid, view, onChange }: { uid: string; view: number; onChange: (view: number) => void }) {
  function tabKey(event: KeyboardEvent) {
    const n = layouts.length;
    const next = { ArrowRight: (view + 1) % n, ArrowLeft: (view + n - 1) % n, Home: 0, End: n - 1 }[event.key];
    if (typeof next !== "number") return;
    event.preventDefault();
    onChange(next);
    document.getElementById(`${uid}-tab-${next}`)?.focus();
  }
  return <SlidingRail active={String(view)} className="rd-layouts" role="tablist" aria-label="View">{layouts.map(([name, Icon], index) =>
    <button key={name} type="button" role="tab" id={`${uid}-tab-${index}`} aria-controls={uid} aria-selected={view === index}
      tabIndex={view === index ? 0 : -1} onClick={() => onChange(index)} onKeyDown={tabKey}><Icon size={17} aria-hidden />{name}</button>)}</SlidingRail>;
}
