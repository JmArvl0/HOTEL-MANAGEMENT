// @vitest-environment jsdom
// The folio redemption block. The RPC credits least(points, invoice total) but
// debits every point sent, so the widget's cap (min of points and the floored
// balance) is the only thing stopping a guest burning points for no credit —
// these cases pin that cap along with the two input paths and the POST body.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import LoyaltyRedemptionSelector, { RewardsRedemptionDialog } from "./loyalty-redemption-selector";

const UUID = "11111111-1111-4111-8111-111111111111";
const reload = vi.fn();
const originalLocation = window.location;

type Call = { url: string; init?: RequestInit };

function recordFetch(points: number) {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    if (String(url) === "/api/account/loyalty") return { ok: true, json: async () => ({ data: { points } }) };
    return { ok: true, json: async () => ({ data: { creditAmount: 1800, remainingPoints: 650, folioBalance: 0.55 } }) };
  }));
  return calls;
}

beforeEach(() => {
  reload.mockReset();
  // jsdom's reload() is "Not implemented"; the widget reloads the server-rendered
  // page on success.
  Object.defineProperty(window, "location", { configurable: true, writable: true, value: { reload } });
  vi.stubGlobal("crypto", { randomUUID: () => UUID });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Object.defineProperty(window, "location", { configurable: true, writable: true, value: originalLocation });
});

describe("LoyaltyRedemptionSelector", () => {
  it("caps the offer at the folio balance, not the raw points balance", async () => {
    recordFetch(2450);
    render(<LoyaltyRedemptionSelector reservationId="res-1" folioBalance={1800.55} />);

    fireEvent.click(await screen.findByText("Use points"));
    expect(screen.getByText("2,450 pts available")).toBeTruthy();
    expect(screen.getByText("Use 1 to 1,800 whole points.")).toBeTruthy();
    expect(screen.getByText("1 point = ₱1")).toBeTruthy();
    expect((screen.getByLabelText("Choose points") as HTMLInputElement).max).toBe("1800");
    const exact = screen.getByLabelText("Points to use") as HTMLInputElement;
    expect(exact.max).toBe("1800");
    for (const value of ["1801", "0", "35.5", "-10"]) {
      fireEvent.change(exact, { target: { value } });
      expect(screen.getByRole("alert")).toBeTruthy();
      expect(screen.getByText("Review credit").hasAttribute("disabled")).toBe(true);
    }
  });

  it("Use max fills both inputs, previews the credit, and then switches itself off", async () => {
    recordFetch(2450);
    render(<LoyaltyRedemptionSelector reservationId="res-1" folioBalance={1800.55} />);

    fireEvent.click(await screen.findByText("Use points"));
    fireEvent.click(screen.getByText("Use max"));

    const number = screen.getByLabelText("Points to use") as HTMLInputElement;
    expect(number.value).toBe("1800");
    expect((screen.getByLabelText("Choose points") as HTMLInputElement).value).toBe("1800");
    expect(screen.getByText("−₱1,800")).toBeTruthy();
    expect(screen.getByText("₱0.55")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Use max" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("applying posts the chosen points with a fresh idempotency key", async () => {
    const calls = recordFetch(2450);
    render(<LoyaltyRedemptionSelector reservationId="res-42" folioBalance={1800.55} />);

    fireEvent.click(await screen.findByText("Use points"));
    fireEvent.click(screen.getByText("Use max"));
    fireEvent.click(screen.getByText("Review credit"));
    fireEvent.click(screen.getByText("Apply 1,800 pts"));

    await waitFor(() => expect(calls.filter((call) => call.url !== "/api/account/loyalty")).toHaveLength(1));
    const post = calls.find((call) => call.url === "/api/account/loyalty/redeem")!;
    expect(post.init?.method).toBe("POST");
    expect(JSON.parse(String(post.init?.body))).toEqual({ reservationId: "res-42", points: 1800, idempotencyKey: UUID });
    fireEvent.click(await screen.findByText("Done"));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("stays hidden when the guest has no points or nothing left to pay", async () => {
    const { container } = render(<LoyaltyRedemptionSelector reservationId="res-1" folioBalance={0} />);
    await waitFor(() => expect(container.querySelector(".rw-redemption")).toBeNull());

    cleanup();
    recordFetch(0);
    const second = render(<LoyaltyRedemptionSelector reservationId="res-1" folioBalance={500} />);
    await waitFor(() => expect(second.container.querySelector(".rw-redemption")).toBeNull());
  });

  it("supports multiple eligible stays and editing the amount before committing", async () => {
    const stays = [100, 50].map((balance, index) => ({ id: "r" + index, reference: "stay-" + index,
      room: "King", checkIn: "2026-12-10", checkOut: "2026-12-11", balance }));
    const calls = vi.fn(async () => Response.json({ data: { points: 80, stays } }));
    vi.stubGlobal("fetch", calls);
    render(<RewardsRedemptionDialog onClose={vi.fn()} />);
    fireEvent.click(await screen.findByText("King · stay-0"));
    fireEvent.click(screen.getByText("Change stay"));
    fireEvent.click(screen.getByText("King · stay-1"));
    fireEvent.change(screen.getByLabelText("Choose points"), { target: { value: "30" } });
    fireEvent.click(screen.getByText("Review credit"));
    expect(screen.getByText("Apply 30 pts")).toBeTruthy();
    fireEvent.click(screen.getByText("Edit"));
    fireEvent.change(screen.getByLabelText("Points to use"), { target: { value: "50" } });
    expect(screen.getByText("₱0")).toBeTruthy();
    expect(calls).toHaveBeenCalledTimes(1);
  });

  it("withholds submission on unavailable invoices", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ data: { points: 80, stays: [] } })));
    render(<RewardsRedemptionDialog onClose={vi.fn()} />);
    expect(await screen.findByText(/No eligible bill/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Review credit" })).toBeNull();
  });

  it("prevents another submission when the outcome is uncertain", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url.endsWith("loyalty")) return Response.json({ data: { points: 80 } });
      throw new Error("Lost connection");
    }));
    render(<LoyaltyRedemptionSelector reservationId="res-1" folioBalance={40} />);
    fireEvent.click(await screen.findByText("Use points"));
    fireEvent.click(screen.getByText("Use max"));
    fireEvent.click(screen.getByText("Review credit"));
    fireEvent.click(screen.getByText("Apply 40 pts"));
    expect((await screen.findByRole("alert")).textContent).toContain("couldn’t confirm");
    expect(screen.queryByText("Apply 40 pts")).toBeNull();
  });

  it("surfaces the server refusal through the alert", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (String(url) === "/api/account/loyalty") return { ok: true, json: async () => ({ data: { points: 2450 } }) };
      return { ok: false, json: async () => ({ error: "Not enough points for that redemption." }) };
    }));
    render(<LoyaltyRedemptionSelector reservationId="res-1" folioBalance={1800} />);

    fireEvent.click(await screen.findByText("Use points"));
    fireEvent.click(screen.getByText("Use max"));
    fireEvent.click(screen.getByText("Review credit"));
    fireEvent.click(screen.getByText("Apply 1,800 pts"));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("Not enough points for that redemption.");
    expect(reload).not.toHaveBeenCalled();
  });
});
