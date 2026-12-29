// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { PromoCode } from "@/lib/promo-codes";
import type { StayRule } from "@/lib/stay-rules";
import BookingRulesPanel from "./booking-rules-panel";
import { calendarCells } from "./booking-rule-calendar";
import { describeRule } from "./booking-rule-model";

const common = {
  room_type_ids: null, reason: "Holiday stays", decision_reason: null, created_at: "2026-11-20T00:00:00Z",
};
const code: PromoCode = {
  ...common, id: "save", code: "SAVE10", status: "pending", discount_type: "percent", discount_value: 10,
  book_from: "2026-12-24", book_to: "2026-12-31", stay_from: "2027-01-02", stay_to: "2027-01-08",
  min_nights: 1, min_room_amount: null, max_uses: null, max_uses_per_guest: null, uses: 0, discount_given: 0,
};
const rule: StayRule = {
  ...common, id: "blocked", kind: "closed_to_arrival", min_nights: null, status: "active",
  start_date: "2026-12-31", end_date: "2027-01-25", days_of_week: 48, decision_reason: "Busy weekends",
};
const list = { data: [code], today: "2026-12-31", roomTypes: [] };
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const fetcher = vi.fn(async (url: string, init?: RequestInit) => Response.json({ ...list,
  data: url.includes("stay-rules") ? [rule] : init?.method === "POST" ? [] : [code] }));

beforeEach(() => vi.stubGlobal("fetch", fetcher));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); fetcher.mockReset(); });

describe("booking rule calendar", () => {
  it("keeps weekday gaps, counts hidden rules and excludes stopped and rejected proposals", () => {
    const rows = (["active", "pending", "pending", "retired", "rejected"] as const)
      .map((status, index) => describeRule({ ...rule, id: String(index), status }, list));
    const cells = calendarCells("2027-01-01", rows, "booking");
    const day = (date: string) => cells.find(c => c.date === date)!;
    expect(day("2027-01-01").rows).toHaveLength(3);
    expect(day("2027-01-01").bars.map(b => b.length)).toEqual([2, 2]);
    expect(day("2027-01-02").hidden).toBe(1);
    expect(day("2027-01-03").rows).toHaveLength(0);
    expect(day("2027-01-08").rows).toHaveLength(3);
    expect(day("2027-01-29").rows).toHaveLength(0);
  });

  it("keeps date and mode across tabs and distinguishes book dates from stay nights", async () => {
    render(<BookingRulesPanel role="admin" />);
    expect((await screen.findByRole("button", { name: "Brief" })).getAttribute("aria-pressed")).toBe("true");
    await screen.findByRole("button", { name: "Approve SAVE10" });
    click("Calendar");
    const agenda = () => within(screen.getByRole("region", { name: "Selected day" }));
    expect(agenda().getByText("SAVE10")).toBeTruthy();
    click("Stay nights");
    expect(agenda().queryByText("SAVE10")).toBeNull();
    fireEvent.keyDown(screen.getByRole("button", { name: /Dec 31, 2026/ }), { key: "ArrowRight" });
    click(/^Jan 2, 2027/);
    expect(agenda().getByText("SAVE10")).toBeTruthy();
    click("Stay rules");
    const active = await screen.findByRole("button", { name: /View details/ });
    expect(within(active).getByText("No check-in")).toBeTruthy();
    expect(within(active).getByText("Active")).toBeTruthy();
    expect(agenda().getByText("Sat, Jan 2, 2027")).toBeTruthy();
    fireEvent.click(active);
    const details = within(await screen.findByRole("dialog"));
    expect(details.getByText("Fri, Sat")).toBeTruthy();
    fireEvent.click(details.getByRole("button", { name: "History" }));
    expect(await screen.findByText("Proposed by Manager")).toBeTruthy();
    expect(screen.getByText("Busy weekends")).toBeTruthy();
    expect(fetcher.mock.calls.every(([, args]) => !args?.method)).toBe(true);
  });

  it("keeps a failed refresh read-only and lets the operator retry", async () => {
    render(<BookingRulesPanel role="owner" />);
    const approve = await screen.findByRole<HTMLButtonElement>("button", { name: "Approve SAVE10" });
    fetcher.mockRejectedValueOnce(new Error("offline"));
    click("Refresh promo codes");
    await screen.findByRole("button", { name: "Try again" });
    expect(approve.disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Test stay" }).disabled).toBe(true);
    click("Try again");
    await waitFor(() => expect(approve.disabled).toBe(false));
  });

  it("blocks approval after the hotel date passes while retaining rejection", async () => {
    fetcher.mockResolvedValueOnce(Response.json({ ...list, today: "2027-01-01" }));
    render(<BookingRulesPanel role="admin" />);
    const approve = await screen.findByRole<HTMLButtonElement>("button", { name: "Approve SAVE10" });
    expect(approve.disabled).toBe(true);
    expect(screen.getByText(/dates have passed/)).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Reject SAVE10" }).disabled).toBe(false);
    expect(describeRule({ ...rule, status: "pending" }, { ...list, today: rule.end_date }).lapsed).toBe(false);
    expect(describeRule({ ...rule, status: "pending" }, { ...list, today: "2027-01-26" }).lapsed).toBe(true);
  });

  it("does not leave a stale proposal open if its status changes during a calendar refresh", async () => {
    render(<BookingRulesPanel role="owner" />);
    await screen.findByRole("button", { name: "Approve SAVE10" });
    click("Calendar");
    let respond!: (response: Response) => void;
    fetcher.mockImplementationOnce(() => new Promise<Response>(resolve => { respond = resolve; }));
    click("Refresh promo codes");
    click(/View details/);
    const details = within(screen.getByRole("dialog"));
    expect(details.getByRole<HTMLButtonElement>("button", { name: "Approve SAVE10" }).disabled).toBe(true);
    respond(Response.json({ ...list, data: [{ ...code, status: "active" }] }));
    await details.findByRole("button", { name: "Stop SAVE10" });
    expect(details.queryByRole("button", { name: "Approve SAVE10" })).toBeNull();
  });

  it("withdraws only after the manager enters a valid reason", async () => {
    render(<BookingRulesPanel role="manager" />);
    fireEvent.click(await screen.findByRole("button", { name: "Withdraw SAVE10" }));
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.click(dialog.getByRole("button", { name: "Withdraw" }));
    expect(dialog.getByRole("alert")).toBeTruthy();
    expect(fetcher).toHaveBeenCalledTimes(1);
    fireEvent.change(dialog.getByRole("textbox"), { target: { value: "Correct dates" } });
    fireEvent.click(dialog.getByRole("button", { name: "Withdraw" }));
    await waitFor(() => expect(fetcher).toHaveBeenCalledWith("/api/catalog/promo-codes/save/retire",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ reason: "Correct dates" }) })));
  });
});
