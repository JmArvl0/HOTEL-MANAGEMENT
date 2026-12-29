import type { AccountingSection, ManagerSection, Resource, Role } from "@/lib/types";
import { canAccess, canUseStaffWorkspace } from "@/lib/permissions";
import type { MenuFamilies } from "./menu-families";

export type Section = "overview" | "room_rack" | Resource | "reports" | AccountingSection | ManagerSection;

// Single authority for staff workspace navigation structure (labels,
// sections, role scope, sidebar groups). Icons stay presentational in
// manager-dashboard-client.tsx, which derives its `nav` from NAV_ITEMS —
// structure changes happen here, once.
//
// Domain boundaries enforced here:
// - Guest Requests: front_desk inbox (review), manager read-only,
//   housekeeping fulfillment. Maintenance has no tab (its render path never
//   existed); maintenance files work orders from its own queue.
// - Payment History gives staff access to recorded payment status.
// - Approvals & Escalations: manager command center; filing roles
//   (front_desk/housekeeping/maintenance) see filed-by-me scope.
// - Accounting is retired. Front Desk keeps cashiering (Cash & Shifts); the
//   Manager reviews folio corrections, drawer variances and refund status
//   (Guest Folios, Cash & Shifts, Reconciliation). Finance exports and ledger
//   sections the Manager does not need stay with the Owner's dashboard.

export type NavGroupId = "workspace" | "front_office" | "operations" | "finance" | "management";

export const NAV_GROUPS: { id: NavGroupId; label: string }[] = [
  { id: "workspace", label: "Workspace" },
  { id: "front_office", label: "Front Office" },
  { id: "operations", label: "Operations" },
  { id: "finance", label: "Cashiering" },
  { id: "management", label: "Management" },
];

export type NavItem = { label: string; section: Section; roles?: Role[]; group: NavGroupId; hidden?: boolean };

export const NAV_ITEMS: NavItem[] = [
  { label: "Dashboard", section: "overview", group: "workspace" },
  { label: "Hotel Operations", section: "hotel_operations", roles: ["front_desk","manager","housekeeping","maintenance"], group: "operations" },
  { label: "Room Management", section: "room_rack", roles: ["front_desk", "manager", "owner"], group: "front_office" },
  { label: "Bookings", section: "reservations", group: "front_office" },
  // The legacy rooms route remains available for existing links; the room
  // calendar and authorized configuration entry live under Room Management.
  { label: "Rooms", section: "rooms", group: "front_office", hidden: true },
  { label: "Guest Management", section: "guests", group: "front_office" },
  { label: "Guest Requests", section: "guest_requests", roles: ["front_desk", "manager", "housekeeping"], group: "front_office" },
  { label: "Transportation", section: "transportation", roles: ["front_desk", "manager", "owner"], group: "front_office" },
  { label: "Approvals & Escalations", section: "approvals", roles: ["manager", "front_desk", "housekeeping", "maintenance"], group: "operations" },
  { label: "Housekeeping", section: "housekeeping_tasks", group: "operations" },
  { label: "Maintenance", section: "maintenance_orders", group: "operations" },
  { label: "Hotel Supplies", section: "inventory", roles: ["manager", "housekeeping", "maintenance"], group: "operations" },
  { label: "Reports", section: "reports", roles: ["manager", "front_desk"], group: "operations" },
  { label: "Guest Folios", section: "folios", roles: ["manager"], group: "finance" },
  { label: "Cash & Shifts", section: "cash_shifts", roles: ["front_desk", "manager"], group: "finance" },
  { label: "Drawer & Refund Review", section: "reconciliation", roles: ["manager"], group: "finance" },
  { label: "Operational Handover", section: "team_operations", roles: ["manager", "front_desk", "housekeeping", "maintenance"], group: "operations" },
  { label: "Lost & Found", section: "lost_found", roles: ["manager", "front_desk", "housekeeping"], group: "operations" },
  { label: "Staff & Duty", section: "staff_duty", roles: ["manager"], group: "management" },
  { label: "Room Types & Photos", section: "room_types", roles: ["manager"], group: "management" },
  { label: "Promos & Stay Rules", section: "promo_codes", roles: ["manager"], group: "management" },
  { label: "Request Types", section: "request_types", roles: ["manager"], group: "management" },
  // Visible roles follow lib/analytics/access.ts (Owner and Admin use their own dashboards).
  { label: "Predictive Analytics", section: "insights", roles: ["manager", "front_desk", "housekeeping", "maintenance"], group: "management" },
  // The Manager asks HAVEN AI from the header bar. The older page stays reachable from saved links.
  { label: "HAVEN AI", section: "ai", roles: ["manager"], group: "management", hidden: true },
];

const OPERATIONS_TABS = {
  main: "hotel_operations",
  tabs: [["hotel_operations", "Operations"], ["team_operations", "Operational Handover"]],
} as const;

/** Pages that share one menu entry. Department follow-ups and Operational Handover stay separate records on separate tabs. */
export const MENU_FAMILIES: Partial<Record<Role, MenuFamilies<Section>>> = {
  manager: [
    OPERATIONS_TABS,
    { main: "folios", label: "Billing & Cash",
      tabs: [["folios", "Guest Folios"], ["cash_shifts", "Cash & Shifts"], ["reconciliation", "Drawer & Refund Review"]] },
    { main: "room_types", label: "Room Types & Promos",
      tabs: [["room_types", "Room Types & Photos"], ["promo_codes", "Promos & Stay Rules"]] },
    { main: "guest_requests", linked: ["request_types"] },
  ],
  front_desk: [OPERATIONS_TABS, { main: "room_rack", linked: ["housekeeping_tasks"] }],
  // Housekeeping escalates from a request, and its Approvals page already links back there.
  housekeeping: [OPERATIONS_TABS, { main: "guest_requests", paired: ["approvals"] }],
  // No screen lets Maintenance file an approval, so the page has no row of its own.
  maintenance: [OPERATIONS_TABS, { main: "maintenance_orders", linked: ["approvals"] }],
};

export const groupedNav = <T extends { section: Section; group: NavGroupId }>(items: T[]) =>
  NAV_GROUPS.map((group) => ({ ...group, items: items.filter((item) => item.group === group.id) })).filter(
    (group) => group.items.length > 0
  );

export const canOpenSection = (allowed: readonly Section[], section: Section) =>
  section === "room_rack"
    ? allowed.includes("reservations") && allowed.includes("rooms")
    : allowed.includes(section);

export const staffSections = (role: Role): Section[] => {
  if (!canUseStaffWorkspace(role)) return [];
  const sections = NAV_ITEMS.filter(item =>
    item.section === "overview" || (item.roles ? item.roles.includes(role) : canAccess(role, item.section as Resource)),
  ).map(item => item.section);
  return sections.filter(section => canOpenSection(sections, section));
};

/** Roles whose pages each have their own address, `/manager_dashboard?view=<section>`. */
export const hasPageAddresses = (role: Role) => role === "housekeeping" || role === "front_desk";

/** The page a `view` value opens for this role. Anything unknown, repeated or not allowed opens the Dashboard. */
export const sectionFromView = (role: Role, view: unknown): Section =>
  (hasPageAddresses(role) && staffSections(role).find(section => section === view)) || "overview";

/** Same, from the browser's query. A repeated `view` is refused, as the server refuses the array it receives. */
export const sectionFromQuery = (role: Role, query: URLSearchParams): Section => {
  const views = query.getAll("view");
  return sectionFromView(role, views.length === 1 ? views[0] : undefined);
};
