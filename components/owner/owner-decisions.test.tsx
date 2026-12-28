// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { DecisionData } from "@/lib/owner-decisions";
import { OwnerDecisions } from "./owner-decisions";

const item = { id: "case", version: 7, authority_level: "owner", status: "pending", request_type: "refund_exception",
  department: "front_desk", severity: "critical", reservation_reference: "HV-42", guest_name: "Sample",
  requested_by: "desk", owner_escalated_at: "2026-12-21T01:00:00Z", owner_escalation_reason: "Flight cancelled",
  normal_policy_result: { normalPolicyRefund: 510.25, settledDeposit: 3000 }, requested_action: { amount: 2400.50 } };
const snapshot = (items: unknown[] = [item]) => ({ items, timeZone: "Asia/Manila", at: Date.parse("2026-12-21T02:00:00Z") }) as DecisionData;
const view = (data = snapshot(), refresh = vi.fn()) => <OwnerDecisions data={data} actorId="owner" error="" busy={false} refresh={refresh}/>;
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const open = (action = "Authorize exception") => {
  fireEvent.click(button(action));
  const dialog = within(screen.getByRole("dialog"));
  const reason = dialog.getByRole("textbox");
  return { dialog, reason, submit: dialog.getByRole("button", { name: action === "Reject" ? "Reject exception" : action }) };
};
beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("fetch", vi.fn());
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Haven Decisions", () => {
  it("shows policy and exact differences, submits one versioned decision and preserves filters", async () => {
    const refresh = vi.fn();
    const { rerender } = render(view(snapshot(), refresh));
    expect(screen.getByText("₱1,890.25")).toBeTruthy();
    fireEvent.click(button("Filters"));
    fireEvent.change(screen.getByLabelText("Escalated from"), { target: { value: "2026-12-21" } });
    const { dialog, reason, submit } = open();
    expect(dialog.getByText("₱2,400.50")).toBeTruthy();
    fireEvent.change(reason, { target: { value: " ab " } });
    expect(submit.hasAttribute("disabled")).toBe(true);
    expect(reason.getAttribute("maxlength")).toBe("1000");
    fireEvent.change(reason, { target: { value: " Verified " } });
    let resolve!: (response: Response) => void;
    vi.mocked(fetch).mockReturnValueOnce(new Promise<Response>(done => { resolve = done; }));
    fireEvent.click(submit);
    fireEvent.click(submit);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith("/api/owner/exceptions/case/review", expect.objectContaining({
      method: "POST", body: JSON.stringify({ decision: "approve", reason: "Verified", version: 7 }),
    }));
    expect(dialog.getByText("Saving…")).toBeTruthy();
    resolve(Response.json({ data: { status: "approved", executionStatus: "awaiting_execution", ownerReviewed: true } }));
    await screen.findByText(/Refund pending/);
    expect(refresh).toHaveBeenCalledTimes(1);
    rerender(view(snapshot([{ ...item, status: "approved", execution_status: "awaiting_execution" }])));
    expect((screen.getByLabelText("Escalated from") as HTMLInputElement).value).toBe("2026-12-21");
    fireEvent.click(button(/Awaiting execution/));
    expect(screen.getByText("Authorized · Awaiting refund")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Authorize exception" })).toBeNull();
  });

  it("applies an approved credit once, also one that only the Manager had approved", async () => {
    const credit = { ...item, request_type: "guest_compensation", authority_level: "manager", owner_escalated_at: null,
      status: "approved", execution_status: "awaiting_execution", reviewed_at: "2026-12-21T01:30:00Z", requested_action: { amount: 2000 } };
    const refresh = vi.fn();
    render(view(snapshot([credit]), refresh));
    fireEvent.click(button(/Awaiting execution/));
    expect(screen.getByText("Approved by the Manager")).toBeTruthy();
    fireEvent.click(button("Apply credit to the bill"));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText("₱2,000.00")).toBeTruthy();
    expect(dialog.queryByRole("textbox")).toBeNull();
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ data: { status: "executed", folioBalance: 1000 } }));
    const submit = dialog.getByRole("button", { name: "Apply credit" });
    fireEvent.click(submit);
    fireEvent.click(submit);
    await screen.findByText(/Credit applied\. Bill balance ₱1,000\.00/);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith("/api/manager/approvals/case/financial-execute", { method: "POST" });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("preserves the reason on validation failure and blocks an unconfirmed retry", async () => {
    render(view());
    const { dialog, reason, submit } = open("Reject");
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ error: "Review the reason." }, { status: 400 }))
      .mockRejectedValueOnce(new Error("offline"));
    fireEvent.change(reason, { target: { value: "Missing evidence" } });
    fireEvent.click(submit);
    await dialog.findByRole("alert");
    expect((reason as HTMLTextAreaElement).value).toEqual("Missing evidence");
    expect(submit.hasAttribute("disabled")).toBe(false);
    fireEvent.click(submit);
    await dialog.findByText(/Decision unconfirmed/);
    expect(submit.hasAttribute("disabled")).toBe(true);
    fireEvent.click(dialog.getByRole("button", { name: "Close" }));
    expect(button("Reject").hasAttribute("disabled")).toBe(true);
  });

  it("disallows self-review and authorization without required snapshots, including after a version change", () => {
    const { rerender } = render(view(snapshot([{ ...item, requested_by: "owner" }])));
    expect(screen.queryByText("Reject")).toBeNull();
    rerender(view(snapshot([{ ...item, request_type: "room_upgrade", requested_action: {} }])));
    expect(screen.queryByText("Authorize exception")).toBeNull();
    const { submit } = open("Reject");
    rerender(view(snapshot([{ ...item, version: 8 }])));
    expect(submit.hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("alert").textContent).toContain("changed");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("shows full local checkout timestamps, history actors and dates without execution controls", () => {
    render(view(snapshot([{ ...item, request_type: "late_checkout", requested_action: { requestedUntil: "2026-12-21T14:30" } },
      { ...item, id: "earlier", status: "rejected", decision_reason: "Policy applies", reviewer_name: "Sample Owner",
        owner_reviewed_at: "2026-12-21T02:00:00Z", execution_status: "not_required" }])));
    expect(screen.getByText("2026-12-21 14:30")).toBeTruthy();
    fireEvent.click(button(/Decision history/));
    fireEvent.click(button("Case history"));
    expect(screen.getByText(/Sample Owner/).closest("li")?.textContent).toContain("Rejected · Sample Owner");
    fireEvent.click(button("Close dialog"));
    expect(screen.queryByText("Authorize exception")).toBeNull();
    fireEvent.click(button("Filters"));
    fireEvent.change(screen.getByLabelText("Decided to"), { target: { value: "2026-12-20" } });
    expect(screen.getByText("No matching exceptions")).toBeTruthy();
    fireEvent.click(button("Clear filters"));
    fireEvent.click(button("Case history"));
    expect(screen.getByText(/Sample Owner/).closest("li")?.textContent).toContain("Rejected · Sample Owner");
  });
});
