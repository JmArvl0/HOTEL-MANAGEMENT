"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { useHydrated } from "@/hooks/use-hydrated";

const layouts = {
  expanded: ["Expanded", "Keep the full menu visible."],
  compact: ["Compact", "Use icons and open sections on click."],
  auto: ["Auto-hide", "Hover over the rail or press the logo."],
} as const;
export type SidebarLayout = keyof typeof layouts;

type Preferences = {
  layout: SidebarLayout;
  remember: boolean;
  pins: string[];
  recent: string[];
  group?: string;
};

const defaults: Record<string, string[]> = {
  front_desk: ["reservations", "guest_requests"],
  manager: ["approvals", "folios"],
  housekeeping: ["housekeeping_tasks", "guest_requests"],
  maintenance: ["maintenance_orders", "inventory"],
  owner: ["financial", "reports"],
  admin: ["users", "security"],
  customer: ["/my-reservations", "/account/requests"],
};

function keys(value: unknown, fallback: string[]) {
  return Array.isArray(value) ? [...new Set(value.filter((id): id is string => typeof id === "string"))] : fallback;
}

function restore(key: string, role: string, base: Preferences): Preferences {
  if (typeof window === "undefined") return base;
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null");
    if (!saved || typeof saved !== "object") {
      const prefix = ["owner", "admin", "customer"].includes(role) ? "haven-" + role : "haven";
      const rail = localStorage.getItem(prefix + "-sidebar-collapsed") === "true";
      const groups = JSON.parse(localStorage.getItem(prefix + "-sidebar-groups") ?? "{}");
      return { ...base, layout: rail ? "compact" : "expanded", group: Object.keys(groups).find(id => groups[id] === true) };
    }
    return {
      layout: saved.layout === "compact" || saved.layout === "auto" ? saved.layout : "expanded",
      remember: saved.remember !== false,
      pins: keys(saved.pins, base.pins),
      recent: keys(saved.recent, []).slice(0, 6),
      group: typeof saved.group === "string" ? saved.group : undefined,
    };
  } catch { return base; }
}

// Only navigation IDs are persisted. The role's current menu remains authoritative.
export function useSidebarPreferences(userId: string, role: string) {
  const hydrated = useHydrated();
  const key = "haven:nav:v1:" + role + ":" + userId;
  const base: Preferences = { layout: "expanded", remember: true, pins: defaults[role] ?? [], recent: [] };
  const [stored, setStored] = useState(() => restore(key, role, base));
  const prefs = hydrated ? stored : base;
  function update(patch: Partial<Preferences>) {
    const next = { ...prefs, ...patch };
    setStored(next);
    try {
      localStorage.setItem(key, JSON.stringify({ ...next, layout: next.remember ? next.layout : undefined }));
    } catch { /* Navigation still works without persistent browser storage. */ }
  }
  return { prefs, update };
}

export function LayoutChoices({ value, onChoose, onRemember }: {
  value: Preferences;
  onChoose: (layout: SidebarLayout) => void;
  onRemember: (remember: boolean) => void;
}) {
  return <>
    <div className="sn-options">
      {(Object.keys(layouts) as SidebarLayout[]).map(key => (
        <button type="button" key={key} data-layout={key} aria-pressed={value.layout === key} onClick={() => onChoose(key)}>
          <span className="sn-diagram" aria-hidden="true" />
          <span><b>{layouts[key][0]}</b><small>{layouts[key][1]}</small></span>
          <i aria-hidden="true">{value.layout === key && <Check size={13} />}</i>
        </button>
      ))}
    </div>
    <label className="sn-remember">Remember on this device
      <input type="checkbox" role="switch" checked={value.remember} onChange={e => onRemember(e.target.checked)} />
    </label>
  </>;
}
