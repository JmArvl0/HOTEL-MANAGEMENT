// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { RequestIntake } from "./guest-request-intake";
import GuestRequestsPanel from "./guest-requests-panel";

// Render-layer checks for the live queue, detail, stock view, and role actions.
const submission = (overrides: Record<string, unknown> = {}) => ({
  id: "gr1", reservation_id: "r1", guest_id: "g1", request: "Extra towels", request_type: null,
  batch_id: "b1", approval_status: "pending", approval_note: null, approved_at: null,
  department: "housekeeping", priority: "normal", status: "open", created_at: "2026-09-07T02:00:00Z",
  reservation: { confirmation_number: "HVN-260907-ABCD", guest_name: "Mark Cruz", room_type: "Deluxe King", room_number: "412" },
  ...overrides,
});

const stock = (overrides: Record<string, unknown> = {}) => ({
  id: "i1", name: "Bath towels", category: "linen", quantity: 84, reorder_point: 60, unit: "pcs", status: "healthy",
  ...overrides,
});
const requestable = (overrides: Record<string, unknown> = {}) => ({
  requestType: "extra_towels", label: "Extra towels", inventoryItemId: "i1", inventoryName: "Bath towels", quantity: 84, reorderPoint: 60, unit: "pcs", state: "in_stock", ...overrides,
});

