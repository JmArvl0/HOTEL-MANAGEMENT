// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { OutboxOverview, ParkedMessage } from "@/lib/integration-outbox-rules";
import IntegrationStatusPanel from "./integration-status-panel";

const parked = (extra: Partial<ParkedMessage> = {}): ParkedMessage => ({
  id: "e1e1e1e1-0000-4000-8000-000000000001", eventId: "e1e1e1e1-0000-4000-8000-0000000000aa", partner: "fleet", eventType: "trip.booked",
  source: { table: "transport_requests", id: "trip-7", version: 1 }, attempts: 8, maxAttempts: 8, lastError: "PARTNER_UNAVAILABLE",
  parkedAt: "2026-12-21T02:00:00Z", heldBack: 3,
  history: [{ attempt: 8, outcome: "retry", errorCode: "PARTNER_UNAVAILABLE", finishedAt: "2026-12-21T02:00:00Z" }], ...extra,
});
const finance = parked({ id: "e1e1e1e1-0000-4000-8000-000000000002", partner: "finance", eventType: "finance_handoff.cash_shift", heldBack: 0 });
const overview = (messages: ParkedMessage[], counts = {}): OutboxOverview => ({
  parked: messages,
  partners: [{ partner: "finance", counts: { pending: 12, dead: messages.length, ...counts }, last: { eventType: "finance_handoff.refund_request", status: "pending", createdAt: "2026-12-21T01:00:00Z" } }],
});
const EMPTY: OutboxOverview = { parked: [], partners: [] };

let canSkip = true, live = overview([parked(), finance]), mock = EMPTY;
let review: (body: Record<string, unknown>) => Response | Promise<Response>;
const sent: Record<string, unknown>[] = [];
const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
  if (init?.method !== "POST" && url !== "/api/admin/integration-outbox") return Response.json({ data: [
    { id: "w1", eventType: "trip.changed", sourceId: "trip-7" }, { id: "w2", eventType: "trip.cancelled", sourceId: "trip-7" }] });
  if (init?.method !== "POST") return Response.json({ data: { canSkip, worker: "off", live, mock } });
  const body = JSON.parse(String(init.body)); sent.push({ url, ...body });
  return review(body);
});
const reads = () => fetchMock.mock.calls.filter(([url, init]) => init?.method !== "POST" && url === "/api/admin/integration-outbox").length;

