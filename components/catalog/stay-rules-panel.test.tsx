// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import BookingRulesPanel from "./booking-rules-panel";

const base = { kind: "min_stay", start_date: "2026-12-24", end_date: "2027-01-02", days_of_week: 127, room_type_ids: null, min_nights: 2, reason: "Holidays", decision_reason: null, created_at: "2026-12-01T00:00:00Z" };
const rules = [{ ...base, id: "a", status: "active" }, { ...base, id: "p", kind: "closed_to_arrival", min_nights: null, start_date: "2026-12-31", end_date: "2026-12-31", status: "pending" }];
let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn(async (url: string, init?: RequestInit) => Response.json(init?.method === "POST" ? { data: "ok" }
    : { data: url.includes("stay-rules") ? rules : [], roomTypes: [{ id: "05fd8571-ff9b-4368-a3a7-1419c953842e", name: "King" }], today: "2026-12-20" }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const posts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === "POST");
const open = (role: "manager" | "owner") => {
  render(<BookingRulesPanel role={role} />);
  fireEvent.click(screen.getByRole("button", { name: "Stay rules" }));
};

describe("stay rules screen", () => {
  it("sits beside promo codes and says what each rule does, waiting rules first", async () => {
    open("owner");
    fireEvent.click(await screen.findByRole("button", { name: /^Minimum 2 nights/ }));
    const detail = within(screen.getByRole("article", { name: "Stay rule details" }));
    expect(detail.getByText("Dec 24, 2026 – Jan 2, 2027")).toBeTruthy();
    expect(detail.getByText("At least 2 nights")).toBeTruthy();
    expect(detail.getByText("All room types")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Stay rules" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getAllByRole("listitem")[0].textContent).toContain("No check-in");
    expect(screen.queryByRole("button", { name: "New stay rule" })).toBeNull();
  });
  it("lets the Owner reject with a reason", async () => {
    open("owner");
    fireEvent.click(await screen.findByRole("button", { name: /^Reject No check-in/ }));
    const dialog = within(await screen.findByRole("dialog"));
    fireEvent.change(dialog.getByRole("textbox"), { target: { value: "Too strict" } });
    fireEvent.submit(dialog.getByRole("textbox").closest("form") ?? dialog.getByRole("textbox"));
    if (!posts().length) fireEvent.click(dialog.getAllByRole("button").at(-1)!);
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0][0]).toBe("/api/catalog/stay-rules/p/review");
    expect(JSON.parse(posts()[0][1].body)).toEqual({ decision: "reject", reason: "Too strict" });
  });
  it("shows the Manager a live sentence and sends the rule", async () => {
    open("manager");
    fireEvent.click(await screen.findByRole("button", { name: "New stay rule" }));
    const summary = () => document.querySelector(".approval-form-summary")!.textContent;
    const type = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    expect(posts()).toHaveLength(0);
    expect(screen.getByLabelText(/^Last arrival date/).getAttribute("aria-invalid")).toBe("true");
    type(/^First arrival date/, "2026-12-24"); type(/^Last arrival date/, "2027-01-02"); type(/^Reason/, "Holidays");
    expect(summary()).toBe("Guests arriving Dec 24, 2026 to Jan 2, 2027 must stay at least 2 nights, all rooms.");
    fireEvent.click(screen.getByRole("radio", { name: /^No check-in/ }));
    expect(screen.queryByLabelText(/^Minimum nights/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Sun" }));
    expect(summary()).toContain("No check-in Dec 24, 2026 to Jan 2, 2027 (Mon, Tue, Wed, Thu, Fri, Sat only)");
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    expect(posts()).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Send for approval" }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(JSON.parse(posts()[0][1].body)).toMatchObject({ kind: "closed_to_arrival", daysOfWeek: 63, minNights: null, roomTypeIds: [] });
  });
});