function mockFetch(requests: unknown[], inventory: unknown[], requestable: unknown[] = []) {
  const fetchMock = vi.fn((input: RequestInfo | URL) => {
    const url = String(input);
    const data = url.includes("/api/staff/guest-request-stock") ? { requestable, inventory } : url.includes("/api/resources/inventory") ? inventory : requests;
    return Promise.resolve({ ok: true, json: async () => ({ data }) } as Response);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("reviews a Front Desk request before sending it once to the chosen team", async () => {
  const success = vi.fn();
  const send = vi.fn(async () => Response.json({ data: { id: "created" } }));
  vi.stubGlobal("fetch", send);
  render(<RequestIntake preset={{ id: "stay", guest_name: "Guest", status: "checked_in" }} onClose={vi.fn()} onSuccess={success} />);
  const modal = within(await screen.findByRole("dialog"));
  fireEvent.change(modal.getByRole("combobox"), { target: { value: "housekeeping" } });
  fireEvent.change(modal.getByRole("textbox"), { target: { value: "Extra towels" } });
  fireEvent.click(modal.getByRole("button", { name: "Review request" }));
  expect(send).not.toHaveBeenCalled();
  fireEvent.click(modal.getByRole("button", { name: "Send to Housekeeping" }));
  await waitFor(() => expect(success).toHaveBeenCalledWith("housekeeping", "created"));
  expect(send).toHaveBeenCalledTimes(1);
  expect(send).toHaveBeenCalledWith("/api/front-desk/reservations/stay/requests", expect.objectContaining({ method: "POST", body: JSON.stringify({ department: "housekeeping", description: "Extra towels" }) }));
});

describe("GuestRequestsPanel render layer", () => {
  it("opens requestable stock on demand and keeps Manager read-only", async () => {
    mockFetch([submission()], [stock(), stock({ id: "i2", name: "Shampoo 40ml", quantity: 42, reorder_point: 80, unit: "bottles", status: "low" })], [requestable(), requestable({ requestType: "shampoo", label: "Shampoo", inventoryItemId: "i2", inventoryName: "Shampoo 40ml", quantity: 42, reorderPoint: 80, unit: "bottles", state: "low" })]);
    render(<GuestRequestsPanel role="manager" />);
    await waitFor(() => expect(screen.getByRole("heading", { name: "Room 412" })).toBeTruthy(), { timeout: 5000 });
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Stock/ }));
    const rail = await screen.findByRole("dialog", { name: "Requestable stock" });
    expect(rail.textContent).toContain("Bath towels");
    expect(rail.textContent).toContain("Shampoo 40ml");
    expect(screen.getByText("1 item needs attention")).toBeTruthy();
    fireEvent.click(within(rail).getByRole("button", { name: "Done" }));
    // Manager sees the queue read-only — no review actions.
    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeTruthy();
    expect(screen.queryByRole("button", { name: "Decline" })).not.toBeTruthy();
  });

  it("selects a submission without changing its review or fulfillment data", async () => {
    mockFetch([
      submission(),
      submission({ id: "gr2", batch_id: "b2", request: "Extra pillows", reservation: { confirmation_number: "HVN-260907-EFGH", guest_name: "Ana Reyes", room_type: "Deluxe King", room_number: "308" } }),
    ], []);
    render(<GuestRequestsPanel role="manager" />);
    await waitFor(() => expect(screen.getByRole("heading", { name: "Room 412" })).toBeTruthy());
    fireEvent.click(within(screen.getByRole("navigation", { name: "Request submissions" })).getByRole("button", { name: /Ana Reyes/ }));
    expect(screen.getByRole("heading", { name: "Room 308" })).toBeTruthy();
    const detail = screen.getByRole("region", { name: "Selected submission" });
    expect(within(detail).getByText("Extra pillows")).toBeTruthy();
    expect(within(detail).queryByText("Extra towels")).toBeNull();
  });

  it("shows Approve/Decline on pending submissions for Front Desk only", async () => {
    mockFetch([submission()], [stock()]);
    render(<GuestRequestsPanel role="front_desk" />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Approve" })).toBeTruthy());
    expect(screen.getByRole("button", { name: "Decline" })).toBeTruthy();
  });

  it("groups the Housekeeping queue by submission, shows its destination room, and preserves escalation", async () => {
    const onEscalate = vi.fn();
    mockFetch([
      submission({ approval_status: "approved" }),
      submission({ id: "gr2", request: "Extra pillows", request_type: "extra_pillows", approval_status: "approved" }),
    ], [stock()]);

    render(<GuestRequestsPanel role="housekeeping" onEscalate={onEscalate} />);

    expect(within(screen.getByRole("group", { name: "Filter guest requests" })).getByRole("button", { name: /^All/ }).getAttribute("aria-pressed")).toBe("true");
    await waitFor(() => expect(screen.getByRole("heading", { name: "Room 412" })).toBeTruthy());
    expect(screen.getByText("Extra towels")).toBeTruthy();
    expect(screen.getByText("Extra pillows")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeTruthy();
    expect(screen.queryByRole("button", { name: "Decline" })).not.toBeTruthy();

    const escalationButtons = screen.getAllByRole("button", { name: "Escalate" });
    fireEvent.click(escalationButtons[0]);
    const dialog = within(await screen.findByRole("dialog"));
    fireEvent.change(dialog.getByRole("textbox"), { target: { value: "Need help with this delivery." } });
    fireEvent.click(dialog.getByRole("button", { name: "Escalate to Manager" }));
    await waitFor(() => expect(onEscalate).toHaveBeenCalledWith(expect.objectContaining({ id: "gr1", reservation_id: "r1" }),
      { severity: "high", reason: "Need help with this delivery." }));
  });

  it("shows staff the Manager's answer after an escalation closes and lets them escalate again", async () => {
    mockFetch([submission({ approval_status: "approved", escalation_status: "resolved", manager_resolution: "Offer another room first" })], []);
    render(<GuestRequestsPanel role="housekeeping" onEscalate={vi.fn()} />);
    expect(await screen.findByText(/Offer another room first/)).toBeTruthy();
    expect(screen.queryByText("Escalated to Manager")).toBeNull();
    expect(screen.getByRole("button", { name: "Escalate" })).toBeTruthy();
  });

  it("makes stock accessible from the empty state", async () => {
    mockFetch([], [stock()]);
    render(<GuestRequestsPanel role="manager" />);
    await waitFor(() => expect(screen.getByText("No submissions")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /^Stock/ }));
    expect(await screen.findByRole("dialog", { name: "Requestable stock" })).toBeTruthy();
  });

  it("shows live requestable stock and prevents completing an out-of-stock linked item", async () => {
    mockFetch(
      [submission({ approval_status: "approved", request_type: "extra_towels", inventory_item_id: "i1" })],
      [stock({ quantity: 0, status: "healthy" }), stock({ id: "i3", name: "Office paper" })],
      [
        { requestType: "extra_towels", label: "Extra towels", inventoryItemId: "i1", inventoryName: "Bath towels", quantity: 0, reorderPoint: 60, unit: "pcs", state: "out" },
        { requestType: "bottled_water", label: "Bottled water", inventoryItemId: "i2", inventoryName: "Water bottles", quantity: 4, reorderPoint: 8, unit: "bottles", state: "low" },
      ],
    );
    render(<GuestRequestsPanel role="housekeeping" />);
    fireEvent.click(await screen.findByRole("button", { name: /^Stock/ }));
    const rail = await screen.findByRole("dialog", { name: "Requestable stock" });
    await waitFor(() => expect(rail.textContent).toContain("Bottled water"));
    expect(rail.textContent).toContain("Extra towels");
    expect(rail.textContent).toContain("Out of stock");
    expect(rail.textContent).not.toContain("Office paper");
    fireEvent.click(within(rail).getByRole("button", { name: "Done" }));
    expect((screen.getByRole("button", { name: "Complete" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("keeps approval and fulfillment separate: approved items stay Open until worked", async () => {
    mockFetch([
      submission({ approval_status: "approved" }),
      submission({ id: "gr2", request: "Extra pillows", approval_status: "approved", status: "completed" }),
    ], [stock()]);
    render(<GuestRequestsPanel role="housekeeping" onEscalate={() => {}} />);
    await waitFor(() => expect(screen.getByText("Extra towels")).toBeTruthy());
    // Approval badge present, yet the open item still reads Open with a Start action.
    expect(screen.getByText("Approved", { selector: ".rq-approval" })).toBeTruthy();
    expect(screen.getAllByText("1 of 2 done").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Start" })).toBeTruthy();
    expect(screen.queryByText("Fulfilled")).toBeNull();
  });

  it("shows Fulfilled when every approved item is completed", async () => {
    mockFetch([
      submission({ approval_status: "approved", status: "completed" }),
      submission({ id: "gr2", request: "Extra pillows", approval_status: "approved", status: "completed" }),
    ], [stock()]);
    render(<GuestRequestsPanel role="housekeeping" onEscalate={() => {}} />);
    fireEvent.click(within(screen.getByRole("group", { name: "Filter guest requests" })).getByRole("button", { name: /Resolved/ }));
    await waitFor(() => expect(screen.getByText("Fulfilled")).toBeTruthy());
    // Nothing left to start or complete.
    expect(screen.queryByRole("button", { name: "Start" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Complete" })).toBeNull();
  });

  it("starts and completes the owning department's items through the progress route", async () => {
    const fetchMock = mockFetch([submission({ approval_status: "approved" })], [stock()]);
    render(<GuestRequestsPanel role="housekeeping" onEscalate={() => {}} />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Start" })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await waitFor(() => expect(screen.getByText("Request started.")).toBeTruthy());
    const startCall = fetchMock.mock.calls
      .map((call) => call as unknown as [string, RequestInit?])
      .find(([url]) => String(url).includes("/api/guest-requests/gr1/progress"));
    expect(startCall).toBeTruthy();
    expect(JSON.parse(String(startCall?.[1]?.body))).toEqual({ action: "start" });
  });

  it("offers no Start/Complete to other departments, pending items, or managers", async () => {
    // Front Desk sees a housekeeping-department item: read-only for them.
    mockFetch([submission({ approval_status: "approved" })], [stock()]);
    render(<GuestRequestsPanel role="front_desk" />);
    fireEvent.click(within(screen.getByRole("group", { name: "Filter guest requests" })).getByRole("button", { name: /In service/ }));
    await waitFor(() => expect(screen.getAllByText("Extra towels").length).toBeGreaterThan(0));
    expect(screen.queryByRole("button", { name: "Start" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Complete" })).toBeNull();
    cleanup();

    // Pending items never enter Housekeeping's departmental lane.
    mockFetch([submission()], [stock()]);
    render(<GuestRequestsPanel role="housekeeping" onEscalate={() => {}} />);
    expect(within(screen.getByRole("group", { name: "Filter guest requests" })).getByRole("button", { name: /^All/ }).getAttribute("aria-pressed")).toBe("true");
    await waitFor(() => expect(screen.getByText("No submissions")).toBeTruthy());
    expect(screen.queryByText("Extra towels")).toBeNull();
    expect(screen.queryByRole("button", { name: "Start" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Complete" })).toBeNull();
    cleanup();

    // Managers stay read-only on approved items too.
    mockFetch([submission({ approval_status: "approved" })], [stock()]);
    render(<GuestRequestsPanel role="manager" />);
    fireEvent.click(within(screen.getByRole("group", { name: "Filter guest requests" })).getByRole("button", { name: /In service/ }));
    await waitFor(() => expect(screen.getAllByText("Extra towels").length).toBeGreaterThan(0));
    expect(screen.queryByRole("button", { name: "Start" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Complete" })).toBeNull();
  });

  it("defaults to All while keeping summary cards informational and filters below search", async () => {
    mockFetch([
      submission(),
      submission({ id: "gr2", batch_id: "b2", approval_status: "approved", status: "in_progress", reservation: { confirmation_number: "HVN-2", guest_name: "Ana Reyes", room_type: "Deluxe King", room_number: "308" } }),
      submission({ id: "gr3", batch_id: "b3", approval_status: "rejected", reservation: { confirmation_number: "HVN-3", guest_name: "Lia Tan", room_type: "Deluxe King", room_number: "510" } }),
    ], [stock()]);
    render(<GuestRequestsPanel role="front_desk" />);
    await waitFor(() => expect(screen.getByRole("heading", { name: "Room 412" })).toBeTruthy());
    const summary = screen.getByRole("group", { name: "Guest requests summary" });
    expect(summary.querySelectorAll("article")).toHaveLength(3);
    expect(summary.textContent).toContain("Oldest wait");
    expect(summary.textContent).toContain("1 declined");
    expect(within(summary).queryAllByRole("button")).toHaveLength(0);
    expect(summary.textContent).toContain("Needs review");
    expect(summary.textContent).toContain("In service");
    expect(summary.textContent).toContain("Resolved");
    const list = screen.getByRole("navigation", { name: "Request submissions" });
    const search = screen.getByRole("searchbox", { name: "Search guest requests" });
    const filters = screen.getByRole("group", { name: "Filter guest requests" });
    expect(search.compareDocumentPosition(filters) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(filters).getByRole("button", { name: /^All/ }).getAttribute("aria-pressed")).toBe("true");
    expect(within(list).queryByRole("button", { name: /Mark Cruz/ })).toBeNull();
    expect(within(list).getByRole("button", { name: /Ana Reyes/ })).toBeTruthy();
    expect(within(list).getByRole("button", { name: /Lia Tan/ })).toBeTruthy();
    fireEvent.click(within(filters).getByRole("button", { name: /In service/ }));
    expect(screen.getByRole("heading", { name: "Room 308" })).toBeTruthy();
    expect(within(list).queryByRole("button", { name: /Mark Cruz/ })).toBeNull();
  });

  it("shows counted items and shared instructions once, excluding withdrawals from review and stock alerts", async () => {
    const shared = "Extra towels × 3, Extra pillows × 2\nPlease leave at the door.";
    mockFetch([
      submission({ request_type: "extra_towels", request: "Extra towels: " + shared, inventory_item_id: "i1" }),
      submission({ id: "gr2", request_type: "extra_pillows", request: "Extra pillows: " + shared,
        approval_status: "withdrawn", status: "cancelled", inventory_item_id: "i2" }),
    ], [stock(), stock({ id: "i2", quantity: 0 })]);
    render(<GuestRequestsPanel role="front_desk" />);
    const detail = within(await screen.findByRole("region", { name: "Selected submission" }));
    expect(detail.getByText("Please leave at the door.")).toBeTruthy();
    expect(detail.getByText("×3")).toBeTruthy();
    expect(detail.getByText("Extra pillows ×2")).toBeTruthy();
    expect(detail.queryByText(/out of stock/i)).toBeNull();
    fireEvent.click(detail.getByRole("button", { name: "Approve" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).toContain("Extra towels ×3");
    expect(dialog.textContent).not.toContain("pillows");
    expect(dialog.textContent).not.toContain("replenishment");
  });

  it("resolves completed plus withdrawn together without an active stock warning", async () => {
    mockFetch([
      submission({ approval_status: "approved", status: "completed", completed_at: "2026-09-07T03:00:00Z", inventory_item_id: "i1" }),
      submission({ id: "gr2", approval_status: "withdrawn", status: "cancelled", inventory_item_id: "i1", request: "Toiletries" }),
    ], [stock({ quantity: 0 })]);
    render(<GuestRequestsPanel role="front_desk" />);
    fireEvent.click(screen.getByRole("button", { name: /Resolved/ }));
    expect(await screen.findByText("Fulfilled")).toBeTruthy();
    expect(screen.getByText("1 of 1 done")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "History" }));
    expect(screen.getByText("Extra towels completed")).toBeTruthy();
    expect(screen.queryByText(/restock|out of stock/i)).toBeNull();
  });

  it("searches the displayed reference and narrows filter counts independently of the summary", async () => {
    mockFetch([submission(), submission({ id: "gr2", batch_id: "b2", approval_status: "approved" })], []);
    render(<GuestRequestsPanel role="front_desk" />);
    fireEvent.click(await screen.findByRole("button", { name: "History" }));
    const copy = await screen.findByRole("button", { name: /Copy reference HVN-/ });
    const code = copy.getAttribute("aria-label")!.split(" ").pop()!;
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: code.toLowerCase() } });
    const filters = within(screen.getByRole("group", { name: "Filter guest requests" }));
    await waitFor(() => expect(filters.getByRole("button", { name: /^All/ }).textContent).toBe("All1"));
    expect(filters.getByRole("button", { name: /In service/ }).textContent).toBe("In service0");
    expect(screen.getByText("2 submissions")).toBeTruthy();
    expect(screen.getByRole("group", { name: "Guest requests summary" }).textContent).toContain("In service1");
  });

  it("keeps a failed decline editable, validates the guest note and sends one batch decision", async () => {
    const post = vi.fn().mockResolvedValueOnce(Response.json({ error: "Please revise this reason." }, { status: 400 }));
    vi.stubGlobal("fetch", (url: string, options: RequestInit) => {
      if (options.method === "POST") return post(url, JSON.parse(String(options.body)));
      return Promise.resolve(Response.json({ data: url.includes("stock") ? { inventory: [], requestable: [] } : [submission()] }));
    });
    render(<GuestRequestsPanel role="front_desk" />);
    fireEvent.click(await screen.findByRole("button", { name: "Decline" }));
    const dialog = within(await screen.findByRole("dialog"));
    const submit = dialog.getByRole("button", { name: "Decline" });
    fireEvent.click(submit);
    expect(dialog.getByRole("alert").textContent).toContain("Enter a reason");
    expect(post).not.toHaveBeenCalled();
    const field = dialog.getByRole("textbox") as HTMLTextAreaElement;
    fireEvent.change(field, { target: { value: "No delivery today." } });
    fireEvent.click(submit);
    fireEvent.click(submit);
    expect(await dialog.findByText("Unable to review this submission.")).toBeTruthy();
    expect(field.value).toBe("No delivery today.");
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith("/api/front-desk/guest-requests/review", { batchId: "b1", decision: "reject", note: field.value });
    fireEvent.click(dialog.getByRole("button", { name: "Cancel" }));
    expect(dialog.getByText("Discard your changes?")).toBeTruthy();
  });

  it("blocks an open approval if a refresh changes the pending items", async () => {
    const rows = [submission(), submission({ id: "gr2", request: "Extra pillows" })];
    const fetchMock = mockFetch(rows, []);
    render(<GuestRequestsPanel role="front_desk" />);
    fireEvent.click(await screen.findByRole("button", { name: "Approve together" }));
    const dialog = within(await screen.findByRole("dialog"));
    rows.pop();
    fireEvent(document, new Event("visibilitychange"));
    expect(await dialog.findByText(/This request changed/)).toBeTruthy();
    expect((dialog.getByRole("button", { name: "Approve" }) as HTMLButtonElement).disabled).toBe(true);
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/review"))).toBe(false);
  });

  it("keeps the Housekeeping lane limited to its own approved work and omits guest identity", async () => {
    mockFetch([submission({ approval_status: "approved" }),
      submission({ id: "gr2", approval_status: "approved", department: "front_desk", request: "Stay extension" })], []);
    render(<GuestRequestsPanel role="housekeeping" />);
    expect(await screen.findByRole("heading", { name: "Room 412" })).toBeTruthy();
    expect(screen.queryByText(/Mark Cruz|Stay extension|HVN-260907-ABCD/)).toBeNull();
    expect(screen.getAllByRole("button", { name: "Complete" })).toHaveLength(1);
  });

  it("does not invent a decision or expose a write for incomplete demo rows", async () => {
    mockFetch([submission({ approval_status: undefined, batch_id: undefined })], []);
    render(<GuestRequestsPanel role="front_desk" />);
    expect(await screen.findByText("Approval unavailable")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^(Approve|Complete|Start)$/ })).toBeNull();
    expect(screen.getByRole("button", { name: /^Resolved/ }).textContent).toBe("Resolved0");
  });

  it("keeps the reviewed guest selected while refreshing a nonempty service queue without automatic fulfillment", async () => {
    let approved = false;
    const post = vi.fn();
    vi.stubGlobal("fetch", async (url: string, options: RequestInit) => {
      if (options.method === "POST") {
        post(url, JSON.parse(String(options.body)));
        approved = true;
        return Response.json({ data: { reviewedCount: 1 } });
      }
      if (approved) await new Promise(resolve => setTimeout(resolve, 45));
      return Response.json({ data: url.includes("stock") ? { inventory: [], requestable: [] } : [
        submission({ department: "front_desk", approval_status: approved ? "approved" : "pending" }),
        submission({ id: "other", batch_id: "other", approval_status: "approved", status: "in_progress",
          reservation: { guest_name: "Ana Reyes", room_number: "305" } }),
      ] });
    });

    render(<GuestRequestsPanel role="front_desk" />);
    fireEvent.click(await screen.findByRole("button", { name: "Approve" }));
    const dialog = within(await screen.findByRole("dialog"));
    fireEvent.click(dialog.getByRole("button", { name: "Approve" }));
    expect(await screen.findByRole("button", { name: "Start" })).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByRole("heading", { name: "Room 412" })).toBeTruthy();
    expect(screen.getByText("0 of 1 done")).toBeTruthy();
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith("/api/front-desk/guest-requests/review", { batchId: "b1", decision: "approve" });
  });
  it("keeps pending order when browsing the shortlist and direct queue", async () => {
    mockFetch(Array.from({ length: 7 }, (_, i) => submission({
      id: "r" + i, batch_id: "b" + i, created_at: new Date(Date.now() - i * 60000).toISOString(),
      reservation: { ...submission().reservation, room_number: String(701 + i) },
    })), []);
    render(<GuestRequestsPanel role="front_desk" />);
    const list = within(await screen.findByRole("navigation", { name: "Request submissions" }));
    const first = screen.getByRole("heading", { name: /Room 70/ }).textContent!;
    expect(list.getAllByRole("button", { name: /Room 70/ })).toHaveLength(4);
    fireEvent.click(list.getAllByRole("button", { name: /Room 70/ })[0]);
    expect(screen.getByRole("heading", { name: /Room 70/ }).textContent).not.toBe(first);
    expect(list.getAllByRole("button", { name: /Room 70/ })[0].textContent).toContain(first);
    fireEvent.click(list.getByRole("button", { name: "View all" }));
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.click(dialog.getByRole("button", { name: new RegExp(first) }));
    expect(screen.getByRole("heading", { name: first })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("button", { name: /Skip/ })).toBeNull();
  });

  it("paginates the full queue and searches beyond the first page without filtering the main queue", async () => {
    mockFetch(Array.from({ length: 103 }, (_, n) => submission({
      id: "r" + n, batch_id: "batch" + n, reservation: { ...submission().reservation, room_number: String(500 + n) },
    })), []);
    render(<GuestRequestsPanel role="front_desk" />);
    fireEvent.click(await screen.findByRole("button", { name: /Queue · 103/ }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getAllByRole("button", { name: /Room [56]/ })).toHaveLength(8);
    fireEvent.click(dialog.getByRole("button", { name: "Next page of submissions" }));
    fireEvent.change(dialog.getByRole("searchbox"), { target: { value: "602" } });
    fireEvent.click(dialog.getByRole("button", { name: /Room 602/ }));
    expect(screen.getByRole("heading", { name: "Room 602" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^All/ }).textContent).toBe("All103");
  });

  it("counts late and blocked submissions once and keeps the role summary stable when filtered", async () => {
    const late = { approval_status: "approved", inventory_item_id: "i1", due_at: "2026-01-03T02:00:00Z" };
    mockFetch([submission(late), submission({ ...late, id: "gr2" }),
      submission({ id: "gr3", batch_id: "b2", approval_status: "approved", status: "in_progress", due_at: "2099-01-01T00:00:00Z" })],
      [stock({ quantity: 0 })]);
    render(<GuestRequestsPanel role="front_desk" />);
    const summary = screen.getByRole("group", { name: "Guest requests summary" });
    await waitFor(() => expect(summary.textContent).toContain("1 awaiting stock"));
    expect(summary.textContent).toContain("1 overdue");
    expect(summary.textContent).toContain("In service2");
    fireEvent.click(screen.getByRole("button", { name: "More filters" }));
    fireEvent.click(screen.getByRole("button", { name: "Attention" }));
    fireEvent.click(screen.getByRole("option", { name: "Out of stock" }));
    expect(screen.getByRole("button", { name: /^In service/ }).textContent).toBe("In service1");
    expect(summary.textContent).toContain("In service2");
  });

  it("shows Housekeeping only its department workload and no review filter", async () => {
    mockFetch([submission({ approval_status: "approved" }),
      submission({ id: "gr2", batch_id: "b2", approval_status: "approved", status: "in_progress" }),
      submission({ id: "gr3", batch_id: "b3", department: "front_desk", approval_status: "approved" })], []);
    render(<GuestRequestsPanel role="housekeeping" />);
    const summary = screen.getByRole("group", { name: "Guest requests summary" });
    await waitFor(() => expect(summary.textContent).toContain("Ready to start1"));
    expect(summary.textContent).toContain("In progress1");
    expect(screen.queryByRole("button", { name: /^Needs review/ })).toBeNull();
  });
});
