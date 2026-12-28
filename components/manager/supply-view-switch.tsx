"use client";

import { LayoutGrid, Rows3 } from "lucide-react";
import "./supply-view-switch.css";

export type SupplyView = "Shelves" | "Logbook";

export function SupplyViewSwitch({ value, onChange }: { value: SupplyView; onChange: (value: SupplyView) => void }) {
  return <div className="supply-view-switch" role="group" aria-label="Stock layout" data-layout={value}>
    <button type="button" title="Shelves" aria-label="Shelves" aria-pressed={value === "Shelves"} onClick={() => onChange("Shelves")}><LayoutGrid size={18} aria-hidden /></button>
    <button type="button" title="Logbook" aria-label="Logbook" aria-pressed={value === "Logbook"} onClick={() => onChange("Logbook")}><Rows3 size={18} aria-hidden /></button>
  </div>;
}
