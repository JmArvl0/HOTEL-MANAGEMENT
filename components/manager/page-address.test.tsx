// @vitest-environment jsdom
// Front Desk pages have their own address: refresh, Back and Forward must show the right page.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Role } from "@/lib/types";
import { staffSections, type Section } from "@/config/role-navigation";

const seen = vi.hoisted(() => ({
  section: "", select: (section: string) => { void section; }, open: (id: string) => { void id; },
  source: (kind: string, id: string) => { void kind; void id; }, linkedDrawer: undefined as string | undefined,
  rack: {} as Record<string, unknown>, handover: undefined as unknown, draft: (shift: object) => { void shift; },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, refresh() {} }) }));
vi.mock("next-auth/react", () => ({ signOut: vi.fn() }));
vi.mock("@/components/ui/account-sidebar", async original => ({ ...await original<object>(), AccountSidebar: ({ section, onSelect }: { section: string; onSelect: typeof seen.select }) => { seen.section = section; seen.select = onSelect; return <i data-testid="page">{section}</i>; } }));
vi.mock("@/components/front-desk/fused-room-rack-panel", () => ({ default: (props: Record<string, unknown>) => { seen.rack = props; seen.open = props.onOpenReservation as typeof seen.open; return null; } }));
vi.mock("./cash-shifts-workspace", () => ({ default: (props: { initialShiftId?: string; onCreateHandover: typeof seen.draft }) => { seen.linkedDrawer = props.initialShiftId; seen.draft = props.onCreateHandover; return null; } }));
vi.mock("./operational-handover-panel", () => ({ default: (props: { initialSource?: unknown; onOpenSource: typeof seen.source }) => { seen.source = props.onOpenSource; seen.handover = props.initialSource; return null; } }));
vi.mock("./reservation-detail-modal", () => ({ ReservationDetailModal: () => <p>Open booking</p> }));
vi.mock("./walk-in-dialog", () => ({ default: () => <input aria-label="Guest name" /> }));

const { default: ManagerDashboardClient } = await import("./manager-dashboard-client");
const fetched = vi.fn();
const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 60)); });
const go = async (section: string) => { await act(async () => { seen.select(section); }); await settle(); };
const travel = async (way: "back" | "forward") => { await act(async () => { const moved = new Promise(resolve => window.addEventListener("popstate", resolve, { once: true })); window.history[way](); await moved; }); await settle(); };
const page = (role: Role, initialSection?: Section) => <ManagerDashboardClient user={{ id: "u1", name: "Test Person", role }} initialSection={initialSection} />;
const show = async (role: Role = "front_desk", initialSection?: Section) => { render(page(role, initialSection)); await settle(); };
const address = () => window.location.pathname + window.location.search;

beforeEach(() => {
  window.history.pushState({}, "", "/manager_dashboard");
  fetched.mockReset();
  fetched.mockImplementation(async (url: string) => Response.json({ data: String(url).includes("/api/staff/reservations/") ? { reservation: { id: "r1" } } : String(url).includes("cash-drawer") ? {} : /resources|approvals/.test(url) ? [] : null }));
  Object.assign(window, { matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }), scrollTo: vi.fn() });
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("fetch", fetched);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("gives each page an address, keeps other parameters, and starts at the top", async () => {
  window.history.pushState({}, "", "/manager_dashboard?from=email");
  await show();
  await go("reservations");
  expect(address()).toBe("/manager_dashboard?from=email&view=reservations");
  expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
  const push = vi.spyOn(window.history, "pushState");
  await go("reservations");
  expect(push).not.toHaveBeenCalled();
  await go("overview");
  expect(address()).toBe("/manager_dashboard?from=email");
});

it("shows the right page on Back and Forward, without the old page's booking", async () => {
  await show();
  await go("reservations"); await go("guests");
  await travel("back");
  expect(seen.section).toBe("reservations");
  await act(async () => { seen.open("r1"); }); await settle();
  expect(screen.getByText("Open booking")).toBeTruthy();
  await travel("back");
  expect(seen.section).toBe("overview");
  expect(screen.queryByText("Open booking")).toBeNull();
  await travel("forward");
  expect(seen.section).toBe("reservations");
  expect(screen.queryByText("Open booking")).toBeNull();
});

it("keeps a form being typed on Back and saves nothing", async () => {
  await show(); await go("reservations");
  await act(async () => { (seen.rack.onNewReservation as () => void)(); });
  fireEvent.change(screen.getByLabelText("Guest name"), { target: { value: "Ana" } });
  await travel("back");
  expect(seen.section).toBe("overview");
  expect((screen.getByLabelText("Guest name") as HTMLInputElement).value).toBe("Ana");
  expect(fetched.mock.calls.filter(([, init]) => init?.method && init.method !== "GET")).toEqual([]);
});

it("still passes on the state set just before a page change", async () => {
  await show(); await go("reservations");
  await act(async () => { (seen.rack.onNavigateRooms as () => void)(); }); await settle();
  expect(address()).toBe("/manager_dashboard?view=room_rack");
  expect(seen.rack.initialRoomStatus).toBe("available");
});

