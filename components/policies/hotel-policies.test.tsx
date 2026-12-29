// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import HotelPolicies from "./hotel-policies";
import { analyticsDay, shiftDate } from "@/lib/analytics/types";
import { checkDateProblem, otherSettings, refundPercent, rulesFrom, toTime } from "@/lib/policy-rules";
import type { RecordItem } from "@/lib/types";

const today = analyticsDay(new Date());
const start = { key: "default", version: 12, updated_at: "2026-11-30T07:10:00Z", hotel_timezone: "Asia/Manila", check_in_time: "15:00:00", check_out_time: "12:00:00", no_show_cutoff_time: "23:59:00", minimum_booking_age: 18, valid_id_required: true,
  cancellation_full_refund_days: 14, cancellation_partial_refund_days: 7, cancellation_partial_refund_basis_points: 5000, self_service_modification_days: 3, early_check_in_allowed: false, housekeeping_inspection_required: true, deposit_sla_hours: 6,
  vat_rate_bp: 1200, service_charge_bp: 1000, future_flag: true } as unknown as RecordItem;
const guests = { registerEffectiveFrom: "2026-01-05", ageEffectiveFrom: null, minimumBookingAge: 18, hotelTimezone: "Asia/Manila", version: 3 };
let row = start, guestRow: typeof guests | null = guests, refuse: Record<string, { status: number; error: string }> = {};
const notify = vi.fn();

beforeEach(() => {
  row = { ...start }; guestRow = { ...guests }; refuse = {}; notify.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "PATCH") {
      if (refuse[url]) return Response.json({ error: refuse[url].error }, { status: refuse[url].status });
      const body = JSON.parse(String(init.body));
      if (url.endsWith("/policy")) row = { ...row, version: 13, cancellation_full_refund_days: body.cancellationFullRefundDays } as RecordItem;
      else guestRow = { ...guestRow!, ageEffectiveFrom: body.ageEffectiveFrom, version: 4 };
      return Response.json({ data: { version: 13 } });
    }
    if (url.includes("occupant")) return guestRow ? Response.json({ data: guestRow }) : Response.json({ error: "down" }, { status: 503 });
    return Response.json({ data: url.includes("/owner/") ? { policy: row, trail: [
      { id: 2, created_at: "2026-11-30T07:10:00Z", actorName: "Elena Ramos", after_data: { checkInTime: "15:00", vatRateBp: 1200, reason: "Later check-in" } },
      { id: 1, created_at: "2026-10-01T07:10:00Z", actorName: "Marco Dizon", after_data: { checkInTime: "14:00", vatRateBp: 1200, reason: "Opening rules" } }] } : row });
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const patches = () => vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method === "PATCH").map(([url, init]) => [url, JSON.parse(String(init!.body))]);
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
async function show(role: "admin" | "owner" = "admin", onPaymentSettings?: () => void) {
  render(<HotelPolicies role={role} notify={notify} onPaymentSettings={onPaymentSettings} />);
  await screen.findByRole("navigation", { name: "Policy library" });
}
async function saveWith(reason: string) {
  click("Review");
  const dialog = within(await screen.findByRole("dialog"));
  fireEvent.change(dialog.getByRole("textbox"), { target: { value: reason } });
  fireEvent.click(dialog.getByRole("button", { name: /^Save/ }));
  return dialog;
}

