// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import GuestFlagsPanel, { ReservationDnrOverridePanel } from "./guest-flags-panel";
import type { GuestOperationalFlag, ReservationDnrFlag } from "@/lib/guest-flags";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const flag: GuestOperationalFlag = {
  id: "flag-1", flagType: "do_not_rent", version: 4, createdAt: "2026-11-15T19:00:00Z", expiresAt: null,
  instructions: "Contact the manager", restrictedNote: "Review the previous folio",
};
const restriction: ReservationDnrFlag = {
  flagId: flag.id, flagVersion: flag.version, guestName: "Guest One", guestId: "g", instructions: flag.instructions,
  restrictedNote: flag.restrictedNote!, overrides: [],
};
const stays = [{ id: "s/1", confirmation_number: "HV-001", status: "checked_in" }, { id: "s2", confirmation_number: "HV-002", status: "pending" }];
const props = { role: "owner" as const, guestId: "g", guestName: "Guest One", stays, onViewReservation: vi.fn() };
const flagsUrl = "/api/staff/guests/g/flags";
const stayUrl = "/api/staff/reservations/s%2F1/flag-overrides";
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>("button", { name });
const click = (name: string | RegExp) => fireEvent.click(button(name));
const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

function arrange(items: GuestOperationalFlag[], restrictions: ReservationDnrFlag[] = [restriction], canManage = true) {
  const request = vi.fn(async (url: string, init: RequestInit) => {
    if (init.method) return Response.json({ data: { id: "f2" } });
    if (url === flagsUrl) return Response.json({ data: { items, guestId: "g", mayManage: canManage } });
    return Response.json({ data: { items: restrictions } });
  });
  vi.stubGlobal("fetch", request);
  return request;
}

it("never fetches exceptions or renders private notes when the role or resource denies flag changes", async () => {
  const request = arrange([flag], [], false);
  render(<GuestFlagsPanel {...props} />);
  await screen.findByText(flag.instructions!);
  click("Flag details");
  expect(screen.queryByText(flag.restrictedNote!)).toBeNull();
  expect(screen.queryByRole("button", { name: /Revoke|Add flag|Review exceptions/ })).toBeNull();
  expect(request).toHaveBeenCalledTimes(1);
});

it("does not query management overrides from the Front Desk desk or its detail sheet", async () => {
  const request = arrange([flag]);
  render(<GuestFlagsPanel {...props} role="front_desk" />);
  await screen.findByText(flag.instructions!);
  click("Flag details");
  expect(screen.queryByText(flag.restrictedNote!)).toBeNull();
  expect(screen.queryByRole("button", { name: /Revoke|Add flag|Review exceptions/ })).toBeNull();
  expect(request).toHaveBeenCalledTimes(1);
});

it("validates restricted reasons, preserves edited values, and saves Manila time only after review", async () => {
  const request = arrange([]);
  const changed = vi.fn();
  render(<GuestFlagsPanel {...props} onChanged={changed} />);
  await screen.findByText("No active flags");
  click("Add flag");
  fill("Flag type", "do_not_rent");
  fill("Reason", "Manager review");
  expect(button("Review changes").disabled).toBe(true);
  fill("Restricted management note", "Review folio");
  fill("Expires at · PHT", "2000-01-05T15:00");
  expect(button("Review changes").disabled).toBe(true);
  fill("Expires at · PHT", "2099-01-05T15:00");
  fill("Front Desk instructions", "Call manager");
  click("Review changes");
  expect(screen.getByText(/in-house stay in Handover/)).toBeTruthy();
  expect(request).toHaveBeenCalledTimes(1);
  click("Back");
  expect(screen.getByDisplayValue("Review folio")).toBeTruthy();
  click("Review changes");
  click("Save flag");
  await waitFor(() => expect(changed).toHaveBeenCalledOnce());
  expect(request.mock.calls[1][0]).toBe(flagsUrl);
  expect(request.mock.calls[1][1].method).toBe("POST");
  expect(JSON.parse(String(request.mock.calls[1][1].body))).toEqual({
    flagType: "do_not_rent", instructions: "Call manager", restrictedNote: "Review folio",
    expiresAt: "2099-01-05T07:00:00.000Z", reason: "Manager review",
  });
});