it("gives each page tab its own address, and Back returns to the tab before it", async () => {
  await show(); await go("hotel_operations");
  const open = () => document.querySelector(".page-tabs [aria-current]")?.textContent;
  expect(open()).toBe("Operations");
  fireEvent.click(screen.getByRole("button", { name: "Operational Handover" })); await settle();
  expect(open()).toBe("Operational Handover");
  expect(address()).toBe("/manager_dashboard?view=team_operations");
  await travel("back");
  expect(open()).toBe("Operations");
});

it("opens Housekeeping from Room Management for Front Desk, with a way back", async () => {
  await show(); await go("room_rack");
  await act(async () => { (seen.rack.housekeeping as { open: () => void }).open(); }); await settle();
  expect(seen.section).toBe("housekeeping_tasks");
  fireEvent.click(within(screen.getByRole("navigation", { name: "Back" })).getByRole("button", { name: "Room Management" })); await settle();
  expect(seen.section).toBe("room_rack");
});

it("offers the button only to a role without a Housekeeping row", async () => {
  await show("manager"); await go("room_rack");
  expect(seen.rack.housekeeping).toBeUndefined();
});

it("does not carry a drawer handover draft past Back", async () => {
  await show(); await go("cash_shifts");
  await act(async () => { seen.draft({ id: "shift-1", variance: 5 }); }); await settle();
  expect(address()).toBe("/manager_dashboard?view=team_operations");
  expect(seen.handover).toMatchObject({ id: "shift-1" });
  await travel("back"); await go("team_operations");
  expect(seen.handover).toBeUndefined();
});

it.each(["nope", "maintenance_orders", "reservations&view=guests"])("shows the Dashboard for ?view=%s", async view => {
  window.history.pushState({}, "", "/manager_dashboard?view=" + view);
  await show();
  expect(seen.section).toBe("overview");
});

it("sends a page Front Desk cannot open to the Dashboard address", async () => {
  await show(); await go("reservations"); await go("maintenance_orders");
  expect(seen.section).toBe("overview");
  expect(address()).toBe("/manager_dashboard");
});

it.each(["manager", "maintenance"] as const)("changes no address for %s", async role => {
  window.history.pushState({}, "", "/manager_dashboard?view=rooms");
  await show(role);
  expect(seen.section).toBe("overview");
  await go("approvals");
  expect(seen.section).toBe("approvals");
  expect(address()).toBe("/manager_dashboard?view=rooms");
});

it("restores the Housekeeping task search and scroll on Back", async () => {
  await show("housekeeping"); await go("housekeeping_tasks");
  window.history.replaceState({ housekeepingSearch: "204" }, "");
  vi.stubGlobal("scrollY", 640);
  await go("rooms");
  expect(window.history.state).toEqual({ housekeepingSearch: "204" });
  await travel("back");
  expect(seen.section).toBe("housekeeping_tasks");
  expect(window.history.state).toEqual({ housekeepingSearch: "204", housekeepingScroll: 640 });
  await vi.waitFor(() => expect(window.scrollTo).toHaveBeenLastCalledWith(0, 640));
});

it.each(staffSections("front_desk"))("renders %s from the server and hydrates without a mismatch", async section => {
  if (section !== "overview") window.history.pushState({}, "", "/manager_dashboard?view=" + section);
  const browser = { window, document, localStorage };
  // The server has no window or document.
  for (const name of Object.keys(browser)) vi.stubGlobal(name, undefined);
  const html = renderToString(page("front_desk", section));
  for (const [name, value] of Object.entries(browser)) vi.stubGlobal(name, value);
  expect(html).toContain(`<i data-testid="page">${section}</i>`);
  const box = document.body.appendChild(document.createElement("div")); box.innerHTML = html;
  const problems: unknown[] = [];
  let root!: Root;
  await act(async () => { root = hydrateRoot(box, page("front_desk", section), { onRecoverableError: error => problems.push(error) }); });
  await settle();
  expect(problems).toEqual([]);
  expect(seen.section).toBe(section);
  await act(async () => root.unmount()); box.remove();
});

it("opens a linked stay over the Brief and leaves a restricted source alone", async () => {
  await show(); await go("team_operations");
  await act(async () => { seen.source("maintenance", "repair-1"); });
  expect(seen.section).toBe("team_operations");
  await act(async () => { seen.source("reservation", "r1"); }); await settle();
  expect(screen.getByText("Open booking")).toBeTruthy();
  expect(seen.section).toBe("team_operations");
});

it("opens the linked shift only for that visit from Handover", async () => {
  await show(); await go("team_operations");
  await act(async () => { seen.source("cash_shift", "shift-1"); }); await settle();
  expect(seen.section).toBe("cash_shifts");
  expect(seen.linkedDrawer).toBe("shift-1");
  await travel("back"); await go("cash_shifts");
  expect(seen.linkedDrawer).toBeUndefined();
});
