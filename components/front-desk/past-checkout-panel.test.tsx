// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { PastCheckoutPanel } from "./past-checkout-panel";
import { EarlyDelay } from "./early-delay";

if (!window.matchMedia) Object.assign(window, { matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }) });

const overstay = { reservationId: "RSV-1", reference: "HVN-1", guestName: "Ana Cruz", roomNumber: "302", dueAt: "2026-12-21T04:00:00+00:00", minutes: 75, stage: "manager_needed", waiting: true, nextGuest: "Ben Reyes", roomNeeded: true, managerNeeded: true, decision: null };
const fee = { decisionId: "b5ef6adb-3617-4f18-831d-5a26b279378a", reservationId: "RSV-2", reference: "HVN-2", guestName: "Carla Lim", roomNumber: "305", kind: "early_check_in", requestedFor: "2026-12-21T05:00:00+00:00", amount: 1450, held: true, note: "Still being cleaned", charged: false, stayStatus: "checked_in", waiveLimit: 1450 };

function serve(data: unknown, failPosts = 0) {
  const posts: Record<string, unknown>[] = [];
  vi.stubGlobal("fetch", vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method !== "POST") return new Response(JSON.stringify({ data }), { status: 200, headers: { "Content-Type": "application/json" } });
    posts.push(JSON.parse(String(init.body)));
    return posts.length <= failPosts ? new Response(JSON.stringify({ error: "Try later" }), { status: 503, headers: { "Content-Type": "application/json" } })
      : new Response(JSON.stringify({ data: { id: "x" } }), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
  return posts;
}
const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
async function expand() {
  const trigger = await screen.findByRole("button", { name: /Past checkout|Stay fees/ });
  expect(trigger.getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(trigger);
  expect(trigger.getAttribute("aria-expanded")).toBe("true");
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("PastCheckoutPanel", () => {
  it("stays hidden when nobody is past checkout", async () => {
    serve({ overstays: [], fees: [] });
    const { container } = render(<PastCheckoutPanel role="front_desk" />);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(container.textContent).toBe("");
  });

  it("shows Front Desk the stage, the pending request and the next guest, but no decision button", async () => {
    serve({ overstays: [overstay], fees: [fee] });
    const onOpen = vi.fn();
    render(<PastCheckoutPanel role="front_desk" onOpen={onOpen} />);
    expect(await screen.findByRole("button", { name: /Room 302 · Manager needed/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /View booking/ })).toBeNull();
    await expand();
    expect(screen.getByText("Change pending")).toBeTruthy();
    expect(screen.getByText("Ben Reyes needs this room today.")).toBeTruthy();
    expect(screen.getByText("Checkout due").nextElementSibling?.textContent).toBe("Dec 21, 12:00 PM");
    expect(screen.getByText("Overdue").nextElementSibling?.textContent).toBe("1 hr 15 min");
    expect(screen.queryByRole("button", { name: /Decide/ })).toBeNull();
    expect(screen.queryByText(/Carla Lim/)).toBeNull();
    expect(screen.queryByRole("button", { name: /Waive fee|Keep the fee/ })).toBeNull();
    fireEvent.click(button(/View booking/));
    expect(onOpen).toHaveBeenCalledWith("RSV-1");
  });

  it("saves a Manager's decision with a note, and keeps the same key when trying again", async () => {
    const posts = serve({ overstays: [overstay], fees: [] }, 1);
    render(<PastCheckoutPanel role="manager" />);
    await expand();
    fireEvent.click(await screen.findByRole("button", { name: /Decide/ }));
    const save = () => button("Save decision");
    expect(button("Review").disabled).toBe(true);
    fireEvent.click(screen.getByLabelText("Check again later"));
    fireEvent.change(screen.getByLabelText("When?"), { target: { value: "45" } });
    fireEvent.change(screen.getByLabelText("Note"), { target: { value: "Guest is packing" } });
    fireEvent.click(button("Review"));
    expect(posts).toHaveLength(0);
    expect(screen.getByText("The booking stays unchanged")).toBeTruthy();
    fireEvent.click(save());
    expect(await screen.findByRole("alert")).toBeTruthy();
    fireEvent.click(save());
    await waitFor(() => expect(posts).toHaveLength(2));
    expect(posts[1]).toEqual(posts[0]);
    expect(posts[0]).toMatchObject({ type: "overstay", reservationId: "RSV-1", dueAt: overstay.dueAt, action: "check_again", note: "Guest is packing" });
    expect(await screen.findByText(/Decision saved/)).toBeTruthy();
  });

  it("keeps the selected stay or fee and its search across Desk and Clock", async () => {
    serve({ overstays: [overstay], fees: [{ ...fee, reservationId: "RSV-1" }] });
    const booking = vi.fn();
    render(<PastCheckoutPanel role="manager" onOpen={booking} />);
    await expand();
    expect(button("Desk").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(button(/Carla Lim/));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(button("Waive fee")).toBeTruthy();
    const search = screen.getByRole("searchbox");
    fireEvent.change(search, { target: { value: " HVN-2 " } });
    expect(screen.queryByText("Ana Cruz")).toBeNull();
    fireEvent.keyDown(button("Desk"), { key: "ArrowRight" });
    expect(button("Clock").getAttribute("aria-pressed")).toBe("true");
    expect((screen.getByRole("searchbox") as HTMLInputElement).value).toBe(" HVN-2 ");
    fireEvent.click(button(/Carla Lim/));
    const feeDetail = within(screen.getByRole("dialog"));
    expect(feeDetail.getByText("Fee details")).toBeTruthy();
    fireEvent.click(feeDetail.getByRole("button", { name: /View booking/ }));
    expect(booking).toHaveBeenCalledWith("RSV-1");
    fireEvent.change(search, { target: { value: "wrong room" } });
    fireEvent.click(button("Clear search"));
    expect(document.activeElement).toBe(search);
    fireEvent.click(button("Desk"));
    expect(button(/Carla Lim.*Fee on hold/).getAttribute("aria-current")).toBe("true");
  });

  it("scales Clock to the server's time even across midnight and keeps a refreshed case distinct", async () => {
    const other = { ...overstay, reservationId: "RSV-3", guestName: "Lee Yu", dueAt: "2026-12-22T03:00:00Z", minutes: 60 };
    const data = { overstays: [{ ...overstay, minutes: 1440 }, other], fees: [] };
    serve(data);
    const { rerender } = render(<PastCheckoutPanel role="front_desk" refreshKey={1} />);
    await expand();
    fireEvent.click(button("Clock"));
    expect(screen.getByText("As of Dec 22, 12:00 PM")).toBeTruthy();
    fireEvent.click(button(/Ana Cruz/));
    expect(within(screen.getByRole("dialog")).getByText("Ana Cruz")).toBeTruthy();
    data.overstays = [other];
    rerender(<PastCheckoutPanel role="front_desk" refreshKey={2} />);
    const detail = within(screen.getByRole("dialog"));
    expect(await detail.findByText("This case is no longer open.")).toBeTruthy();
    expect(detail.queryByText("Lee Yu")).toBeNull();
  });

  it("lets a compact Desk review a case and blocks a decision when the stay changes", async () => {
    const data = { overstays: [overstay], fees: [] };
    const posts = serve(data);
    const { rerender, container } = render(<PastCheckoutPanel role="manager" refreshKey={1} />);
    await expand();
    container.querySelector<HTMLElement>(".pc-inspect")!.style.display = "none";
    fireEvent.click(button(/Ana Cruz.*Manager needed/));
    const detail = within(screen.getByRole("dialog"));
    fireEvent.click(detail.getByRole("button", { name: /Decide/ }));
    fireEvent.click(screen.getByLabelText("Guest has left"));
    fireEvent.change(screen.getByLabelText("Note"), { target: { value: "Guest returned the key" } });
    fireEvent.click(button("Review"));
    data.overstays = [{ ...overstay, dueAt: "2026-12-21T05:00:00Z" }];
    rerender(<PastCheckoutPanel role="manager" refreshKey={2} />);
    expect((await screen.findByRole("alert")).textContent).toContain("record changed");
    expect(screen.queryByRole("button", { name: "Save decision" })).toBeNull();
    expect(posts).toHaveLength(0);
  });

  it("drops waiver drafts and rechecks limits when the viewing role changes", async () => {
    const data = { overstays: [], fees: [fee] };
    const posts = serve(data);
    const { rerender } = render(<PastCheckoutPanel role="owner" />);
    await expand();
    fireEvent.click(button("Waive fee"));
    expect(screen.getByRole("dialog")).toBeTruthy();
    data.fees = [{...fee, waiveLimit: 0}];
    rerender(<PastCheckoutPanel role="manager" />);
    expect(screen.queryByRole("dialog")).toBeNull();
    await expand();
    expect(screen.queryByRole("button", {name:"Waive fee"})).toBeNull();
    expect(posts).toHaveLength(0);
  });

  it("waives part of a held fee with an amount, a cause and a reason", async () => {
    const posts = serve({ overstays: [], fees: [fee] });
    render(<PastCheckoutPanel role="manager" />);
    await expand();
    expect(screen.getByText(/Room was not ready · Still being cleaned/)).toBeTruthy();
    fireEvent.click(button("Waive fee"));
    const dialog = within(await screen.findByRole("dialog"));
    const amount = dialog.getByLabelText(/Amount to waive/);
    fireEvent.change(amount, { target: { value: "1450.01" } });
    fireEvent.change(dialog.getByLabelText("Reason"), { target: { value: "Room delay" } });
    expect(button("Review").disabled).toBe(true);
    fireEvent.change(amount, { target: { value: "450" } });
    expect(dialog.getByText("₱1,000.00")).toBeTruthy();
    fireEvent.click(button("Review"));
    expect(dialog.getByText("₱1,000.00")).toBeTruthy();
    expect(posts).toHaveLength(0);
    fireEvent.click(dialog.getByRole("button", { name: "Waive ₱450.00" }));
    await waitFor(() => expect(posts[0]).toMatchObject({ type: "fee", decisionId: fee.decisionId, action: "waive", amount: 450, cause: "hotel", reason: "Room delay" }));
  });

  it("does not offer a waiver above the Manager's limit", async () => {
    serve({ overstays: [], fees: [{ ...fee, held: false, charged: true, waiveLimit: 0 }] });
    render(<PastCheckoutPanel role="manager" />);
    await expand();
    expect(await screen.findByText("Only the Owner can waive this fee.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Waive fee" })).toBeNull();
  });

  it("lets an Owner keep a held fee only after reviewing the reason", async () => {
    const posts = serve({ overstays: [], fees: [fee] });
    render(<PastCheckoutPanel role="owner" />);
    await expand();
    fireEvent.click(button("Keep the fee"));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.queryByLabelText(/Amount to waive/)).toBeNull();
    fireEvent.change(dialog.getByLabelText("Reason"), { target: { value: "Arrival confirmed" } });
    fireEvent.click(button("Review"));
    fireEvent.click(button("Edit"));
    expect(document.activeElement).toBe(dialog.getByLabelText("Reason"));
    expect((dialog.getByLabelText("Reason") as HTMLTextAreaElement).value).toBe("Arrival confirmed");
    fireEvent.click(button("Review"));
    expect(dialog.getByText(/releases the hold and adds the remaining fee to the bill/)).toBeTruthy();
    expect(posts).toHaveLength(0);
    fireEvent.click(dialog.getByRole("button", { name: "Keep the fee" }));
    await waitFor(() => expect(posts[0]).toMatchObject({ type: "fee", action: "charge", amount: null, cause: null, reason: "Arrival confirmed" }));
  });

  it("explains that a posted waiver is a credit and requires a cause", async () => {
    const posts = serve({ overstays: [], fees: [{ ...fee, held: false, charged: true, stayStatus: "checked_out" }] });
    render(<PastCheckoutPanel role="owner" />);
    await expand();
    expect(screen.queryByRole("button", { name: "Keep the fee" })).toBeNull();
    fireEvent.click(button("Waive fee"));
    const dialog = within(await screen.findByRole("dialog"));
    fireEvent.change(dialog.getByLabelText("Reason"), { target: { value: "Guest recovery" } });
    expect(button("Review").disabled).toBe(true);
    fireEvent.click(dialog.getByLabelText("Goodwill"));
    fireEvent.click(button("Review"));
    expect(dialog.getByText(/No refund is sent/)).toBeTruthy();
    fireEvent.click(dialog.getByRole("button", { name: "Waive ₱1,450.00" }));
    await waitFor(() => expect(posts[0]).toMatchObject({ action: "waive", amount: 1450, cause: "goodwill", reason: "Guest recovery" }));
  });

  it("blocks an obsolete review when a refresh changes the fee", async () => {
    const data = { overstays: [], fees: [fee] };
    const posts = serve(data);
    const { rerender } = render(<PastCheckoutPanel role="manager" refreshKey={1} />);
    await expand();
    fireEvent.click(button("Waive fee"));
    const dialog = within(await screen.findByRole("dialog"));
    fireEvent.change(dialog.getByLabelText("Reason"), { target: { value: "Room delay" } });
    fireEvent.click(button("Review"));
    expect(dialog.getByRole("button", { name: "Waive ₱1,450.00" })).toBeTruthy();
    data.fees = [{ ...fee, amount: 200, waiveLimit: 200 }];
    rerender(<PastCheckoutPanel role="manager" refreshKey={2} />);
    expect((await dialog.findByRole("alert")).textContent).toContain("record changed");
    expect(dialog.queryByRole("button", { name: /Waive/ })).toBeNull();
    expect(posts).toHaveLength(0);
  });

  it("hides the queue and skips the request for unrelated roles", async () => {
    serve({ overstays: [overstay], fees: [fee] });
    const { container } = render(<PastCheckoutPanel role="housekeeping" />);
    expect(container.textContent).toBe("");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("says so when the list cannot be read", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "Down" }), { status: 503, headers: { "Content-Type": "application/json" } })));
    render(<PastCheckoutPanel role="front_desk" />);
    expect((await screen.findByRole("alert")).textContent).toContain("could not be refreshed");
  });
});

