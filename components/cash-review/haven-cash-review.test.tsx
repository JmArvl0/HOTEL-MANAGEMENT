// @vitest-environment jsdom
import { useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import HavenCashReview from "@/components/cash-review/haven-cash-review";
import type { CashReview, Drawer } from "@/lib/cash-review";

const short: Drawer = { id: "S-1", who: "Carla Mendoza", day: "today", openedAt: "2026-12-21T22:00:00Z", closedAt: "2026-12-22T06:10:00Z", opening: 5000, received: 18450, refunded: 1200, other: 0, expected: 22250, counted: 21900, difference: -350, reviewed: false, recent: true, cashierNote: "Change was given twice", reviewNote: "", reviewer: "" };
const exact: Drawer = { ...short, id: "S-2", who: "Rhea Santos", day: "yesterday", counted: 22250, difference: 0, cashierNote: "" };
let desk: CashReview | null, refuse: boolean, sent: { url: string; method?: string; body: Record<string, unknown> }[];

beforeEach(() => {
  sent = []; refuse = false;
  desk = { assigned: true, drawers: [short, exact], loose: [{ id: "P-1", guest: "Grace Tan", booking: "HV-2207", reference: "OR-1", at: "2026-10-12T03:00:00Z", amount: 1500, refund: false, note: "", version: 0 }],
    refunds: [{ id: "F-1", guest: "Paolo Rivera", booking: "HV-9", amount: 6400, stage: "back", at: "2026-12-21T03:00:00Z", reason: "Cancelled", exception: false, reference: "", note: "Wrong account name", recent: true }] };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (!init?.method) return desk ? Response.json({ data: desk }) : Response.json({ error: "x" }, { status: 503 });
    const body = JSON.parse(String(init.body)); sent.push({ url, method: init.method, body });
    if (refuse) return Response.json({ error: "Unable to update this cash shift. Your entries are preserved." }, { status: 409 });
    const id = url.split("/").at(-1);
    desk = { ...desk!, drawers: desk!.drawers.map(row => row.id === id ? { ...row, reviewed: true, reviewNote: String(body.notes ?? "") } : row).sort((a, b) => Number(a.reviewed) - Number(b.reviewed)), loose: desk!.loose.map(row => row.id === body.paymentId ? { ...row, note: String(body.note), version: 1 } : row) };
    return Response.json({ data: {} });
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
function show(query = "") { function Page() { const [search, setSearch] = useState(query); return <HavenCashReview search={search} setSearch={setSearch} />; } return render(<Page />); }
const dialog = () => within(screen.getByRole("dialog"));

it("asks for a reason, saves the review and offers the next drawer", async () => {
  show();
  const priority = within(await screen.findByRole("region", { name: "Next drawer" }));
  expect(priority.getByRole("heading", { name: "Carla Mendoza" })).toBeTruthy();
  expect(priority.getByText("₱350 short")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Review drawer" }));
  expect(dialog().getByText("₱22,250")).toBeTruthy();
  fireEvent.click(dialog().getByRole("button", { name: "Finish review" }));
  expect(dialog().getByRole("alert").textContent).toBe("Write what you found first.");
  expect(sent).toHaveLength(0);
  fireEvent.change(dialog().getByLabelText("What did you find?"), { target: { value: "Matched the receipts" } });
  fireEvent.click(dialog().getByRole("button", { name: "Finish review" }));
  expect(await dialog().findByText("Drawer reviewed.")).toBeTruthy();
  expect(sent[0]).toEqual({ url: "/api/accounting/cash-shifts/S-1", method: "PATCH", body: { action: "reconcile", notes: "Matched the receipts" } });
  fireEvent.click(dialog().getByRole("button", { name: "Review next drawer" }));
  expect(dialog().getByText("The count matches")).toBeTruthy();
  fireEvent.click(dialog().getByRole("button", { name: "Finish review" }));
  await waitFor(() => expect(sent[1]?.body).toEqual({ action: "reconcile" }));
  expect(await screen.findByText("Every closed drawer is reviewed")).toBeTruthy();
});
it("keeps the recorded total when payments differ and never submits a suggested reason on selection", async () => {
  desk = { ...desk!, drawers: [{ ...short, received: 18500, other: -50 }] };
  show();
  fireEvent.click(await screen.findByRole("button", { name: "Review drawer" }));
  expect(dialog().getByText("Cash breakdown").closest("details")?.open).toBe(true);
  expect(dialog().getByText("−₱50")).toBeTruthy();
  expect(dialog().getByText("₱22,250")).toBeTruthy();
  const note = dialog().getByLabelText("What did you find?") as HTMLTextAreaElement;
  fireEvent.change(note, { target: { value: "Verified." } });
  fireEvent.click(dialog().getByRole("button", { name: "Missing receipt" }));
  expect(note.value).toBe("Verified. Missing receipt");
  expect(document.activeElement).toBe(note);
  fireEvent.click(dialog().getByRole("button", { name: "Cancel" }));
  fireEvent.click(dialog().getByRole("button", { name: "Discard" }));
  expect(sent).toHaveLength(0);
});
it("keeps the note after a failed save", async () => {
  refuse = true; show();
  fireEvent.click(await screen.findByRole("button", { name: "Review drawer" }));
  fireEvent.change(dialog().getByLabelText("What did you find?"), { target: { value: "Matched" } });
  fireEvent.click(dialog().getByRole("button", { name: "Finish review" }));
  await dialog().findByRole("alert");
  expect((dialog().getByLabelText("What did you find?") as HTMLTextAreaElement).value).toBe("Matched");
});
it("saves a note on cash with no drawer", async () => {
  show();
  fireEvent.click(await screen.findByRole("button", { name: /^Grace Tan, Cash/ }));
  fireEvent.change(dialog().getByLabelText("What did you find?"), { target: { value: "Receipt found" } });
  fireEvent.click(dialog().getByRole("button", { name: "Save note" }));
  expect(await dialog().findByText("Note saved.")).toBeTruthy();
  expect(sent[0]).toEqual({ url: "/api/accounting/cash-exceptions", method: "POST", body: { paymentId: "P-1", note: "Receipt found", version: 0 } });
});
it("only follows a refund", async () => {
  show();
  fireEvent.click(await screen.findByRole("button", { name: /^Paolo Rivera, Back/ }));
  expect(dialog().getByText("Wrong account name")).toBeTruthy();
  expect(dialog().queryByRole("textbox")).toBeNull();
});
it("is view only for a Manager who is not assigned", async () => {
  desk = { ...desk!, assigned: false }; show();
  fireEvent.click(await screen.findByRole("button", { name: "Open drawer" }));
  expect(dialog().queryByRole("button", { name: "Finish review" })).toBeNull();
  expect(dialog().getByText(/^Ask the Owner/)).toBeTruthy();
});
it("shows no amounts when the read fails", async () => {
  desk = null; show();
  expect(await screen.findByText("Drawers and refunds could not be loaded")).toBeTruthy();
  expect(document.body.textContent).not.toContain("₱");
});
it("searches in the list", async () => {
  show("rhea");
  expect((await screen.findByRole("tab", { name: "List" })).getAttribute("aria-selected")).toBe("true");
  expect(screen.getByRole("button", { name: "Open Rhea Santos, Exact" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: /^Open Carla/ })).toBeNull();
});
it("keeps shortages and overages separate, excludes missing counts, and navigates by keyboard", async () => {
  desk = { ...desk!, drawers: [short, { ...exact, counted: 22400, difference: 150 }, { ...exact, id: "S-3", counted: null, difference: null }] };
  show();
  const totals = within(await screen.findByLabelText("Unreviewed drawers with counts"));
  expect(totals.getByText("₱350")).toBeTruthy();
  expect(totals.getByText("₱150")).toBeTruthy();
  expect(screen.getByText(/1 without a saved count/)).toBeTruthy();
  fireEvent.keyDown(screen.getByRole("tab", { name: "By day" }), { key: "ArrowRight" });
  expect(screen.getByRole("tab", { name: "List" }).getAttribute("aria-selected")).toBe("true");
});
it("pauses review until the failed read recovers", async () => {
  show(); await screen.findByRole("button", { name: "Review drawer" });
  const previous = desk; desk = null;
  fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
  await screen.findByText("The latest amounts could not be loaded");
  fireEvent.click(screen.getByRole("button", { name: "Open drawer" }));
  expect(dialog().queryByRole("button", { name: "Finish review" })).toBeNull();
  desk = previous;
  fireEvent.click(dialog().getByRole("button", { name: "Refresh" }));
  expect(await dialog().findByRole("button", { name: "Finish review" })).toBeTruthy();
  expect(sent).toHaveLength(0);
});

it.each([true, false])("keeps both refund layouts read-only for Manager (assigned %s)", async assigned => {
  desk = { ...desk!, assigned };
  show();
  fireEvent.click(await screen.findByRole("tab", { name: "Refunds" }));
  expect(screen.getByRole("button", { name: "Settlement" }).getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "Ledger" }));
  fireEvent.click(screen.getByRole("button", { name: /Paolo Rivera/ }));
  expect(dialog().getByText("Wrong account name")).toBeTruthy();
  expect(dialog().queryByRole("textbox")).toBeNull();
  expect(dialog().queryByRole("button", { name: /resend|outcome/i })).toBeNull();
});
