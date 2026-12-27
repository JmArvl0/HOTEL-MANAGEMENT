// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import CashCountPanel, { type CashCountPresentation } from "./cash-count-panel";
import type { AccountingLedger } from "@/lib/accounting";

const basis = "a".repeat(32), nextBasis = "b".repeat(32);
const closeKey = "11111111-1111-4111-8111-111111111111";
const shift = { id: "drawer", staff_user_id: "cashier", status: "open", opening_amount: 1000, collected: 2000 };
const ledger = { cashShifts: [shift], transactions: [] } as unknown as AccountingLedger;
const response = (data: unknown, status = 200) => new Response(JSON.stringify(status === 200 ? { data } : { error: data }), { status });
function setup() {
  let saved: Record<string, unknown> | null = null;
  const fetch = vi.fn(async (_url: string, init?: RequestInit): Promise<Response> => {
    if (init?.method === "PUT") {
      const value = JSON.parse(String(init.body));
      saved = { actualCash: value.actualCash, notes: value.notes, basis: value.basis, version: (saved?.version as number ?? 0) + 1, closeKey, updatedAt: "2026-11-05T04:00:00Z", invalidatedAt: null, stale: false };
      return response(saved);
    }
    if (init?.method === "PATCH") return response({ expectedCash: 3000, actualCash: 3000, variance: 0 });
    return response({ status: "open", basis, expectedCash: 3000, draft: saved });
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}
const props = () => ({ ledger, actorId: "cashier", role: "front_desk" as const, onSaved: vi.fn(), onStale: vi.fn() });
async function enterCount() {
  await waitFor(() => expect((screen.getByLabelText("Physical cash counted (PHP)") as HTMLInputElement).disabled).toBe(false));
  fireEvent.change(screen.getByLabelText("Physical cash counted (PHP)"), { target: { value: "3000" } });
}
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const split = ({ entry }: CashCountPresentation) => <section aria-label="Physical count">{entry}</section>;
const amount = () => screen.getByLabelText("Physical cash counted (PHP)");
const button = (name: string) => screen.getByRole("button", { name });

describe("Split physical count", () => {
  it.each(["manager", "owner"] as const)("keeps %s counts behind the server check and opens the same review", async role => {
    const fetch = setup();
    fetch.mockResolvedValueOnce(response("Count unavailable", 403));
    render(<CashCountPanel {...props()} role={role} actorId="reviewer" renderWorkspace={split} />);
    const reload = await screen.findByRole("button", { name: "Reload saved count" });
    expect(screen.queryByRole("button", { name: "Review count" })).toBeNull();
    expect(screen.queryByRole("textbox", { name: "Physical cash counted (PHP)" })).toBeNull();
    fireEvent.click(reload);
    await enterCount();
    fireEvent.click(button("Review count"));
    expect(within(screen.getByRole("dialog")).getByText("Balanced")).toBeTruthy();
    fireEvent.click(button("Edit count"));
    expect(document.activeElement).toBe(amount());
    expect(fetch.mock.calls.some(([, init]) => init?.method)).toBe(false);
  });
  it("stages bill counts until applied and preserves the typed amount, note and pieces on cancel", async () => {
    const fetch = setup();
    render(<CashCountPanel {...props()} renderWorkspace={split} />);
    await enterCount();
    expect(screen.queryByRole("textbox", { name: /Count note/ })).toBeNull();
    fireEvent.click(button("Add closing note"));
    const note = screen.getByRole("textbox", { name: /Count note/ });
    fireEvent.change(note, { target: { value: "Desk count" } });
    fireEvent.click(button("Count by bill"));
    fireEvent.click(button("One more ₱1,000"));
    fireEvent.click(button("One more 25¢"));
    expect(within(screen.getByRole("dialog")).getByText("₱1,000.25")).toBeTruthy();
    fireEvent.click(button("Use total"));
    expect(screen.getByText("Replace the typed total?")).toBeTruthy();
    expect(amount()).toHaveProperty("value", "3000");
    fireEvent.click(button("Back"));
    fireEvent.click(button("One more ₱1,000"));
    fireEvent.click(button("Use total"));
    fireEvent.click(button("Replace total"));
    expect(amount()).toHaveProperty("value", "2000.25");
    expect(note).toHaveProperty("value", "Desk count");
    fireEvent.click(button("Edit bills"));
    fireEvent.click(button("One less 25¢"));
    fireEvent.click(button("Cancel"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(amount()).toHaveProperty("value", "2000.25");
    fireEvent.click(button("Edit bills"));
    expect(screen.getByLabelText("Pieces of 25¢")).toHaveProperty("value", "1");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(fetch.mock.calls.some(([, init]) => init?.method)).toBe(false);
  });
  it("accepts grouped peso amounts and zero but rejects sub-centavos, exponents and out-of-range amounts", async () => {
    const fetch = setup();
    render(<CashCountPanel {...props()} renderWorkspace={split} />);
    await enterCount();
    for (const value of ["3000.001", "-1", "1e6", "10000000.01", "2,00"]) {
      fireEvent.change(amount(), { target: { value } });
      expect(button("Save draft")).toHaveProperty("disabled", true);
      fireEvent.click(button("Review count"));
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(document.activeElement).toBe(amount());
      expect(amount().getAttribute("aria-invalid")).toBe("true");
    }
    fireEvent.change(amount(), { target: { value: "3,000.00" } });
    expect(amount()).toHaveProperty("value", "3000.00");
    fireEvent.click(button("Review count"));
    expect(within(screen.getByRole("dialog")).getByText("Balanced")).toBeTruthy();
    fireEvent.click(button("Edit count"));
    fireEvent.change(amount(), { target: { value: "0" } });
    fireEvent.click(button("Review count"));
    const note = screen.getByRole("textbox", { name: /Count note/ });
    expect(document.activeElement).toBe(note);
    expect(note).toHaveProperty("required", true);
    expect(fetch.mock.calls.some(([, init]) => init?.method)).toBe(false);
    fireEvent.click(button("Save draft"));
    await screen.findByText(/Draft saved at/);
    const writes = fetch.mock.calls.filter(([, init]) => init?.method);
    expect(writes).toHaveLength(1);
    expect(JSON.parse(String(writes[0][1]?.body))).toEqual({ actualCash: 0, notes: "", basis, version: 0 });
    expect(button("Save draft")).toHaveProperty("disabled", true);
  });
  it("blocks a stale final review after a new linked payment and requires an independent recount", async () => {
    const fetch = setup();
    const p = props();
    const { rerender } = render(<CashCountPanel {...p} renderWorkspace={split} />);
    await enterCount();
    fireEvent.click(button("Review count"));
    fetch.mockImplementation(async () => response({ status: "open", basis: nextBasis, expectedCash: 3100, draft: null }));
    const changed = { ...ledger, transactions: [{ id: "new", cash_shift_id: shift.id, status: "paid", amount: 100 }] };
    rerender(<CashCountPanel {...p} renderWorkspace={split} ledger={changed} />);
    await within(screen.getByRole("dialog")).findByText(/Cash activity changed/);
    expect(button("Close shared drawer")).toHaveProperty("disabled", true);
    fireEvent.click(button("Edit count"));
    fireEvent.click(button("Start a fresh count"));
    expect(amount()).toHaveProperty("value", "");
    expect(fetch.mock.calls.some(([, init]) => init?.method)).toBe(false);
  });
});

describe("saved physical cash counts", () => {
  it("explicitly saves and restores a draft after remount, without closing the drawer", async () => {
    const fetch = setup(); const p = props(); const first = render(<CashCountPanel {...p} />);
    await enterCount(); fireEvent.change(screen.getByLabelText("Count note / variance explanation"), { target: { value: "Counted independently" } });
    fireEvent.click(screen.getByRole("button", { name: "Save draft & return" }));
    await screen.findByText(/Draft saved at/);
    expect(fetch.mock.calls.filter(([, init]) => init?.method === "PATCH")).toHaveLength(0);
    first.unmount(); render(<CashCountPanel {...p} />);
    fireEvent.click(await screen.findByRole("button", { name: "Resume saved draft" }));
    expect((screen.getByLabelText("Physical cash counted (PHP)") as HTMLInputElement).value).toBe("3000");
    expect((screen.getByLabelText("Count note / variance explanation") as HTMLTextAreaElement).value).toBe("Counted independently");
  });
  it("keeps input and an honest unsaved state when save fails", async () => {
    setup(); vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => init?.method ? response("Save unavailable", 503) : response({ status: "open", basis, expectedCash: 3000, draft: null })));
    render(<CashCountPanel {...props()} />); await enterCount();
    fireEvent.click(screen.getByRole("button", { name: "Save draft & return" }));
    await screen.findByText("We couldn't confirm the save. Reload the drawer to check your saved count.");
    expect(screen.queryByText("Save unavailable")).toBeNull();
    expect((screen.getByLabelText("Physical cash counted (PHP)") as HTMLInputElement).value).toBe("3000");
    expect(screen.getByText(/Unsaved changes/)).toBeTruthy();
  });
  it("closes using the stored version/key and retries the identical request after a lost response", async () => {
    const fetch = setup(); let first = true;
    const original = fetch.getMockImplementation()!;
    fetch.mockImplementation(async (url, init) => {
      if (init?.method === "PATCH" && first) { first = false; throw new Error("Connection lost"); }
      return original(url, init);
    });
    const p = props(); render(<CashCountPanel {...p} />); await enterCount();
    fireEvent.click(screen.getByRole("button", { name: "Close shared drawer" }));
    await screen.findByText("Close result unavailable. Retry the same saved count.");
    expect(screen.queryByText("Connection lost")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retry closing drawer" }));
    await waitFor(() => expect(p.onSaved).toHaveBeenCalled());
    const writes = fetch.mock.calls.filter(([, init]) => init?.method === "PATCH");
    expect(writes).toHaveLength(2);
    expect(JSON.parse(String(writes[0][1]?.body))).toEqual({ action: "close", draftVersion: 1, idempotencyKey: closeKey });
    expect(writes[0][1]?.body).toBe(writes[1][1]?.body);
    expect(fetch.mock.calls.filter(([, init]) => init?.method === "PUT")).toHaveLength(1);
  });
  it("requires a fresh count when a restored draft has stale activity", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => response({ status: "open", basis: nextBasis, expectedCash: 3000, draft: { actualCash: 3000, notes: "Old count", basis, version: 2, closeKey, updatedAt: "2026-11-05T04:00:00Z", stale: true } })));
    render(<CashCountPanel {...props()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Resume saved draft" }));
    expect(screen.getByText(/Cash activity changed/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Close shared drawer" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Start a fresh count" }));
    expect((screen.getByLabelText("Physical cash counted (PHP)") as HTMLInputElement).value).toBe("");
  });
});
