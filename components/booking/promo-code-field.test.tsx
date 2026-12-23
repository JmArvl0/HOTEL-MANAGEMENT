// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { DEFAULT_DEPOSIT_POLICY } from "@/lib/booking";
import { GuestDetailsForm } from "./guest-details-form";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/supabase", () => ({ supabase: null }));

const defaults = { firstName: "Ava", lastName: "Guest", email: "ava@example.invalid", mobile: "+639171234567", address: "Sample address" };
const summary = { roomType: "King", checkIn: "2026-12-24", checkOut: "2026-12-26", guests: 2, nights: 2, rate: 2500, total: 5000, photos: [],
  depositDue: { label: "Estimated deposit", amount: 1500 }, remainingBalance: 3500 };
const saving = { code: "SAVE20", offer: "20% off", discount: 1000 };
let reply: Record<string, { status: number; body: object }>;
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  push.mockClear();
  reply = { "/api/booking/promo-code": { status: 200, body: { data: saving } }, "/api/booking/holds": { status: 201, body: { token: "hold" } } };
  fetchMock = vi.fn(async (url: string) => Response.json(reply[url].body, { status: reply[url].status }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const show = (props: object = {}) => render(<GuestDetailsForm roomType="King" checkIn="2026-12-24" checkOut="2026-12-26" guests={2} checkInFrom="2:00 PM"
  defaults={defaults} initialArrival="15:00" depositPolicy={DEFAULT_DEPOSIT_POLICY} summary={summary} {...props} />);
const card = () => screen.getByRole("complementary", { name: "Your stay in the King" });
const apply = async (code = "save20") => {
  fireEvent.click(screen.getByRole("button", { name: "Have a promo code?" }));
  fireEvent.change(screen.getByLabelText(/^Promo code/), { target: { value: code } });
  fireEvent.click(screen.getByRole("button", { name: "Apply" }));
};
const holds = () => fetchMock.mock.calls.filter(([url]) => url === "/api/booking/holds").map(([, init]) => JSON.parse(init.body));
const submit = (view: ReturnType<typeof show>) => fireEvent.submit(view.container.querySelector("form")!);

describe("promo code on guest details", () => {
  it("shows the reduction, new total and deposit, then sends the code with the hold", async () => {
    const view = show();
    await apply();
    await screen.findByText("You save", { exact: false });
    for (const text of ["Room charge", "Promo SAVE20", "-₱1,000", "₱4,000", "₱1,200", "₱2,800"]) expect(within(card()).getByText(text)).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Remove promo code SAVE20" })));
    submit(view);
    await waitFor(() => expect(push).toHaveBeenCalledWith("/booking/review/hold"));
    expect(holds()[0].promoCode).toBe("SAVE20");
  });

  it("leaves the price and the request alone without a code", async () => {
    const view = show();
    expect(within(card()).getByText("₱5,000")).toBeTruthy();
    submit(view);
    await waitFor(() => expect(holds()).toHaveLength(1));
    expect(holds()[0]).not.toHaveProperty("promoCode");
  });

  it("says why a code can't be used and keeps it for editing", async () => {
    reply["/api/booking/promo-code"] = { status: 409, body: { error: "x", code: "PROMO_MIN_NIGHTS", detail: 3 } };
    show();
    await apply();
    const input = screen.getByLabelText(/^Promo code/) as HTMLInputElement;
    expect(await screen.findByText("Stay at least 3 nights to use this code.")).toBeTruthy();
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.value).toBe("SAVE20");
    expect(within(card()).getByText("₱5,000")).toBeTruthy();
  });

  it("Enter applies the code instead of sending the form", async () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Have a promo code?" }));
    const input = screen.getByLabelText(/^Promo code/);
    fireEvent.change(input, { target: { value: "save20" } });
    expect(fireEvent.keyDown(input, { key: "Enter" })).toBe(false);
    await screen.findByText("You save", { exact: false });
  });

  it("asks the guest to apply or clear a code they only typed", async () => {
    const view = show();
    fireEvent.click(screen.getByRole("button", { name: "Have a promo code?" }));
    fireEvent.change(screen.getByLabelText(/^Promo code/), { target: { value: "SAVE20" } });
    submit(view);
    expect(await screen.findByText("Apply this code or clear it to continue.")).toBeTruthy();
    expect(holds()).toHaveLength(0);
  });

  it("drops the saving when the hold refuses the code", async () => {
    reply["/api/booking/holds"] = { status: 409, body: { error: "x", code: "PROMO_USED_UP" } };
    const view = show();
    await apply();
    await screen.findByText("You save", { exact: false });
    submit(view);
    expect(await screen.findByText("This code has been fully used.")).toBeTruthy();
    expect(within(card()).getByText("₱5,000")).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
  });

  it("keeps the code from the guest's hold and lets them remove it", async () => {
    const view = show({ initialPromo: saving, holdToken: "05fd8571-ff9b-4368-a3a7-1419c953842e" });
    expect(within(card()).getByText("₱4,000")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Remove promo code SAVE20" }));
    expect(within(card()).getByText("₱5,000")).toBeTruthy();
    submit(view);
    await waitFor(() => expect(holds()).toHaveLength(1));
    expect(holds()[0]).not.toHaveProperty("promoCode");
  });

  it("never discounts breakfast", async () => {
    show({ initialPromo: saving, initialBreakfast: true, breakfast: { id: "b", mode: "optional", guests: 2, mornings: 2, venue: "Dining", start: "06:30", end: "10:00",
      price: 1800, total: 6800, deposit: 2040, balance: 4760, roomTotal: 5000, roomDeposit: 1500, roomBalance: 3500 } });
    for (const text of ["₱1,800", "₱5,800", "₱1,740"]) expect(within(card()).getByText(text)).toBeTruthy();
  });
});
