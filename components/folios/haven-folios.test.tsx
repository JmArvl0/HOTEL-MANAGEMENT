// @vitest-environment jsdom
import { useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { correctionSummary } from "@/components/folios/folio-dialog";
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
  const detail = within(await screen.findByRole("region", { name: "Selected folio" }));
  expect(detail.getByRole("heading", { name: "Mateo Reyes" })).toBeTruthy();
  expect(detail.getByText("₱3,980.00")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /305.*Aisha Karim.*Settled/ }));
  expect(detail.getByRole("heading", { name: "Aisha Karim" })).toBeTruthy();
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
  fireEvent.click(dialog.getByRole("button", { name: "Reverse charge" }));
  fireEvent.click(dialog.getByRole("button", { name: /Laundry.*remaining/ }));
  fireEvent.click(dialog.getByRole("button", { name: /Laundry/ }));
  expect(dialog.getByText("₱3,500.00")).toBeTruthy();
  fireEvent.click(dialog.getByRole("button", { name: "Review correction" }));
  expect(await dialog.findByText("Write a short reason first.")).toBeTruthy();
  expect(posts).toHaveLength(0);
  fireEvent.change(dialog.getByLabelText("Reason"), { target: { value: "Posted twice" } });
  fireEvent.click(dialog.getByRole("button", { name: "Review correction" }));
  expect(posts).toHaveLength(0);
  fireEvent.click(dialog.getByRole("button", { name: "Save correction" }));
  expect(await screen.findByText("Correction saved. Balance now: ₱3,500 due.")).toBeTruthy();
  expect(posts[0]).toMatchObject({ url: "/api/accounting/charges/c-1/reverse", body: { amount: 480, reason: "Posted twice" } });
  expect(dialog.getByText("Laundry reversal")).toBeTruthy();
});
it("stops a correction above the Manager's limit before it is sent", async () => {
  show();
  const dialog = await correct();
  fireEvent.click(dialog.getByRole("button", { name: "Give credit" }));
  fireEvent.change(dialog.getByLabelText("Amount"), { target: { value: "6,000" } });
  expect(dialog.getByText("This is above your ₱5,000 limit. The Owner must make it.")).toBeTruthy();
  fireEvent.change(dialog.getByLabelText("Reason"), { target: { value: "Water leak" } });
  fireEvent.click(dialog.getByRole("button", { name: "Review correction" }));
  expect(posts).toHaveLength(0);
});
it("keeps the entries after a failed save and retries with the same key", async () => {
  refuse = { error: "Unable to record this adjustment." };
  show();
  const dialog = await correct();
  fireEvent.click(dialog.getByRole("button", { name: "Give credit" }));
  fireEvent.change(dialog.getByLabelText("Amount"), { target: { value: "500" } });
  fireEvent.change(dialog.getByLabelText("Reason"), { target: { value: "Water leak" } });
  fireEvent.click(dialog.getByRole("button", { name: "Review correction" }));
  fireEvent.click(dialog.getByRole("button", { name: "Save correction" }));
  await dialog.findByRole("alert");
  fireEvent.click(dialog.getByRole("button", { name: "Save correction" }));
  await waitFor(() => expect(posts).toHaveLength(2));
  expect(posts[0].body.idempotencyKey).toBe(posts[1].body.idempotencyKey);
  fireEvent.click(dialog.getByRole("button", { name: "Back" }));
  expect((dialog.getByLabelText("Reason") as HTMLTextAreaElement).value).toBe("Water leak");
});
it.each([true, false])("refreshes a failed correction inside the dialog and rechecks assignment (%s)", async assigned => {
  show();
  const dialog = await correct();
  const latest = { ...desk!, assigned };
  refuse = { error: "Unable to record this adjustment." };
  desk = null;
  fireEvent.click(dialog.getByRole("button", { name: "Reverse charge" }));
  fireEvent.click(dialog.getByRole("button", { name: /Laundry.*remaining/ }));
  fireEvent.click(dialog.getByRole("button", { name: /Laundry/ }));
  fireEvent.change(dialog.getByLabelText("Reason"), { target: { value: "Posted twice" } });
  fireEvent.click(dialog.getByRole("button", { name: "Review correction" }));
  const save = () => dialog.getByRole("button", { name: "Save correction" }) as HTMLButtonElement;
  fireEvent.click(save());
  const refresh = await dialog.findByRole("button", { name: "Refresh folio" });
  expect(save().disabled).toBe(true);
  desk = latest;
  refuse = null;
  fireEvent.click(refresh);
  await waitFor(() => expect(dialog.queryByRole("button", { name: "Refresh folio" })).toBeNull());
  expect(posts).toHaveLength(1);
  expect(dialog.getByText("Posted twice")).toBeTruthy();
  expect(dialog.getByText("−₱480.00")).toBeTruthy();
  expect(save().disabled).toBe(!assigned);
  fireEvent.click(save());
  if (!assigned) {
    expect(posts).toHaveLength(1);
    expect(dialog.getByText("Corrections are unavailable for this folio.")).toBeTruthy();
  } else {
    await dialog.findByText("Correction saved. Balance now: ₱3,500 due.");
    expect(posts).toHaveLength(2);
    expect(posts[0].body.idempotencyKey).toBeTruthy();
    expect(posts[1]).toEqual(posts[0]);
  }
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
it("opens a searched folio in the Desk", async () => {
  show("R-2");
  expect(await screen.findByRole("heading", { name: "Aisha Karim" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Mateo Reyes/ })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /^To collect/ }));
  expect(screen.getByRole("heading", { name: "Mateo Reyes" })).toBeTruthy();
});

