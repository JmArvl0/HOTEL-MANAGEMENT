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
  it("quotes only the selected shortcut, keeps the same quote on a repeat tap and guards switching", async () => {
    const posts = serve(priced);
    const change = vi.fn();
    render(<StayTimeDialog reservation={reservation} kind="late_checkout" onExtraNights={change} onClose={() => {}} onDone={() => {}}/>);
    await screen.findByLabelText("New checkout time");
    const shortcut = button(/1 hr 30 min 1:30 PM/);
    fireEvent.click(shortcut);
    expect(screen.getByDisplayValue("13:30")).toBeTruthy();
    await reason();
    fireEvent.click(screen.getByLabelText("Guest agreed to the fee"));
    fireEvent.click(shortcut);
    expect(button("Review request").disabled).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(2);
    fireEvent.click(button("Extra nights"));
    expect(change).not.toHaveBeenCalled();
    fireEvent.click(button("Keep editing"));
    expect(screen.getByDisplayValue("Late flight")).toBeTruthy();
    fireEvent.click(button("Extra nights"));
    fireEvent.click(button("Discard and switch"));
    expect(change).toHaveBeenCalledOnce();
    expect(posts).toHaveLength(0);
  });

  it("keeps early arrival separate from checkout and clears consent on a new time", async () => {
    serve({ ...priced, kind: "early_check_in" });
    render(<StayTimeDialog reservation={reservation} kind="early_check_in" onExtraNights={vi.fn()} onClose={() => {}} onDone={() => {}}/>);
    await screen.findByLabelText("Arrival time");
    expect(screen.queryByRole("button", { name: "Extra nights" })).toBeNull();
    fireEvent.click(button(/1 hr 11:00 AM/));
    await reason();
    fireEvent.click(screen.getByLabelText("Guest agreed to the fee"));
    expect(button("Review request").disabled).toBe(false);
    fireEvent.click(button(/30 min 11:30 AM/));
    const response = await screen.findByLabelText("Guest agreed to the fee") as HTMLInputElement;
    expect(response.checked).toBe(false);
    expect(button("Review request").disabled).toBe(true);
  });

  it("shows the normal time and the limit, and approves within it", async () => {
    const posts = serve(quote);
    const onDone = await open();
    expect(screen.getByText("Until 2:00 PM")).toBeTruthy();
    await reason();
    expect(screen.getByText(/has not set a fee rule/)).toBeTruthy();
    fireEvent.click(button("Review request"));
    expect(posts).toHaveLength(0);
    expect(screen.getByText("This applies the new time to the booking.")).toBeTruthy();
    fireEvent.click(button("Approve late checkout"));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith("Late checkout approved for 1:30 PM."));
    expect(posts[0]).toMatchObject({ kind: "late_checkout", time: "13:30", guestAnswer: "none", quotedFee: 0, reason: "Late flight", waiverReason: null });
  });

  it("sends a time above the limit to the Manager", async () => {
    serve({ ...quote, authority: "manager" }, { body: { data: { id: "d1", status: "escalated", authority: "manager", feeAmount: 0, charged: false } } });
    const onDone = await open();
    expect(button("Review request").disabled).toBe(true);
    await reason();
    expect(screen.getByText("Needs Manager approval")).toBeTruthy();
    fireEvent.click(button("Review request"));
    expect(screen.getByText(/until Front Desk applies/)).toBeTruthy();
    fireEvent.click(button("Send to Manager"));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith("Late checkout for 1:30 PM sent to the Manager."));
  });

  it("will not continue until the guest has answered a fee", async () => {
    const posts = serve(priced);
    await open();
    await reason();
    expect(screen.getByText("₱1,000.00")).toBeTruthy();
    expect(screen.getByText(/not added to the bill/)).toBeTruthy();
    expect(button("Review request").disabled).toBe(true);
    fireEvent.click(screen.getByLabelText("Guest agreed to the fee"));
    fireEvent.click(button("Review request"));
    fireEvent.click(button("Approve late checkout"));
    await waitFor(() => expect(posts[0]).toMatchObject({ guestAnswer: "agreed", quotedFee: 1000 }));
  });

  it("sends a waiver to whoever may waive it, with a reason", async () => {
    const posts = serve(priced);
    await open();
    await reason();
    fireEvent.click(screen.getByLabelText("Ask to waive the fee"));
    expect(screen.getByText("Needs Owner approval")).toBeTruthy();
    expect(button("Review request").disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("How much to waive (%)"), { target: { value: "40" } });
    fireEvent.change(screen.getByLabelText("Why waive the fee?"), { target: { value: "Room was noisy" } });
    expect(screen.getByText("Needs Manager approval")).toBeTruthy();
    expect(button("Review request").disabled).toBe(true);
    fireEvent.click(screen.getByLabelText("Guest agreed to pay the remaining ₱600.00"));
    fireEvent.click(button("Review request"));
    expect(screen.getByText("₱600.00")).toBeTruthy();
    expect(screen.getByText("40% · ₱400.00")).toBeTruthy();
    fireEvent.click(button("Send to Manager"));
    await waitFor(() => expect(posts[0]).toMatchObject({ guestAnswer: "waiver", waiverReason: "Room was noisy", waivePercent: 40 }));
  });

  it("rounds a half-cent waiver like the server and clears consent after an amount change", async () => {
    serve({ ...priced, feeAmount: 1000.03, postToBill: true });
    await open();
    await reason();
    fireEvent.click(screen.getByLabelText("Ask to waive the fee"));
    fireEvent.change(screen.getByLabelText("How much to waive (%)"), { target: { value: "50" } });
    fireEvent.change(screen.getByLabelText("Why waive the fee?"), { target: { value: "Room delay" } });
    fireEvent.click(screen.getByLabelText("Guest agreed to pay the remaining ₱500.01"));
    fireEvent.click(button("Review request"));
    expect(screen.getByText("50% · ₱500.02")).toBeTruthy();
    expect(screen.getByText(/Added to the bill when the change is applied/)).toBeTruthy();
    fireEvent.click(button("Edit"));
    fireEvent.change(screen.getByLabelText("How much to waive (%)"), { target: { value: "45" } });
    expect(button("Review request").disabled).toBe(true);
    fireEvent.click(button("Cancel"));
    expect(screen.getByText("Discard your changes?")).toBeTruthy();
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
    fireEvent.click(button("Review request"));
    expect(button("Send to Manager").disabled).toBe(false);
  });

  it("explains a room that is needed and offers no approval", async () => {
    serve({ ...quote, blocker: "LATE_CHECKOUT_CONFLICT" });
    await open();
    expect((await screen.findByRole("alert")).textContent).toContain("Another guest needs this room");
    expect(screen.queryByLabelText("Reason")).toBeNull();
    expect(button("Review request").disabled).toBe(true);
  });

  it("keeps an early check-in waiver above the Manager limit with the Owner, including after editing", async () => {
    const early = { ...priced, kind: "early_check_in", standardTime: "15:00", feeAmount: 200 };
    const posts = serve(early, { body: { data: { status: "escalated", authority: "owner" } } });
    const onDone = vi.fn();
    render(<StayTimeDialog reservation={reservation} kind="early_check_in" onClose={() => {}} onDone={onDone} />);
    fireEvent.change(await screen.findByLabelText("Arrival time"), { target: { value: "13:30" } });
    await reason();
    fireEvent.click(screen.getByLabelText("Ask to waive the fee"));
    fireEvent.change(screen.getByLabelText("Why waive the fee?"), { target: { value: "Hotel delay" } });
    fireEvent.click(button("Review request"));
    expect(button("Send to Owner").disabled).toBe(false);
    expect(screen.queryByRole("button", { name: /Approve early/ })).toBeNull();
    fireEvent.click(button("Edit"));
    expect(posts).toHaveLength(0);
    expect(document.activeElement).toBe(screen.getByLabelText("Arrival time"));
    expect((screen.getByLabelText("Why waive the fee?") as HTMLInputElement).value).toBe("Hotel delay");
    fireEvent.change(screen.getByLabelText("How much to waive (%)"), { target: { value: "51" } });
    fireEvent.click(screen.getByLabelText("Guest agreed to pay the remaining ₱98.00"));
    fireEvent.click(button("Review request"));
    fireEvent.click(button("Send to Owner"));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith("Early check-in for 1:30 PM sent to the Owner."));
    expect(posts[0]).toMatchObject({ kind: "early_check_in", guestAnswer: "waiver", waivePercent: 51 });
  });

  it("records a declined fee without applying the requested time", async () => {
    const posts = serve(priced, { body: { data: { status: "declined" } } });
    const onDone = await open();
    await reason();
    fireEvent.click(screen.getByLabelText("Guest declined the fee"));
    fireEvent.click(button("Review response"));
    expect(screen.getByText(/No fee or time change/)).toBeTruthy();
    expect(posts).toHaveLength(0);
    fireEvent.click(button("Record response"));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith(expect.stringContaining("Checkout stays at 12:00 PM.")));
    expect(posts[0]).toMatchObject({ guestAnswer: "declined", waivePercent: null, waiverReason: null });
  });

  it("asks again after the fee changed, and never keeps the old answer", async () => {
    serve(priced, { status: 409, body: { error: "The fee changed. Tell the guest the new amount before continuing." } });
    const onDone = await open();
    await reason();
    fireEvent.click(screen.getByLabelText("Guest agreed to the fee"));
    fireEvent.click(button("Review request"));
    fireEvent.click(button("Approve late checkout"));
    expect((await screen.findByRole("alert")).textContent).toContain("The fee changed");
    await waitFor(() => expect((screen.getByLabelText("Guest agreed to the fee") as HTMLInputElement).checked).toBe(false));
    expect(onDone).not.toHaveBeenCalled();
  });
});