describe("Hotel policies", () => {
  it("sends the whole policy with only the edited rule changed", async () => {
    await show();
    expect(screen.queryByRole("region", { name: "Unsaved changes" })).toBeNull();
    click("Free cancellation days: more");
    await saveWith("Longer notice");
    await waitFor(() => expect(notify).toHaveBeenCalled());
    expect(patches()).toEqual([["/api/admin/policy", { hotelTimezone: "Asia/Manila", checkInTime: "15:00", checkOutTime: "12:00", noShowCutoffTime: "23:59", validIdRequired: true, minimumBookingAge: 18,
      cancellationFullRefundDays: 15, cancellationPartialRefundDays: 7, cancellationPartialRefundBasisPoints: 5000, selfServiceModificationDays: 3, earlyCheckInAllowed: false, housekeepingInspectionRequired: true,
      vatRateBp: 1200, serviceChargeBp: 1000, depositSlaHours: 6, reason: "Longer notice", version: 12 }]]);
    expect(screen.queryByRole("region", { name: "Unsaved changes" })).toBeNull();
    expect(screen.getByText(/Version 13/)).toBeTruthy();
  });

  it("asks for a reason before saving", async () => {
    await show();
    click("Free cancellation days: more");
    const dialog = await saveWith(" ");
    expect(dialog.getByRole("alert").textContent).toContain("Write a short reason");
    expect(patches()).toEqual([]);
  });

  it("keeps what was not saved when the second record is refused", async () => {
    refuse["/api/admin/occupant-policy"] = { status: 503, error: "down" };
    await show();
    click("Free cancellation days: more");
    click("Guest requirements");
    fireEvent.change(screen.getByLabelText("Check the main guest’s age, start date"), { target: { value: shiftDate(today, 10) } });
    const dialog = await saveWith("Summer rules");
    expect((await dialog.findByRole("alert")).textContent).toMatch(/confirm the update/);
    expect(dialog.getAllByRole("row")).toHaveLength(2); // the heading and the one change still waiting
    refuse = {};
    fireEvent.click(dialog.getByRole("button", { name: "Save 1 change" }));
    await waitFor(() => expect(notify).toHaveBeenCalled());
    expect(patches().map(([url]) => url)).toEqual(["/api/admin/policy", "/api/admin/occupant-policy", "/api/admin/occupant-policy"]);
  });

  it("keeps the edit and shows fresh values when someone else saved first", async () => {
    refuse["/api/admin/policy"] = { status: 409, error: "The policy changed since you opened it. Refresh and try again." };
    await show();
    click("Partial refund days: more");
    click("Partial refund days: less");
    click("Free cancellation days: more");
    row = { ...row, version: 13, cancellation_full_refund_days: 20, cancellation_partial_refund_days: 9 } as RecordItem;
    const dialog = await saveWith("Longer notice");
    expect((await dialog.findByRole("alert")).textContent).toContain("Someone else changed the policies");
    expect(dialog.getByRole("row", { name: /Free cancellation until/ }).textContent).toContain("20 days before arrival15 days before arrival");
    expect(dialog.queryByRole("row", { name: /Partial refund until/ })).toBeNull();
    expect(screen.getByLabelText<HTMLInputElement>("Partial refund days").value).toBe("9");
  });

  it("gives staff seven days of notice and never clears a guest check", async () => {
    await show();
    click("Guest requirements");
    fireEvent.change(screen.getByLabelText("Name every guest, start date"), { target: { value: "" } });
    expect(screen.getByRole("alert").textContent).toContain("cannot be cleared");
    expect((screen.getByRole("button", { name: "Review" }) as HTMLButtonElement).disabled).toBe(true);
    expect([checkDateProblem("2026-12-29", "", "2026-12-23"), checkDateProblem("2026-12-30", "", "2026-12-23"), checkDateProblem("", "", "2026-12-23")]).toEqual(["too-soon", null, null]);
  });

  it("still opens when the guest checks cannot be read, and never sends them", async () => {
    guestRow = null;
    await show();
    click("Guest requirements");
    expect(screen.getByText(/These dates could not be loaded/)).toBeTruthy();
    expect(screen.queryByLabelText("Name every guest, start date")).toBeNull();
  });

  it("shows the Owner who changed what, and only the values that moved", async () => {
    await show("owner");
    click("History");
    const past = within(screen.getByRole("dialog", { name: "Policy history" })).getAllByRole("listitem");
    expect(past[0].textContent).toContain("Later check-inCheck-in time: 15:00. Changed by Elena Ramos");
    expect(past[0].textContent).not.toContain("VAT");
    expect(past[1].textContent).toContain("Policy saved by Marco Dizon");
  });

  it.each(["admin", "owner"] as const)("opens all other settings and the guarded payment link for %s", async role => {
    const payments = vi.fn();
    await show(role, payments);
    expect(!!screen.queryByRole("button", { name: "History" })).toBe(role === "owner");
    click("Other settings");
    const dialog = within(screen.getByRole("dialog", { name: "Other settings on record" }));
    expect(dialog.getByText("Future flag")).toBeTruthy();
    click("Payment settings");
    expect(payments).toHaveBeenCalledOnce();
    expect(patches()).toEqual([]);
  });

  it("keeps the draft between rule groups and discards only after confirmation", async () => {
    await show();
    click("Free cancellation days: more");
    click("Tax & service");
    click("VAT percent: more");
    fireEvent.change(screen.getByLabelText("Select policy"), { target: { value: "refund" } });
    expect(screen.getByLabelText<HTMLInputElement>("Free cancellation days").value).toBe("15");
    click("Discard");
    click("Keep editing");
    expect(screen.getByText("2 changes")).toBeTruthy();
    click("Discard");
    click("Discard changes");
    expect(screen.getByLabelText<HTMLInputElement>("Free cancellation days").value).toBe("14");
    expect(screen.queryByRole("region", { name: "Unsaved changes" })).toBeNull();
    expect(patches()).toEqual([]);
  });

  it("previews different dates without editing rules and accepts keyboard rail edits", async () => {
    await show();
    const preview = screen.getByText("Preview a guest’s stay");
    fireEvent.click(preview);
    expect(screen.getByRole("status").textContent).toContain("2,500");
    fireEvent.change(screen.getByRole("slider", { name: "Cancellation day to test" }), { target: { value: "21" } });
    expect(screen.getByRole("status").textContent).toContain("Nothing back");
    expect(screen.queryByRole("region", { name: "Unsaved changes" })).toBeNull();
    fireEvent.keyDown(screen.getByRole("slider", { name: "Free cancellation, days before arrival" }), { key: "ArrowLeft" });
    expect(screen.getByLabelText<HTMLInputElement>("Free cancellation days").value).toBe("15");
    click("Arrival & checkout");
    expect(screen.getByText("Preview a guest’s stay").closest("details")?.open).toBe(false);
    fireEvent.change(screen.getByLabelText("Hotel time zone"), { target: { value: "not-a-zone" } });
    click("Booking changes");
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Review" }).disabled).toBe(true);
    expect(screen.getByText("Check Arrival & checkout")).toBeTruthy();
  });
});

it("reads refunds, dragged times and unknown settings plainly", () => {
  const rules = rulesFrom(start, null);
  expect([14, 13, 7, 6, 0].map(days => refundPercent(rules, days))).toEqual([100, 50, 50, 0, 0]);
  expect([toTime(902), toTime(1436), toTime(-5)]).toEqual(["15:00", "23:59", "00:00"]);
  expect(otherSettings(start)).toEqual([{ key: "housekeeping_inspection_required", name: "Manager inspects after a serious repair", value: "Yes" }, { key: "deposit_sla_hours", name: "Hours to verify a deposit", value: "6" }, { key: "future_flag", name: "Future flag", value: "Yes" }]);
});
