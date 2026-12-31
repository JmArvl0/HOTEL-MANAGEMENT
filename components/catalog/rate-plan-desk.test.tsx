// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Role } from "@/lib/types";
import { RatePlanDesk } from "./rate-plan-desk";

const room = { id: "garden", name: "Garden Twin", base_rate: 3100.50 };
const plan = { id: "p", name: "Weekend", nightly_rate: 4000, status: "pending", days_of_week: 96, start_date: "2027-08-01",
  end_date: "2027-08-31", created_from_analytics: true, reason: "High expected demand" };
const plans = [plan, { ...plan, id: "m", name: "Summer", created_from_analytics: false },
  { ...plan, id: "a", name: "Festival", status: "active" }, { ...plan, id: "r", name: "Holiday", status: "retired", decision_reason: "Ended early" }];
const response = () => Response.json({data: plans});
const close = vi.fn();
beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  close.mockReset();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", {name}));
const reason = () => fireEvent.change(screen.getByLabelText("Reason"), {target:{value:"  Event confirmed  "}});

function open(role: Role, initialPlanId?: string) {
  const request = vi.fn().mockResolvedValueOnce(response());
  vi.stubGlobal("fetch", request);
  render(<RatePlanDesk room={room} role={role} initialPlanId={initialPlanId} onClose={close}/>);
  return request;
}

it("keeps predictive decisions and evidence out of the admin workflow, but allows manual review", async () => {
  const request = open("admin", "p");
  await screen.findByText("Only the Owner can review this rate.");
  expect(screen.queryByText(plan.reason)).toBeNull();
  expect(screen.queryByRole("button", {name: "Approve"})).toBeNull();
  click("Back to plans");
  click(/Summer/);
  click("Reject");
  reason();
  request.mockResolvedValueOnce(Response.json({ data: true })).mockResolvedValueOnce(response());
  click("Reject plan");
  await screen.findByText("Plan rejected.");
  expect(request.mock.calls[1][0]).toBe("/api/catalog/rate-plans/m/review");
  expect(JSON.parse(request.mock.calls[1][1].body)).toEqual({decision:"reject", reason:"Event confirmed"});
  expect(screen.queryByText("Propose rate plan")).toBeNull();
});

it("shows the owner evidence, both prices and dates before approving a predictive plan", async () => {
  const request = open("owner", "p");
  await screen.findByText(plan.reason);
  expect(screen.getByText("₱3,100.5")).toBeTruthy();
  expect(screen.getByText("₱4,000")).toBeTruthy();
  click("Approve");
  reason();
  expect(request).toHaveBeenCalledTimes(1);
  request.mockResolvedValueOnce(Response.json({data:true})).mockResolvedValueOnce(response());
  click("Approve plan");
  await screen.findByText("Plan approved.");
  expect(request.mock.calls[1][0]).toBe("/api/catalog/rate-plans/p/review");
  expect(JSON.parse(request.mock.calls[1][1].body)).toEqual({decision:"approve", reason:"Event confirmed"});
  click("History");
  expect(screen.queryByText("Weekend")).toBeNull();
  click(/Holiday/);
  fireEvent.click(screen.getByText("Decision history"));
  expect(screen.getByText("Ended early")).toBeTruthy();
});

it("keeps manager submission separate from review and checks uncertain writes before retry", async () => {
  const request = open("manager");
  await screen.findByText("Weekend");
  click(/^Weekend .*Owner review/);
  expect(screen.queryByRole("button", {name:"Approve"})).toBeNull();
  click("Back to plans");
  click("Propose rate plan");
  fireEvent.change(screen.getByLabelText("Plan name"), {target:{value:"Long weekend"}});
  fireEvent.change(screen.getByLabelText(/Rate per night/), {target:{value:"4120.30"}});
  reason();
  request.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(response());
  click("Send for approval");
  await screen.findByRole("alert");
  expect(screen.queryByRole("button",{name:"Send for approval"})).toBeNull();
  expect(request.mock.calls[1][0]).toBe("/api/catalog/room-types/garden/rate-plans");
  expect(JSON.parse(request.mock.calls[1][1].body)).toMatchObject({nightlyRate:4120.30, name:"Long weekend", reason:"Event confirmed"});
  click("Check plan status");
  await screen.findByText("Weekend");
  await waitFor(() => expect(request).toHaveBeenCalledTimes(3));
  expect(request.mock.calls[2][1].method).toBeUndefined();
});

it("does not load plans for a role outside the catalog", () => {
  expect(open("front_desk")).not.toHaveBeenCalled();
  expect(screen.queryByRole("dialog")).toBeNull();
});
