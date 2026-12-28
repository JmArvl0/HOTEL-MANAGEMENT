// @vitest-environment jsdom
// Haven Supplies: shortages first, no guess shown as a fact, and a count that never overwrites newer stock.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import SuppliesPanel, { type SupplyDeliveries } from "./supplies-panel";
import { daysLeft, incoming, movementText, parseQuantity, type Supply, type SupplyOrder } from "@/lib/supplies";

const item = (id: string, name: string, quantity: number, reorder_point: number, category = "Amenities"): Supply => ({ id, name, category, quantity, reorder_point, unit: "pcs", updated_at: `2026-12-22T01:00:00Z` });
const stock = () => [item("a", "Bath towels", 84, 60, "Linen"), item("b", "Shampoo", 42, 80), item("c", "Slippers", 0, 40)];
const order = (extra: Partial<SupplyOrder> = {}): SupplyOrder => ({ id: "po-12345678", status: "approved", total: 100, version: 1, items: [{ itemId: "b", name: "Shampoo", quantity: 120, unit: "bottles" }], ...extra });
const deliveries = (orders: SupplyOrder[] | null, extra: Partial<SupplyDeliveries> = {}): SupplyDeliveries => ({ orders, vendors: [], error: "", receivingOnly: true, retry: vi.fn(), receive: vi.fn(), cancel: vi.fn(), ...extra });
type Body = Record<string, unknown>;
function serve({ items = stock(), risks = [{ itemId: "b", predictedConsumption: 36 }] as unknown[] | null, post = (body: Body, list: Supply[]) => {
  const row = list.find(entry => entry.id === body.itemId)!;
  row.quantity = body.kind === "count" ? Number(body.quantity) : row.quantity - Number(body.quantity); row.updated_at = "2026-12-22T02:00:00Z";
  return Response.json({ data: { quantity: row.quantity } });
} } = {}) {
  const posts: Body[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") { const body = JSON.parse(String(init.body)); posts.push(body); return post(body, items); }
    if (String(url).includes("insights")) return risks ? Response.json({ data: { inventory: { items: risks } } }) : Response.json({ error: "x" }, { status: 503 });
    return Response.json({ data: { items: items.map(row => ({ ...row })), movements: [{ id: "m1", item_id: "b", quantity: 6, direction: "consumption", source_type: "stock_operation", note: "Room 508 · Room restock", created_at: "2026-12-22T01:00:00Z" }] } });
  }));
  return posts;
}
const names = () => [...document.querySelectorAll(".hp-entry strong")].map(node => node.textContent);
const row = (name: RegExp) => screen.getByRole("button", { name });
const loaded = () => screen.findByRole("region", { name: "Supplies" });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Haven Supplies", () => {
  it("lists shortages first and links each one to its incoming delivery", async () => {
    serve();
    render(<SuppliesPanel role="housekeeping" deliveries={deliveries([order()])} />);
    await loaded();
    expect(names()).toEqual(["Slippers", "Shampoo", "Bath towels"]);
    expect(row(/^Shelves/).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(row(/^Logbook/));
    expect(names()).toEqual(["Slippers", "Shampoo", "Bath towels"]);
    expect(row(/^Shampoo/).textContent).toContain("120 arriving");
    expect(row(/Slippers/).textContent).toContain("No delivery coming");
    await waitFor(() => expect(row(/^Shampoo/).textContent).toContain("About 3 days"));
    expect(row(/Bath towels/).textContent).toContain("Not enough history");
  });

  it("never reports an unread delivery list or estimate as none", async () => {
    serve({ risks: null });
    render(<SuppliesPanel role="housekeeping" deliveries={deliveries(null, { error: "Unavailable" })} />);
    await loaded();
    expect(screen.getByText("Deliveries could not be checked")).toBeTruthy();
    expect(document.body.textContent).not.toContain("No delivery coming");
    expect(document.body.textContent).not.toContain("no delivery coming");
    fireEvent.click(row(/^Logbook/));
    await waitFor(() => expect(row(/^Shampoo/).textContent).toContain("Not available"));
    cleanup();
    render(<SuppliesPanel role="front_desk" />);
    await loaded();
    expect(document.body.textContent).not.toMatch(/delivery/i);
    expect(screen.queryByRole("tab", { name: /Deliveries/ })).toBeNull();
  });

  it("keeps the filter, search and selected supply while switching layouts", async () => {
    serve();
    render(<SuppliesPanel role="manager" initialItemId="b" />);
    const detail = within(await screen.findByRole("dialog"));
    expect(detail.queryByRole("button", { name: "Record use" })).toBeNull();
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.change(screen.getByLabelText("Supply group"), { target: { value: "Amenities" } });
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Sham" } });
    await waitFor(() => expect(names()).toEqual(["Shampoo"]));
    for (const name of ["Logbook", "Shelves"]) {
      fireEvent.click(screen.getByRole("button", { name }));
      expect(row(/^Shampoo/).getAttribute("aria-current")).toBe("true");
      expect(screen.getByLabelText("Supply group")).toHaveProperty("value", "Amenities");
      expect(screen.getByRole("searchbox")).toHaveProperty("value", "Sham");
      expect(names()).toEqual(["Shampoo"]);
    }
  });

  it("stops a use larger than the shelf and explains missing details", async () => {
    const posts = serve();
    render(<SuppliesPanel role="maintenance" />);
    await loaded();
    fireEvent.click(row(/^Shampoo/));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText("Room restock, Room 508")).toBeTruthy();
    fireEvent.change(dialog.getByLabelText("Taking"), { target: { value: "43" } });
    expect(dialog.getByText("Only 42 pcs on the shelf.")).toBeTruthy();
    fireEvent.click(dialog.getByRole("button", { name: "Record use" }));
    fireEvent.change(dialog.getByLabelText("Taking"), { target: { value: "2" } });
    fireEvent.click(dialog.getByRole("button", { name: "Record use" }));
    expect(dialog.getByText("Enter the room or place.")).toBeTruthy();
    expect(posts).toHaveLength(0);
    fireEvent.change(dialog.getByLabelText("Room or place"), { target: { value: "Room 101" } });
    fireEvent.click(dialog.getByRole("button", { name: "Record use" }));
    await screen.findByText("Shampoo: 40 pcs on the shelf");
    expect(posts[0]).toMatchObject({ kind: "issue", quantity: 2, reason: "Room restock", reference: "Room 101", expectedUpdated: null });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("counts one supply at a time and saves only the differences", async () => {
    const posts = serve();
    render(<SuppliesPanel role="housekeeping" />);
    await loaded();
    fireEvent.click(row(/Start a count/));
    expect(screen.getByRole("heading", { name: "Shampoo" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Counted"), { target: { value: "40" } });
    expect(screen.getByText("−2 compared with the system")).toBeTruthy();
    fireEvent.click(row(/^Next supply$/));
    fireEvent.click(row(/^Same, 0$/));
    fireEvent.click(row(/^Skip$/));
    expect(screen.getByRole("heading", { name: "1 difference to review" })).toBeTruthy();
    expect(posts).toHaveLength(0);
    fireEvent.click(row(/^Save 1 correction$/));
    await screen.findByText("1 correction saved");
    expect(posts).toEqual([expect.objectContaining({ itemId: "b", kind: "count", quantity: 40, expectedUpdated: "2026-12-22T01:00:00Z", reason: "Physical count", reference: "Storeroom" })]);
  });

  it("keeps saved corrections when another one is refused, and asks for a recount of moved stock", async () => {
    const posts = serve({ post: (body, list) => {
      const target = list.find(entry => entry.id === body.itemId)!;
      target.updated_at = "2026-12-22T02:00:00Z";
      if (body.itemId === "c") { target.quantity = 5; return Response.json({ error: "This count changed since you opened it. Refresh and recount before correcting it." }, { status: 409 }); }
      target.quantity = Number(body.quantity);
      return Response.json({ data: { quantity: target.quantity } });
    } });
    render(<SuppliesPanel role="housekeeping" />);
    await loaded();
    fireEvent.click(row(/Start a count/));
    for (const value of ["40", "3"]) { fireEvent.change(screen.getByLabelText("Counted"), { target: { value } }); fireEvent.click(row(/^Next supply$/)); }
    fireEvent.click(row(/^Skip$/));
    fireEvent.click(row(/^Save 2 corrections$/));
    await screen.findByText(/The balance changed after you counted/);
    expect(posts.map(body => body.itemId)).toEqual(["b", "c"]);
    expect(screen.queryByRole("button", { name: /^Save/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Count again" }));
    expect(screen.getByRole("heading", { name: "Slippers" })).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>("Counted").value).toBe("");
    fireEvent.change(screen.getByLabelText("Counted"), { target: { value: "4" } });
    expect(screen.getByText("−1 compared with the system")).toBeTruthy();
  });

  it("returns an unfinished count to the same person only", async () => {
    serve();
    const first = render(<SuppliesPanel role="housekeeping" actorId="ana" />);
    await loaded();
    fireEvent.click(row(/Start a count/));
    fireEvent.click(row(/^Same, 42$/));
    first.unmount();
    const other = render(<SuppliesPanel role="housekeeping" actorId="ben" />);
    await loaded();
    expect(row(/Start a count/)).toBeTruthy();
    other.unmount();
  });

  it("checks in a single delivery from the list", async () => {
    serve();
    const receive = vi.fn(async () => true);
    render(<SuppliesPanel role="housekeeping" deliveries={deliveries([order()], { receive })} />);
    await loaded();
    fireEvent.click(row(/^Shampoo/));
    fireEvent.click(row(/^Check delivery/));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Add to stock" }));
    await waitFor(() => expect(receive).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: "po-12345678" }), [{ itemId: "b", quantity: 120 }]));
  });
});

describe("supply rules", () => {
  it("reads quantities, deliveries, days and history", () => {
    expect(["2", "2.5", "2.555", "1e3", "-1", ""].map(parseQuantity)).toEqual([2, 2.5, null, null, null, null]);
    expect(incoming([order({ status: "partially_received", received_quantities: { b: 20 } }), order({ status: "draft" }), order({ status: "received" })], "b")).toBe(100);
    expect(daysLeft(stock()[1], { predictedConsumption: 0 })).toBeNull();
    expect(daysLeft(stock()[1])).toBeNull();
    const move = { id: "1", item_id: "a", quantity: 3, created_at: "" };
    expect(movementText({ ...move, direction: "restock", source_type: "purchase_order", note: "PO receipt" })).toEqual({ change: 3, what: "Delivery received", where: "" });
    expect(movementText({ ...move, direction: "adjustment", note: "Staff stock count adjustment" })).toEqual({ change: -3, what: "Staff stock count adjustment", where: "" });
  });
});
