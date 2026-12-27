// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import PaymentCollectionDialog, { previewGroupShares } from "@/components/manager/payment-collection-dialog";
import { DepartureReview, folioAmount } from "./desk-finance";
import { FolioLedger } from "./folio-ledger";

const reservation = { id: "stay-1", guest_name: "Ava Cruz", room_number: "305", total: 1000, deposit_required: 300 };
const invoice = { id: "invoice-1", amount: "1000.25", paid: 300, credit_balance: 0 };
const actions = { onClose: vi.fn(), onRefresh: vi.fn(), onCollect: vi.fn(), onConfirm: vi.fn() };
const props = { ...actions, reservation, busy: false };

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it.each([undefined, null, false, " ", "unknown", "-10", -1, NaN, Infinity])("never treats %s as a settled balance", balance => {
  expect(folioAmount(balance)).toBeNull();
});

it("only offers checkout for a verified zero, including after a partial collection", () => {
  const view = render(<DepartureReview {...props} invoice={null} />);
  expect(screen.getByText("Balance unavailable")).toBeTruthy();
  fireEvent.click(screen.getByText("Refresh folio"));
  expect(actions.onRefresh).toHaveBeenCalledOnce();
  expect(screen.queryByText("Confirm checkout")).toBeNull();
  view.rerender(<DepartureReview {...props} invoice={{ ...invoice, balance: "700.25" }} />);
  expect(screen.getByText("₱700.25")).toBeTruthy();
  expect(screen.getByText(/₱700.25 due/)).toBeTruthy();
  fireEvent.click(screen.getByText("Collect payment"));
  expect(actions.onCollect).toHaveBeenCalledOnce();
  view.rerender(<DepartureReview {...props} invoice={{ ...invoice, balance: "0.25" }} />);
  expect(screen.queryByText("Confirm checkout")).toBeNull();
  view.rerender(<DepartureReview {...props} invoice={{ ...invoice, balance: "0.00" }} />);
  expect(screen.queryByText(/₱[\d.]+ due/)).toBeNull();
  expect(actions.onConfirm).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Confirm checkout"));
  expect(actions.onConfirm).not.toHaveBeenCalled();
  expect((screen.getByRole("button", { name: "Release room 305" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole("checkbox", { name: "The guest has left room 305." }));
  fireEvent.click(screen.getByRole("button", { name: "Release room 305" }));
  expect(actions.onConfirm).toHaveBeenCalledOnce();
  view.rerender(<DepartureReview {...props} busy invoice={{ ...invoice, balance: 0 }} />);
  fireEvent.click(screen.getByText("Please wait…"));
  expect(actions.onConfirm).toHaveBeenCalledOnce();
});

it("drops a prepared release when the folio changes, or when switching guests", () => {
  const paid = { ...invoice, balance: 0 };
  const view = render(<DepartureReview {...props} invoice={paid} />);
  fireEvent.click(screen.getByText("Confirm checkout"));
  fireEvent.click(screen.getByRole("checkbox"));
  view.rerender(<DepartureReview {...props} invoice={{ ...paid, balance: "5" }} />);
  expect(screen.queryByRole("checkbox")).toBeNull();
  view.rerender(<DepartureReview {...props} invoice={paid} reservation={{ ...reservation, id: "other", guest_name: "Grace Lee" }} />);
  expect(screen.queryByRole("checkbox")).toBeNull();
  expect(actions.onConfirm).not.toHaveBeenCalled();
});

it("keeps authoritative totals, reversed entries and role-provided actions accessible in Split", () => {
  const post = vi.fn(), statement = vi.fn(), detail = vi.fn(), late = vi.fn();
  const stay = { ...reservation, check_in: "2026-12-25", check_out: "2026-12-27", room_type: "Deluxe King", guests: 2 };
  const charges = ["Breakfast", "Laundry", "Tea", "Shuttle"].map((description, i) => ({
    id: String(i), description, amount: 250, status: i === 3 ? "reversed" : "posted",
  }));
  render(<DepartureReview {...props} reservation={stay} invoice={{ ...invoice, balance: "700.25" }} charges={charges}
    queue={<button>Departures</button>} tools={<button>Tools</button>}
    onPostCharge={post} onDetails={detail} onStatement={statement} onLateCheckout={late} />);
  expect(screen.getByText("₱700.25")).toBeTruthy();
  expect(screen.getByText("2 nights")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Departures" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Tools" })).toBeTruthy();
  fireEvent.click(screen.getByText(/more charges/));
  expect(screen.getByText("Shuttle · Reversed")).toBeTruthy();
  for (const label of ["Statement", "Post charge", "Check-out time", "Stay details", "View folio"]) fireEvent.click(screen.getByText(label));
  for (const action of [post, statement, late, detail, actions.onClose]) expect(action).toHaveBeenCalledOnce();
  expect(actions.onConfirm).not.toHaveBeenCalled();
});

it("requires a reference for GCash and only shows a receipt after recording succeeds", async () => {
  const fetcher = vi.fn().mockResolvedValue(Response.json({ data: {
    receipt: { documentNumber: "RCP-TEST", snapshot: { balance: 0 } },
  } }));
  vi.stubGlobal("fetch", fetcher);
  const onSaved = vi.fn();
  render(<PaymentCollectionDialog reservation={reservation} role="front_desk" suggestedAmount={700.25}
    returnToCheckout onClose={actions.onClose} onSaved={onSaved} />);
  expect((screen.getByLabelText("Amount (PHP)") as HTMLInputElement).value).toBe("700.25");
  fireEvent.click(screen.getByLabelText("GCash"));
  fireEvent.click(screen.getByText("Review payment"));
  expect(fetcher).not.toHaveBeenCalled();
  expect(screen.queryByLabelText("Verified payment receipt")).toBeNull();
  fireEvent.change(screen.getByLabelText("Transaction reference"), { target: { value: "TEST-012" } });
  fireEvent.click(screen.getByText("Review payment"));
  expect(screen.getByText("TEST-012")).toBeTruthy();
  expect(fetcher).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Record ₱700.25 via GCash"));
  expect(await screen.findByText("RCP-TEST")).toBeTruthy();
  expect(fetcher).toHaveBeenCalledOnce();
  expect(JSON.parse(fetcher.mock.calls[0][1].body)).toMatchObject({
    amount: 700.25, method: "gcash", reference: "TEST-012", allowOverpayment: false,
  });
  expect(onSaved).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByText("Return to checkout"));
  expect(actions.onClose).toHaveBeenCalledOnce();
});

