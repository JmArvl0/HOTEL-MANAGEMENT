// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import NightAuditPanel from "./night-audit-panel";

const assessment = {
  active: true, canManage: true, businessDate: "2027-01-01", calendarDate: "2027-01-02", version: 3,
  blockers: [], warnings: [{code:"OPEN_HANDOVER_WORK"}],
  metrics: { netReceipts: 3000, received: 3300, refunds: 300, roomAccrual: 2700, outstanding: 400 },
  roomCharges: [{reservationId:"r123",room:"305",guest:"Sample guest",amount:2700}],
  recentCloses: [
    {business_date:"2026-12-31",closed_at:"2027-01-01T01:15:00Z",snapshot:{netReceipts:-1000}},
    {business_date:"2026-12-30",closed_at:"2026-12-31T01:15:00Z",snapshot:{netReceipts:0}},
  ],
};
const result = (data: unknown) => Response.json({ data });
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>("button",{name});
const press = (name: string | RegExp) => fireEvent.click(button(name));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("lets the keyboard select a net refund without treating a saved close as the open day", async () => {
  const request = vi.fn(async () => result(assessment));
  vi.stubGlobal("fetch",request);
  render(<NightAuditPanel role="owner"/>);
  const chart = within(await screen.findByRole("group",{name:"Net receipts by operating day"}));
  const [zero, refund, today] = chart.getAllByRole("button");
  expect(today.getAttribute("aria-pressed")).toBe("true");
  fireEvent.keyDown(today,{key:"ArrowLeft"});
  expect(document.activeElement).toBe(refund);
  expect(refund.getAttribute("aria-label")).toContain("Dec 31, 2026 · Closed · -₱1,000.00");
  expect(screen.queryByText("Review and close")).toBeNull();
  press("View saved close");
  const saved = within(screen.getByRole("dialog",{name:"Saved close"}));
  expect(saved.getByText("-₱1,000.00")).toBeTruthy();
  expect(saved.getByLabelText("Download closed day 2026-12-31")).toBeTruthy();
  press("Done");
  fireEvent.keyDown(refund,{key:"Home"});
  expect(zero.getAttribute("aria-pressed")).toBe("true");
  expect(zero.getAttribute("aria-label")).toContain("₱0.00");
  fireEvent.keyDown(zero,{key:"End"});
  expect(today.getAttribute("aria-pressed")).toBe("true");
  expect(button("Review and close")).toBeTruthy();
  expect(request).toHaveBeenCalledTimes(1);
});

it("clears acknowledgement on leaving sign-off and after a failed close with a newer assessment", async () => {
  const request = vi.fn()
    .mockResolvedValueOnce(result(assessment))
    .mockResolvedValueOnce(Response.json({error:"Refresh and try again."},{status:409}))
    .mockResolvedValueOnce(result({...assessment,version:4,blockers:[{code:"OPEN_CASH_SHIFT"}]}));
  vi.stubGlobal("fetch",request);
  render(<NightAuditPanel role="manager"/>);
  fireEvent.click(await screen.findByRole("button",{name:"Review and close"}));
  press("Sign-off");
  fireEvent.click(screen.getByRole("checkbox"));
  press("Back to brief");
  press(/Dec 31, 2026 · Closed/);
  press("Return to open day");
  press("Review and close");
  press("Sign-off");
  expect(button("Close operating day").disabled).toBe(true);
  fireEvent.click(screen.getByRole("checkbox"));
  press("Close operating day");
  const confirm = within(screen.getByRole("dialog",{name:"Close the operating day?"}));
  expect(confirm.getByText("Jan 2, 2027")).toBeTruthy();
  expect(confirm.getByText("Open shift follow-ups")).toBeTruthy();
  press("Close Jan 1, 2027");
  await screen.findByRole("button",{name:/Cash drawer left open/});
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(request.mock.calls.map(call => call[0])).toEqual(["/api/staff/night-audit","/api/staff/night-audit/close","/api/staff/night-audit"]);
  press("Review checklist");
  press("Sign-off");
  expect(button("Close operating day").disabled).toBe(true);
  expect(screen.getByRole<HTMLInputElement>("checkbox").checked).toBe(false);
});

it("routes follow-ups and missing rates without mistaking advisories for close blockers", async () => {
  const onFollow = vi.fn(), onReservation = vi.fn();
  vi.stubGlobal("fetch",vi.fn(async () => result({...assessment,
    blockers:[{code:"FROZEN_RATES_REQUIRED"}],
    roomCharges:[...assessment.roomCharges, {reservationId:"missing",room:"412",amount:null}],
  })));
  render(<NightAuditPanel role="manager" onFollow={onFollow} onReservation={onReservation}/>);
  fireEvent.click(await screen.findByRole("button",{name:/Open shift follow-ups/}));
  press("Open follow-ups");
  expect(onFollow).toHaveBeenCalledTimes(1);
  press(/Missing nightly rate/);
  const rates = within(screen.getByRole("dialog",{name:"Missing nightly rate"}));
  expect(rates.getByText("Room 412")).toBeTruthy();
  expect(rates.queryByText("Room 305")).toBeNull();
  press("Open booking missing");
  expect(onReservation).toHaveBeenCalledWith("missing");
});

it("removes financial details on a role change and suppresses Owner actions in read-only mode", async () => {
  vi.stubGlobal("fetch",vi.fn(async () => result(assessment)));
  const view = render(<NightAuditPanel role="owner" readOnly onRules={vi.fn()}/>);
  fireEvent.click(await screen.findByRole("button",{name:/Dec 31, 2026 · Closed/}));
  press("View saved close");
  expect(screen.queryByLabelText(/Download closed day/)).toBeNull();
  press("Done");
  press("Return to open day");
  expect(screen.queryByText("Open Rules")).toBeNull();
  expect(screen.queryByText("Review and close")).toBeNull();
  press(/Room charges/);
  expect(screen.getByText(/Sample guest/)).toBeTruthy();
  view.rerender(<NightAuditPanel role="front_desk"/>);
  await screen.findByText("Desk handover");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByText(/Sample guest|₱|Net receipts|Room charges|Closed days/)).toBeNull();
});
