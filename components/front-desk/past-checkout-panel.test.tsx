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

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("PastCheckoutPanel", () => {
  it("stays hidden when nobody is past checkout", async () => {
    serve({ overstays: [], fees: [] });
    const { container } = render(<PastCheckoutPanel role="front_desk" />);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(container.textContent).toBe("");
  });

  it("shows Front Desk the stage, the pending request and the next guest, but no decision button", async () => {
    serve({ overstays: [overstay], fees: [] });
    const onOpen = vi.fn();
    render(<PastCheckoutPanel role="front_desk" onOpen={onOpen} />);
    expect(await screen.findByText("Manager needed")).toBeTruthy();
    expect(screen.getByText("Waiting for approval")).toBeTruthy();
    expect(screen.getByText("Ben Reyes needs this room today.")).toBeTruthy();
    expect(screen.getByText(/1 hr 15 min past Dec 21, 12:00 PM/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Decide/ })).toBeNull();
    fireEvent.click(button(/View booking/));
    expect(onOpen).toHaveBeenCalledWith("RSV-1");
  });

  it("saves a Manager's decision with a note, and keeps the same key when trying again", async () => {
    const posts = serve({ overstays: [overstay], fees: [] }, 1);
    render(<PastCheckoutPanel role="manager" />);
    fireEvent.click(await screen.findByRole("button", { name: /Decide/ }));
    const save = () => button("Save decision");
    expect(save().disabled).toBe(true);
    fireEvent.click(screen.getByLabelText("Check again later"));
    fireEvent.change(screen.getByLabelText("When?"), { target: { value: "45" } });
    fireEvent.change(screen.getByLabelText("Note"), { target: { value: "Guest is packing" } });
    fireEvent.click(save());
    expect(await screen.findByRole("alert")).toBeTruthy();
    fireEvent.click(save());
    await waitFor(() => expect(posts).toHaveLength(2));
    expect(posts[1]).toEqual(posts[0]);
    expect(posts[0]).toMatchObject({ type: "overstay", reservationId: "RSV-1", dueAt: overstay.dueAt, action: "check_again", note: "Guest is packing" });
    expect(await screen.findByText(/Decision saved/)).toBeTruthy();
  });

  it("waives part of a held fee with an amount, a cause and a reason", async () => {
    const posts = serve({ overstays: [], fees: [fee] });
    render(<PastCheckoutPanel role="manager" />);
    expect(await screen.findByText(/room was not ready: Still being cleaned/)).toBeTruthy();
    fireEvent.click(button("Waive fee"));
    const dialog = within(await screen.findByRole("dialog"));
    const amount = dialog.getByLabelText(/Amount to waive/);
    fireEvent.change(amount, { target: { value: "1450.01" } });
    fireEvent.change(dialog.getByLabelText("Reason"), { target: { value: "Room delay" } });
    expect((dialog.getByRole("button", { name: "Waive fee" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(amount, { target: { value: "450" } });
    expect(dialog.getByText(/still pays ₱1,000.00/)).toBeTruthy();
    fireEvent.click(dialog.getByRole("button", { name: "Waive ₱450.00" }));
    await waitFor(() => expect(posts[0]).toMatchObject({ type: "fee", decisionId: fee.decisionId, action: "waive", amount: 450, cause: "hotel", reason: "Room delay" }));
  });

  it("does not offer a waiver above the Manager's limit", async () => {
    serve({ overstays: [], fees: [{ ...fee, held: false, charged: true, waiveLimit: 0 }] });
    render(<PastCheckoutPanel role="manager" />);
    expect(await screen.findByText("Only the Owner can waive this fee.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Waive fee" })).toBeNull();
  });

  it("says so when the list cannot be read", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "Down" }), { status: 503, headers: { "Content-Type": "application/json" } })));
    render(<PastCheckoutPanel role="front_desk" />);
    expect((await screen.findByRole("alert")).textContent).toContain("could not be refreshed");
  });
});

describe("EarlyDelay", () => {
  it("asks only when the approved time has passed, and records the reason", async () => {
    const posts = serve({ history: [{ canReportDelay: true, requestedFor: "2026-12-21T05:00:00+00:00" }] });
    render(<EarlyDelay reservationId="RSV-2" />);
    fireEvent.change(await screen.findByLabelText("What delayed the room?"), { target: { value: "Still being cleaned" } });
    fireEvent.click(button("Room was not ready"));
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
