// @vitest-environment jsdom
import { useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import HavenFolios from "@/components/folios/haven-folios";
import type { Folio, FolioDesk } from "@/lib/folios";

const base: Folio = { id: "I-1", reservationId: "R-1", guest: "Mateo Reyes", room: "508", when: "today", stay: { status: "checked_in", checkIn: "2026-12-19", checkOut: "2026-12-22" }, missed: false, overstay: false, closed: false,
  released: 0, booking: 13500, charges: [{ id: "c-1", name: "Laundry", amount: 480, removed: 0 }], nights: [{ date: "2026-12-19", amount: 4500 }, { date: "2026-12-20", amount: 4500 }], fixes: [], total: 13980, paid: 10000, due: 3980, credit: 0 };
let desk: FolioDesk | null, refuse: { error: string } | null, posts: { url: string; body: Record<string, unknown> }[];

beforeEach(() => {
  posts = []; refuse = null; desk = { today: "2026-12-22", assigned: true, limit: 5000, folios: [base, { ...base, id: "I-2", reservationId: "R-2", guest: "Aisha Karim", room: "305", paid: 13980, due: 0 }] };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method !== "POST") return desk ? Response.json({ data: desk }) : Response.json({ error: "x" }, { status: 503 });
    posts.push({ url, body: JSON.parse(String(init.body)) });
    if (refuse) return Response.json(refuse, { status: 403 });
    desk = { ...desk!, folios: [{ ...base, total: 13500, due: 3500, charges: [{ ...base.charges[0], removed: 480 }], fixes: [{ id: "f", kind: "reversal", amount: -480, reason: "Posted twice", at: "2026-12-22T03:00:00Z", chargeId: "c-1" }] }] };
    return Response.json({ data: { reversedAmount: 480, folioBalance: 3500, folioCredit: 0 } });
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
function show(query = "") { function Page() { const [search, setSearch] = useState(query); return <HavenFolios search={search} setSearch={setSearch} />; } return render(<Page />); }
async function correct() {
  fireEvent.click(await screen.findByRole("button", { name: "Open folio" }));
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.click(dialog.getByRole("button", { name: "Correct this folio" }));
  return dialog;
}

it("leads with the guest leaving today who still owes", async () => {
  show();
  expect(await screen.findByText("Mateo Reyes leaves today with ₱3,980 unpaid")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Room 305, Aisha Karim, Settled" })).toBeTruthy();
});
it("lists the nights already posted without adding them to the total", async () => {
  show();
  fireEvent.click(await screen.findByRole("button", { name: "Open folio" }));
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getByText("2 of 3 nights posted")).toBeTruthy();
  expect(dialog.getByText("Sun, Dec 20")).toBeTruthy();
  expect(dialog.getByText("Folio total").parentElement!.textContent).toContain("₱13,980");
});
it("removes a charge, shows the new balance first and reports the saved one", async () => {
  show();
  const dialog = await correct();
  fireEvent.click(dialog.getByRole("radio", { name: /Remove a charge/ }));
  fireEvent.click(dialog.getByRole("radio", { name: /Laundry/ }));
  expect(dialog.getByText("₱3,500 due")).toBeTruthy();
  fireEvent.click(dialog.getByRole("button", { name: "Save correction" }));
  expect(await dialog.findByText("Write a short reason first.")).toBeTruthy();
  expect(posts).toHaveLength(0);
  fireEvent.change(dialog.getByLabelText("Reason"), { target: { value: "Posted twice" } });
  fireEvent.click(dialog.getByRole("button", { name: "Save correction" }));
  expect(await screen.findByText("Correction saved. Balance now: ₱3,500 due.")).toBeTruthy();
  expect(posts[0]).toMatchObject({ url: "/api/accounting/charges/c-1/reverse", body: { amount: 480, reason: "Posted twice" } });
  expect(dialog.getByText("Laundry removed")).toBeTruthy();
});
it("stops a correction above the Manager's limit before it is sent", async () => {
  show();
  const dialog = await correct();
  fireEvent.click(dialog.getByRole("radio", { name: /Give a credit/ }));
  fireEvent.change(dialog.getByLabelText("Amount"), { target: { value: "6,000" } });
  expect(dialog.getByText("This is above your ₱5,000 limit. The Owner must make it.")).toBeTruthy();
  fireEvent.change(dialog.getByLabelText("Reason"), { target: { value: "Water leak" } });
  fireEvent.click(dialog.getByRole("button", { name: "Save correction" }));
  expect(posts).toHaveLength(0);
});
it("keeps the entries after a failed save and retries with the same key", async () => {
  refuse = { error: "Unable to record this adjustment." };
  show();
  const dialog = await correct();
  fireEvent.click(dialog.getByRole("radio", { name: /Give a credit/ }));
  fireEvent.change(dialog.getByLabelText("Amount"), { target: { value: "500" } });
  fireEvent.change(dialog.getByLabelText("Reason"), { target: { value: "Water leak" } });
  fireEvent.click(dialog.getByRole("button", { name: "Save correction" }));
  await dialog.findByRole("alert");
  fireEvent.click(dialog.getByRole("button", { name: "Save correction" }));
  await waitFor(() => expect(posts).toHaveLength(2));
  expect(posts[0].body.idempotencyKey).toBe(posts[1].body.idempotencyKey);
  expect((dialog.getByLabelText("Reason") as HTMLTextAreaElement).value).toBe("Water leak");
});
it("is view only for a Manager who is not assigned", async () => {
  desk = { ...desk!, assigned: false };
  show();
  fireEvent.click(await screen.findByRole("button", { name: "Open folio" }));
  expect(screen.getByText(/^View only/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Correct this folio" })).toBeNull();
});
it("shows no amounts when folios cannot be loaded", async () => {
  desk = null;
  show();
  expect(await screen.findByText("Folios could not be loaded")).toBeTruthy();
  expect(document.body.textContent).not.toContain("₱");
});
it("opens a searched folio in the list", async () => {
  show("R-2");
  expect((await screen.findByRole("tab", { name: "List" })).getAttribute("aria-selected")).toBe("true");
  expect(screen.getByRole("button", { name: "Open folio, Room 305, Aisha Karim" })).toBeTruthy();
});
