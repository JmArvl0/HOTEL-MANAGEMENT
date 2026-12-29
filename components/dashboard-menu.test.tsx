// @vitest-environment jsdom
// The whole menu of each staff role as people see it, and where every page that is not a row is found.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MenuFamilies } from "@/config/menu-families";
import { MENU_FAMILIES as STAFF, staffSections, type Section } from "@/config/role-navigation";
import type { Role } from "@/lib/types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, refresh() {} }) }));
vi.mock("next-auth/react", () => ({ signOut: vi.fn() }));
vi.mock("@/components/ai/ask-bar", () => ({ default: () => null }));
vi.mock("@/components/auth/session-expiry-guard", () => ({ SessionExpiryGuard: () => null }));
vi.mock("@/components/admin/admin-overview", () => ({ default: () => null }));

const staff = await import("./manager/manager-dashboard-client");
const owner = await import("./owner/owner-dashboard-client");
const admin = await import("./admin/admin-dashboard-client");

beforeEach(() => {
  localStorage.clear();
  Object.assign(window, { matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }), scrollTo() {} });
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ data: null })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const operations = "Hotel Operations: Operations, Operational Handover";
const roomTypes = "Room Types & Promos: Room Types & Photos, Promos & Stay Rules";
// A row that holds tabs lists them after its name.
const MENUS: [Role, string[]][] = [
  ["manager", ["Dashboard", "Room Management", "Bookings", "Guest Management", "Guest Requests", "Transportation", operations,
    "Approvals & Escalations", "Housekeeping", "Maintenance", "Hotel Supplies", "Reports", "Lost & Found",
    "Billing & Cash: Guest Folios, Cash & Shifts, Drawer & Refund Review", "Staff & Duty", roomTypes, "Predictive Analytics"]],
  ["front_desk", ["Dashboard", "Room Management", "Bookings", "Guest Management", "Guest Requests", "Transportation", operations,
    "Approvals & Escalations", "Reports", "Lost & Found", "Cash & Shifts", "Predictive Analytics"]],
  ["housekeeping", ["Dashboard", "Rooms", "Guest Requests", operations, "Housekeeping", "Hotel Supplies", "Lost & Found", "Predictive Analytics"]],
  ["maintenance", ["Dashboard", operations, "Maintenance", "Hotel Supplies", "Predictive Analytics"]],
  ["owner", ["Dashboard", "Predictive Analytics", "Executive Operations: Operations, Departments", "Haven Money",
    "Admin Governance: Accounts, Roles & Permissions", "Policies & Payments: Critical Policies, Payment Settings", "Owner Exceptions",
    "System Audit", "Integration Status", "Executive Reports", roomTypes, "Website Content", "Transportation"]],
  ["admin", ["Dashboard", "Users & Staff: Accounts, Roles & Permissions, Admin Reports",
    "Rooms & Promos: Room Configuration, Room Types, Promos & Stay Rules", "Website Content", "Hotel Policies",
    "Audit Logs: Activity, Password reset audit", "Security Configuration",
    "System Health: Services, Integration Status, Forecast Accuracy"]],
];

async function show(role: Role) {
  const user = { id: "u1", name: "Test Person", email: "test@example.test" };
  render(role === "owner" ? <owner.default user={{ ...user, role }} /> : role === "admin" ? <admin.default user={{ ...user, role }} />
    : <staff.default user={{ ...user, role }} />);
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
}

it.each(MENUS)("shows the %s menu, one row per entry", async (role, rows) => {
  await show(role);
  fireEvent.click(screen.getByRole("button", { name: "Manage shortcuts" }));
  const all = within(screen.getByRole("dialog", { name: "Manage shortcuts" })).getAllByRole("button");
  expect(all.map(button => button.title).filter(Boolean)).toEqual(rows);
});

it("shows the same entries under More on a Housekeeping phone", async () => {
  await show("housekeeping");
  const more = within(screen.getByRole("navigation", { name: "More Housekeeping options" }));
  expect(more.getAllByRole("link").map(link => link.textContent)).toEqual(["Hotel Operations", "Hotel Supplies", "Lost & Found", "Predictive Analytics"]);
});

type Pages = { role: Role; pages: string[]; families: MenuFamilies<string>; nameOf: (page: string) => string | undefined };
const named = (nav: readonly (readonly [string, string, unknown])[]) => (page: string) => nav.find(([key]) => key === page)?.[1];
const ROLES: Pages[] = [
  ...(["manager", "front_desk", "housekeeping", "maintenance"] as const).map(role => ({
    role, pages: staffSections(role) as string[], families: (STAFF[role] ?? []) as MenuFamilies<string>,
    nameOf: (page: string) => staff.sectionTitle(page as Section, role === "housekeeping"),
  })),
  { role: "owner", pages: owner.nav.map(([page]) => page), families: owner.MENU_FAMILIES as MenuFamilies<string>, nameOf: named(owner.nav) },
  { role: "admin", pages: admin.nav.map(([page]) => page), families: admin.MENU_FAMILIES as MenuFamilies<string>, nameOf: named(admin.nav) },
];

describe.each(ROLES)("$role pages that share a row", ({ role, pages, families, nameOf }) => {
  it("belong to one row only, and are all pages this role may open", () => {
    const held = families.flatMap(({ main, tabs = [], linked = [], paired = [] }) =>
      [...new Set([main, ...tabs.map(([page]) => page), ...linked, ...paired])]);
    expect(held).toHaveLength(new Set(held).size);
    expect(pages).toEqual(expect.arrayContaining(held));
    for (const { main, tabs } of families) if (tabs) expect(tabs.map(([page]) => page)).toContain(main);
  });

  // Help and error texts send people to a page by its name, so its tab says the same name.
  // Only a tab that would repeat its own row is shorter.
  it("keep their names on the tabs", () => {
    const short: Record<string, string> = { "Hotel Operations": "Operations", "Executive Operations": "Operations",
      "Admin Governance": "Accounts", "Users & Staff": "Accounts", "Audit Logs": "Activity", "System Health": "Services" };
    for (const [page, tab] of families.flatMap(family => family.tabs ?? [])) expect(tab).toBe(short[nameOf(page) ?? ""] ?? nameOf(page));
  });

  it("leave no other page without a row or a tab", () => {
    const off = families.flatMap(({ linked = [], paired = [] }) => [...linked, ...paired]);
    expect(off).toEqual({
      manager: ["request_types"], // "Request types" button in Guest Requests
      front_desk: ["housekeeping_tasks"], // "Housekeeping" button in Room Management
      housekeeping: ["approvals"], // "Review escalations" in the request
      maintenance: ["approvals"], // Search and alerts. Maintenance cannot file an approval.
      owner: ["security", "website_location"], // Switch in System Audit, area in Website Content
      admin: ["website_location", "security"],
    }[role as "manager"]);
  });
});
