// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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

describe("GuestRequestsPanel render layer", () => {
  it("renders submissions and requestable stock side by side (manager, read-only)", async () => {
    mockFetch([submission()], [stock(), stock({ id: "i2", name: "Shampoo 40ml", quantity: 42, reorder_point: 80, unit: "bottles", status: "low" })], [requestable(), requestable({ requestType: "shampoo", label: "Shampoo", inventoryItemId: "i2", inventoryName: "Shampoo 40ml", quantity: 42, reorderPoint: 80, unit: "bottles", state: "low" })]);
    render(<GuestRequestsPanel role="manager" />);
    await waitFor(() => expect(screen.getByRole("heading", { name: "Mark Cruz" })).toBeTruthy(), { timeout: 5000 });
    const rail = screen.getByRole("complementary", { name: "Guest-requestable items" });
    expect(rail.textContent).toContain("Bath towels");
    expect(rail.textContent).toContain("Shampoo 40ml");
    expect(screen.getByText("1 item needs attention")).toBeTruthy();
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
    await waitFor(() => expect(screen.getByRole("heading", { name: "Mark Cruz" })).toBeTruthy());
    fireEvent.click(within(screen.getByRole("navigation", { name: "Request submissions" })).getByRole("button", { name: /Ana Reyes/ }));
    expect(screen.getByRole("heading", { name: "Ana Reyes" })).toBeTruthy();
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

  it("keeps the stock rail present beside the empty state", async () => {
    mockFetch([], [stock()]);
    render(<GuestRequestsPanel role="manager" />);
    await waitFor(() => expect(screen.getByText("No submissions")).toBeTruthy());
    expect(screen.getByRole("complementary", { name: "Guest-requestable items" })).toBeTruthy();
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
    const rail = await screen.findByRole("complementary", { name: "Guest-requestable items" });
    await waitFor(() => expect(rail.textContent).toContain("Bottled water"));
    expect(rail.textContent).toContain("Extra towels");
    expect(rail.textContent).toContain("Out of stock");
    expect(rail.textContent).not.toContain("Office paper");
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
    await waitFor(() => expect(screen.getByRole("heading", { name: "Mark Cruz" })).toBeTruthy());
    const summary = screen.getByRole("group", { name: "Guest requests summary" });
    expect(summary.querySelectorAll("article")).toHaveLength(4);
    expect(within(summary).queryAllByRole("button")).toHaveLength(0);
    expect(summary.textContent).toContain("Needs review");
    expect(summary.textContent).toContain("In service");
    expect(summary.textContent).toContain("Resolved");
    const list = screen.getByRole("navigation", { name: "Request submissions" });
    const search = within(list).getByRole("searchbox", { name: "Search guest requests" });
    const filters = within(list).getByRole("group", { name: "Filter guest requests" });
    expect(search.compareDocumentPosition(filters) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(filters).getByRole("button", { name: /^All/ }).getAttribute("aria-pressed")).toBe("true");
    expect(within(list).getByRole("button", { name: /Mark Cruz/ })).toBeTruthy();
    expect(within(list).getByRole("button", { name: /Ana Reyes/ })).toBeTruthy();
    expect(within(list).getByRole("button", { name: /Lia Tan/ })).toBeTruthy();
    fireEvent.click(within(filters).getByRole("button", { name: /In service/ }));
    expect(within(list).getByRole("button", { name: /Ana Reyes/ })).toBeTruthy();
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
    expect(screen.getByText("Extra towels completed")).toBeTruthy();
    expect(screen.queryByText(/restock|out of stock/i)).toBeNull();
  });

  it("searches the displayed reference and narrows filter counts independently of the summary", async () => {
    mockFetch([submission(), submission({ id: "gr2", batch_id: "b2", approval_status: "approved" })], []);
    render(<GuestRequestsPanel role="front_desk" />);
    const copy = await screen.findByRole("button", { name: /Copy reference HVN-/ });
    const code = copy.getAttribute("aria-label")!.split(" ").pop()!;
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: code.toLowerCase() } });
    const filters = within(screen.getByRole("group", { name: "Filter guest requests" }));
    await waitFor(() => expect(filters.getByRole("button", { name: /^All/ }).textContent).toBe("All1"));
    expect(filters.getByRole("button", { name: /In service/ }).textContent).toBe("In service0");
    expect(screen.getByRole("group", { name: "Guest requests summary" }).textContent).toContain("All2");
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
    fireEvent.click(await screen.findByRole("button", { name: "Approve" }));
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
    vi.stubGlobal("ResizeObserver", class {
      constructor(private readonly callback: () => void) {}
      observe() { this.callback(); }
      disconnect() {}
    });
    render(<><style>{".rq-back { display: none; }"}</style><GuestRequestsPanel role="front_desk" /></>);
    fireEvent.click(await screen.findByRole("button", { name: "Approve" }));
    const dialog = within(await screen.findByRole("dialog"));
    fireEvent.click(dialog.getByRole("button", { name: "Approve" }));
    expect(await screen.findByRole("button", { name: "Start" })).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByRole("heading", { name: "Mark Cruz" })).toBeTruthy();
    expect(screen.getByText("0 of 1 done")).toBeTruthy();
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith("/api/front-desk/guest-requests/review", { batchId: "b1", decision: "approve" });
  });
});