describe("EarlyDelay", () => {
  it("asks only when the approved time has passed, and records the reason", async () => {
    const posts = serve({ history: [{ canReportDelay: true, requestedFor: "2026-12-21T05:00:00+00:00", feeAmount: 700, waivedAmount: 250 }] });
    render(<EarlyDelay reservationId="RSV-2" />);
    fireEvent.click(await screen.findByRole("button", { name: "Room was not ready" }));
    expect(screen.getByText("₱450.00")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("What delayed the room?"), { target: { value: "Still being cleaned" } });
    fireEvent.click(button("Review"));
    expect(posts).toHaveLength(0);
    fireEvent.click(button("Edit"));
    expect((screen.getByLabelText("What delayed the room?") as HTMLTextAreaElement).value).toBe("Still being cleaned");
    fireEvent.click(button("Review"));
    fireEvent.click(button("Record delay"));
    expect(await screen.findByText(/until a Manager decides/)).toBeTruthy();
    expect(posts[0]).toEqual({ type: "delay", reservationId: "RSV-2", note: "Still being cleaned" });
  });

  it("asks nothing for a normal arrival", async () => {
    serve({ history: [] });
    const { container } = render(<EarlyDelay reservationId="RSV-3" />);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(container.textContent).toBe("");
  });
});
