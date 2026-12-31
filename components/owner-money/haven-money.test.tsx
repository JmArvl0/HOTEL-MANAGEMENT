// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import HavenMoney from "@/components/owner-money/haven-money";
import type { Folio } from "@/lib/folios";
import type { FinanceRecord, OwnerMoney } from "@/lib/owner-money";

const refund: FinanceRecord = { id: "H-1", kind: "refund", sourceId: "F-1", day: "2026-12-20", who: "Tomas Vega", about: "Cancelled 15 days before arrival", reservationId: "R-1", amount: 4500, difference: null, state: "sent", sentAt: "2026-12-20T02:00:00Z", wait: 3, reference: "", note: "" };
const back: FinanceRecord = { ...refund, id: "H-2", sourceId: "F-2", who: "Paolo Rivera", amount: 6400, state: "back", note: "The account name does not match." };
const folio: Folio = { id: "I-1", reservationId: "R-9", guest: "Ivy Chua", room: "412", stay: null, when: "left", missed: false, overstay: false, booking: 21750, released: 0, due: 8750, credit: 0, total: 21750, paid: 13000, closed: false, charges: [], fixes: [], nights: [] };
const empty: OwnerMoney = { at: "2026-12-23T01:15:00Z", today: "2026-12-23", folios: [], drawers: [], openDrawers: [], records: [], unsent: [], online: [], days: [], payments: [], totals: { received: 0, refunded: 0, net: 0 }, checks: [], documents: [], fees: [], limit: { amount: 5000, version: 4 } };
const full: OwnerMoney = { ...empty, records: [refund, back], folios: [folio, { ...folio, id: "I-2", guest: "Kai Ocampo", when: "upcoming", due: 12000 } as Folio], days: [{ date: "2026-12-20", received: 58400, refunded: 0, rooms: null }], fees: [{ code: "LATE", name: "Late checkout", unit_amount: 800, active: true, version: 2 }] };

const cover = { primaryId: "M-1", backupId: "M-2", version: 5, candidates: [{ id: "M-1", name: "Mia Reyes" }, { id: "M-3", name: "Leo Cruz" }] };