it("keeps the same key for an uncertain retry and never invents a receipt or zero balance", async () => {
  const fetcher = vi.fn().mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(Response.json({ data: { receipt: { documentNumber: "RCP-RETRY" } } }));
  vi.stubGlobal("fetch", fetcher);
  render(<PaymentCollectionDialog reservation={reservation} role="front_desk" suggestedAmount={75}
    onClose={actions.onClose} onSaved={vi.fn()} />);
  fireEvent.click(screen.getByText("Review payment"));
  fireEvent.click(screen.getByText("Record ₱75.00 via Cash"));
  await screen.findByRole("alert");
  expect(screen.queryByLabelText("Verified payment receipt")).toBeNull();
  fireEvent.click(screen.getByText("Record ₱75.00 via Cash"));
  await screen.findByText("RCP-RETRY");
  expect(fetcher.mock.calls[0][1].body).toBe(fetcher.mock.calls[1][1].body);
  expect(screen.queryByText("₱0.00")).toBeNull();
});

it("retains each tender reference, blocks excess and records only the selected method", async () => {
  const fetcher = vi.fn().mockResolvedValue(Response.json({ data: {
    receipt: { documentNumber: "PARTIAL", snapshot: { balance: 10180 } },
  } }));
  vi.stubGlobal("fetch", fetcher);
  render(<PaymentCollectionDialog reservation={reservation} role="front_desk" suggestedAmount={12180}
    onClose={actions.onClose} onSaved={async () => 10180} />);
  const amount = screen.getByLabelText("Amount (PHP)");
  fireEvent.change(amount, { target: { value: "12500" } });
  expect(screen.getByRole("alert").textContent).toContain("₱12,180.00");
  fireEvent.submit(amount.closest("form")!);
  expect(fetcher).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Pay in full"));
  expect(screen.getByText("₱0.00")).toBeTruthy();
  fireEvent.change(amount, { target: { value: "2000" } });
  expect(screen.getByText("₱10,180.00")).toBeTruthy();
  fireEvent.click(screen.getByLabelText("GCash"));
  const reference = () => screen.getByLabelText("Transaction reference") as HTMLInputElement;
  fireEvent.change(reference(), { target: { value: "GC-1" } });
  fireEvent.click(screen.getByLabelText("Card"));
  expect(reference().value).toBe("");
  fireEvent.change(reference(), { target: { value: "CARD-1" } });
  fireEvent.click(screen.getByLabelText("GCash"));
  expect(reference().value).toBe("GC-1");
  fireEvent.click(screen.getByText("Review payment"));
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  expect(reference().value).toBe("GC-1");
  expect(fetcher).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Review payment"));
  fireEvent.click(screen.getByText("Record ₱2,000.00 via GCash"));
  expect(await screen.findByText("₱10,180.00 still due")).toBeTruthy();
  expect(screen.queryByText(/^(Paid|Folio settled)$/i)).toBeNull();
  expect(JSON.parse(fetcher.mock.calls[0][1].body)).toMatchObject({ amount: 2000, method: "gcash", reference: "GC-1" });
});

