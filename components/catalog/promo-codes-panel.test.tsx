// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import PromoCodesPanel from "./promo-codes-panel";

const base = { discount_type: "percent", discount_value: 20, book_from: "2026-12-01", book_to: "2026-12-31", stay_from: "2026-12-01", stay_to: "2027-03-31", room_type_ids: null,
  min_nights: null, min_room_amount: null, max_uses: 50, max_uses_per_guest: 1, reason: "Low season", decision_reason: null, created_at: "2026-12-01T00:00:00Z" };
const codes = [{ ...base, id: "a", code: "LIVE20", status: "active", uses: 3, discount_given: 4500.5 }, { ...base, id: "p", code: "WAIT10", status: "pending", uses: 0, discount_given: 0 },
  { ...base, id: "s", code: "OLD5", status: "retired", uses: 1, discount_given: 100 }];
let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn(async (_url: string, init?: RequestInit) => Response.json(init?.method === "POST" ? { data: "ok" } : { data: codes, roomTypes: [{ id: "r1", name: "King" }], today: "2026-12-20" }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const posts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === "POST");
const row = async (code: string) => (await screen.findByRole("heading", { name: new RegExp(`^${code}`) })).closest("li")!;

describe("promo codes screen", () => {
  it("shows uses, discount given and status, with waiting codes first", async () => {
    render(<PromoCodesPanel role="owner" />);
    const live = within(await row("LIVE20"));
    expect(live.getByText("3 of 50")).toBeTruthy();
    expect(live.getByText("20%")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("1 promo code waits for approval");
    expect(screen.getByText("Guests have saved ₱4,600.5 with codes so far.")).toBeTruthy();
    expect(live.getByText("₱4,500.5")).toBeTruthy();
    expect(screen.getAllByRole("listitem")[0].textContent).toContain("WAIT10");
    fireEvent.click(screen.getByRole("button", { name: /^Ended/ }));
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });
  it("lets the Owner approve with a reason, and not create", async () => {
    render(<PromoCodesPanel role="owner" />);
    const waiting = within(await row("WAIT10"));
    expect(screen.queryByRole("button", { name: "New promo code" })).toBeNull();
    fireEvent.click(waiting.getByRole("button", { name: "Approve WAIT10" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText("20% off")).toBeTruthy();
    expect(dialog.getByText("Low season")).toBeTruthy();
    fireEvent.change(dialog.getByRole("textbox"), { target: { value: "Good offer" } });
    fireEvent.submit(dialog.getByRole("textbox").closest("form") ?? dialog.getByRole("textbox"));
    if (!posts().length) fireEvent.click(dialog.getAllByRole("button").at(-1)!);
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0][0]).toBe("/api/catalog/promo-codes/p/review");
    expect(JSON.parse(posts()[0][1].body)).toEqual({ decision: "approve", reason: "Good offer" });
  });
  it("lets the Manager create and stop, but not approve", async () => {
    render(<PromoCodesPanel role="manager" />);
    expect(within(await row("LIVE20")).getByRole("button", { name: "Stop LIVE20" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Approve/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "New promo code" }));
    const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
    fireEvent.click(screen.getByRole("button", { name: "Send to the Owner" }));
    expect(posts()).toHaveLength(0);
    expect(screen.getByLabelText(/^Code/).getAttribute("aria-invalid")).toBe("true");
    type(/^Code/, "summer20"); type(/^Percent off/, "20"); type(/^Last day/, "2026-12-31"); type(/^Last night/, "2027-01-31"); type(/^Reason/, "Low season");
    expect(screen.getByText(/20% off the room charge for all room types/, { selector: ".approval-form-summary" })).toBeTruthy();
    const result = within(screen.getByRole("region", { name: "What guests will get" }));
    expect(result.getByText("SUMMER20")).toBeTruthy();
    expect(result.getByText("₱10,000 room becomes ₱8,000")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Send to the Owner" }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(JSON.parse(posts()[0][1].body)).toMatchObject({ code: "SUMMER20", discountType: "percent", roomTypeIds: [] });
  });
  it("offers a retry when the list can't load", async () => {
    fetchMock.mockImplementation(async () => Response.json({ error: "Unable to load promo codes." }, { status: 500 }));
    render(<PromoCodesPanel role="manager" />);
    expect(await screen.findByRole("button", { name: "Try again" })).toBeTruthy();
  });
});