let money: OwnerMoney, readFails: boolean, saveFails: boolean, sent: { url: string; method: string; body: Record<string, unknown> }[];
beforeEach(() => {
  money = full; readFails = false; saveFails = false; sent = [];
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (init?.body) { sent.push({ url: String(input), method: init.method ?? "", body: JSON.parse(String(init.body)) }); if (!saveFails && String(input).includes("xendit-reconciliation")) return Response.json({ data: { outcome: sent.at(-1)?.body.action === "resolve" ? "resolved" : "active" } }); if (String(input).includes("coverage")) return Response.json({ data: { ...cover, backupId: "M-3" } }); return saveFails ? Response.json({ error: "down" }, { status: 503 }) : Response.json({ data: { ok: true } }); }
    if (String(input).includes("coverage")) return Response.json({ data: cover });
    if (String(input).includes("stay-time")) return Response.json({ error: "down" }, { status: 503 });
    return readFails ? Response.json({ error: "down" }, { status: 503 }) : Response.json({ data: money });
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const open = async () => { render(<HavenMoney />); await screen.findByText("Who has it now"); };
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

const activeDrawer = { id: "D-1", who: "Jana Cruz", opening: 3000, received: 16900.10, refunded: 850.25, openedAt: "2026-12-22T22:00:00Z" };
const closedDrawer: OwnerMoney["drawers"][number] = {
  ...activeDrawer, id: "D-2", who: "Lia Reyes", closedAt: "2026-12-23T07:00:00Z", day: "today", recent: true,
  expected: 19049.85, counted: 18949.85, difference: -100, other: 0, reviewed: false, cashierNote: "Check the receipt", reviewNote: "", reviewer: "",
};

it("shows the owner cash totals and all drawer records without granting count or close controls", async () => {
  money = { ...empty, openDrawers: [activeDrawer], drawers: [closedDrawer, { ...closedDrawer, id: "D-3", who: "Bea Tan", reviewed: true, reviewer: "Leo Chan", recent: false }] };
  await open();
  fireEvent.click(screen.getByRole("tab", { name: "Records" }));
  press("Drawers");
  expect(screen.getByText("₱19,049.85")).toBeTruthy();
  press("Shift details");
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getByText("−₱850.25")).toBeTruthy();
  expect(dialog.queryByRole("textbox")).toBeNull();
  expect(dialog.queryByRole("button", { name: /count|close shift/i })).toBeNull();
  press("Close dialog");
  press("Reviewed");
  const history = within(screen.getByRole("region", { name: "Drawers" }));
  expect(history.queryByText(/Lia Reyes/)).toBeNull();
  press(/Bea Tan/);
  expect(screen.getByText("Reviewed by Leo Chan")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Finish review" })).toBeNull();
  press("Close dialog");
  press("Needs review");
  press(/Lia Reyes/);
  expect(screen.getByText("Check the receipt")).toBeTruthy();
  press("Wrong change");
  expect(sent).toHaveLength(0);
  press("Finish review");
  expect(await screen.findByText("Drawer reviewed.")).toBeTruthy();
  expect(sent).toEqual([{ url: "/api/accounting/cash-shifts/D-2", method: "PATCH", body: { action: "reconcile", notes: "Wrong change" } }]);
});

it("refreshes stale drawer records in place before the owner can review", async () => {
  money = { ...empty, drawers: [closedDrawer] };
  await open();
  readFails = true;
  press("Refresh");
  await screen.findByText("The latest update did not load.");
  press(/Lia Reyes/);
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.queryByRole("button", { name: "Finish review" })).toBeNull();
  readFails = false;
  fireEvent.click(dialog.getByRole("button", { name: "Refresh" }));
  expect(await dialog.findByRole("button", { name: "Finish review" })).toBeTruthy();
  expect(sent).toHaveLength(0);
});

it("leads with the refund that waited longest and leaves out guests who have not arrived", async () => {
  await open();
  const first = within(screen.getByRole("region", { name: "Look at this first" }));
  expect(first.getByRole("heading", { name: "Tomas Vega" })).toBeTruthy();
  expect(first.getByText("₱4,500")).toBeTruthy();
  expect(first.getByText("3 days waiting")).toBeTruthy();
  expect(first.getByRole("button", { name: "Record Finance's answer" })).toBeTruthy();
  expect(screen.getByText("₱8,750 to collect")).toBeTruthy();
  expect(screen.queryByText("Kai Ocampo")).toBeNull();
});
it("shows the selected handoff queue and excludes upcoming balances from guest collections", async () => {
  await open();
  const map = within(screen.getByRole("group", { name: "Handoff by responsibility" }));
  expect(screen.getByRole("region", { name: "You" }).textContent).toContain("Paolo Rivera");
  fireEvent.click(map.getByRole("button", { name: /^Finance/ }));
  expect(screen.getByRole("region", { name: "Finance" }).textContent).toContain("Tomas Vega");
  expect(screen.queryByRole("region", { name: "You" })).toBeNull();
  fireEvent.click(map.getByRole("button", { name: /^Guests/ }));
  const guests = screen.getByRole("region", { name: "Guests" });
  expect(guests.textContent).toContain("Ivy Chua");
  expect(guests.textContent).not.toContain("Kai Ocampo");
});

it("compares only consecutive closed dates and keeps missing values distinct from zero", async () => {
  const sample = full.days[0];
  money = { ...full, days: [
    { ...sample, date: "2026-12-23", received: 300 },
    { ...sample, date: "2026-12-22", received: 200 },
    { ...sample, date: "2026-12-20", received: 100 },
    { ...sample, date: "2026-12-12", received: 50 },
  ] };
  await open();
  const chart = within(screen.getByRole("region", { name: "Closed days" }));
  expect(chart.getByText("+50% vs prior day")).toBeTruthy();
  press("Previous day");
  expect(chart.queryByText(/vs prior day/)).toBeNull();
  expect(chart.queryByRole("button", { name: /Dec 12 · Received/ })).toBeNull();
  press("14 days");
  const point = chart.getByRole("button", { name: /Dec 22 · Received/ });
  fireEvent.keyDown(point, { key: "Home" });
  expect(document.activeElement).toBe(chart.getByRole("button", { name: /Dec 12 · Received/ }));
  press("Room revenue");
  expect(chart.getByRole("button", { name: /Dec 12 · Room revenue · Not available/ })).toBeTruthy();
  press("Refunded");
  expect(chart.getByRole("button", { name: /Dec 12 · Refunded · ₱0/ })).toBeTruthy();
  press("7 days");
  expect(chart.getByRole("button", { name: "View Dec 23" })).toBeTruthy();
});

it("saves Finance's payment with its reference", async () => {
  await open(); press("Record Finance's answer");
  press("Review"); expect(screen.getByRole("alert").textContent).toBe("Choose what Finance said."); expect(sent).toHaveLength(0);
  fireEvent.click(screen.getByRole("radio", { name: /Paid/ }));
  press("Review"); expect(screen.getByRole("alert").textContent).toBe("Enter Finance's payment reference.");
  type("Finance's payment reference", " FIN-20431 "); press("Review"); expect(sent).toHaveLength(0); press("Record as paid");
  expect(await screen.findByText("Finance's answer is saved.")).toBeTruthy();
  expect(sent[0]).toMatchObject({ url: "/api/owner/finance-handoffs/H-1/outcome", method: "POST", body: { status: "paid", reference: "FIN-20431", idempotencyKey: expect.stringMatching(/^[0-9a-f-]{36}$/) } });
  expect(sent[0].body).not.toHaveProperty("note");
});
it("keeps the entries and the same key when a save fails, even if the refresh fails too", async () => {
  await open(); press("Record Finance's answer");
  fireEvent.click(screen.getByRole("radio", { name: /Returned/ })); type("Finance's reason", "Wrong account name");
  saveFails = readFails = true; press("Review"); press("Record return"); await screen.findByRole("button", { name: "Record return" });
  await waitFor(() => expect(within(screen.getByRole("dialog")).getByRole("alert")).toBeTruthy());
  press("Back");
  expect((screen.getByLabelText("Finance's reason") as HTMLTextAreaElement).value).toBe("Wrong account name");
  saveFails = readFails = false; press("Review"); press("Record return"); await screen.findByText("Finance's answer is saved.");
  expect(sent[1].body).toEqual(sent[0].body);
});
it("sends a returned refund to Finance again with what was fixed", async () => {
  await open(); press(/^Paolo Rivera/);
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getByText("The account name does not match.")).toBeTruthy();
  expect(dialog.queryByRole("radio")).toBeNull();
  press("Review"); expect(dialog.getByRole("alert").textContent).toBe("Write what was fixed."); expect(sent).toHaveLength(0);
  type("What was fixed?", " Corrected the account name "); money = { ...full, records: [refund, { ...back, state: "sent" }] };
  press("Review"); expect(sent).toHaveLength(0); press("Resend to Finance"); expect(await screen.findByText("The refund is with Finance again.")).toBeTruthy();
  expect(sent).toEqual([{ url: "/api/owner/finance-handoffs/H-2/resend", method: "POST", body: { note: "Corrected the account name", idempotencyKey: expect.stringMatching(/^[0-9a-f-]{36}$/) } }]);
});
it("shows a figure that was not saved differently from zero and offers no file for it", async () => {
  await open(); press("Open Sunday, Dec 20");
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getByText("Not available")).toBeTruthy(); expect(dialog.getByText("₱0")).toBeTruthy(); expect(dialog.queryByRole("button", { name: /Download/ })).toBeNull();
});
it("changes the correction limit with the loaded version and a reason", async () => {
  await open(); fireEvent.click(screen.getByRole("tab", { name: "Rules" })); press("Change limit");
  type("New limit", "0"); press("Save limit"); expect(screen.getByRole("alert").textContent).toBe("Write a short reason.");
  type("Why are you changing it?", "Pause corrections"); press("Save limit"); await screen.findByText("Limit saved.");
  expect(sent[0]).toEqual({ url: "/api/owner/correction-limit", method: "PUT", body: { limit: 0, reason: "Pause corrections", expectedVersion: 4 } });
});
it("replaces a day-close Manager whose account can no longer close the day", async () => {
  render(<HavenMoney startAtRules />); press(await screen.findByRole("button", { name: "Change" }).then(() => "Change"));
  expect(screen.getByText("Needs a new Manager")).toBeTruthy();
  press("Save Managers"); expect(within(screen.getByRole("dialog")).getByRole("alert").textContent).toBe("Choose a backup Manager.");
  type("Backup Manager", "M-3"); type("Why are you changing it?", "Ben left"); press("Save Managers"); await screen.findByText("Day-close Managers saved.");
  expect(sent[0]).toEqual({ url: "/api/owner/operating-day-coverage", method: "PUT", body: { primaryId: "M-1", backupId: "M-3", reason: "Ben left", expectedVersion: 5 } });
});
it("saves a hotel fee against the version that was read", async () => {
  await open(); fireEvent.click(screen.getByRole("tab", { name: "Rules" })); press("Edit Late checkout"); type("Price", "900.50"); press("Review changes");
  expect(sent).toHaveLength(0);
  press("Save fee"); await screen.findByText("Fee saved.");
  expect(sent[0]).toMatchObject({ url: "/api/accounting/hotel-fees", body: { code: "LATE", name: "Late checkout", unitAmount: 900.5, active: true, expectedVersion: 2 } });
});

