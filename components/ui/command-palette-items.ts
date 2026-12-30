import type { ElementType } from "react";

export type CommandItem = {
  id: string;
  label: string;
  category: "Navigation" | "Actions" | "Reservations" | "Insights & AI" | "Security & System";
  hint?: string;
  keywords?: string[];
  icon?: ElementType;
  details?: { status?: string; rows: [string, string][]; image?: string };
  onSelect: () => void;
};

export const PIN_LIMIT = 7;
const defaults: Record<string, string[]> = {
  guest: ["overview", "requests", "payments", "stay-guide"],
  front_desk: ["desk-walk-in", "desk-new", "desk-breakfast", "action-scan", "nav-reservations", "nav-room_rack", "nav-guests"],
  manager: ["nav-hotel_operations", "nav-room_rack", "nav-approvals", "nav-team_operations"],
  housekeeping: ["nav-housekeeping_tasks", "nav-guest_requests", "action-scan", "nav-inventory"],
  maintenance: ["nav-maintenance_orders", "action-scan", "nav-inventory", "nav-hotel_operations"],
  owner: ["nav-operations", "nav-financial", "action-exceptions", "nav-insights"],
  admin: ["action-create-staff", "nav-users", "nav-system", "nav-audit"],
};

// Pins are references to static commands, never a cached menu or a reservation.
// The current role and page still supply every label, detail and callback.
const staticIds = new Set([
  "overview", "find-room", "reservations", "transportation", "payments", "requests", "rewards",
  "profile", "stay-guide", "help", "security", "notifications",
  "desk-new", "desk-walk-in", "desk-breakfast", "action-scan", "action-notifications", "action-settings",
  "action-exceptions", "action-create-admin", "action-create-staff",
  ...["overview", "hotel_operations", "room_rack", "reservations", "rooms", "guests", "guest_requests",
    "transportation", "approvals", "housekeeping_tasks", "maintenance_orders", "inventory", "reports",
    "folios", "cash_shifts", "reconciliation", "team_operations", "lost_found", "staff_duty", "room_types",
    "promo_codes", "request_types", "insights", "users", "roles", "website_content", "website_location",
    "policy", "audit", "security", "security_config", "password_resets", "integration_status", "system",
    "operations", "financial", "departments", "admins", "payments", "exceptions"].map(id => "nav-" + id),
]);

export const pinnable = (item: CommandItem) => item.category !== "Reservations" && staticIds.has(item.id);
export const isSignOut = (item: CommandItem) => item.id === "signout" || item.id === "action-signout";

const storageKey = (scope: string) => "haven.command-pins.v1." + scope;

export function readPins(scope?: string): string[] | null {
  if (!scope) return null;
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey(scope)) ?? "null");
    if (!Array.isArray(saved)) return null;
    const ids = saved.filter((id): id is string => typeof id === "string" && staticIds.has(id));
    return ids.length ? [...new Set(ids)].slice(0, PIN_LIMIT) : null;
  } catch {
    return null;
  }
}

export function writePins(scope: string, pins: string[]) {
  try {
    localStorage.setItem(storageKey(scope), JSON.stringify(pins.filter(id => staticIds.has(id)).slice(0, PIN_LIMIT)));
    return true;
  } catch {
    return false;
  }
}

export function availablePins(items: CommandItem[], saved: string[] | null, scope?: string) {
  const eligible = items.filter(pinnable);
  const present = (ids: string[]) => ids.filter(id => eligible.some(item => item.id === id));
  const chosen = present(saved ?? []);
  if (chosen.length) return chosen;
  const role = scope?.split(":")[0] ?? "";
  const suggested = present(Object.hasOwn(defaults, role) ? defaults[role] : []);
  return suggested.length ? suggested.slice(0, 4) : eligible.slice(0, 4).map(item => item.id);
}

export const filters = ["All", "Pages", "Actions", "Bookings"] as const;
export type Filter = typeof filters[number];
type Group = Exclude<Filter, "All"> | "Pinned";
export function groupOf(item: CommandItem): Group {
  if (item.category === "Reservations") return "Bookings";
  if (item.category === "Navigation" || item.category === "Insights & AI") return "Pages";
  return "Actions";
}

const clean = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, "");

export function commandGroups(items: CommandItem[], query: string, filter: Filter, pins: string[]) {
  const typed = query.trim();
  const words = typed.split(/\s+/).map(clean).filter(Boolean);
  const results: Record<Group, CommandItem[]> = { Pinned: [], Bookings: [], Pages: [], Actions: [] };
  if (!typed && filter === "All") {
    for (const id of pins) {
      const item = items.find(entry => entry.id === id && pinnable(entry));
      if (item) results.Pinned.push(item);
    }
  }
  for (const item of items) {
    const group = groupOf(item);
    if (filter !== "All" && filter !== group) continue;
    if (!typed) {
      if (group === "Bookings" || results.Pinned.includes(item)) continue;
    } else {
      // Keep booking searches explicit. A generic page/action search must not enumerate guests.
      const fields = [item.label, item.hint ?? "", ...(item.keywords ?? [])];
      if (group !== "Bookings") fields.push(item.category, group);
      const terms = fields.map(clean);
      if (!words.length || !words.every(word => terms.some(value => value.includes(word)))) continue;
    }
    if (group !== "Bookings" || results.Bookings.length < 60) results[group].push(item);
  }
  return (Object.entries(results) as [Group, CommandItem[]][]).filter(([,entries]) => entries.length);
}
