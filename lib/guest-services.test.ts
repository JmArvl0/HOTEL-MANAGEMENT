import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { userMessage } from "./errors";
import { newServiceId, planPublish, serviceChanges, type ServiceDraft, type StoredService } from "./guest-services";
import { guestServicesSnapshot, publishGuestServices } from "./guest-services-data";

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const row = (n: number, label: string, extra: Partial<StoredService> = {}): StoredService => ({ id: id(n), value: label.toLowerCase().replace(/ /g, "_"), label,
  department: "housekeeping", active: true, sort_order: n, inventory_item_id: null, pre_arrival_requestable: false, ...extra });
const saved = () => [row(1, "Extra towels", { inventory_item_id: "TOWEL", pre_arrival_requestable: true }), row(2, "Extra pillows"), row(3, "Room change", { department: "front_desk" }),
  row(4, "Baby crib", { active: false, inventory_item_id: "CRIB", pre_arrival_requestable: true })];
const added = (label: string) => ({ id: newServiceId(), label, department: "front_desk" as const, active: true, inventory_item_id: null, pre_arrival_requestable: false });
const rows = (plan: ReturnType<typeof planPublish>) => { if ("error" in plan) throw new Error(plan.error); return plan.rows; };

describe("planPublish", () => {
  it("numbers the list in guest order with hidden services last, and never changes a form key", () => {
    const [towels, pillows, room, crib] = saved();
    const plan = rows(planPublish(saved(), { services: [crib, room, { ...towels, label: " Bath towels " }, pillows], deleted: [] }, true));
    expect([...plan].sort((a, b) => a.sort_order - b.sort_order).map(item => [item.label, item.value, item.sort_order]))
      .toEqual([["Room change", "room_change", 1], ["Bath towels", "extra_towels", 2], ["Extra pillows", "extra_pillows", 3], ["Baby crib", "baby_crib", 4]]);
  });

  it("gives new services their own id and an unused key", () => {
    const plan = rows(planPublish(saved(), { services: [...saved(), added("Extra-Towels!"), added("毛布 毛布"), added("A".repeat(60))], deleted: [] }, true));
    const fresh = plan.filter(item => !saved().some(old => old.id === item.id));
    expect(fresh.map(item => item.value)).toEqual(["extra_towels_2", "service", "a".repeat(36)]);
    expect(fresh.every(item => /^[0-9a-f-]{36}$/.test(item.id))).toBe(true);
  });

  it("refuses to drop, repeat or invent a service", () => {
    const list = saved();
    for (const input of [{ services: list.slice(1), deleted: [] }, { services: [...list, list[0]], deleted: [] }, { services: list, deleted: [list[0].id] }, { services: list, deleted: [id(9)] }])
      expect(planPublish(saved(), input, true)).toMatchObject({ status: 409 });
  });

  it("hides a deleted service in the same write, so a failed delete never leaves it on offer", () => {
    const [towels, ...rest] = saved();
    const plan = planPublish(saved(), { services: rest, deleted: [towels.id] }, true);
    expect(rows(plan).find(item => item.id === towels.id)).toMatchObject({ active: false, value: "extra_towels" });
    expect(plan).toMatchObject({ deleted: [towels.id] });
  });

  it("writes the service that gives up a stock item before the one that takes it", () => {
    const [towels, pillows, ...rest] = saved();
    const plan = rows(planPublish(saved(), { services: [{ ...pillows, inventory_item_id: "TOWEL" }, { ...towels, inventory_item_id: null, pre_arrival_requestable: false }, ...rest], deleted: [] }, true));
    expect(plan.at(-1)?.id).toBe(pillows.id);
  });

  it("checks names, the last offered service and shared stock", () => {
    const list = saved();
    const refuse = (services: typeof list) => planPublish(saved(), { services, deleted: [] }, true);
    expect(refuse([{ ...list[0], label: " x " }, ...list.slice(1)])).toMatchObject({ status: 400, error: expect.stringContaining("2 to 60") });
    expect(refuse([{ ...list[0], label: "extra PILLOWS" }, ...list.slice(1)])).toMatchObject({ status: 400, error: expect.stringContaining("already has this name") });
    expect(refuse(list.map(item => ({ ...item, active: false })))).toMatchObject({ status: 400, error: expect.stringContaining("at least one") });
    expect(refuse([list[0], { ...list[1], inventory_item_id: "TOWEL" }, list[2], list[3]])).toMatchObject({ status: 400, error: expect.stringContaining("one service only") });
  });

  it("lets only a Manager change stock links and booking, for old and new services", () => {
    const [towels, ...rest] = saved();
    const attempt = (services: ServiceDraft[]) => planPublish(saved(), { services, deleted: [] }, false);
    expect(attempt([{ ...towels, pre_arrival_requestable: false }, ...rest])).toMatchObject({ status: 403 });
    expect(attempt([{ ...towels, inventory_item_id: null }, ...rest])).toMatchObject({ status: 403 });
    expect(attempt([...saved(), { ...added("Ice bucket"), inventory_item_id: "ICE" }])).toMatchObject({ status: 403 });
    expect(rows(attempt([{ ...towels, label: "Towels", active: false }, ...rest])).find(item => item.id === towels.id)).toMatchObject({ inventory_item_id: "TOWEL", pre_arrival_requestable: true });
  });
});

