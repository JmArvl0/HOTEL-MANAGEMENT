// @vitest-environment jsdom
// Exercise the shared inbox, role-specific decisions and confirmation boundaries.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { refundBasisBadge } from "./manager-dashboard-client";
import { ManagerApprovalView } from "./approval-workspace";
import type { RecordItem } from "@/lib/types";

// The dashboard file pulls in recharts via its panel imports; jsdom has no
// ResizeObserver or layout. (Same stubs as predictive-insights-panel.test.tsx.)
class ResizeObserverStub { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
Element.prototype.getBoundingClientRect = function () {
  return { width: 800, height: 300, top: 0, left: 0, bottom: 300, right: 800, x: 0, y: 0 } as DOMRect;
};
// jsdom ships no matchMedia; Modal reads prefers-reduced-motion on every render.
if (!window.matchMedia) {
  Object.assign(window, {
    matchMedia: (query: string) => ({
      matches: false, media: query, onchange: null,
      addListener: () => {}, removeListener: () => {},
      addEventListener: () => {}, removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}

const HOUR = 3600_000;
const ago = (hours: number) => new Date(Date.now() - hours * HOUR).toISOString();

// requested_action / normal_policy_result arrive as JSONB objects via the row
// spread in lib/manager.ts — RecordItem only types the scalar fields, so cast.
const criticalUpgrade = {
  id: "a1", request_type: "room_upgrade", severity: "critical", status: "pending",
  department: "front_desk", requested_at: ago(1), reason: "Repeat guest, flooded suite",
  reservation_reference: "HV-1003", guest_name: "Cruz", stay_dates: "Sep 8 – Sep 10",
  reservation_status: "confirmed", requester_name: "Reception", authority_level: "manager",
  requested_action: { requestedRoomType: "Executive Suite", priceDifference: 1500, waived: true },
  normal_policy_result: { autoApprove: false },
} as unknown as RecordItem;
const highEscalation = {
  id: "a2", request_type: "guest_escalation", severity: "high", status: "pending",
  department: "housekeeping", requested_at: ago(26), reason: "Noise complaint unresolved",
  reservation_reference: "HV-1002", guest_name: "Lim", reservation_status: "checked_in",
  requester_name: "Housekeeping", requested_action: { requestedResolution: "Manager coordination" },
} as unknown as RecordItem;
const normalCheckout = {
  id: "a3", request_type: "late_checkout", severity: "normal", status: "pending",
  department: "front_desk", requested_at: ago(30), reason: "Late flight",
  reservation_reference: "HV-1001", guest_name: "Tan", requester_name: "Reception",
  requested_action: { requestedUntil: "14:00" },
} as unknown as RecordItem;
const decidedComp = {
  id: "a4", request_type: "guest_compensation", severity: "normal", status: "approved",
  execution_status: "awaiting_execution", department: "accounting", requested_at: ago(48),
  reason: "Spa overcharge", reservation_reference: "HV-1000", guest_name: "Reyes",
  reviewer_name: "Manager", reviewed_at: ago(20), decision_reason: "Verified against ledger",
  requested_action: { amount: 1200 },
} as unknown as RecordItem;
// Approved stay extension with the server-stamped snapshot: the review modal must
// repeat the stamped figures back and offer the Front Desk execution path.
const approvedStayExtension = {
  id: "a5", request_type: "stay_extension", severity: "normal", status: "approved",
  execution_status: "awaiting_execution", department: "front_desk", requested_at: ago(40),
  reason: "Guest flight moved; room taken after current checkout", reservation_reference: "HV-1004",
  guest_name: "Garcia", reservation_status: "checked_in", requester_name: "Reception",
  reviewer_name: "Manager", reviewed_at: ago(10), decision_reason: "Approved with room move",
  requested_action: { requestedCheckOut: "2026-09-15", stayExtension: { currentCheckOut: "2026-09-12", requestedCheckOut: "2026-09-15", nights: 3, rate: 11600, additionalAmount: 34800, projectedTotal: 58000, roomConflict: true, roomNumber: "302", roomType: "Executive Suite" } },
} as unknown as RecordItem;

const items = [normalCheckout, highEscalation, criticalUpgrade, decidedComp];

// D-006: the refund queue must render the same basis distinction the server
// enforces — policy-computed (no approval linkage) vs Manager-approved exception.
describe("refundBasisBadge", () => {
  const badgeText = (item: RecordItem) => {
    const { container } = render(refundBasisBadge(item));
    const text = container.textContent ?? "";
    cleanup();
    return text;
  };
  it("marks a policy-computed refund as within policy (no Manager step)", () => {
    expect(badgeText({ id: "r1", exception_approval_id: null } as unknown as RecordItem)).toBe("Within policy");
  });
  it("flags an exception whose approval is still pending", () => {
    expect(badgeText({ id: "r2", exception_approval_id: "ap-1", approval_status: "pending" } as unknown as RecordItem)).toBe("Manager approval required");
  });
  it("badges a Manager-approved exception and shows the policy baseline it exceeded", () => {
    const { container } = render(refundBasisBadge({ id: "r3", exception_approval_id: "ap-2", approval_status: "approved", normal_policy_amount: 2500 } as unknown as RecordItem));
    expect(container.textContent).toBe("Approved exception");
    expect(container.querySelector(".haven-status--info")?.getAttribute("title")).toContain("2,500");
    cleanup();
  });
});

function renderView(overrides: Partial<Parameters<typeof ManagerApprovalView>[0]> = {}) {
  const props: Parameters<typeof ManagerApprovalView>[0] = {
    items, role: "manager", actorId: "local", search: "", setSearch: vi.fn(),
    onSave: vi.fn().mockResolvedValue(undefined), openArrival: vi.fn().mockResolvedValue(true),
    stale: false, refresh: vi.fn(), ...overrides,
  };
  const view = render(<ManagerApprovalView {...props}/>);
  return { ...props, update: (next: Partial<typeof props>) => view.rerender(<ManagerApprovalView {...props} {...next}/>) };
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const cards = () => within(screen.getByRole("group", { name: "Approvals queue summary" }));
const inbox = () => within(screen.getByRole("region", { name: "Request inbox" }));
const detail = () => within(screen.getByRole("article", { name: "Request details" }));
const button = (name: string) => screen.getByRole("button", { name });
const confirm = () => within(screen.getByRole("dialog")).getAllByRole("button")
  .find(button => button.getAttribute("type") === "submit") as HTMLButtonElement;
const upgrade = {
  ...approvedStayExtension, request_type: "room_upgrade", guest_accepted_at: null,
  requested_action: { requestedRoomType: "Deluxe",
    financials: { responsibility: "guest", reasonCode: "guest_premium_type", difference: 560, originalTotal: 400, targetTotal: 960 } },
} as unknown as RecordItem;

describe("ManagerApprovalView", () => {
  it("shows the terms the guest was told before a late checkout is approved", () => {
    renderView({ items: [{ ...normalCheckout, requested_action: { requestedUntil: "2026-12-21T06:00:00Z", stayTime: { time: "14:00", standardTime: "12:00", minutes: 120, feeState: "due", feeAmount: 1000, waivedAmount: 400, feeOutcome: "waiver_requested", postToBill: true, waiverReason: "Noisy room", roomNumber: "302" } } } as unknown as RecordItem] });
    const details = within(screen.getByRole("article", { name: "Request details" }));
    expect(details.getByText("2:00 PM (2 hr late)")).toBeTruthy();
    expect(details.getByText("Noisy room")).toBeTruthy();
    expect(details.getByText("Approving this also waives ₱400.00 of the fee.")).toBeTruthy();
    expect(details.getByText("Guest agreed to pay").nextSibling?.textContent).toBe("₱600.00");
  });

  it("compares policy time and refund amounts without leaking nested records", () => {
    const row = { ...normalCheckout, normal_policy_result: { policySnapshot: { checkOutTime: "12:00:00" }, roomType: "Twin" } } as unknown as RecordItem;
    const props = renderView({ items: [row] });
    expect(detail().getByText("12:00")).toBeTruthy();
    expect(detail().getByText("14:00")).toBeTruthy();
    expect(detail().queryByText(/object Object/)).toBeNull();
    const refund = { ...row, request_type: "refund_exception", requested_action: { amount: 700.25 },
      normal_policy_result: { normalPolicyRefund: 500.15, settledDeposit: 750 } } as unknown as RecordItem;
    props.update({ items: [refund] });
    for (const figure of ["₱500.15", "₱700.25", "₱750.00"]) expect(detail().getByText(figure)).toBeTruthy();
  });

  it("prevents self-review, keeps financial execution role-scoped and blocks uncertain retries", async () => {
    const props = renderView({ items: [{ ...normalCheckout, requested_by: "local" }], onSave: vi.fn().mockResolvedValue({ error: "Refresh first", uncertain: true }) });
    expect(detail().getAllByRole("button")).toEqual([button("Case history")]);
    props.update({ items: [normalCheckout] });
    fireEvent.click(button("Reject"));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Room unavailable" } });
    fireEvent.click(confirm());
    expect((await screen.findByRole("alert")).textContent).toContain("Refresh first");
    expect(confirm().hasAttribute("disabled")).toBe(true);
    expect(props.onSave).toHaveBeenCalledWith(normalCheckout, "reject", "Room unavailable");
  });
  it("separates manager decisions from owner work and keeps severity and oldest waiting first", () => {
    const owned = { ...highEscalation, id: "owner-1", authority_level: "owner", owner_escalated_at: ago(3), owner_escalation_reason: "Owner review requested" };
    renderView({ items: [normalCheckout, highEscalation, owned, criticalUpgrade, decidedComp] });
    expect(cards().getByRole("button", { name: /Needs review\s*3/ })).toBeTruthy();
    expect(cards().getByRole("button", { name: /High priority\s*2/ })).toBeTruthy();
    expect(cards().getByRole("button", { name: /Guest escalations\s*1/ })).toBeTruthy();
    fireEvent.click(cards().getByRole("button", { name: /Needs review/ }));
    expect(detail().getByRole("heading", { name: "Room upgrade" })).toBeTruthy();
    const rest = inbox().getAllByRole("button").slice(1);
    expect(rest.map(b => b.querySelector("strong")?.textContent)).toEqual(["Guest escalation", "Late checkout"]);
    expect(detail().getByText("Critical").getAttribute("data-tone")).toBe("red");
    expect(inbox().getByText("High").getAttribute("data-tone")).toBe("amber");
    expect(detail().getByText(/Original rate and payer unavailable/)).toBeTruthy();
    expect(detail().getByText(/Price difference: 1,500/)).toBeTruthy();
    expect(detail().queryByRole("button", { name: "Approve" })).toBeNull();
    fireEvent.click(cards().getByRole("button", { name: /Awaiting Owner\s*1/ }));
    expect(detail().getByText("Owner review requested")).toBeTruthy();
    expect(detail().getAllByRole("button")).toEqual([button("Case history")]);
  });

  it("sends compensation above the Manager limit to the Owner instead of approving it", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const comp = (id: string, amount: number, extra = {}) => ({ ...decidedComp, id, status: "pending", execution_status: "pending_review",
      manager_limit: 500, requested_action: { amount }, ...extra }) as unknown as RecordItem;
    renderView({ items: [comp("above", 500.01)], onSave: save });
    expect(detail().getByText(/above your limit of ₱500\.00/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Approve/ })).toBeNull();
    fireEvent.click(button("Send to Owner"));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Above my limit" } });
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Send to Owner" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith(expect.objectContaining({ id: "above" }), "escalate-owner", "Above my limit"));
    cleanup();
    renderView({ items: [comp("at", 500)] });
    expect(button("Approve")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Owner$/ })).toBeNull();
    cleanup();
    renderView({ items: [comp("old", 2000, { status: "approved", execution_status: "awaiting_execution" })] });
    expect(screen.queryByRole("button", { name: "Apply credit" })).toBeNull();
    expect(detail().getByText(/The Owner must apply it/)).toBeTruthy();
  });

  it("requires a trimmed reason, preserves failed inputs and posts one explicit decision at a time", async () => {
    const save = vi.fn().mockResolvedValueOnce({ error: "Please check availability." }).mockResolvedValueOnce(undefined);
    renderView({ items: [normalCheckout], onSave: save });
    fireEvent.click(button("Approve"));
    const field = screen.getByRole("textbox");
    fireEvent.change(field, { target: { value: "  a " } });
    expect(confirm().hasAttribute("disabled")).toBe(true);
    fireEvent.change(field, { target: { value: "  Room ready " } });
    fireEvent.click(confirm());
    expect((await screen.findByRole("alert")).textContent).toContain("check availability");
    expect((field as HTMLTextAreaElement).value).toBe("  Room ready ");
    expect(save).toHaveBeenCalledWith(normalCheckout, "approve", "Room ready");
    fireEvent.click(confirm());
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(save).toHaveBeenCalledTimes(2);
  });

  it("routes high-priority escalations to Owner and prevents decisions on refreshed versions", async () => {
    const props = renderView({ items: [highEscalation] });
    fireEvent.click(button("Escalate to Owner"));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Beyond authority" } });
    fireEvent.click(confirm());
    await waitFor(() => expect(props.onSave).toHaveBeenCalledWith(highEscalation, "escalate-owner", "Beyond authority"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(button("Reject"));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Cannot resolve" } });
    props.update({ items: [{ ...highEscalation, version: 2 }] });
    expect(screen.getByRole("alert").textContent).toContain("changed");
    expect(confirm().hasAttribute("disabled")).toBe(true);
  });

  it("keeps the financial decision separate from applying a credit", async () => {
    const props = renderView({ items: [decidedComp] });
    expect(detail().getByText(/1,200.00/)).toBeTruthy();
    expect(detail().getByText("Verified against ledger")).toBeTruthy();
    fireEvent.click(button("Apply credit"));
    expect(props.onSave).not.toHaveBeenCalled();
    fireEvent.click(confirm());
    await waitFor(() => expect(props.onSave).toHaveBeenCalledWith(decidedComp, "financial-execute", ""));
    props.update({ role: "front_desk" });
    expect(detail().getAllByRole("button")).toEqual([button("Case history")]);
  });

  it("keeps Front Desk counts stable while searching approved guest amendments", () => {
    const amendment = { ...approvedStayExtension, request_type: "reservation_modification", requested_by: "guest-account", reservation_reference: "HV-AMENDMENT" };
    const props = renderView({ role: "front_desk", items: [amendment, normalCheckout] });
    expect(detail().getByRole("button", { name: "Apply changes" })).toBeTruthy();
    props.update({ search: "Tan" });
    expect(cards().getByRole("button", { name: /Ready to execute\s*1/ })).toBeTruthy();
    expect(screen.queryByText(/Garcia/)).toBeNull();
    expect(detail().getByText("Tan")).toBeTruthy();
    props.update({ search: "guest-account" });
    expect(screen.getByText(/No requests match/)).toBeTruthy();
    fireEvent.click(button("Clear filters"));
    expect(props.setSearch).toHaveBeenCalledWith("");
  });

  it("keeps all controls in one toolbar with filters closed initially and restores unfiltered results", () => {
    renderView();
    expect(screen.queryByRole("button", { name: "Filter by severity" })).toBeNull();
    fireEvent.click(button("Filters"));
    fireEvent.click(screen.getByLabelText("Filter by severity"));
    fireEvent.click(screen.getByRole("option", { name: "High" }));
    expect(screen.queryByText("Tan")).toBeNull();
    fireEvent.click(button("Clear filters"));
    expect(inbox().getByText("Tan")).toBeTruthy();
  });

  it("compares a guest amendment and lets only Front Desk apply a replacement after a room conflict", async () => {
    const amendment = {
      ...approvedStayExtension, request_type: "reservation_modification", requested_by: "guest-account",
      reservation_id: "stay", current_room_type: "Twin", current_room: "101", stay_dates: "2027-01-29 to 2027-02-01",
      normal_policy_result: { requiresManagerApproval: true, policyDays: 3 },
      requested_action: { checkIn: "2027-01-30", checkOut: "2027-02-02", roomType: "Twin", calculatedTotal: 6000, paymentDifference: -500 },
    } as unknown as RecordItem;
    const request = vi.fn().mockResolvedValueOnce(Response.json({ data: [
      { number: "101", floor: 1, type: "Twin" }, { number: "201", floor: 2, type: "Twin" }, { number: "301", floor: 3, type: "Double" },
    ] }));
    vi.stubGlobal("fetch", request);
    const save = vi.fn().mockResolvedValueOnce({ error: "A replacement room is required", roomRequired: true }).mockResolvedValueOnce(undefined);
    const props = renderView({ items: [amendment], onSave: save });
    expect(detail().getByText("Current stay")).toBeTruthy();
    expect(detail().getByText("₱500 less")).toBeTruthy();
    expect(detail().queryByRole("button", { name: "Apply changes" })).toBeNull();
    props.update({ role: "front_desk" });
    fireEvent.click(button("Apply changes"));
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.click(dialog.getByRole("button", { name: "Calendar" }));
    expect(dialog.getByText("Both stays")).toBeTruthy();
    expect(save).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
    fireEvent.click(confirm());
    fireEvent.click(await dialog.findByRole("radio", { name: /Room 201/ }));
    expect(dialog.getAllByRole("radio")).toHaveLength(1);
    expect(request).toHaveBeenCalledOnce();
    fireEvent.click(confirm());
    await waitFor(() => expect(save).toHaveBeenLastCalledWith(amendment, "execute", "201"));
  });

  it("shows a stamped stay extension and requests a replacement in the same confirmation", async () => {
    const save = vi.fn().mockResolvedValueOnce({ error: "Same-type room move required", roomRequired: true }).mockResolvedValueOnce(undefined);
    renderView({ role: "front_desk", items: [approvedStayExtension], onSave: save });
    expect(detail().getByText(/3 added nights/)).toBeTruthy();
    expect(detail().getByText(/11,600/)).toBeTruthy();
    expect(detail().getByText(/34,800/)).toBeTruthy();
    expect(detail().getByText(/Conflict during added nights/)).toBeTruthy();
    expect(detail().queryByText(/roomConflict: /i)).toBeNull();
    fireEvent.click(button("Extend stay"));
    fireEvent.click(confirm());
    fireEvent.change(await screen.findByLabelText("Room number or ID"), { target: { value: "401" } });
    fireEvent.click(confirm());
    await waitFor(() => expect(save).toHaveBeenLastCalledWith(approvedStayExtension, "execute", "401"));
  });

  it("browses only approved upgrade candidates and never executes from the room search field", async () => {
    const request = vi.fn()
      .mockResolvedValueOnce(Response.json({ data: [], alternativeRoomTypes: [{roomTypeId:"deluxe",roomTypeName:"Deluxe"}] }))
      .mockResolvedValueOnce(Response.json({ data: [
        { number:"202", floor:2, type:"Deluxe" }, { number:"203", floor:2, type:"Twin" },
        { number:"301", floor:3, type:"Deluxe" },
      ]}));
    vi.stubGlobal("fetch",request);
    const approved = { ...upgrade, reservation_id:"stay/1", current_room:"202", guest_accepted_at:ago(1) };
    const props = renderView({role:"front_desk",items:[approved]});
    expect(request).not.toHaveBeenCalled();
    fireEvent.click(button("Assign upgraded room"));
    const choice = await screen.findByRole("radio", { name:/Room 301/ });
    expect(request.mock.calls.map(call => call[0])).toEqual([
      "/api/front-desk/reservations/stay%2F1/eligible-rooms",
      "/api/front-desk/reservations/stay%2F1/eligible-rooms?roomTypeId=deluxe",
    ]);
    expect(screen.getAllByRole("radio")).toHaveLength(1);
    expect(confirm().disabled).toBe(true);
    fireEvent.click(choice);
    expect(fireEvent.keyDown(screen.getByRole("searchbox", {name:"Search eligible rooms"}), {key:"Enter"})).toBe(false);
    fireEvent.click(button("Compare"));
    expect(props.onSave).not.toHaveBeenCalled();
    fireEvent.click(confirm());
    await waitFor(() => expect(props.onSave).toHaveBeenCalledWith(approved,"execute","301"));
  });

  it("separates guest acceptance from execution and reflects the updated queue after refresh", async () => {
    const props = renderView({ role: "front_desk", items: [upgrade] });
    expect(cards().getByRole("button", { name: /Guest acceptance needed\s*1/ })).toBeTruthy();
    expect(cards().getByRole("button", { name: /Ready to execute\s*0/ })).toBeTruthy();
    expect(detail().queryByRole("button", { name: "Assign upgraded room" })).toBeNull();
    fireEvent.click(button("Record guest acceptance"));
    expect(within(screen.getByRole("dialog")).getByText(/560.00/)).toBeTruthy();
    fireEvent.click(confirm());
    await waitFor(() => expect(props.onSave).toHaveBeenCalledWith(upgrade, "record-acceptance", ""));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    props.update({ items: [{ ...upgrade, guest_accepted_at: ago(1) }] });
    expect(cards().getByRole("button", { name: /Ready to execute\s*1/ })).toBeTruthy();
    fireEvent.click(button("Assign upgraded room"));
    expect(confirm().hasAttribute("disabled")).toBe(true);
    fireEvent.change(screen.getByLabelText("Room number or ID"), { target: { value: "205" } });
    fireEvent.click(confirm());
    await waitFor(() => expect(props.onSave).toHaveBeenLastCalledWith(expect.objectContaining({ id: upgrade.id }), "execute", "205"));
  });

  it("retains the dedicated check-in path and disables it when refresh fails", () => {
    const arrival = { ...upgrade, request_type: "room_type_exception" };
    const props = renderView({ role: "front_desk", items: [arrival] });
    fireEvent.click(button("Continue check-in"));
    expect(props.openArrival).toHaveBeenCalledWith(arrival);
    expect(props.onSave).not.toHaveBeenCalled();
    props.update({ stale: true });
    expect(button("Continue check-in").hasAttribute("disabled")).toBe(true);
  });

  it.each(["housekeeping", "maintenance"] as const)("keeps %s follow-ups read only", role => {
    renderView({ role, items: [{ ...highEscalation, department: role, requested_by: "local" }, { ...normalCheckout, requested_by: "other" }] });
    expect(detail().getAllByRole("button")).toEqual([button("Case history")]);
    expect(cards().getByRole("button", { name: /My requests\s*1/ })).toBeTruthy();
    expect(screen.queryByText("Tan")).toBeNull();
    fireEvent.click(button("Case history"));
    expect(screen.getByText(/Submitted/)).toBeTruthy();
    expect(screen.queryByText(/Lim|Cruz|HV-1002/)).toBeNull();
  });

  it("shows five upcoming requests, searches beyond the first page and retains selection on refresh", () => {
    const many = Array.from({ length: 13 }, (_, i) => ({ ...normalCheckout, id: String(i).padStart(2, "0"),
      guest_name: "Guest " + i, reservation_reference: "REF-" + i }));
    const props = renderView({ items: many });
    expect(inbox().getAllByText(/^Guest /)).toHaveLength(5);
    props.update({ items: many.slice().reverse() });
    expect(detail().getByText("Guest 0")).toBeTruthy();
    props.update({ items: many });
    expect(screen.queryByText(/REF-/)).toBeNull();
    fireEvent.click(button("View all"));
    const picker = within(screen.getByRole("dialog", { name: "Request queue" }));
    expect(picker.getAllByText(/^Guest /)).toHaveLength(8);
    fireEvent.change(picker.getByRole("searchbox"), { target: { value: "REF-11" } });
    fireEvent.click(picker.getByRole("button", { name: /Guest 11/ }));
    expect(detail().getByText("Guest 11")).toBeTruthy();
    props.update({ items: many.slice().reverse() });
    expect(detail().getByText("Guest 11")).toBeTruthy();
    fireEvent.click(button("Case history"));
    expect(within(screen.getByRole("dialog")).getByText("REF-11")).toBeTruthy();
  });
});
