// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import PurchaseOrderList, { type PoOrder } from "./inventory-replenishment-panel";

afterEach(cleanup);

const order = (id: string, status: string): PoOrder => ({
  id, status, total: 100, version: 3,
  items: [{ itemId: "towels", name: "Towels", quantity: 10, unit: "pieces" }],
});
const orders = [
  order("po-draft", "draft"), order("po-ready", "approved"),
  { ...order("po-part1", "partially_received"), received_quantities: { towels: 4 } },
  order("po-done1", "received"), order("po-await", "pending_approval"),
  order("po-stop1", "cancelled"),
];

function renderOrders(receivingOnly = false) {
  const handlers = { onReceive: vi.fn(), onCancel: vi.fn() };
  render(<PurchaseOrderList orders={orders} vendors={[]} receivingOnly={receivingOnly} {...handlers} />);
  return { ...handlers, panel: within(screen.getByRole("region", { name: "Deliveries" })) };
}

const shown = () => [...document.querySelectorAll(".hp-orders li small")].map(item => /Order (\S+?),/.exec(item.textContent ?? "")?.[1]);

describe("purchase-order workspace lifecycle", () => {
  it("filters orders and routes confirmed delivery and cancel to the selected order", async () => {
    const { panel, onReceive, onCancel } = renderOrders();
    fireEvent.click(panel.getByRole("button", { name: /^To receive/ }));
    expect(shown()).toEqual(["po-ready", "po-part1"]);
    fireEvent.click(panel.getAllByRole("button", { name: "Check in" })[0]);
    const delivery = within(await screen.findByRole("dialog"));
    expect(onReceive).not.toHaveBeenCalled();
    fireEvent.click(delivery.getByRole("button", { name: "Add to stock" }));
    await waitFor(() => expect(onReceive).toHaveBeenCalledExactlyOnceWith(orders[1], [{ itemId: "towels", quantity: 10 }]));
    // Only the untouched order can be cancelled. A partly received one cannot.
    expect(panel.getAllByRole("button", { name: "Cancel order" })).toHaveLength(1);
    fireEvent.click(panel.getByRole("button", { name: "Cancel order" }));
    expect(onCancel).toHaveBeenCalledExactlyOnceWith(orders[1]);

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(panel.getAllByRole("button", { name: "Check in" })[1]);
    const remainder = within(await screen.findByRole("dialog"));
    expect(remainder.getByLabelText<HTMLInputElement>("Towels received").value).toBe("6");
    fireEvent.click(remainder.getByRole("button", { name: "Add to stock" }));
    await waitFor(() => expect(onReceive).toHaveBeenLastCalledWith(orders[2], [{ itemId: "towels", quantity: 6 }]));
  });

  it("keeps completed and cancelled orders immutable and unapproved orders out of receiving", () => {
    const { panel, onReceive, onCancel } = renderOrders();
    for (const [filter, id] of [[/^Received/, "po-done1"], [/^Cancelled/, "po-stop1"]] as const) {
      fireEvent.click(panel.getByRole("button", { name: filter }));
      expect(shown()).toEqual([id]);
      expect(panel.queryByRole("button", { name: "Check in" })).toBeNull();
      expect(panel.queryByRole("button", { name: "Cancel order" })).toBeNull();
    }
    fireEvent.click(panel.getByRole("button", { name: /^Not approved/ }));
    expect(shown()).toEqual(["po-draft", "po-await"]);
    expect(panel.getByText("Waiting for approval")).toBeTruthy();
    expect(panel.queryByRole("button", { name: /Check in|Submit|Create/ })).toBeNull();
    expect(panel.getAllByRole("button", { name: "Cancel order" })).toHaveLength(2);
    expect(onReceive).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("does not present missing receipt details as zero received", () => {
    const { panel } = renderOrders();
    fireEvent.click(panel.getByRole("button", { name: /^Received/ }));
    expect(panel.getByText("Towels: 10 ordered, receipt details not kept")).toBeTruthy();
  });

  it("limits the receiving-only workspace to delivery actions and honours dialog cancellation", async () => {
    const { panel, onReceive, onCancel } = renderOrders(true);
    expect(panel.queryByRole("button", { name: "Cancel order" })).toBeNull();
    expect(panel.queryByText(/₱/)).toBeNull();
    const receiveButtons = panel.getAllByRole("button", { name: "Check in" });
    expect(receiveButtons).toHaveLength(2);
    fireEvent.click(receiveButtons[0]);
    const delivery = within(await screen.findByRole("dialog"));
    fireEvent.click(delivery.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(onReceive).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
  });
});
