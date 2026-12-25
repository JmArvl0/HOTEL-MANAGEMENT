// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import LoyaltyCardPanel from "./loyalty-card-panel";

const response = {
  data: {
    points: 150,
    tier: "silver",
    tierLabel: "Silver",
    lifetimeSpend: 10000,
    nextTier: "gold",
    nextTierLabel: "Gold",
    spendToNext: 10000,
    progress: 0.5,
    ledger: [
      { id: "txn-1", points: 150, transaction_type: "earned", notes: "Completed stay", reservation_id: "HVN-260921", created_at: "2026-09-22T08:00:00.000Z" },
    ],
  },
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("LoyaltyCardPanel", () => {
  it("renders stable loading geometry before the rewards response arrives", () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => undefined)));
    const { container } = render(<LoyaltyCardPanel />);
    expect(container.querySelector(".loyalty-summary-loading .haven-skeleton")).toBeTruthy();
    expect(screen.getByLabelText("Loading loyalty rewards").getAttribute("aria-busy")).toBe("true");
  });

  it("puts the active tier, discount and accessible progress before the ledger", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => response }));
    render(<LoyaltyCardPanel />);

    const summary = await screen.findByLabelText("Rewards summary");
    expect(summary.textContent).toContain("Off your next checkout₱150150 points. Each point is worth ₱1.");
    expect(summary.textContent).toContain("Silver member. Spend ₱10,000 more to reach Gold.");
    expect(screen.getByRole("progressbar", { name: "Progress to Gold" }).getAttribute("aria-valuenow")).toBe("50");
    expect(screen.getByText("HVN-260921")).toBeTruthy();
    expect(screen.getByText("+150").classList.contains("points-positive")).toBe(true);
    expect(screen.queryByRole("navigation", { name: "transactions pagination" })).toBeNull();
  });

  it("pages through points history with named controls and announces the visible range", async () => {
    const ledger = Array.from({ length: 9 }, (_, index) => ({
      ...response.data.ledger[0],
      id: `txn-${index + 1}`,
      reservation_id: `HVN-${index + 1}`,
    }));
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ data: { ...response.data, ledger } })));
    render(<LoyaltyCardPanel />);

    const pagination = await screen.findByRole("navigation", { name: "transactions pagination" });
    const range = pagination.querySelector('[aria-live="polite"]');
    const previous = screen.getByRole("button", { name: "Previous page of transactions" });
    const next = screen.getByRole("button", { name: "Next page of transactions" });
    expect(range?.textContent).toBe("Showing 1–8 of 9 transactions");
    expect(previous.hasAttribute("disabled")).toBe(true);
    expect(screen.queryByText("HVN-9")).toBeNull();

    fireEvent.click(next);
    expect(range?.textContent).toBe("Showing 9–9 of 9 transactions");
    expect(next.hasAttribute("disabled")).toBe(true);
    expect(screen.getByText("HVN-9")).toBeTruthy();
    expect(screen.queryByText("HVN-8")).toBeNull();

    fireEvent.click(previous);
    expect(screen.getByText("HVN-8")).toBeTruthy();
    expect(screen.queryByText("HVN-9")).toBeNull();
  });

  it("shows what a stay would earn, and when it moves the guest up", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(response)));
    render(<LoyaltyCardPanel />);
    const spend = await screen.findByLabelText(/If I spend/);
    fireEvent.change(spend, { target: { value: "5000" } });
    expect(screen.getByText("+50 points")).toBeTruthy();
    expect(screen.getByText("₱5,000 more after that and you reach Gold.")).toBeTruthy();
    fireEvent.change(spend, { target: { value: "10000" } });
    expect(screen.getByText(/moves you to Gold\. Every stay after it earns 1\.25 times/)).toBeTruthy();
  });

  it("explains each change in plain words with the points left after it", async () => {
    const ledger = [
      { id: "3", points: -50, transaction_type: "redeemed", notes: "Redeemed 50 pts = PHP 50 folio credit", reservation_id: "HVN-2", created_at: "2026-10-22T08:00:00.000Z" },
      { id: "2", points: 25, transaction_type: "adjusted", notes: "Sorry about the noise", reservation_id: null, created_at: "2026-10-01T08:00:00.000Z" },
      { ...response.data.ledger[0], points: 175 },
    ];
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ data: { ...response.data, ledger } })));
    render(<LoyaltyCardPanel />);
    await screen.findByRole("table");
    expect(screen.getAllByRole("row").slice(1).map(row => row.textContent)).toEqual([
      "Oct 22, 2026Used on your billBooking HVN-2−50150 left", "Oct 1, 2026Sorry about the noise+25200 left", "Sep 22, 2026Completed stayBooking HVN-260921+175175 left"]);
  });

  it("names no benefit the hotel has not confirmed", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(response)));
    const { container } = render(<LoyaltyCardPanel />);
    await screen.findByLabelText("Rewards summary");
    expect(container.textContent).not.toMatch(/lounge|beverage|upgrade|digital key|rate guarantee|priority/i);
  });

  it("reports the highest tier without promising another milestone", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({
      data: { ...response.data, tier: "platinum", lifetimeSpend: 60000, points: 1 },
    })));
    render(<LoyaltyCardPanel />);
    const summary = await screen.findByLabelText("Rewards summary");
    expect(summary.textContent).toContain("Platinum member");
    expect(summary.textContent).toContain("highest tier");
    expect(summary.textContent).toContain("1 point");
    expect(summary.textContent).not.toContain("1 points");
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("100");
  });

  it("renders a guided empty state when no point activity exists", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ data: { ...response.data, ledger: [] } }),
    }));
    render(<LoyaltyCardPanel />);

    expect(await screen.findByText("Your points story starts after checkout")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("offers a retry action after an API failure", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: false, json: async () => ({ error: "Service unavailable." }) })
      .mockResolvedValueOnce({ ok: true, json: async () => response });
    vi.stubGlobal("fetch", fetchMock);
    render(<LoyaltyCardPanel />);

    const retry = await screen.findByRole("button", { name: "Try again" });
    fireEvent.click(retry);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect((await screen.findByLabelText("Rewards summary")).textContent).toContain("150 points");
  });
});