it("retains the selected flag version and never carries a restricted note into a VIP flag", async () => {
  const request = arrange([flag, { ...flag, id: "other", flagType: "vip", version: 3, restrictedNote: null, instructions: "Welcome note" }]);
  render(<GuestFlagsPanel {...props} />);
  await screen.findByText("VIP");
  click(/VIP/);
  expect(screen.queryByText(flag.restrictedNote!)).toBeNull();
  click("Flag details");
  click("Revoke flag");
  fill("Revocation reason", "Stay complete");
  click("Review changes");
  click("Confirm revoke");
  await screen.findByText("VIP revoked.");
  const patch = request.mock.calls.find(([, init]) => init.method === "PATCH");
  expect(patch?.[0]).toBe(flagsUrl);
  expect(JSON.parse(String(patch?.[1].body))).toEqual({ flagId: "other", version: 3, reason: "Stay complete" });
});

it("rechecks the exact stay and purpose before approving a single booking exception", async () => {
  const request = arrange([flag]);
  render(<GuestFlagsPanel {...props} />);
  await screen.findByRole("button", { name: "Review exceptions" });
  click(/HV-001/);
  click(/HV-002/);
  await screen.findByRole("button", { name: "Review exceptions" });
  click("Review exceptions");
  click("Add exception");
  expect(screen.queryByRole("option", { name: "Check-in" })).toBeNull();
  fill("Approval reason", "Booking only");
  fill("Expires at · PHT", "2099-01-05T15:00");
  click("Review changes");
  click("Approve exception");
  await screen.findByText("Booking confirmation exception approved.");
  const approval = request.mock.calls.find(([, init]) => init.method === "POST");
  expect(approval?.[0]).toBe("/api/staff/reservations/s2/flag-overrides");
  expect(JSON.parse(String(approval?.[1].body))).toEqual({
    flagId: flag.id, flagVersion: 4, purpose: "booking", expiresAt: "2099-01-05T07:00:00.000Z", reason: "Booking only",
  });
});

it("does not offer a duplicate exception, and revokes only the chosen version with a separate reason", async () => {
  const request = arrange([], [{ ...restriction, overrides: [{ id: "override", purpose: "check_in", version: 7, expiresAt: "2099-01-05T07:00:00Z" }] }]);
  render(<ReservationDnrOverridePanel reservationId="s/1" reference="HV-001" status="checked_in" />);
  await screen.findByRole("button", { name: "Review exceptions" });
  click("Review exceptions");
  expect(screen.queryByRole("button", { name: "Add exception" })).toBeNull();
  click("Revoke");
  fill("Revocation reason", "New incident");
  click("Review changes");
  expect(within(screen.getByRole("dialog", { name: "Review changes" })).getByText(/Do Not Rent stays active/)).toBeTruthy();
  click("Confirm revoke");
  await screen.findByText("Check-in exception revoked.");
  expect(request.mock.calls[1][0]).toBe(stayUrl + "/override");
  expect(request.mock.calls[1][1].method).toBe("DELETE");
  expect(JSON.parse(String(request.mock.calls[1][1].body))).toEqual({ version: 7, reason: "New incident" });
});

it("does not display an empty state on a failed fetch or treat a newer version as cleared", async () => {
  const request = arrange([flag], [{ ...restriction, flagVersion: 5 }]);
  request.mockResolvedValueOnce(Response.json({ error: "Unavailable" }, { status: 503 }));
  render(<GuestFlagsPanel {...props} />);
  await screen.findByRole("alert");
  expect(screen.queryByText("No active flags")).toBeNull();
  click("Retry flags");
  await screen.findByText(/This flag is unavailable/);
  expect(screen.queryByRole("button", { name: "Review exceptions" })).toBeNull();
});
