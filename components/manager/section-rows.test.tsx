// @vitest-environment jsdom
// A section must never render the rows, ledger or error another section loaded (live crash, 2026-12-23:
// Approvals to Maintenance passed approvals to Haven Repairs, which sort on created_at).
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Role } from "@/lib/types";
import { staffSections } from "@/config/role-navigation";
import { sectionSource } from "./section-source";

const seen = vi.hoisted(() => ({ rows: [] as { section: string; from: string }[], select: (section: string) => { void section; } }));
const probe = vi.hoisted(() => (name: string) => (props: Record<string, unknown>) => {
  const given = (props.ledger ?? props.allItems ?? props.items) as { from?: string }[] | { from?: string } | null | undefined;
  for (const row of Array.isArray(given) ? given : given ? [given] : []) seen.rows.push({ section: String(props.resource ?? props.section ?? name), from: String(row.from) });
  return null;
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, refresh() {} }) }));
vi.mock("next-auth/react", () => ({ signOut: vi.fn() }));
vi.mock("@/components/ui/account-sidebar", async original => ({ ...await original<object>(), AccountSidebar: ({ onSelect }: { onSelect: (section: string) => void }) => { seen.select = onSelect; return null; } }));
vi.mock("@/components/ai/ai-drawer-entry", () => ({ default: () => null }));
vi.mock("@/components/front-desk/past-checkout-panel", () => ({ PastCheckoutPanel: () => null }));
vi.mock("@/components/manager/hotel-command-center", () => ({ default: () => null }));
vi.mock("@/components/manager/preventive-work-panel", () => ({ default: () => null }));
vi.mock("@/components/manager/cash-shifts-workspace", () => ({ default: probe("cash_shifts") }));
vi.mock("@/components/manager/housekeeping-queue-panel", () => ({ default: probe("housekeeping_tasks") }));
vi.mock("./manager-resource-view", async original => ({ ...await original<object>(), ResourceView: probe("resource") }));
vi.mock("./approval-workspace", async original => ({ ...await original<object>(), ManagerApprovalView: probe("approvals") }));

const { default: ManagerDashboardClient, sectionTitle } = await import("./manager-dashboard-client");
let fail = "", mode: string | undefined;
const body = (url: string) => {
  const from = url.includes("/approvals") ? "approvals" : url.split("/api/resources/")[1] ?? url.split("section=")[1] ?? "cash_shifts";
  if (url.includes("/api/manager_dashboard")) return { data: null, mode };
  // Like real approvals, these rows have no created_at.
  return { data: url.includes("ledger") || url.includes("cash-drawer") ? { from } : [{ id: from + "-1", from, ...(from === "maintenance_orders" && { created_at: "2026-12-20T01:00:00Z", status: "open", priority: "normal", issue: "Leaking tap" }) }] };
};
const settle = () => act(async () => { await vi.advanceTimersByTimeAsync(50); });
const go = (section: string) => act(async () => { seen.select(section); });
const show = (role: Role) => render(<ManagerDashboardClient user={{ id: "u1", name: "Test Person", role }} />);

beforeEach(() => {
  vi.useFakeTimers(); seen.rows = []; fail = ""; mode = "supabase";
  Object.assign(window, { matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }), scrollTo() {} });
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("fetch", vi.fn(async (input: string) => String(input).includes("/api/maintenance/home") || (fail && String(input).includes(fail)) ? Response.json({ error: "Approvals are resting." }, { status: 503 }) : Response.json(body(String(input)))));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it("opens Maintenance after Approvals without crashing, and shows loading first", async () => {
  show("manager");
  await settle(); await go("approvals"); await settle();
  expect(seen.rows).toContainEqual({ section: "approvals", from: "approvals" });
  await go("maintenance_orders");
  expect(document.querySelector(".workspace-body .loading")).toBeTruthy();
  await settle();
  expect(screen.getByRole("region", { name: /Haven Repairs/ }) ?? document.querySelector(".hr")).toBeTruthy();
});

it.each(["manager", "front_desk", "housekeeping", "maintenance"] as const)("never gives a %s section another section's rows", async role => {
  const sections = staffSections(role).filter(section => ["rows", "ledger", "drawer"].includes(sectionSource(section, role)));
  show(role); await settle();
  for (const from of sections) for (const to of sections) if (from !== to) { await go(from); await settle(); await go(to); await settle(); }
  expect(seen.rows.filter(row => row.section !== row.from)).toEqual([]);
  expect(sections.length).toBeGreaterThan(1);
  if (role !== "maintenance") expect(seen.rows.length).toBeGreaterThan(0);
});

it("keeps a failed section's error off the next section", async () => {
  fail = "/api/manager/approvals";
  show("manager"); await settle(); await go("approvals"); await settle();
  expect(screen.getByText("Unable to load this module")).toBeTruthy();
  await go("maintenance_orders");
  expect(screen.queryByText("Unable to load this module")).toBeNull();
});

it("shows Demo data only after the server says so", async () => {
  mode = "demo";
  show("manager");
  expect(screen.queryByText("Demo data")).toBeNull();
  await settle();
  expect(screen.getByText("Demo data")).toBeTruthy();
});

it("names a page in the top bar as the menu does", () => {
  expect(sectionTitle("reconciliation")).toBe("Drawer & Refund Review");
  expect(sectionTitle("inventory")).toBe("Hotel Supplies");
  expect(sectionTitle("housekeeping_tasks", true)).toBe("Tasks");
});
