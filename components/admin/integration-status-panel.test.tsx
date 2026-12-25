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

const rowOf = async (name: string) => (await screen.findByRole("heading", { name })).closest("li")!;
async function openDialog(name: string, button: string, reason?: string) {
  fireEvent.click(within(await rowOf(name)).getByRole("button", { name: new RegExp(`^${button}`) }));
  const dialog = screen.getByRole("dialog");
  if (reason) fireEvent.change(within(dialog).getByLabelText(/Reason|Why skip/), { target: { value: reason } });
  return dialog;
}

it("shows a loading state, then what waits, what stopped and why, in plain words", async () => {
  const { container } = render(<IntegrationStatusPanel />);
  expect(screen.getByRole("status").textContent).toContain("Loading integration status");
  const row = await rowOf("Fleet: Trip booked");
  expect(row.textContent).toContain("The partner's system was not available.");
  expect(row.textContent).toContain("8 of 8");
  expect(row.textContent).toContain("3 later messages wait for this one.");
  expect(row.textContent).toContain("Try 8");
  expect(screen.getByText(/Finance is not connected yet/)).toBeTruthy();
  expect(container.textContent).toContain("Waiting12");
  expect(container.textContent).not.toMatch(/\b(dead|lease|parked|outbox|payload|PARTNER_UNAVAILABLE)\b/);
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

it("shows a load error with a way to try again", async () => {
  fetchMock.mockImplementationOnce(async () => Response.json({ error: "The integration status could not be loaded. Try again shortly." }, { status: 503 }));
  render(<IntegrationStatusPanel />);
  expect((await screen.findByRole("alert")).textContent).toContain("Integration status unavailable");
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await rowOf("Fleet: Trip booked");
});

it("offers Skip only to the Owner and never for Finance, and says why", async () => {
  render(<IntegrationStatusPanel />);
  const financeRow = await rowOf("Finance: Cash shift");
  expect(within(financeRow).queryByRole("button", { name: /^Skip/ })).toBeNull();
  expect(financeRow.textContent).toContain("Finance messages can't be skipped.");
  expect(within(financeRow).getByRole("button", { name: /^Try again/ })).toBeTruthy();
  expect(within(await rowOf("Fleet: Trip booked")).getByRole("button", { name: /^Skip/ })).toBeTruthy();
  cleanup();
  canSkip = false;
  render(<IntegrationStatusPanel />);
  const adminRow = await rowOf("Fleet: Trip booked");
  expect(within(adminRow).queryByRole("button", { name: /^Skip/ })).toBeNull();
  expect(adminRow.textContent).toContain("Only the Owner can skip a message.");
});

it("does not offer another try after 100", async () => {
  live = overview([parked({ attempts: 100, maxAttempts: 100 })]);
  render(<IntegrationStatusPanel />);
  const row = await rowOf("Fleet: Trip booked");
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
  const confirm = within(dialog).getByRole("button", { name: "Skip and release 3 messages" });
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
  const confirm = within(dialog).getByRole("button", { name: "Try again" });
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
  expect(reads()).toBe(1);
  review = () => Promise.reject(new TypeError("network"));
  const dialog = await openDialog("Fleet: Trip booked", "Skip", "Not needed");
  fireEvent.click(within(dialog).getByRole("button", { name: "Skip and release 3 messages" }));
  await within(dialog).findByRole("alert");
  live = overview([finance]);
  await waitFor(() => expect((within(dialog).getByRole("button", { name: "Cancel" }) as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("heading", { name: "Fleet: Trip booked" })).toBeNull());
  expect(reads()).toBe(2);
});

it("says when the history is only the latest tries, and shows none when there are none", async () => {
  live = overview([parked(), parked({ id: "e1e1e1e1-0000-4000-8000-000000000003", eventType: "trip.moved", attempts: 1 }),
    parked({ id: "e1e1e1e1-0000-4000-8000-000000000004", eventType: "trip.quiet", history: [] })]);
  render(<IntegrationStatusPanel />);
  expect((await rowOf("Fleet: Trip booked")).textContent).toContain("Latest try");
  expect((await rowOf("Fleet: Trip moved")).textContent).toContain("Every try");
  expect((await rowOf("Fleet: Trip quiet")).textContent).not.toMatch(/Every try|Latest/);
});

it("closes an old screen, asks for another look and loads the latest list", async () => {
  review = () => Response.json({ error: "This message changed since you opened it. Review it again.", code: "INTEGRATION_OUTBOX_STALE", outcome: "rejected" }, { status: 409 });
  render(<IntegrationStatusPanel />);
  const dialog = await openDialog("Fleet: Trip booked", "Skip", "Not needed");
  fireEvent.click(within(dialog).getByRole("button", { name: "Skip and release 3 messages" }));
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toContain("This message needs another look");
  expect(alert.textContent).toContain("This message changed since you opened it.");
  expect(screen.queryByRole("dialog")).toBeNull();
  await waitFor(() => expect(reads()).toBe(2));
});