it("opens a selected catalog fee with the current Rules rate and lets the Owner revise a draft", async () => {
  render(<HavenMoney startAtRules startFeeCode="LATE" />);
  await screen.findByRole("dialog", { name: "Edit Late checkout" });
  type("Price", "875");
  press("Review changes");
  press("Back");
  expect(screen.getByLabelText("Price")).toHaveProperty("value", "875");
  expect(sent).toHaveLength(0);
});
it("is read only when the latest update does not load", async () => {
  await open(); readFails = true; press("Refresh"); await screen.findByText("The latest update did not load.");
  press("Open refund"); expect(within(screen.getByRole("dialog")).queryByRole("radio")).toBeNull();
  fireEvent.keyDown(document, { key: "Escape" }); fireEvent.click(screen.getByRole("tab", { name: "Rules" })); expect(screen.queryByRole("button", { name: /Change limit|Add fee|Edit/ })).toBeNull();
});
it("shows no amounts when nothing could be read", async () => {
  readFails = true; render(<HavenMoney />); await screen.findByText("Money records could not be loaded");
  expect(document.body.textContent).not.toContain("₱");
  readFails = false; press("Try again"); expect(await screen.findByText("Who has it now")).toBeTruthy();
});
it("says so when nothing is waiting", async () => {
  money = empty; await open();
  for (const text of ["Nothing needs you right now", "Nothing is waiting for you.", "Finance has answered every refund.", "No closed days yet"]) expect(screen.getByText(text), text).toBeTruthy();
});
it("says when the arrival date passed instead of not due until arrival", async () => {
  money = { ...full, folios: [{ ...folio, id: "I-3", guest: "Noel Abad", when: "upcoming", missed: true, due: 63800, stay: { status: "confirmed", checkIn: "2026-10-02", checkOut: "2026-10-13" } } as Folio, { ...folio, id: "I-4", guest: "Kai Ocampo", when: "upcoming", missed: false, due: 12000 } as Folio] };
  await open(); fireEvent.click(screen.getByText("Records"));
  press(/Noel Abad/);
  expect(await screen.findByText("Arrival date passed, not checked in")).toBeTruthy();
  press("Stay details");
  expect(screen.getByText(/Was due to arrive .*, booked until/)).toBeTruthy();
  press(/Kai Ocampo/);
  expect(screen.getByText("Not due until arrival")).toBeTruthy();
});
it("links payments by exact booking and expands the selected reference", async () => {
  const first = { id: "P-1", guest: "Ivy Chua", booking: "HV-9", at: full.at, method: "card", purpose: "deposit", amount: 13000, status: "paid", reference: "REF-A" };
  money = { ...full, folios: [{ ...folio, confirmation: "HV-9" }], payments: [first, { ...first, id: "P-2", booking: "HV-90", reference: "REF-B" }] };
  await open(); press("Guest bills");
  fireEvent.click(within(screen.getByRole("region", { name: "Selected folio" })).getByRole("button", { name: "Payments" }));
  expect(screen.getByText("1 record")).toBeTruthy();
  press(/Ivy Chua/);
  expect(screen.getByText("REF-A")).toBeTruthy();
  press("Clear booking HV-9");
  expect(screen.getByText("2 records")).toBeTruthy();
  expect(sent).toHaveLength(0);
});
it("keeps guest bills readable without correction controls after a failed refresh", async () => {
  await open(); readFails = true; press("Refresh");
  await screen.findByText("The latest update did not load.");
  press("Guest bills");
  expect(screen.getByText("Refresh to enable corrections.")).toBeTruthy();
  expect(screen.queryByText("Correct folio")).toBeNull();
  press("Open folio");
  expect(within(screen.getByRole("dialog")).queryByText(/Correct this folio/)).toBeNull();
  expect(sent).toHaveLength(0);
});

