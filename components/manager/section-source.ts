import type { Section } from "./manager-dashboard-shared";
import type { Role } from "@/lib/types";

/** What the dashboard loads for a section. "none" means the section's own panel reads its data. */
export type SectionSource = "none" | "dashboard" | "drawer" | "ledger" | "rows";

const SELF_LOADING = new Set<Section>(["room_rack", "guests", "hotel_operations", "inventory", "team_operations", "lost_found", "room_types", "promo_codes", "request_types", "transportation", "insights", "ai", "staff_duty"]);
const LEDGER = new Set<Section>(["transactions", "folios", "cash_shifts", "reconciliation", "documents"]);

export function sectionSource(section: Section, role: Role, bookingOversight = false): SectionSource {
  if (section === "overview" || section === "reports") return "dashboard";
  if (SELF_LOADING.has(section)) return "none";
  if (section === "reservations" && (role === "front_desk" || role === "manager" && !bookingOversight)) return "none";
  if (section === "guest_requests" && ["front_desk", "manager", "housekeeping"].includes(role)) return "none";
  if ((section === "folios" || section === "reconciliation") && role === "manager") return "none";
  if (section === "cash_shifts" && role === "front_desk") return "drawer";
  return LEDGER.has(section) ? "ledger" : "rows";
}
