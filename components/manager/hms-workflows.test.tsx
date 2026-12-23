// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import SuppliesPanel from "./supplies-panel";
import CashCountPanel from "./cash-count-panel";
import type { AccountingLedger } from "@/lib/accounting";
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const data = { items: [{ id: "ITM-1", name: "Hand towels", quantity: 10, reorder_point: 2, unit: "pieces", updated_at: "2026-11-03T08:00:00Z" }], movements: [] };
const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
describe("HMS workflow forms", () => {
 it("preserves a failed stock draft and reuses the operation key on an unchanged retry", async () => {
  const posts: Record<string, unknown>[] = [];
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => { if (!init?.method) return response({ data }); posts.push(JSON.parse(String(init.body))); return response({ error: "Save unavailable. Your entries are preserved." }, 503); }));
  render(<SuppliesPanel role="housekeeping" />);
  fireEvent.click(await screen.findByRole("button", { name: /Hand towels/ }));
  fireEvent.change(screen.getByLabelText("Taking"), { target: { value: "2" } });
  fireEvent.click(screen.getByLabelText("Something else"));
  fireEvent.change(screen.getByLabelText("What happened"), { target: { value: "Extra supplies" } });
  fireEvent.change(screen.getByLabelText("Room or place"), { target: { value: "Room 204" } });
  fireEvent.click(screen.getByRole("button", { name: "Record use" }));
  await screen.findByRole("alert");
  expect((screen.getByLabelText("Taking") as HTMLInputElement).value).toBe("2");
  expect((screen.getByLabelText("What happened") as HTMLInputElement).value).toBe("Extra supplies");
  expect(posts[0]).toMatchObject({ itemId: "ITM-1", kind: "issue", quantity: 2, expectedUpdated: null, reason: "Extra supplies", reference: "Room 204" });
  fireEvent.click(screen.getByRole("button", { name: "Record use" }));
  await waitFor(() => expect(posts).toHaveLength(2));
  expect(posts[0].idempotencyKey).toBe(posts[1].idempotencyKey);
 });
 it("keeps Manager stock visibility read-only", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => response({ data })));
  render(<SuppliesPanel role="manager" />);
  fireEvent.click(await screen.findByRole("button", { name: /Hand towels/ }));
  expect(screen.getByText("Housekeeping and Maintenance record use and counts.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Record use|Save count|Start a count/ })).toBeNull();
 });
 it("starts physical cash count blank and requires a variance explanation", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => response({ data: { status: "open", basis: "a".repeat(32), expectedCash: 3000, draft: null } })));
  const ledger = { cashShifts: [{ id: "shift-1", status: "open", staff_user_id: "actor", opening_amount: 1000, collected: 2000 }] } as unknown as AccountingLedger;
  render(<CashCountPanel ledger={ledger} actorId="actor" role="front_desk" onSaved={() => {}} />);
  const count = screen.getByLabelText("Physical cash counted (PHP)") as HTMLInputElement;
  await waitFor(() => expect(count.disabled).toBe(false));
  expect(count.value).toBe("");
  fireEvent.change(count, { target: { value: "2990" } });
  expect((screen.getByLabelText("Count note / variance explanation") as HTMLTextAreaElement).required).toBe(true);
  fireEvent.submit(screen.getByRole("button", { name: "Close shared drawer" }).closest("form")!);
  expect(screen.getByRole("alert").textContent).toContain("Explain the cash difference");
 });
 it("restricts shared drawer closure to its opener, the Manager or the Owner", () => {
  const ledger = { cashShifts: [{ id: "shift-1", status: "open", staff_user_id: "other", opening_amount: 1000, collected: 2000 }] } as unknown as AccountingLedger;
  render(<CashCountPanel ledger={ledger} actorId="actor" role="front_desk" onSaved={() => {}} />);
  expect(screen.queryByRole("button", { name: "Close shared drawer" })).toBeNull();
  expect(screen.getByText(/The opener, the day-close Manager or the Owner/)).toBeTruthy();
 });
});