it("switches from Settlement to Ledger, follows an accepted refund and never repeats acceptance", async () => {
  money = { ...full, records: [back, { ...refund, state: "accepted", booking: "HV-1234" }] };
  await open();
  fireEvent.click(screen.getByRole("tab", { name: "Refunds" }));
  expect(screen.getByRole("button", { name: "Settlement" }).getAttribute("aria-pressed")).toBe("true");
  press("Ledger");
  expect(screen.getAllByText("₱10,900.00").length).toBeGreaterThan(0);
  press(/Tomas Vega/);
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getByRole("list", { name: "Refund progress" }).querySelector("[aria-current]")?.textContent).toMatch(/Accepted/);
  expect(dialog.getByText(/Payment is still pending/)).toBeTruthy();
  fireEvent.click(dialog.getByRole("button", { name: "Record outcome" }));
  expect(screen.queryByRole("radio", { name: /Accepted/ })).toBeNull();
  expect(screen.getByRole("radio", { name: /Paid/ })).toBeTruthy();
  expect(sent).toHaveLength(0);
});
it("keeps paid records readable and searchable without payment actions or assumed Finance acceptance", async () => {
  money = { ...full, records: [back, { ...refund, state: "paid", reference: "FIN-9481" }] };
  await open();
  fireEvent.click(screen.getByRole("tab", { name: "Refunds" }));
  type("Find a refund", "9481");
  fireEvent.click(await screen.findByRole("button", { name: "Payout record" }));
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getByText("FIN-9481")).toBeTruthy();
  expect(dialog.queryByText("Accepted")).toBeNull();
  expect(dialog.queryByRole("radio")).toBeNull();
  expect(dialog.getByRole("button", { name: "Print record" })).toBeTruthy();
  expect(sent).toHaveLength(0);
});