beforeEach(() => {
  canSkip = true; live = overview([parked(), finance]); mock = EMPTY; sent.length = 0;
  review = () => Response.json({ data: {} });
  fetchMock.mockClear(); vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const rowOf = (name: string) => screen.findByRole("button", { name: new RegExp(`^Review ${name},`) });
async function openReview(name: string) {
  fireEvent.click(await rowOf(name));
  return screen.getByRole("dialog", { name: "Message review" });
}
function done() {
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Done" }));
}
async function openDialog(name: string, button: string, reason?: string) {
  fireEvent.click(within(await openReview(name)).getByRole("button", { name: new RegExp(`^${button}`) }));
  const dialog = screen.getByRole("dialog");
  if (reason) fireEvent.change(within(dialog).getByLabelText(/Reason|Why skip/), { target: { value: reason } });
  return dialog;
}

it("shows a loading state, then what waits, what stopped and why, in plain words", async () => {
  const { container } = render(<IntegrationStatusPanel />);
  expect(screen.getByRole("status").textContent).toContain("Loading integration status");
  const row = await rowOf("Fleet: Trip booked");
  expect(row.textContent).toContain("The partner's system was not available.");
  expect(row.textContent).toContain("3 waiting");
  expect(screen.getByRole("button", { name: /^Review Fleet:/, description: /partner's system was not available.*3 waiting/ })).toBe(row);
  expect(row.textContent).not.toContain("trip-7");
  expect(screen.getByText("Not connected")).toBeTruthy();
  expect(container.textContent).toContain("Waiting12");
  expect(container.textContent).not.toMatch(/\b(dead|lease|parked|outbox|payload|PARTNER_UNAVAILABLE)\b/);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const review = await openReview("Fleet: Trip booked");
  expect(review.textContent).toContain("8 of 8");
  expect(await within(review).findByText("Trip changed")).toBeTruthy();
  fireEvent.click(within(review).getByRole("button", { name: "History" }));
  expect(review.textContent).toContain("Try 8");
  fireEvent.click(within(review).getByRole("button", { name: "Details" }));
  expect(review.textContent).toContain("trip-7");
  expect(review.textContent).toContain(parked().eventId);
  expect(fetchMock).toHaveBeenCalledTimes(2);
  done();
  const board = within(screen.getByRole("region", { name: "Partner delivery" }));
  fireEvent.click(board.getByRole("button", { name: /Finance/ }));
  expect(screen.getByText(/Finance is not connected yet/)).toBeTruthy();
  expect(screen.getByText("Refund request")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Review message" }));
  expect(screen.getByRole("dialog").textContent).toContain("Finance: Cash shift");
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it("keeps test messages on their own tab", async () => {
  mock = overview([parked({ eventType: "trip.tested", heldBack: 0 })], { pending: 40 });
  render(<IntegrationStatusPanel />);
  await rowOf("Fleet: Trip booked");
  expect(screen.queryByText("40")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Test messages" }));
  await rowOf("Fleet: Trip tested");
  expect(screen.getByText("40")).toBeTruthy();
  expect(screen.queryByText("12")).toBeNull();
  expect(screen.queryByText("Not connected")).toBeNull();
});

it("shows empty states", async () => {
  live = EMPTY;
  render(<IntegrationStatusPanel />);
  expect(await screen.findByText("Nothing needs review")).toBeTruthy();
  expect(screen.getByText("No messages yet")).toBeTruthy();
});

it("searches across pages locally, clears the filter and reports the limited review window", async () => {
  live = overview(Array.from({ length: 7 }, (_, i) => parked({
    id: "msg-" + i, eventType: "trip.update_" + i, source: { table: "trips", id: "room-" + i, version: 1 },
  })), { dead: 112 });
  render(<IntegrationStatusPanel />);
  expect(await screen.findByText(/Showing the oldest 7 of 112/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Next page of messages" }));
  expect(await rowOf("Fleet: Trip update 6")).toBeTruthy();
  const search = screen.getByRole("searchbox", { name: "Search messages" });
  fireEvent.change(search, { target: { value: "ROOM-2" } });
  expect(await rowOf("Fleet: Trip update 2")).toBeTruthy();
  expect(screen.getAllByRole("button", { name: /^Review Fleet:/ })).toHaveLength(1);
  fireEvent.change(search, { target: { value: "missing" } });
  fireEvent.click(await screen.findByRole("button", { name: "Clear search" }));
  expect(await rowOf("Fleet: Trip update 0")).toBeTruthy();
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it("keeps partner details scoped when a partner's message falls outside the review window", async () => {
  live = overview([parked()], { dead: 1 });
  live.partners.push({ partner: "fleet", counts: { dead: 1 },
    last: { eventType: "trip.booked", status: "dead", createdAt: "2026-12-21T02:00:00Z" } });
  render(<IntegrationStatusPanel />);
  fireEvent.click(await screen.findByRole("button", { name: "All partners" }));
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.queryByRole("button", { name: "Review message" })).toBeNull();
  fireEvent.change(dialog.getByRole("combobox", { name: "Partner" }), { target: { value: "fleet" } });
  fireEvent.click(dialog.getByRole("button", { name: "Review message" }));
  expect(screen.getByRole("dialog", { name: "Message review" }).textContent).toContain("Fleet: Trip booked");
});

it("retains read-only evidence when refresh fails and restores actions after recovery", async () => {
  render(<IntegrationStatusPanel />);
  await rowOf("Fleet: Trip booked");
  fetchMock.mockImplementationOnce(async () => Response.json({}, { status: 503 }));
  fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
  expect((await screen.findByRole("alert")).textContent).toContain("This list may be out of date");
  const stale = within(await openReview("Fleet: Trip booked"));
  expect(stale.getByText("Refresh the list before making a decision.")).toBeTruthy();
  expect(stale.queryByRole("button", { name: "Try again" })).toBeNull();
  expect(stale.queryByRole("button", { name: "Skip message" })).toBeNull();
  expect(fetchMock).toHaveBeenCalledTimes(2);
  done();
  fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  const fresh = within(await openReview("Fleet: Trip booked"));
  expect(fresh.getByRole("button", { name: "Try again" })).toBeTruthy();
  expect(sent).toEqual([]);
});

it("reports unavailable waiting names and limits the final retry to one attempt", async () => {
  live = overview([parked({ attempts: 99, maxAttempts: 99 })]);
  render(<IntegrationStatusPanel />);
  await rowOf("Fleet: Trip booked");
  fetchMock.mockImplementationOnce(async () => Response.json({}, { status: 503 }));
  const dialog = await openDialog("Fleet: Trip booked", "Try again", "Partner repaired");
  expect(await within(dialog).findByText(/names of the waiting messages are unavailable/)).toBeTruthy();
  expect(dialog.textContent).toContain("up to 1 more attempt.");
  fireEvent.click(within(dialog).getByRole("button", { name: "Queue for retry" }));
  await screen.findByText("Message is waiting to be sent again.");
  expect(sent).toEqual([expect.objectContaining({ action: "retry", expectedAttempts: 99 })]);
});

it("shows a load error with a way to try again", async () => {
  fetchMock.mockImplementationOnce(async () => Response.json({ error: "The integration status could not be loaded. Try again shortly." }, { status: 503 }));
  render(<IntegrationStatusPanel />);
  expect((await screen.findByRole("alert")).textContent).toContain("Integration status unavailable");
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await rowOf("Fleet: Trip booked");
});

it("offers Skip only to the Owner and never for Finance, and says why", async () => {
  render(<IntegrationStatusPanel />);
  const financeRow = await openReview("Finance: Cash shift");
  expect(within(financeRow).queryByRole("button", { name: /^Skip/ })).toBeNull();
  expect(financeRow.textContent).toContain("Finance messages can't be skipped.");
  expect(within(financeRow).getByRole("button", { name: /^Try again/ })).toBeTruthy();
  done();
  expect(within(await openReview("Fleet: Trip booked")).getByRole("button", { name: /^Skip/ })).toBeTruthy();
  cleanup();
  canSkip = false;
  render(<IntegrationStatusPanel />);
  const adminRow = await openReview("Fleet: Trip booked");
  expect(within(adminRow).queryByRole("button", { name: /^Skip/ })).toBeNull();
  expect(adminRow.textContent).toContain("Only the Owner can skip a message.");
});

it("does not offer another try after 100", async () => {
  live = overview([parked({ attempts: 100, maxAttempts: 100 })]);
  render(<IntegrationStatusPanel />);
  const row = await openReview("Fleet: Trip booked");
  expect(within(row).queryByRole("button", { name: /^Try again/ })).toBeNull();
  expect(row.textContent).toContain("reached 100 tries");
});

it("warns how many messages a skip releases, needs a reason, and sends what the Owner saw", async () => {
  render(<IntegrationStatusPanel />);
  const dialog = await openDialog("Fleet: Trip booked", "Skip");
  const queue = within(dialog).getByRole("list", { name: "Messages in line" });
  await waitFor(() => expect(within(queue).getAllByRole("listitem")).toHaveLength(3));
  expect(queue.textContent).toMatch(/Never sent.*Trip changed.*Goes next.*Trip cancelled.*Then this/);
  expect(dialog.textContent).toContain("1 more waits behind these.");
  expect(dialog.textContent).toContain("You can’t undo this");
  expect(dialog.textContent).toContain("Only the next one can proceed.");
  const confirm = within(dialog).getByRole("button", { name: "Skip permanently" });
  fireEvent.click(confirm);
  expect(within(dialog).getByRole("alert").textContent).toContain("Enter a reason");
  expect(sent).toEqual([]);
  fireEvent.change(within(dialog).getByLabelText(/Reason|Why skip/), { target: { value: " Trip cancelled " } });
  fireEvent.click(confirm); fireEvent.click(confirm);
  await screen.findByText("Message skipped.");
  expect(sent).toEqual([{ url: `/api/admin/integration-outbox/${parked().id}`, action: "skip", reason: "Trip cancelled", expectedAttempts: 8, idempotencyKey: expect.stringMatching(/^[0-9a-f-]{36}$/) }]);
  expect(screen.queryByRole("dialog")).toBeNull();
  await waitFor(() => expect(reads()).toBe(2));
});

it("repeats an unconfirmed change with the same request, and a new one when the reason changes", async () => {
  review = () => Response.json({ error: "x", outcome: "unknown", code: "OPERATION_UNCONFIRMED" }, { status: 409 });
  render(<IntegrationStatusPanel />);
  const dialog = await openDialog("Fleet: Trip booked", "Try again", "Partner is back");
  const confirm = within(dialog).getByRole("button", { name: "Queue for retry" });
  fireEvent.click(confirm);
  expect((await within(dialog).findByRole("alert")).textContent).toContain("It won't be done twice.");
  fireEvent.click(confirm);
  await waitFor(() => expect(sent).toHaveLength(2));
  await waitFor(() => expect((confirm as HTMLButtonElement).disabled).toBe(false));
  fireEvent.change(within(dialog).getByLabelText(/Reason|Why skip/), { target: { value: "Partner is back online" } });
  fireEvent.click(confirm);
  await waitFor(() => expect(sent).toHaveLength(3));
  expect(sent[1].idempotencyKey).toBe(sent[0].idempotencyKey);
  expect(sent[2].idempotencyKey).not.toBe(sent[0].idempotencyKey);
});

it("loads the latest list when an unconfirmed change is closed, but not after a plain cancel", async () => {
  render(<IntegrationStatusPanel />);
  fireEvent.click(within(await openDialog("Fleet: Trip booked", "Skip")).getByRole("button", { name: "Cancel" }));
  expect(screen.getByRole("dialog", { name: "Message review" })).toBeTruthy();
  done();
  expect(reads()).toBe(1);
  review = () => Promise.reject(new TypeError("network"));
  const dialog = await openDialog("Fleet: Trip booked", "Skip", "Not needed");
  fireEvent.click(within(dialog).getByRole("button", { name: "Skip permanently" }));
  await within(dialog).findByRole("alert");
  live = overview([finance]);
  await waitFor(() => expect((within(dialog).getByRole("button", { name: "Cancel" }) as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("button", { name: /^Review Fleet: Trip booked/ })).toBeNull());
  expect(reads()).toBe(2);
});

it("says when the history is only the latest tries, and shows none when there are none", async () => {
  live = overview([parked(), parked({ id: "e1e1e1e1-0000-4000-8000-000000000003", eventType: "trip.moved", attempts: 1 }),
    parked({ id: "e1e1e1e1-0000-4000-8000-000000000004", eventType: "trip.quiet", history: [] })]);
  render(<IntegrationStatusPanel />);
  for (const [event, label] of [["booked", "Latest try"], ["moved", "Every try"], ["quiet", "No attempt history available."]]) {
    const dialog = await openReview("Fleet: Trip " + event);
    fireEvent.click(within(dialog).getByRole("button", { name: "History" }));
    expect(dialog.textContent).toContain(label);
    done();
  }
});

it("closes an old screen, asks for another look and loads the latest list", async () => {
  review = () => Response.json({ error: "This message changed since you opened it. Review it again.", code: "INTEGRATION_OUTBOX_STALE", outcome: "rejected" }, { status: 409 });
  render(<IntegrationStatusPanel />);
  const dialog = await openDialog("Fleet: Trip booked", "Skip", "Not needed");
  fireEvent.click(within(dialog).getByRole("button", { name: "Skip permanently" }));
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toContain("This message needs another look");
  expect(alert.textContent).toContain("This message changed since you opened it.");
  expect(screen.queryByRole("dialog")).toBeNull();
  await waitFor(() => expect(reads()).toBe(2));
});
