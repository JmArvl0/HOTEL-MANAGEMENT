// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import CashShiftsWorkspace from "./cash-shifts-workspace";
import OperationalHandoverPanel from "./operational-handover-panel";
import type { AccountingLedger } from "@/lib/accounting";
import type { CashRecord } from "@/lib/cash-shift-display";

const active = { id: "current-drawer", staff_user_id: "maria", staff_name: "Maria Santos", status: "open", opening_amount: 10000, collected: 24920, opened_at: "2026-11-04T07:00:00+08:00", location: "Front Desk", actual_cash: null, expected_cash: null, variance: null };
const closed = { ...active, id: "previous-drawer", staff_name: "John Cruz", status: "closed", opened_at: "2026-11-03T07:00:00+08:00", closed_at: "2026-11-03T15:00:00+08:00", expected_cash: 34920, actual_cash: 34850, variance: -70, close_notes: "Count verified, shortage retained" };
function ledger(shifts: CashRecord[] = [active, closed]): AccountingLedger {
  return {
    metrics: { grossCollected: 28420, refundsIssued: 3500, netCollections: 24920, outstandingBalance: 0, folioCredit: 0, pendingRefunds: 0, failedRefunds: 0, openCashShifts: shifts.filter(s => s.status === "open").length, unreconciledShifts: shifts.filter(s => s.status === "closed").length, cashVariance: -70, openReconciliationVariance: 0 },
    cashShifts: shifts, transactions: [{ id: "payment", cash_shift_id: "current-drawer", purpose: "stay_payment", amount: 28420, status: "paid", created_at: "2026-11-04T08:00:00+08:00", reservation_id: "HVN-0412", reference: "CASH-0412" }, { id: "refund", cash_shift_id: "current-drawer", purpose: "refund", amount: 3500, status: "paid", created_at: "2026-11-04T09:00:00+08:00", reservation_id: "HVN-0412", reference: "REF-0412" }], invoices: [], charges: [], adjustments: [], refunds: [], refundAttempts: [], reconciliations: [], documents: [],
  };
}
const emptyHandovers = { data: { staff: [], handovers: [] } };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const props = () => ({ ledger: ledger(), actorId: "maria", role: "front_desk" as const, search: "", setSearch: vi.fn(), onOpen: vi.fn(), onRefresh: vi.fn(), onOpenHandovers: vi.fn(), onCreateHandover: vi.fn(), onOpenReport: vi.fn() });
function readReply(url: string) {
  if (url.endsWith("/follow-up")) return { data: { handovers: [], reportDate: "2026-11-03", report: null, includesClose: null } };
  if (url.startsWith("/api/accounting/cash-shifts/")) return { data: { status: "open", basis: "a".repeat(32), expectedCash: 34920, draft: null } };
  return emptyHandovers;
}
function stubReads() { const fetch = vi.fn(async (url: string, init?: RequestInit) => reply(init?.method ? {} : readReply(url))); vi.stubGlobal("fetch", fetch); return fetch; }
function tab(name: string) { return screen.getByRole("tab", { name }); }
function countPanel() { return screen.getByRole("region", { name: "Physical count" }); }
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Cash & Shifts workspace", () => {
  it("keeps an unavailable historical shift separate from live cash on refresh", async () => {
    stubReads();
    const p = props();
    const { rerender } = render(<CashShiftsWorkspace {...p} />);
    await screen.findByText(/No open cash handovers/);
    fireEvent.click(tab("History"));
    fireEvent.click(screen.getByRole("button", { name: "View shift previous-drawer details" }));
    fireEvent.click(screen.getByRole("button", { name: "View cash movements" }));
    expect(screen.getByText(/#previous/)).toBeTruthy();
    rerender(<CashShiftsWorkspace {...p} ledger={ledger([active])} />);
    expect(screen.getByText(/no longer in the ledger/)).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Cash flow" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "View latest activity" }));
    expect(screen.getByRole("region", { name: "Cash flow" })).toBeTruthy();
  });

  it("keeps draft entry while using keyboard navigation, with no writes", async () => {
    const fetch = stubReads();
    render(<CashShiftsWorkspace {...props()} />);
    await screen.findByText(/No open cash handovers/);
    const amount = screen.getByLabelText("Physical cash counted (PHP)");
    fireEvent.change(amount, { target: { value: "34910" } });
    fireEvent.keyDown(tab("Drawer"), { key: "ArrowRight" });
    expect(tab("Activity").getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(tab("Activity"), { key: "ArrowRight" });
    expect(tab("History").getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(tab("History"), { key: "End" });
    expect(tab("Handover").getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(tab("Handover"), { key: "Home" });
    expect(screen.getByLabelText("Physical cash counted (PHP)")).toHaveProperty("value", "34910");
    expect(fetch.mock.calls.some(([, init]) => init?.method)).toBe(false);
  });

  it("keeps closed-drawer follow-up available without expanding it ahead of activity", async () => {
    stubReads();
    render(<CashShiftsWorkspace {...props()} ledger={ledger([closed])} />);
    expect(await screen.findByRole("button", { name: "Open daily report" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Shift details" }));
    expect(await within(screen.getByRole("dialog")).findByRole("region", { name: "Drawer closed next steps" })).toBeTruthy();
  });
  it("switches between the cash drawer and a real shift handover without losing the drawer", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => reply(url === "/api/staff/handovers" ? { data: { staff: [{ id: "maria", name: "Maria Santos", role: "front_desk" }], handovers: [{ id: "follow-up", source_type: "cash_shift", source_id: "current-drawer", submitted_by: "maria", follow_up_user_id: "maria", summary: "Confirm the drawer note with the next shift", submitted_at: "2026-11-04T07:02:00+08:00", acknowledged_at: null, resolved_at: null }] } } : readReply(url))));
    render(<CashShiftsWorkspace {...props()} />);
    await screen.findByText("Confirm the drawer note with the next shift");
    expect(screen.getByRole("tab", { name: "Drawer" }).getAttribute("aria-selected")).toBe("true");
    fireEvent.change(screen.getByLabelText("Physical cash counted (PHP)"), { target: { value: "34850" } });
    fireEvent.click(screen.getByRole("tab", { name: "Handover" }));
    expect(screen.getByRole("tab", { name: "Handover" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("region", { name: "Shift follow-up" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Physical count" })).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "Drawer" }));
    expect(screen.getByRole("heading", { name: "Physical count" })).toBeTruthy();
    expect((screen.getByLabelText("Physical cash counted (PHP)") as HTMLInputElement).value).toBe("34850");
  });
  it("keeps an unsubmitted draft only while mounted and sends no write when leaving the module", async () => {
    const writes = vi.fn();
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => { if (init?.method) writes(); return reply(readReply(url)); }));
    const p = props(); const first = render(<CashShiftsWorkspace {...p} />);
    await screen.findByText(/No open cash handovers/);
    fireEvent.change(screen.getByLabelText("Physical cash counted (PHP)"), { target: { value: "34850" } });
    first.unmount(); render(<CashShiftsWorkspace {...p} />);
    await screen.findByText(/No open cash handovers/);
    expect((screen.getByLabelText("Physical cash counted (PHP)") as HTMLInputElement).value).toBe("");
    expect(writes).not.toHaveBeenCalled();
  });
  it("shows the active drawer and paid refund basis without inventing a physical count or another open action", async () => {
    stubReads(); render(<CashShiftsWorkspace {...props()} />);
    await screen.findByText(/No open cash handovers/);
    expect(screen.getByRole("heading", { name: "Physical count" })).toBeTruthy();
    expect(screen.getAllByText("₱34,920.00").length).toBeGreaterThan(0);
    expect(screen.getByLabelText("Physical cash counted (PHP)")).toHaveProperty("value", "");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(within(countPanel()).getByRole("button", { name: "Count by bill" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Open cash shift" })).toBeNull();
    const activity = screen.getByRole("region", { name: "Recent activity" });
    expect(within(activity).getByText("−₱3,500.00")).toBeTruthy();
    fireEvent.click(within(activity).getByRole("button", { name: /Cash refund/ }));
    expect(within(screen.getByRole("dialog")).getByText("REF-0412")).toBeTruthy();
  });
  it("updates the Split summary from bills and coins and opens activity without saving", async () => {
    const fetch = stubReads();
    render(<CashShiftsWorkspace {...props()} />);
    await screen.findByText(/No open cash handovers/);
    const comparison = within(screen.getByRole("region", { name: "Shift summary" }));
    expect(comparison.getByText("+₱28,420.00")).toBeTruthy();
    expect(comparison.getByText("−₱3,500.00")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Count by bill" }));
    fireEvent.change(screen.getByLabelText("Pieces of ₱1,000"), { target: { value: "35" } });
    fireEvent.click(screen.getByRole("button", { name: "One more 25¢" }));
    fireEvent.click(screen.getByRole("button", { name: "Use total" }));
    expect(comparison.getByText(/Over by/).textContent).toContain("₱80.25");
    expect(screen.getByLabelText("Physical cash counted (PHP)")).toHaveProperty("value", "35000.25");
    fireEvent.click(screen.getByRole("button", { name: "View all" }));
    await waitFor(() => expect(document.activeElement).toBe(tab("Activity")));
    expect(screen.getByRole("region", { name: "Cash flow" })).toBeTruthy();
    expect(fetch.mock.calls.some(([, init]) => init?.method)).toBe(false);
  });
  it("requires an explicit decision before replacing a typed count with denominations", async () => {
    stubReads();
    render(<CashShiftsWorkspace {...props()} />);
    await screen.findByText(/No open cash handovers/);
    const field = screen.getByLabelText("Physical cash counted (PHP)");
    fireEvent.change(field, { target: { value: "34920" } });
    fireEvent.click(screen.getByRole("button", { name: "Count by bill" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(field).toHaveProperty("value", "34920");
    fireEvent.click(screen.getByRole("button", { name: "Count by bill" }));
    fireEvent.change(screen.getByLabelText("Pieces of ₱1,000"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Use total" }));
    expect(field).toHaveProperty("value", "34920");
    fireEvent.click(screen.getByRole("button", { name: "Replace total" }));
    expect(Number((field as HTMLInputElement).value)).toBe(1000);
  });
  it("keeps a loaded draft locked until selected and requires an explanation before review", async () => {
    const fetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method) throw new Error("No write before confirmation");
      if (!url.endsWith("/current-drawer")) return reply(readReply(url));
      const basis = "b".repeat(32);
      return reply({ data: { status: "open", basis, expectedCash: 34920,
        draft: { actualCash: 34919.75, basis, notes: "", updatedAt: "2026-11-04T03:00:00Z", version: 1 } } });
    });
    vi.stubGlobal("fetch", fetch);
    render(<CashShiftsWorkspace {...props()} />);
    const resume = await screen.findByRole("button", { name: "Resume saved draft" });
    const input = screen.getByLabelText("Physical cash counted (PHP)");
    expect(input).toHaveProperty("disabled", true);
    expect(screen.getByText("Short by ₱0.25")).toBeTruthy();
    fireEvent.click(resume);
    expect(input).toHaveProperty("value", "34919.75");
    const note = screen.getByLabelText("Count note / variance explanation");
    fireEvent.change(note, { target: { value: "  " } });
    fireEvent.click(screen.getByRole("button", { name: "Review count" }));
    expect(screen.getByText(/Explain the cash difference/)).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.change(note, { target: { value: "Coin shortage verified." } });
    fireEvent.click(screen.getByRole("button", { name: "Review count" }));
    expect(within(screen.getByRole("dialog")).getByText("Coin shortage verified.")).toBeTruthy();
    expect(fetch.mock.calls.some(([, init]) => init?.method)).toBe(false);
  });
  it("preserves a draft through Cancel, filtering and same-drawer refresh, then resets for a new drawer", async () => {
    stubReads(); const p = props(); const { rerender } = render(<CashShiftsWorkspace {...p} />);
    await screen.findByText(/No open cash handovers/);
    fireEvent.change(screen.getByLabelText("Physical cash counted (PHP)"), { target: { value: "34850" } });
    fireEvent.change(screen.getByLabelText("Count note / variance explanation"), { target: { value: "Independent count" } });
    fireEvent.click(screen.getByRole("button", { name: "Review count" }));
    fireEvent.click(screen.getByRole("button", { name: "Close dialog" }));
    fireEvent.click(tab("History"));
    fireEvent.change(screen.getByLabelText("Shift status"), { target: { value: "reconciled" } });
    fireEvent.click(tab("Drawer"));
    rerender(<CashShiftsWorkspace {...p} ledger={ledger([{ ...active, collected: 25020 }, closed])} />);
    expect((screen.getByLabelText("Physical cash counted (PHP)") as HTMLInputElement).value).toBe("34850");
    fireEvent.keyDown(document, { key: "Escape" });
    rerender(<CashShiftsWorkspace {...p} ledger={ledger([{ ...active, id: "replacement" }, closed])} />);
    expect((screen.getByLabelText("Physical cash counted (PHP)") as HTMLInputElement).value).toBe("");
    expect(screen.getByLabelText("Count note / variance explanation")).toHaveProperty("value", "");
  });
  it("does not expose closing inputs to another Front Desk cashier", async () => {
    stubReads(); render(<CashShiftsWorkspace {...props()} actorId="john" />);
    await screen.findByText(/No open cash handovers/);
    expect(screen.queryByRole("button", { name: "Review count" })).toBeNull();
    expect(screen.getByText(/Maria Santos owns this drawer/)).toBeTruthy();
    expect(screen.queryByLabelText("Physical cash counted (PHP)")).toBeNull();
  });
  it("requires an independent new count when the operator or role changes", async () => {
    stubReads(); const p = props(); const { rerender } = render(<CashShiftsWorkspace {...p} />);
    await screen.findByText(/No open cash handovers/);
    fireEvent.change(screen.getByLabelText("Physical cash counted (PHP)"), { target: { value: "34920" } });
    rerender(<CashShiftsWorkspace {...p} role="manager" actorId="sara" />);
    expect((screen.getByLabelText("Physical cash counted (PHP)") as HTMLInputElement).value).toBe("");
  });
  it("labels stale ledger data without clearing the count draft on refresh failure", async () => {
    stubReads(); const p = props(); const { rerender } = render(<CashShiftsWorkspace {...p} />);
    await screen.findByText(/No open cash handovers/);
    fireEvent.change(screen.getByLabelText("Physical cash counted (PHP)"), { target: { value: "34920" } });
    rerender(<CashShiftsWorkspace {...p} refreshError="Network unavailable" />);
    expect(screen.getByText(/Values below are from the last successful ledger read/)).toBeTruthy();
    expect((screen.getByLabelText("Physical cash counted (PHP)") as HTMLInputElement).value).toBe("34920");
  });
  it("retains failed-close input and idempotency key, then reports the server's final values", async () => {
    const writes: Record<string, unknown>[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (!init?.method) return reply(readReply(url));
      if (init.method === "PUT") { const count = JSON.parse(String(init.body)); return reply({ data: { ...count, version: 1, closeKey: "11111111-1111-4111-8111-111111111111", updatedAt: "2026-11-05T04:00:00Z" } }); }
      writes.push(JSON.parse(String(init.body)));
      return writes.length === 1 ? reply({ error: "Temporary close failure" }, 503) : reply({ data: { expectedCash: 35000, actualCash: 34850, variance: -150 } });
    }));
    render(<CashShiftsWorkspace {...props()} />); await screen.findByText(/No open cash handovers/);
    fireEvent.change(screen.getByLabelText("Physical cash counted (PHP)"), { target: { value: "34850" } });
    fireEvent.change(screen.getByLabelText("Count note / variance explanation"), { target: { value: "Physical count verified" } });
    fireEvent.click(screen.getByRole("button", { name: "Review count" }));
    expect(screen.getByRole("dialog", { name: "Confirm drawer close" })).toBeTruthy();
    expect(writes).toHaveLength(0);
    fireEvent.submit((screen.getByRole("button", { name: "Close shared drawer" }) as HTMLButtonElement).form!);
    await screen.findByText("Close result unavailable. Retry the same saved count.");
    expect(screen.queryByText("Temporary close failure")).toBeNull();
    expect(within(screen.getByRole("dialog")).getByText("₱34,850.00")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close dialog" }));
    expect(screen.queryByLabelText("Physical cash counted (PHP)")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Review unconfirmed close" }));
    fireEvent.submit((screen.getByRole("button", { name: "Retry closing drawer" }) as HTMLButtonElement).form!);
    await screen.findByText(/Drawer closed. Expected ₱35,000.00; counted ₱34,850.00; variance -₱150.00/);
    expect(writes).toHaveLength(2); expect(writes[0].idempotencyKey).toBe(writes[1].idempotencyKey);
    expect(writes[0].draftVersion).toBe(1);
  });
  it("cancels balanced reconciliation without a request and lets the Manager explicitly submit blank optional notes", async () => {
    const writes: { url: string; body: Record<string, unknown> }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => { if (!init?.method) return reply(emptyHandovers); writes.push({ url, body: JSON.parse(String(init.body)) }); return reply({ data: { status: "reconciled" } }); }));
    render(<CashShiftsWorkspace {...props()} role="manager" ledger={ledger([{ ...closed, variance: 0, actual_cash: 34920 }])} />);
    await screen.findByText(/No open cash handovers/);
    fireEvent.click(tab("History"));
    fireEvent.click(screen.getByRole("button", { name: "View shift previous-drawer details" }));
    fireEvent.click(screen.getByRole("button", { name: "Reconcile shift previous-drawer" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" })); expect(writes).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Reconcile shift previous-drawer" }));
    fireEvent.submit((screen.getByRole("button", { name: "Reconcile shift" }) as HTMLButtonElement).form!);
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]).toEqual({ url: "/api/accounting/cash-shifts/previous-drawer", body: { action: "reconcile" } });
  });
  it("requires an explanation for reconciled variance and targets the selected historical shift", async () => {
    const writes: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => { if (init?.method) writes.push(url); return reply(init?.method ? { data: {} } : emptyHandovers); }));
    render(<CashShiftsWorkspace {...props()} role="manager" />); await screen.findByText(/No open cash handovers/);
    fireEvent.click(tab("History"));
    fireEvent.click(screen.getByRole("button", { name: "View shift previous-drawer details" }));
    fireEvent.click(screen.getByRole("button", { name: "Reconcile shift previous-drawer" }));
    fireEvent.submit((screen.getByRole("button", { name: "Reconcile ₱70.00 shortage" }) as HTMLButtonElement).form!);
    expect(screen.getByText(/Explain the recorded variance/)).toBeTruthy(); expect(writes).toHaveLength(0);
    fireEvent.change(screen.getByLabelText("Reconciliation notes (required)"), { target: { value: "Review confirms shortage" } });
    fireEvent.submit((screen.getByRole("button", { name: "Reconcile ₱70.00 shortage" }) as HTMLButtonElement).form!);
    await screen.findByText(/Its recorded variance remains -₱70.00/);
    expect(writes).toEqual(["/api/accounting/cash-shifts/previous-drawer"]);
  });
  it("expands the selected history row, closes it on filters, and keeps full records available", async () => {
    stubReads(); const shifts = [active, ...Array.from({ length: 11 }, (_, i) => ({ ...closed, id: `history-${i}`, staff_name: `Cashier ${i}` }))];
    const p = props(); const { rerender } = render(<CashShiftsWorkspace {...p} ledger={ledger(shifts)} />); await screen.findByText(/No open cash handovers/);
    fireEvent.click(tab("History"));
    expect(screen.queryByRole("table", { name: "Cash shift history" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Next page of matching shifts" }));
    const toggle = screen.getByRole("button", { name: "View shift history-10 details" });
    expect(toggle.getAttribute("aria-controls")).toBe("cash-shift-detail-history-10");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(toggle.getAttribute("aria-label")).toContain("Hide shift");
    const details = screen.getByRole("region", { name: "Shift history-10 details" });
    expect(within(details).getByText("Counted")).toBeTruthy();
    expect(within(details).getByText("Count verified, shortage retained")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.keyDown(toggle, { key: "Escape" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    fireEvent.click(toggle);
    expect(screen.queryByRole("region", { name: "Shift history-10 details" })).toBeNull();
    fireEvent.click(toggle);
    fireEvent.change(screen.getByLabelText("Shift status"), { target: { value: "reconciled" } });
    expect(screen.queryByRole("region", { name: "Shift history-10 details" })).toBeNull();
    fireEvent.change(screen.getByLabelText("Shift status"), { target: { value: "all" } });
    fireEvent.click(screen.getByRole("button", { name: "Next page of matching shifts" }));
    fireEvent.click(screen.getByRole("button", { name: "View shift history-10 details" }));
    rerender(<CashShiftsWorkspace {...p} search="Cashier 3" ledger={ledger(shifts)} />);
    expect(screen.queryByRole("region", { name: "Shift history-10 details" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "View shift history-3 details" }));
    fireEvent.click(screen.getByRole("button", { name: "Open full record for shift history-3" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Count verified, shortage retained")).toBeTruthy();
    expect(within(dialog).getByText("Net collected")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close dialog" }));
    expect(tab("History").getAttribute("aria-selected")).toBe("true");
  });
  it("keeps the full ledger variance distinct from a filtered balanced shift and links activity", async () => {
    stubReads();
    render(<CashShiftsWorkspace {...props()} role="manager" ledger={ledger([active, closed, { ...closed, id: "reviewed", status: "reconciled", variance: 0, actual_cash: 34920 }])} />);
    await screen.findByText(/No open cash handovers/);
    fireEvent.click(tab("History"));
    const area = within(screen.getByRole("region", { name: "Shift history" }));
    fireEvent.click(area.getByRole("button", { name: "Filters" }));
    fireEvent.change(area.getByLabelText("Shift status"), { target: { value: "reconciled" } });
    expect(area.getByText(/Filtered variance/).textContent).toContain("₱0.00");
    expect(area.getByText(/All closed shifts/).textContent).toContain("-₱70.00");
    fireEvent.change(area.getByLabelText("Cash difference"), { target: { value: "short" } });
    expect(area.getByText(/No shifts match/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Awaiting review/ }));
    fireEvent.click(tab("History"));
    fireEvent.click(screen.getByRole("button", { name: "View shift previous-drawer details" }));
    fireEvent.click(screen.getByRole("button", { name: "View cash movements" }));
    const activity = screen.getByRole("region", { name: "Cash activity" });
    await waitFor(() => expect(document.activeElement).toBe(tab("Activity")));
    expect(activity.textContent).toContain("#previous");
    fireEvent.click(screen.getByRole("button", { name: "Return to current drawer" }));
    expect(activity.isConnected).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: /Stay payment.*₱28,420/ }));
    expect(within(screen.getByRole("dialog")).getByText("CASH-0412")).toBeTruthy();
  });
  it("keeps edits reversible until explicit confirmation and does not offer a manager the opening action", async () => {
    const fetch = stubReads();
    const p = props();
    const { rerender } = render(<CashShiftsWorkspace {...p} />);
    await screen.findByText(/No open cash handovers/);
    fireEvent.change(screen.getByLabelText("Physical cash counted (PHP)"), { target: { value: "34920" } });
    fireEvent.click(screen.getByRole("button", { name: "Review count" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit count" }));
    expect((screen.getByLabelText("Physical cash counted (PHP)") as HTMLInputElement).value).toBe("34920");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(fetch.mock.calls.some(([, init]) => init?.method)).toBe(false);
    rerender(<CashShiftsWorkspace {...p} role="manager" ledger={ledger([closed])} />);
    expect(screen.queryByRole("button", { name: "Open cash shift" })).toBeNull();
    expect(screen.getByRole("button", { name: "Reconcile latest shift" })).toBeTruthy();
  });
  it("filters handovers independently of resolution and targets the selected log entry", async () => {
    const p = props();
    const row = { source_type: "cash_shift", source_id: "previous-drawer", submitted_by: "maria", follow_up_user_id: "maria", submitted_at: active.opened_at };
    const handovers = [
      { ...row, id: "pending", summary: "Check count" },
      { ...row, id: "seen", summary: "Investigating", acknowledged_at: active.opened_at },
      { ...row, id: "done", summary: "Checked", acknowledged_at: active.opened_at, resolved_at: active.opened_at },
    ];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => reply(url === "/api/staff/handovers" ? { data: { handovers, staff: [] } } : readReply(url))));
    render(<CashShiftsWorkspace {...p} />);
    await screen.findByText("Check count");
    fireEvent.keyDown(tab("Drawer"), { key: "End" });
    const area = within(screen.getByRole("region", { name: "Shift follow-up" }));
    fireEvent.click(area.getByRole("button", { name: /Handover status/ }));
    fireEvent.click(screen.getByRole("option", { name: /In progress/ }));
    fireEvent.click(area.getByRole("button", { name: "View follow-up" }));
    expect(p.onOpenHandovers).toHaveBeenCalledWith("seen");
    fireEvent.click(area.getByRole("button", { name: /Handover status/ }));
    fireEvent.click(screen.getByRole("option", { name: /Resolved/ }));
    fireEvent.click(area.getByRole("button", { name: "View resolution" }));
    expect(p.onOpenHandovers).toHaveBeenCalledWith("done");
  });
  it("highlights a real assigned handover for the current staff role", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply({ data: { staff: [{ id: "maria", name: "Maria Santos", role: "front_desk" }], handovers: [{ id: "arrival", source_type: "reservation", source_id: "stay-1", submitted_by: "john", follow_up_user_id: "maria", summary: "Confirm late arrival at the desk", submitted_at: "2026-11-04T07:02:00+08:00", acknowledged_at: null, resolved_at: null }] } })));
    render(<OperationalHandoverPanel role="front_desk" actorId="maria" />);
    const focus = await screen.findByRole("region", { name: "Shift follow-up" });
    expect(within(focus).getByText("Confirm late arrival at the desk")).toBeTruthy();
    expect(within(focus).getByText("Maria Santos")).toBeTruthy();
    expect(within(focus).getByRole("button", { name: "Acknowledge" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Resolved/ }));
    expect(screen.queryByRole("region", { name: "Shift follow-up" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByRole("region", { name: "Shift follow-up" }).id).toBe("cash-follow-up-arrival");
  });
  it("keeps cash usable if handovers fail and does not convert that error into a zero count", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => url === "/api/staff/handovers" ? reply({ error: "Unavailable" }, 503) : reply(readReply(url))));
    render(<CashShiftsWorkspace {...props()} />); await screen.findByText(/Cash follow-up could not be confirmed/);
    expect(screen.queryByText(/No open cash handovers/)).toBeNull();
    expect(screen.getByRole("heading", { name: "Physical count" })).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Handover" }));
    expect(screen.queryByText(/No open cash handovers/)).toBeNull();
    expect(screen.queryByRole("group", { name: "Cash handover filters" })).toBeNull();
    expect(screen.getByRole("button", { name: "Retry handovers" })).toBeTruthy();
  });
  it("shows authorized source-linked follow-up and navigates to its existing record", async () => {
    const onOpenHandovers = vi.fn();
    vi.stubGlobal("fetch", vi.fn(async () => reply({ data: { staff: [{ id: "maria", name: "Maria Santos", role: "front_desk" }, { id: "john", name: "John Cruz", role: "front_desk" }], handovers: [{ id: "follow-up", source_type: "cash_shift", source_id: "previous-drawer", submitted_by: "john", follow_up_user_id: "maria", summary: "Investigate previous shortage", submitted_at: "2026-11-04T07:02:00+08:00", acknowledged_at: null, resolved_at: null }] } })));
    render(<CashShiftsWorkspace {...props()} onOpenHandovers={onOpenHandovers} />);
    await screen.findByText("Investigate previous shortage"); expect(screen.getByText(/Awaiting your acknowledgement/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "View follow-up" })); expect(onOpenHandovers).toHaveBeenCalledWith("follow-up");
    expect(screen.queryByText(/transferred/i)).toBeNull();
  });
  it("offers opening without fabricating an active drawer and retains recorded reconciled shortages", async () => {
    stubReads(); const p = props(); render(<CashShiftsWorkspace {...p} ledger={ledger([{ ...closed, status: "reconciled" }])} />);
    await screen.findByText(/No open cash handovers/); expect(screen.getByText("No drawer is open. Cash payments require an open drawer.")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "Open cash shift" })[0]); expect(p.onOpen).toHaveBeenCalledOnce();
    expect(screen.getAllByText(/Short by ₱70/).length).toBeGreaterThan(0); expect(screen.queryByRole("button", { name: /Reconcile shift/ })).toBeNull();
  });
  it("focuses the authorized handover record when navigating to existing Operational Handover", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply({ data: { staff: [], handovers: [{ id: "focused-record", source_type: "cash_shift", source_id: "previous-drawer", submitted_by: "john", follow_up_user_id: "maria", summary: "Selected cash follow-up", submitted_at: "2026-11-04T07:02:00+08:00", acknowledged_at: null, resolved_at: null }] } })));
    render(<OperationalHandoverPanel role="front_desk" actorId="maria" focusId="focused-record" />);
    await screen.findByRole("region", { name: "Shift follow-up" });
    await waitFor(() => expect(document.activeElement?.id).toBe("cash-follow-up-focused-record"));
    expect(screen.getByRole("button", { name: "Acknowledge" })).toBeTruthy();
  });
});

it("shows the linked historical shift first and handles a missing linked shift without substituting today's drawer", () => {
  stubReads();
  const { unmount } = render(<CashShiftsWorkspace {...props()} initialShiftId={closed.id} />);
  expect(screen.getByRole("dialog", { name: /John Cruz/ })).toBeTruthy();
  expect(tab("History").getAttribute("aria-selected")).toBe("true");
  unmount();
  render(<CashShiftsWorkspace {...props()} initialShiftId="unavailable" />);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByText(/unavailable in your ledger/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
  expect(screen.queryByText(/unavailable in your ledger/)).toBeNull();
});