const online = { id: "P-1", guest: "Elena Santos", booking: "RS-2", amount: 7000, late: false, needsSession: true, at: empty.at, merchant: "stay_128" };

it("opens an owner review once, checks the session and confirms findings without collecting or refunding", async () => {
  money = { ...empty, online: [online], payments: [{ ...online, amount: 3500, checkoutAmount: 7000, purpose: "reservation_deposit",
    method: "gateway_xendit", reference: "", status: "pending_verification" }] };
  await open();
  fireEvent.click(screen.getByRole("tab", { name: "Online payments" }));
  expect(screen.getAllByRole("button", { name: /Elena Santos/ })).toHaveLength(1);
  expect(screen.queryByText("₱3,500.00")).toBeNull();
  press("Review payment");
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getByText("stay_128")).toBeTruthy();
  type("Xendit session ID", "bad");
  press("Check Xendit status");
  expect(dialog.getByRole("alert").textContent).toMatch(/ps-/);
  expect(sent).toHaveLength(0);
  type("Xendit session ID", "ps-match");
  press("Check Xendit status");
  expect(await dialog.findByText(/guest can still finish/)).toBeTruthy();
  expect(sent[0]).toEqual({ method: "POST", url: "/api/accounting/xendit-reconciliation", body: { action: "check", paymentId: online.id, sessionId: "ps-match" } });
  const input = dialog.getByRole("textbox", { name: /Findings/ });
  fireEvent.change(input, { target: { value: "  short " } });
  expect(dialog.getByRole("button", { name: "Review findings" }).hasAttribute("disabled")).toBe(true);
  fireEvent.change(input, { target: { value: "  Matched ledger reference 129  " } });
  press("Review findings");
  expect(dialog.getByText(/does not issue a refund/)).toBeTruthy();
  expect(sent).toHaveLength(1);
  money = empty;
  press("Save and close check");
  expect(await dialog.findByText("Findings recorded.")).toBeTruthy();
  expect(sent.map(row => row.body)).toEqual([{ action: "check", paymentId: online.id, sessionId: "ps-match" },
    { action: "resolve", paymentId: online.id, evidence: "Matched ledger reference 129" }]);
  press("Done");
  expect(screen.getByText("No online payments recorded.")).toBeTruthy();
});

