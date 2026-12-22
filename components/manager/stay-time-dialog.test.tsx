// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import StayTimeDialog from "./stay-time-dialog";

if (!window.matchMedia) Object.assign(window, { matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }) });

const reservation = { id: "RSV-1", guest_name: "Ana Cruz" };
const base = { kind: "late_checkout", standardTime: "12:00", date: "2026-12-21", roomNumber: "302", frontDeskMinutes: 120, history: [] };
const quote = { ...base, requestedFor: "2026-12-21T05:30:00Z", minutes: 90, blocker: null, authority: "front_desk", managerWaiver: null, feeState: "not_set", feeAmount: 0, postToBill: false, fee: { mode: null, freeMinutes: null, billableMinutes: 90 } };
const priced = { ...quote, feeState: "due", feeAmount: 1000, managerWaiver: 50, fee: { name: "Late checkout", mode: "per_hour", unitAmount: 500, quantity: 2, freeMinutes: 0, billableMinutes: 90 } };

function serve(quoted: unknown, reply: { status?: number; body: unknown } = { body: { data: { id: "d1", status: "approved", feeAmount: 0, charged: false } } }) {
  const posts: Record<string, unknown>[] = [];
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method === "POST") {
      posts.push(JSON.parse(String(init.body)));
      return new Response(JSON.stringify(reply.body), { status: reply.status ?? 200, headers: { "Content-Type": "application/json" } });
    }
    return new Response(JSON.stringify({ data: String(input).includes("time=") ? quoted : base }), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
  return posts;
}
async function open(onDone = vi.fn()) {
  render(<StayTimeDialog reservation={reservation} kind="late_checkout" onClose={() => {}} onDone={onDone} />);
  fireEvent.change(await screen.findByLabelText("New checkout time"), { target: { value: "13:30" } });
  return onDone;
}
const reason = async () => fireEvent.change(await screen.findByLabelText("Reason"), { target: { value: "Late flight" } });
const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("StayTimeDialog", () => {
  it("shows the normal time and the limit, and approves within it", async () => {
    const posts = serve(quote);
    const onDone = await open();
    expect(screen.getByText("Until 2:00 PM")).toBeTruthy();
    await reason();
    expect(screen.getByText(/has not set a fee rule/)).toBeTruthy();
    fireEvent.click(button("Approve late checkout"));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith("Late checkout approved for 1:30 PM."));
    expect(posts[0]).toMatchObject({ kind: "late_checkout", time: "13:30", guestAnswer: "none", quotedFee: 0, reason: "Late flight", waiverReason: null });
  });

  it("sends a time above the limit to the Manager", async () => {
    serve({ ...quote, authority: "manager" }, { body: { data: { id: "d1", status: "escalated", authority: "manager", feeAmount: 0, charged: false } } });
    const onDone = await open();
    expect(button("Send request").disabled).toBe(true);
    await reason();
    expect(screen.getByText("Needs Manager approval")).toBeTruthy();
    fireEvent.click(button("Send to Manager"));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith("Late checkout for 1:30 PM sent to the Manager."));
  });

  it("will not continue until the guest has answered a fee", async () => {
    const posts = serve(priced);
    await open();
    await reason();
    expect(screen.getByText(/Late checkout is ₱1,000.00/)).toBeTruthy();
    expect(screen.getByText(/not added to the bill/)).toBeTruthy();
    expect(button("Approve late checkout").disabled).toBe(true);
    fireEvent.click(screen.getByLabelText("Guest agreed to the fee"));
    fireEvent.click(button("Approve late checkout"));
    await waitFor(() => expect(posts[0]).toMatchObject({ guestAnswer: "agreed", quotedFee: 1000 }));
  });

  it("sends a waiver to whoever may waive it, with a reason", async () => {
    const posts = serve(priced);
    await open();
    await reason();
    fireEvent.click(screen.getByLabelText("Ask to waive the fee"));
    expect(button("Send to Owner").disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("How much to waive (%)"), { target: { value: "40" } });
    fireEvent.change(screen.getByLabelText("Why waive the fee?"), { target: { value: "Room was noisy" } });
    expect(button("Send to Manager").disabled).toBe(true);
    fireEvent.click(screen.getByLabelText("Guest agreed to pay the remaining ₱600.00"));
    fireEvent.click(button("Send to Manager"));
    await waitFor(() => expect(posts[0]).toMatchObject({ guestAnswer: "waiver", waiverReason: "Room was noisy", waivePercent: 40 }));
  });

  it("explains a percentage fee, and a fee that could not be calculated", async () => {
    serve({ ...priced, feeAmount: 1450, fee: { name: "Late checkout fee", mode: "percent", percent: 25, nightlyRate: 5800, night: "2026-12-20", freeMinutes: 30, billableMinutes: 60 } });
    await open();
    await reason();
    expect(screen.getByText(/25% of the last night's rate of ₱5,800.00, after any promotion. VAT and service charge are already included/)).toBeTruthy();
    cleanup();
    serve({ ...quote, feeState: "no_rate", authority: "manager" });
    await open();
    await reason();
    expect(screen.getByText(/could not be calculated/)).toBeTruthy();
    expect(button("Send to Manager").disabled).toBe(false);
  });

  it("explains a room that is needed and offers no approval", async () => {
    serve({ ...quote, blocker: "LATE_CHECKOUT_CONFLICT" });
    await open();
    expect((await screen.findByRole("alert")).textContent).toContain("Another guest needs this room");
    expect(screen.queryByLabelText("Reason")).toBeNull();
  });

  it("asks again after the fee changed, and never keeps the old answer", async () => {
    serve(priced, { status: 409, body: { error: "The fee changed. Tell the guest the new amount before continuing." } });
    const onDone = await open();
    await reason();
    fireEvent.click(screen.getByLabelText("Guest agreed to the fee"));
    fireEvent.click(button("Approve late checkout"));
    expect((await screen.findByRole("alert")).textContent).toContain("The fee changed");
    await waitFor(() => expect((screen.getByLabelText("Guest agreed to the fee") as HTMLInputElement).checked).toBe(false));
    expect(onDone).not.toHaveBeenCalled();
  });
});