it("shows balances read-only after a failed refresh until a successful retry", async () => {
  show();
  await screen.findByRole("button", { name: "Correct folio" });
  const saved = desk;
  desk = null;
  fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
  await screen.findByRole("alert");
  expect(screen.queryByRole("button", { name: "Correct folio" })).toBeNull();
  expect(screen.getByRole("heading", { name: "Mateo Reyes" })).toBeTruthy();
  desk = saved;
  fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
  expect(await screen.findByRole("button", { name: "Correct folio" })).toBeTruthy();
});

it("reports a confirmed balance only when a correction includes both amounts", () => {
  expect(correctionSummary({ folioBalance: 0 })).toBe("Correction saved. Check the latest balance.");
  expect(correctionSummary({ folioBalance: 0, folioCredit: NaN })).not.toMatch(/Settled/);
  expect(correctionSummary({ folioBalance: 0, folioCredit: 600 })).toMatch(/₱600 credit/);
  expect(correctionSummary({ folioBalance: 0, folioCredit: 0 })).toMatch(/Settled/);
});

it("keeps the chosen guest and refreshes amounts after a linked stay changes", async () => {
  const props = { search: "", setSearch: vi.fn() };
  const view = render(<HavenFolios {...props} revision={1} />);
  fireEvent.click(await screen.findByRole("button", { name: /Aisha Karim/ }));
  desk!.folios[1] = { ...desk!.folios[1], total: 14610, due: 630 };
  view.rerender(<HavenFolios {...props} revision={2} />);
  const detail = within(screen.getByRole("region", { name: "Selected folio" }));
  expect(await detail.findByText("₱630.00")).toBeTruthy();
  expect(detail.getByRole("heading", { name: "Aisha Karim" })).toBeTruthy();
});

it("links a partial reversal to the original and caps the next correction at the remainder", async () => {
  desk!.folios[0] = { ...base, total: 13860, due: 3860, charges: [{ ...base.charges[0], removed: 120 }],
    fixes: [{ id: "fix-1", kind: "reversal", amount: -120, reason: "One towel returned unwashed", at: "2026-12-20T00:00:00Z", chargeId: "c-1" }] };
  show();
  const dialog = await correct();
  expect(dialog.getByDisplayValue("360")).toBeTruthy();
  fireEvent.change(dialog.getByLabelText("Amount"), { target: { value: "360.01" } });
  expect(dialog.getByRole("alert").textContent).toContain("₱360");
  fireEvent.click(dialog.getByRole("button", { name: "History" }));
  expect(dialog.getByText("One towel returned unwashed")).toBeTruthy();
  fireEvent.click(dialog.getByText("Original charge"));
  expect(dialog.getByText("Remaining").parentElement!.textContent).toContain("₱360.00");
  fireEvent.click(dialog.getByRole("button", { name: "Back" }));
  expect(dialog.getByDisplayValue("360.01")).toBeTruthy();
  expect(posts).toHaveLength(0);
});

it("preserves a downward adjustment as a distinct transaction and requires review", async () => {
  show();
  const dialog = await correct();
  fireEvent.click(dialog.getByRole("button", { name: "Adjust amount" }));
  fireEvent.change(dialog.getByLabelText("Adjustment"), { target: { value: "reduce" } });
  fireEvent.change(dialog.getByLabelText("Amount"), { target: { value: "3,990.50" } });
  expect(dialog.getByText("Guest credit")).toBeTruthy();
  expect(dialog.getByText("₱10.50")).toBeTruthy();
  fireEvent.change(dialog.getByLabelText("Reason"), { target: { value: "Correct original rate" } });
  fireEvent.click(dialog.getByRole("button", { name: "Review correction" }));
  expect(posts).toHaveLength(0);
  fireEvent.click(dialog.getByRole("button", { name: "Save correction" }));
  await waitFor(() => expect(posts).toHaveLength(1));
  expect(posts[0]).toMatchObject({ url: "/api/accounting/adjustments",
    body: { reservationId: "R-1", transactionType: "adjustment", direction: "credit", amount: 3990.5 } });
});