it("keeps a late payment draft after a failed refresh and blocks stale resolution", async () => {
  money = { ...empty, online: [{ ...online, late: true, needsSession: false }] };
  await open();
  fireEvent.click(screen.getByRole("tab", { name: "Online payments" }));
  press("Review payment");
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getByText("Paid after release")).toBeTruthy();
  fireEvent.change(dialog.getByRole("textbox", { name: /Findings/ }), { target: { value: "Reference 432" } });
  readFails = saveFails = true;
  press("Check Xendit status");
  const retry = await dialog.findByRole("button", { name: "Refresh payments" });
  expect(dialog.queryByRole("button", { name: "Review findings" })).toBeNull();
  readFails = saveFails = false;
  fireEvent.click(retry);
  expect(await dialog.findByDisplayValue("Reference 432")).toBeTruthy();
  expect(sent).toHaveLength(1);
});

it("lists each receipt's share once when Xendit posted both deposit and balance", async () => {
  const row = { ...online, method: "gateway_xendit", reference: "xendit_728", status: "paid" };
  money = { ...empty, payments: [
    { ...row, amount: 2100, checkoutAmount: 7000, purpose: "reservation_deposit" },
    { ...row, id: "P-2", reference: "xendit_728:balance", amount: 4900, purpose: "stay_payment" },
  ] };
  await open();
  fireEvent.click(screen.getByRole("tab", { name: "Online payments" }));
  expect(screen.getByRole("button", { name: /Elena Santos.*2,100/ })).toBeTruthy();
  expect(screen.getByText("Checkout including balance").parentElement?.textContent).toContain("₱7,000.00");
  press(/Elena Santos.*4,900/);
  expect(screen.getByText("Posted amount").parentElement?.textContent).toContain("₱4,900.00");
  expect(screen.queryByText("Checkout including balance")).toBeNull();
  expect(screen.queryByRole("button", { name: "Review payment" })).toBeNull();
});
