// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import PurchaseOrderList, { type PoOrder } from "./inventory-replenishment-panel";

afterEach(cleanup);

it("accepts only outstanding whole quantities and submits only the items delivered", async () => {
  const order: PoOrder = {
    id: "po-partial", status: "partially_received", total: 150, version: 3,
    items: [
      { itemId: "towels", name: "Towels", quantity: 10, unit: "pieces" },
      { itemId: "soap", name: "Soap", quantity: 2, unit: "bars" },
      { itemId: "shampoo", name: "Shampoo", quantity: 3, unit: "bottles" },
    ],
    received_quantities: { towels: 4, soap: 2 },
  };
  const onReceive = vi.fn();
  render(<PurchaseOrderList orders={[order]} vendors={[]} onReceive={onReceive} onCancel={vi.fn()} />);
  expect(screen.getByText("Towels: 4 of 10 received")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Check in" }));
  const dialog = within(await screen.findByRole("dialog"));
  const towels = dialog.getByLabelText<HTMLInputElement>("Towels received");
  const confirm = dialog.getByRole<HTMLButtonElement>("button", { name: "Add to stock" });
  expect(towels.value).toBe("6");
  expect(dialog.queryByLabelText("Soap received")).toBeNull();
  expect(dialog.getByText(/Missing items stay open for the next delivery/)).toBeTruthy();

  for (const wrong of ["7", "2.5", ""]) {
    fireEvent.change(towels, { target: { value: wrong } });
    expect(dialog.getByText("Enter a whole quantity from 0 to 6.")).toBeTruthy();
    expect(confirm.disabled).toBe(true);
  }
  fireEvent.change(towels, { target: { value: "3" } });
  expect(dialog.getByText("6 pieces expected, 3 stay open")).toBeTruthy();
  fireEvent.change(dialog.getByLabelText("Shampoo received"), { target: { value: "0" } });
  fireEvent.click(confirm);
  await waitFor(() => expect(onReceive).toHaveBeenCalledExactlyOnceWith(order, [{ itemId: "towels", quantity: 3 }]));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("keeps the entries open when the delivery was not saved", async () => {
  const order: PoOrder = { id: "po-1", status: "approved", total: 10, version: 1, items: [{ itemId: "soap", name: "Soap", quantity: 5, unit: "bars" }] };
  const onReceive = vi.fn(async () => false);
  render(<PurchaseOrderList orders={[order]} vendors={[]} onReceive={onReceive} onCancel={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Check in" }));
  fireEvent.change(screen.getByLabelText("Soap received"), { target: { value: "4" } });
  fireEvent.click(screen.getByRole("button", { name: "Add to stock" }));
  await waitFor(() => expect(screen.getByRole<HTMLButtonElement>("button", { name: "Add to stock" }).disabled).toBe(false));
  expect(screen.getByLabelText<HTMLInputElement>("Soap received").value).toBe("4");
});
