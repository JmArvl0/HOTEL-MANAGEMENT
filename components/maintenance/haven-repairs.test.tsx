// @vitest-environment jsdom
import { useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import HavenRepairs from "@/components/maintenance/haven-repairs";
import type { Repair } from "@/lib/repairs";
import type { Role } from "@/lib/types";

const base: Repair = { id: "MO-1", room_number: "508", target_label: null, issue: "Air conditioning is not cooling", category: "Air conditioning", priority: "urgent", severity: null, status: "open", assignee: null, assigned_user_id: null,
  serviceability_impact: "serviceable", serviceability_reason: null, diagnosis: null, parts_status: "none", external_service_required: false, estimated_completion: null, waiting_reason: null, resolution: null, version: 1, created_at: new Date().toISOString(), resolved_at: null, completed_at: null };
const fact = (id: string, arrivalToday = false) => ({ id, arrivalToday, occupied: false });
let posts: { url: string; body: Record<string, unknown> }[], home: unknown, refuse: string, server: Repair[], team: { id: string; name: string; role: string }[] | null;

beforeEach(() => {
  posts = []; refuse = ""; team = [{ id: "me", name: "Me", role: "maintenance" }, { id: "ben", name: "Ben", role: "maintenance" }, { id: "hk", name: "Hana", role: "housekeeping" }]; home = { orders: [fact("MO-2", true), fact("MO-1")], repeats: [], preventive: null, rooms: [{ number: "305", floor: 3 }, { number: "306", floor: 3 }, { number: "508", floor: 5 }] };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (url.includes("assignees")) return team ? Response.json({ data: team }) : Response.json({ error: "x" }, { status: 503 });
    if (init?.method !== "POST") return home ? Response.json({ data: home }) : Response.json({ error: "x" }, { status: 503 });
    posts.push({ url, body: JSON.parse(String(init.body)) });
    if (refuse) return Response.json({ error: refuse }, { status: 409 });
    const action = url.split("/").at(-1)!, body = posts.at(-1)!.body;
    server = server.map(order => !url.includes(order.id) ? order : { ...order, ...({ assign: { status: "assigned", assigned_user_id: "me", assignee: "Me" }, start: { status: "in_progress" }, diagnose: { diagnosis: String(body.diagnosis) }, resolve: { status: "resolved" }, close: { status: "completed" }, "hand-over": { status: "assigned", assigned_user_id: "ben", assignee: "Ben" } } as Record<string, Partial<Repair>>)[action] });
    return Response.json({ data: {} });
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function show(items: Repair[], role: Role = "maintenance", query = "") {
  server = items;
  function Page() { const [list, setList] = useState(items), [search, setSearch] = useState(query); return <HavenRepairs items={list} role={role} actorId="me" search={search} setSearch={setSearch} reload={async () => setList(server)} />; }
  return render(<Page />);
}
const two = [base, { ...base, id: "MO-2", room_number: "305", issue: "Shower drain is blocked", priority: "normal" }];

it("keeps an urgent repair ahead of a routine arrival, even with stale ranking", async () => {
  show(two);
  await waitFor(() => expect(screen.getByRole("article", { name: "Selected repair" }).textContent).toContain("Air conditioning"));
});

it("puts an arriving guest first within ordinary work", async () => {
  show(two.map(order => ({ ...order, priority:"normal" })));
  await waitFor(() => expect(within(screen.getByRole("article", { name: "Selected repair" })).getByText(/Shower drain/)).toBeTruthy());
  expect(screen.getByText("Guest arrival")).toBeTruthy();
});

it("walks one repair from claim to closed in the same dialog", async () => {
  show([base]);
  fireEvent.click(screen.getByRole("button", { name: "Claim" }));
  const dialog = within(screen.getByRole("dialog"));
  for (const name of ["Claim repair", "Start repair"]) fireEvent.click(await dialog.findByRole("button", { name }));
  fireEvent.click(await dialog.findByRole("button", { name: "Save cause" }));
  expect(await dialog.findByText("Write a short note first.")).toBeTruthy();
  fireEvent.change(dialog.getByLabelText("What is causing it?"), { target: { value: "Dirty filter" } });
  fireEvent.click(dialog.getByLabelText("No, until fixed"));
  fireEvent.click(dialog.getByRole("button", { name: "Save cause" }));
  expect(posts).toHaveLength(2);
  fireEvent.change(dialog.getByLabelText("Why can it not be used?"), { target: { value: "Too hot" } });
  fireEvent.click(dialog.getByRole("button", { name: "Save cause" }));
  fireEvent.change(await dialog.findByLabelText("What did you do?"), { target: { value: "Cleaned it" } });
  fireEvent.click(dialog.getByRole("button", { name: "Mark fixed" }));
  fireEvent.click(await dialog.findByRole("button", { name: "Close order" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(posts.map(post => post.url.split("/").at(-1))).toEqual(["assign", "start", "diagnose", "resolve", "close"]);
  expect(posts[2].body).toEqual({ diagnosis: "Dirty filter", severity: "normal", serviceabilityImpact: "blocked", serviceabilityReason: "Too hot", partsRequired: false, partsStatus: "none", externalServiceRequired: false });
  expect(posts[3].body).toEqual({ resolution: "Cleaned it", cleanupRequired: false });
  expect(screen.getByText("No open repairs")).toBeTruthy();
});

it("keeps what was typed when a save is refused", async () => {
  show([{ ...base, status: "in_progress", assigned_user_id: "me" }]);
  refuse = "This order is assigned to another technician.";
  fireEvent.click(screen.getByRole("button", { name: "Record cause" }));
  fireEvent.change(screen.getByLabelText("What is causing it?"), { target: { value: "Dirty filter" } });
  fireEvent.click(screen.getByRole("button", { name: "Save cause" }));
  expect(await screen.findByText(refuse)).toBeTruthy();
  expect((screen.getByLabelText("What is causing it?") as HTMLTextAreaElement).value).toBe("Dirty filter");
});

it.each([["normal", "high"], ["high", "urgent"]])("lets a manager explicitly escalate %s to %s with a reason", async (from, to) => {
  show([base, { ...base, id: "MO-3", priority: from, issue: "Loose tile" }], "manager");
  fireEvent.click(screen.getByRole("tab", { name: "Dispatch" }));
  expect(screen.queryByRole("button", { name: /Claim|Start|Report/ })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /Loose tile/ }));
  fireEvent.click(screen.getByRole("button", { name: "Raise priority" }));
  fireEvent.change(screen.getByLabelText("Why now?"), { target: { value: "VIP at 2 PM" } });
  expect(within(screen.getByRole("dialog")).getByRole("status").textContent?.toLowerCase()).toContain(to);
  expect(posts).toEqual([]);
  const reason = "Tile is loose at the bathroom entrance";
  fireEvent.change(screen.getByLabelText("Why now?"), { target: { value: reason } });
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Raise priority" }));
  await waitFor(() => expect(posts).toEqual([{ url: "/api/manager/maintenance/MO-3/escalate", body: { priority: to, reason } }]));
});

it("still works, and says so, when arrivals cannot be checked", async () => {
  home = null;
  show(two);
  expect(await screen.findByText("Guest arrivals could not be checked")).toBeTruthy();
  expect(screen.queryByText("No guest affected")).toBeNull();
  fireEvent.click(screen.getByRole("tab", { name: "Floors" }));
  expect(screen.getByText(/Floor information unavailable/)).toBeTruthy();
  expect(screen.getByRole("button", { name: /^Room 305: Shower drain/ })).toBeTruthy();
});

it("opens a repair from its room on the floor map", async () => {
  show([...two, { ...base, id: "MO-4", room_number: null, target_label: "Lobby", issue: "Loose floor tile" }, { ...base, id: "MO-5", room_number: "999", issue: "Old room" }]);
  fireEvent.click(screen.getByRole("tab", { name: "Floors" }));
  const map = within(await screen.findByRole("region", { name: "Repairs by floor" }));
  expect(map.getAllByText(/^Floor/).map(item => item.textContent)).toEqual(["Floor 5", "Floor 3"]);
  expect(map.queryByRole("button", { name: /306/ })).toBeNull();
  // No open repair may be missing from the map, even outside a listed room.
  expect(map.getByRole("button", { name: /^Lobby: Loose floor tile/ })).toBeTruthy();
  expect(map.getByRole("button", { name: /^Room 999: Old room/ })).toBeTruthy();
  fireEvent.click(map.getByRole("button", { name: /^Room 305: Shower drain is blocked. Guest arrives today/ }));
  expect(within(screen.getByRole("dialog")).getByText("Shower drain is blocked")).toBeTruthy();
});

it("lists every repair of a room that has more than one", async () => {
  show([...two, { ...base, id: "MO-6", room_number: "305", issue: "Loose tap" }]);
  fireEvent.click(screen.getByRole("tab", { name: "Floors" }));
  fireEvent.click(await screen.findByRole("button", { name: /^Room 305, 2 repairs/ }));
  expect(screen.getByRole("tab", { name: "Dispatch" }).getAttribute("aria-selected")).toBe("true");
  const list = within(screen.getByRole("region", { name: "Repairs" }));
  expect(list.getByText("Loose tap")).toBeTruthy();
  expect(list.getByText("Shower drain is blocked")).toBeTruthy();
});

it("opens a finished repair from a link by its id", () => {
  show([base, { ...base, id: "MO-9", status: "completed", issue: "Old leak" }], "maintenance", "MO-9");
  expect(within(screen.getByRole("region", { name: "Repairs" })).getByText("Old leak")).toBeTruthy();
});

it("says the Manager inspects the room only after a serious repair", async () => {
  const fixing: Repair = { ...base, status: "in_progress", assigned_user_id: "me", assignee: "Me", diagnosis: "Leak", serviceability_impact: "blocked", serviceability_reason: "Water on the floor" };
  for (const [priority, inspects] of [["high", true], ["urgent", true], ["critical", true], ["normal", false]] as const) {
    show([{ ...fixing, priority }]);
    fireEvent.click(await screen.findByRole("button", { name: "Mark fixed" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByRole("region", { name: "Room availability" }).textContent).toContain("Water on the floor");
    expect(Boolean(dialog.queryByText(/The Manager inspects the room once it is clean/))).toBe(inspects);
    expect(dialog.getByText(/can be sold again/)).toBeTruthy();
    cleanup();
  }
});

const names = () => [...(screen.getByLabelText(/Who/) as HTMLSelectElement).options].map(option => option.text);
const started: Repair = { ...base, status: "in_progress", assigned_user_id: "me", assignee: "Me", version: 4 };

it("hands a started repair to a teammate, with a reason", async () => {
  show([started]);
  fireEvent.click(screen.getByRole("button", { name: "Record cause" }));
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.click(dialog.getByRole("button", { name: "Hand over" }));
  await waitFor(() => expect(names()).toEqual(["Any technician", "Ben"]));
  fireEvent.click(dialog.getByRole("button", { name: "Hand over" }));
  expect(await dialog.findByText("Write a short note first.")).toBeTruthy();
  fireEvent.change(dialog.getByLabelText("Who takes it?"), { target: { value: "ben" } });
  fireEvent.change(dialog.getByLabelText("Why, and what is left to do?"), { target: { value: "Shift ended" } });
  fireEvent.click(dialog.getByRole("button", { name: "Hand over" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(posts).toEqual([{ url: "/api/maintenance/orders/MO-1/hand-over", body: { assignedUserId: "ben", reason: "Shift ended", expectedVersion: 4 } }]);
  expect(screen.getByText("Repair handed over: Room 508")).toBeTruthy();
});

it("lets a Manager reassign a repair, also a top priority one, and names who closes a fixed one", async () => {
  show([{ ...started, assigned_user_id: "rico", assignee: "Rico", status: "resolved" }], "manager");
  fireEvent.click(screen.getByRole("tab", { name: "Dispatch" }));
  fireEvent.click(screen.getByRole("button", { name: "Review reassignment" }));
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.click(dialog.getByRole("button", { name: "Reassign" }));
  await waitFor(() => expect(names()).toEqual(["Choose a technician", "Me", "Ben"]));
  fireEvent.change(dialog.getByLabelText("Why is it moving?"), { target: { value: "Rico left" } });
  fireEvent.click(dialog.getByRole("button", { name: "Reassign" }));
  expect(await dialog.findByText("Choose a technician first.")).toBeTruthy();
  expect(posts).toEqual([]);
});

it("can still leave a repair for the team when the list of technicians does not load", async () => {
  team = null;
  show([started]);
  fireEvent.click(screen.getByRole("button", { name: "Record cause" }));
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.click(dialog.getByRole("button", { name: "Hand over" }));
  expect(await dialog.findByText(/could not be loaded/)).toBeTruthy();
  fireEvent.change(dialog.getByLabelText("Why, and what is left to do?"), { target: { value: "Shift ended" } });
  fireEvent.click(dialog.getByRole("button", { name: "Hand over" }));
  await waitFor(() => expect(posts[0]?.body.assignedUserId).toBeNull());
});

it("defaults to Dispatch and keeps the chosen work order when switching layouts by keyboard", async () => {
  show(two.map(order => ({...order, priority:"normal"})));
  const dispatch = screen.getByRole("tab", { name: "Dispatch" });
  expect(dispatch.getAttribute("aria-selected")).toBe("true");
  await screen.findByText("Guest arrival");
  fireEvent.click(within(screen.getByRole("region", { name:"Repairs" })).getByText("Room 508"));
  fireEvent.keyDown(dispatch, {key:"End"});
  const route = screen.getByRole("tab", {name:"Route"});
  expect(route.getAttribute("aria-selected")).toBe("true");
  expect(within(screen.getByRole("article")).getByText(base.issue)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", {name:"Next stop"}));
  expect(within(screen.getByRole("article")).getByText(two[1].issue)).toBeTruthy();
  fireEvent.keyDown(route, {key:"ArrowRight"});
  expect(screen.getByRole("tab", {name:"Dispatch"}).getAttribute("aria-selected")).toBe("true");
  expect(within(screen.getByRole("article")).getByText(two[1].issue)).toBeTruthy();
});

it("filters by actual floor and resets to all open work across layouts", async () => {
  show(two.map(order => ({...order, priority:"normal"})));
  await screen.findByText("Guest arrival");
  fireEvent.click(screen.getByRole("button",{name:"Filter repairs"}));
  fireEvent.change(screen.getByLabelText("Location"),{target:{value:"5"}});
  expect(screen.queryByText(two[1].issue)).toBeNull();
  fireEvent.click(screen.getByRole("tab",{name:"Floors"}));
  expect(screen.queryByText("305")).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"Reset filters"}));
  expect(screen.getByText("305")).toBeTruthy();
});

it("opens the chosen work order directly on narrow screens, preserving the selected repair", async () => {
  show(two.map(order => ({...order, priority:"normal"})));
  await screen.findByText("Guest arrival");
  Object.defineProperty(screen.getByRole("region", {name:"Haven Repairs"}), "clientWidth", {value:360});
  fireEvent.click(screen.getByText("Room 508"));
  expect(within(screen.getByRole("dialog")).getByText(base.issue)).toBeTruthy();
});

it("limits related modules to the active role and supports room details", async () => {
  const onRoom = vi.fn(), onOpenWork = vi.fn();
  render(<HavenRepairs items={[base]} role="manager" actorId="me" search="" setSearch={vi.fn()} reload={async()=>{}} onRoom={onRoom}
    canOpen={key=>key==="inventory"} onOpenWork={onOpenWork} onReport={vi.fn()} />);
  expect(screen.queryByRole("button",{name:/Report issue|Housekeeping|Shift handover/})).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"Room details"}));
  expect(onRoom).toHaveBeenCalledWith(base);
  fireEvent.click(screen.getByRole("button",{name:"Supplies"}));
  expect(onOpenWork).toHaveBeenCalledWith("inventory");
});
