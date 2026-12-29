// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { StayTimeRules } from "@/components/owner-money/day-rules";

const unset = { standardTime: "12:00", freeMinutes: null, feeMode: null, feeCode: null, feePercent: null, feeFirstMinutes: null, feeLaterPercent: null, postToBill: false, turnoverMinutes: null, approvalAlwaysRequired: false, escalateMinutes: null, managerActionMinutes: null, ruleVersion: 1, frontDeskMinutes: null, managerMinutes: null, managerWaiver: null, limitVersion: 1 };
const settings = { rules: { early_check_in: { ...unset, standardTime: "15:00" }, late_checkout: unset }, fees: [{ code: "LATE", name: "Late checkout", unitAmount: 500 }],
  roomTypes: [{ id: "b5ef6adb-3617-4f18-831d-5a26b279378a", name: "Suite", minutes: 180, confirmedAt: null, confirmedBy: null, version: 2 }] };
const puts: Record<string, unknown>[] = [];

function serve(data: unknown = settings) {
  puts.length = 0;
  vi.stubGlobal("fetch", vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method === "PUT") puts.push(JSON.parse(String(init.body)));
    return new Response(JSON.stringify({ data }), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
}
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const open = async (name: string) => { render(<StayTimeRules live />); fireEvent.click(await screen.findByRole("button", { name: `Change ${name}` })); return within(screen.getByRole("dialog")); };

describe("StayTimeRules", () => {
  it("starts blank and saves limits apart from the fee rule", async () => {
    serve();
    const late = await open("Late checkout");
    fireEvent.click(late.getByRole("tab", { name: "Approval limits" }));
    const form = within(late.getByRole("form", { name: "Approval limits" }));
    const desk = form.getByLabelText(/Front Desk can approve/) as HTMLInputElement;
    expect(desk.value).toBe("");
    fireEvent.change(desk, { target: { value: "60" } });
    expect(form.getByText("Until 1:00 PM")).toBeTruthy();
    fireEvent.change(form.getByLabelText("Reason for change"), { target: { value: "Owner decision" } });
    fireEvent.click(form.getByRole("button", { name: "Save approval limits" }));
    await waitFor(() => expect(puts[0]).toEqual({ section: "limits", kind: "late_checkout", expectedVersion: 1, reason: "Owner decision", frontDeskMinutes: 60, managerMinutes: null, managerWaiver: null }));
  });

  it("keeps each draft when switching by keyboard and asks before dropping an inactive draft", async () => {
    serve();
    const late = await open("Late checkout");
    const fee = late.getByRole("tab", { name: "Fee rule" });
    const limits = late.getByRole("tab", { name: "Approval limits" });
    const field = late.getByLabelText(/Free time/) as HTMLInputElement;
    field.focus();
    fireEvent.input(field, { target: { value: "15" } });
    fireEvent.keyDown(fee, { key: "ArrowRight" });
    expect(limits.getAttribute("aria-selected")).toBe("true");
    expect(late.queryByRole("form", { name: "Fee rule" })).toBeNull();
    fireEvent.click(late.getByRole("button", { name: "Close" }));
    fireEvent.click(late.getByRole("button", { name: "Keep editing" }));
    fireEvent.keyDown(limits, { key: "Home" });
    expect((late.getByLabelText(/Free time/) as HTMLInputElement).value).toBe("15");
    expect(late.getByText("Until 12:15 PM")).toBeTruthy();
    fireEvent.click(late.getByRole("button", { name: "Close" }));
    fireEvent.click(late.getByRole("button", { name: "Discard" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(puts).toEqual([]);
  });

  it("needs a catalog fee before it saves a price, and leaves bill posting off", async () => {
    serve();
    const late = await open("Late checkout");
    const form = within(late.getByRole("form", { name: "Fee rule" }));
    fireEvent.change(form.getByLabelText("Fee"), { target: { value: "per_hour" } });
    fireEvent.change(form.getByLabelText("Reason for change"), { target: { value: "Owner decision" } });
    const save = form.getByRole("button", { name: "Save fee rule" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(form.getByLabelText("Fee from the list"), { target: { value: "LATE" } });
    fireEvent.click(save);
    await waitFor(() => expect(puts[0]).toMatchObject({ section: "rule", feeMode: "per_hour", feeCode: "LATE", postToBill: false, freeMinutes: null, turnoverMinutes: null, feePercent: null, escalateMinutes: null }));
  });

  it("saves both parts of a percentage fee and both alert times together", async () => {
    serve();
    const form = within((await open("Late checkout")).getByRole("form", { name: "Fee rule" }));
    const type = (label: string | RegExp, value: string) => fireEvent.change(form.getByLabelText(label), { target: { value } });
    const save = form.getByRole("button", { name: "Save fee rule" }) as HTMLButtonElement;
    type("Fee", "percent"); type(/Free time/, "30"); type(/First fee \(%\)/, "25"); type(/First fee covers/, "120"); type("Reason for change", "Owner decision");
    expect(save.disabled).toBe(true);
    type(/Fee beyond that/, "50"); type(/escalate to a Manager/, "30");
    expect(save.disabled).toBe(true);
    type(/Manager must act/, "60");
    expect(form.getByText("Until 2:00 PM")).toBeTruthy();
    fireEvent.click(save);
    await waitFor(() => expect(puts[0]).toMatchObject({ feeMode: "percent", feeCode: null, feePercent: 25, feeFirstMinutes: 120, feeLaterPercent: 50, escalateMinutes: 30, managerActionMinutes: 60 }));
  });

  it("keeps a room type's cleaning time provisional until Housekeeping confirms it, and above the general time", async () => {
    serve({ ...settings, rules: { ...settings.rules, late_checkout: { ...unset, turnoverMinutes: 120 } } });
    const form = within((await open("Suite cleaning")).getByRole("form", { name: "Cleaning time for Suite" }));
    expect(form.getByText(/Provisional/)).toBeTruthy();
    const minutes = form.getByLabelText(/Cleaning time \(minutes\)/), save = form.getByRole("button") as HTMLButtonElement;
    fireEvent.change(form.getByLabelText("Reason for change"), { target: { value: "Housekeeping timed it" } });
    fireEvent.change(minutes, { target: { value: "90" } });
    expect(save.disabled).toBe(true);
    fireEvent.change(minutes, { target: { value: "150" } });
    fireEvent.click(form.getByLabelText("Housekeeping confirmed this time"));
    fireEvent.click(save);
    await waitFor(() => expect(puts[0]).toEqual({ section: "cleaning", roomTypeId: settings.roomTypes[0].id, minutes: 150, confirmed: true, expectedVersion: 2, reason: "Housekeeping timed it" }));
  });
});