describe("messages", () => {
  it("are all approved public texts, so managers never see a generic one instead", () => {
    const source = ["lib/guest-services.ts", "lib/guest-services-data.ts", "app/api/catalog/request-types/route.ts"].map(path => readFileSync(path, "utf8")).join("");
    const texts = [...source.matchAll(/(?:error|message): "([^"]+)"/g)].map(match => match[1]);
    expect(texts.length).toBeGreaterThan(8);
    for (const text of texts) expect(userMessage(text, "generic")).toBe(text);
  });
});

describe("serviceChanges", () => {
  const changes = (draft: Parameters<typeof serviceChanges>[1]) => serviceChanges(saved(), draft, item => item);
  it("is empty for an untouched list", () => expect(changes(saved())).toEqual([]));
  it("reports hiding once, without calling it a move", () => {
    const [towels, ...rest] = saved();
    expect(changes([{ ...towels, active: false }, ...rest])).toEqual([{ what: "Extra towels hidden", title: "Extra towels: offered", from: "Stay and booking", to: "Hidden" }]);
  });
  it("names what was moved, renamed, added and deleted", () => {
    const [towels, pillows, room] = saved();
    expect(changes([pillows, { ...towels, label: "Towels" }, room, added("Ice bucket")]).map(change => change.what))
      .toEqual(["Extra towels renamed", "Ice bucket added", "Baby crib deleted", "Order changed"]);
  });
});

type Reply = { data?: unknown; error?: unknown };
function database(tables: Record<string, Reply>, writes: Record<string, Reply> = {}) {
  const calls: [string, unknown][] = [];
  const client = { from: (table: string) => {
    let reply = tables[table];
    const chain: Record<string, unknown> = { then: (done: (value: unknown) => unknown, fail: (reason: unknown) => unknown) => Promise.resolve({ data: null, error: null, ...reply }).then(done, fail) };
    for (const name of ["select", "order", "gte", "gt", "in", "limit", "eq"]) chain[name] = (...args: unknown[]) => { if (name === "in") calls.push(["in", args[1]]); return chain; };
    // Reads continue until a page comes back empty.
    chain.range = (from: number) => { if (from) reply = { ...reply, data: [] }; return chain; };
    for (const name of ["upsert", "delete"]) chain[name] = (value: unknown) => { calls.push([name, value]); reply = writes[name] ?? {}; return chain; };
    return chain;
  } };
  return { client: client as never, calls };
}

describe("guest services data", () => {
  const tables = { guest_request_catalog: { data: saved() }, guest_requests: { data: [{ id: "1", request_type: "extra_towels" }, { id: "2", request_type: "extra_towels" }] }, inventory: { data: [{ id: "TOWEL", name: "Bath towel", quantity: "0" }] } };

  it("counts requests and stock, and reports a failed read as unknown", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const good = await guestServicesSnapshot({ client: database(tables).client, role: "manager" });
    expect(good.services.map(item => item.asked)).toEqual([2, 0, 0, 0]);
    expect(good).toMatchObject({ canConfigureBooking: true, stock: [{ id: "TOWEL", quantity: 0 }] });
    const bad = await guestServicesSnapshot({ client: database({ ...tables, guest_requests: { error: { code: "X1" } }, inventory: { error: { code: "X1" } } }).client, role: "manager" });
    expect(bad.services.map(item => item.asked)).toEqual([null, null, null, null]);
    expect(bad.stock).toBeNull();
    expect(await guestServicesSnapshot({ client: database(tables).client, role: "admin" })).toMatchObject({ canConfigureBooking: false, stock: null });
  });

  it("publishes only on the version that was opened, in one write", async () => {
    const { version } = await guestServicesSnapshot({ client: database(tables).client, role: "manager" });
    const [towels, ...rest] = saved(), input = { version, services: rest, deleted: [towels.id] };
    const stale = database({ guest_request_catalog: { data: [{ ...saved()[0], label: "Changed" }, ...saved().slice(1)] } });
    expect(await publishGuestServices({ client: stale.client, role: "manager" }, input)).toMatchObject({ status: 409 });
    expect(stale.calls).toEqual([]);
    const live = database(tables);
    expect(await publishGuestServices({ client: live.client, role: "manager" }, input)).toEqual({ undeleted: 0 });
    expect(live.calls.map(([name]) => name)).toEqual(["upsert", "delete", "in"]);
    expect(live.calls.at(-1)).toEqual(["in", [towels.id]]);
  });

  it("explains stock conflicts, reports a failed delete, and throws anything else", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { version } = await guestServicesSnapshot({ client: database(tables).client, role: "manager" });
    const [towels, ...rest] = saved(), run = (writes: Record<string, Reply>) => publishGuestServices({ client: database(tables, writes).client, role: "manager" }, { version, services: rest, deleted: [towels.id] });
    expect(await run({ upsert: { error: { code: "23505" } } })).toMatchObject({ status: 409 });
    expect(await run({ upsert: { error: { code: "23503" } } })).toMatchObject({ status: 409 });
    expect(await run({ delete: { error: { code: "X1" } } })).toEqual({ undeleted: 1 });
    await expect(run({ upsert: { error: { code: "X1" } } })).rejects.toEqual({ code: "X1" });
  });
});