it("keeps the receipt snapshot separate from the current balance on a replay", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ data: {
    receipt: { documentNumber: "REPLAY", snapshot: { balance: 45 } },
  } })));
  render(<PaymentCollectionDialog reservation={reservation} role="front_desk" suggestedAmount={25}
    onClose={actions.onClose} onSaved={async () => 10} />);
  fireEvent.click(screen.getByText("Review payment"));
  fireEvent.click(screen.getByText("Record ₱25.00 via Cash"));
  expect(await screen.findByText("₱10.00 still due")).toBeTruthy();
  expect(screen.getByLabelText("Verified payment receipt").textContent).toContain("₱45.00");
});

it("distinguishes an authorized overpayment credit from settlement", async () => {
  const fetcher = vi.fn().mockResolvedValue(Response.json({ data: { receipt: { documentNumber: "CREDIT" } } }));
  vi.stubGlobal("fetch", fetcher);
  render(<PaymentCollectionDialog reservation={reservation} role="owner" suggestedAmount={99.99}
    onClose={actions.onClose} onSaved={async () => ({ balance: 0, credit: 0.01 })} />);
  fireEvent.change(screen.getByLabelText("Amount (PHP)"), { target: { value: "100" } });
  expect(screen.getByText("Additional folio credit")).toBeTruthy();
  expect(screen.getByText("₱0.01")).toBeTruthy();
  fireEvent.click(screen.getByText("Review payment"));
  fireEvent.click(screen.getByText("Record ₱100.00 via Cash"));
  expect(await screen.findByText("₱0.01 folio credit")).toBeTruthy();
  expect(screen.queryByText("Folio settled")).toBeNull();
  expect(JSON.parse(fetcher.mock.calls[0][1].body).allowOverpayment).toBe(true);
});

it("allocates a group payment proportionally, with spare centavos in room order", () => {
  expect(previewGroupShares([11, 11, 11], 1)).toEqual([0.34, 0.33, 0.33]);
  expect(previewGroupShares([100, 200], 0.01)).toEqual([0.01, 0]);
  expect(previewGroupShares([4, 6], 5)).toEqual([2, 3]);
  expect(previewGroupShares([4, 6], 11)).toEqual([]);
});

it("prevents cash review when the shared drawer is closed without blocking other methods", () => {
  const refresh = vi.fn();
  render(<PaymentCollectionDialog reservation={reservation} role="front_desk" suggestedAmount={5}
    onClose={actions.onClose} onSaved={vi.fn()} drawerOpen={false} onRefreshDrawer={refresh} />);
  expect((screen.getByText("Review payment") as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByText("Refresh drawer"));
  expect(refresh).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByLabelText("Card"));
  expect((screen.getByText("Review payment") as HTMLButtonElement).disabled).toBe(false);
});

it("sorts all activity together with signed credits, filters and preserves receipt permissions", () => {
  const detail = {
    payments: [{ id: "P", amount: 250, status: "paid", method: "gcash", submitted_at: "2026-01-04" }],
    charges: [{ id: "C", description: "Dinner", amount: 500, created_at: "2026-01-03" }],
    adjustments: [{ id: "A", transaction_type: "credit", direction: "credit", amount: 100, created_at: "2026-01-02" }],
    refunds: [{ id: "R", status: "pending", eligible_amount: 100, created_at: "2026-01-01" }], refundAttempts: [],
  };
  const onReceipt = vi.fn();
  const view = render(<FolioLedger detail={detail} />);
  fireEvent.click(screen.getByRole("tab", { name: "History" }));
  const summaries = view.container.querySelectorAll("summary");
  expect(summaries[0].textContent).toContain("−₱250.00");
  expect(summaries[1].textContent).toContain("Dinner");
  expect(summaries[2].textContent).toContain("−₱100.00");
  expect(summaries[3].textContent).toContain("Refund request");
  expect(screen.queryByText("View receipt")).toBeNull();
  view.rerender(<FolioLedger detail={detail} onReceipt={onReceipt} />);
  fireEvent.change(screen.getByLabelText("Filter transactions"), { target: { value: "Payment" } });
  expect(view.container.querySelectorAll("summary")).toHaveLength(1);
  fireEvent.click(screen.getByText("View receipt"));
  expect(onReceipt).toHaveBeenCalledWith("P");
});
