// @vitest-environment jsdom
import { cleanup, within, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
    expect(summary.textContent).toContain("Toward your bill₱150150 points");
    expect(summary.textContent).toContain("Silver member₱10,000 to Gold");
    expect(screen.getByRole("progressbar", { name: "Progress to Gold" }).getAttribute("aria-valuenow")).toBe("50");
    expect(screen.getByText("+150 pts").classList.contains("rw-plus")).toBe(true);
    expect(screen.queryByText("HVN-260921")).toBeNull();
    fireEvent.click(screen.getByText("Completed stay"));
    expect(screen.getByText("HVN-260921")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Stay details" }).getAttribute("href")).toBe("/my-reservations/HVN-260921");
    expect(screen.queryByRole("navigation", { name: "transactions pagination" })).toBeNull();
  });

  it("pages through points history with named controls and announces the visible range", async () => {
    const ledger = Array.from({ length: 5 }, (_, index) => ({
      ...response.data.ledger[0],
      id: `txn-${index + 1}`,
      points: index + 1,
      reservation_id: `HVN-${index + 1}`,
    }));
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ data: { ...response.data, ledger } })));
    render(<LoyaltyCardPanel />);

    const pagination = await screen.findByRole("navigation", { name: "transactions pagination" });
    const range = pagination.querySelector('[aria-live="polite"]');
    const previous = screen.getByRole("button", { name: "Previous page of transactions" });
    const next = screen.getByRole("button", { name: "Next page of transactions" });
    expect(range?.textContent).toBe("Showing 1–4 of 5 transactions");
    expect(previous.hasAttribute("disabled")).toBe(true);
    expect(screen.queryByText("+5 pts")).toBeNull();

    fireEvent.click(next);
    expect(range?.textContent).toBe("Showing 5–5 of 5 transactions");
    expect(next.hasAttribute("disabled")).toBe(true);
    expect(screen.getByText("+5 pts")).toBeTruthy();
    expect(screen.queryByText("+4 pts")).toBeNull();

    fireEvent.click(previous);
    expect(screen.getByText("+4 pts")).toBeTruthy();
    expect(screen.queryByText("+5 pts")).toBeNull();
  });

  it("shows what a stay would earn, and when it moves the guest up", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(response)));
    render(<LoyaltyCardPanel />);
    const spend = await screen.findByLabelText(/Stay amount/);
    fireEvent.change(spend, { target: { value: "5000" } });
    expect(screen.getByText("+50 points")).toBeTruthy();
    expect(screen.getByText("₱5,000 more to reach Gold after this stay.")).toBeTruthy();
    fireEvent.change(spend, { target: { value: "10000" } });
    expect(screen.getByText(/reach Gold\. Future stays earn 1\.25×/)).toBeTruthy();
  });

  it("explains each change in plain words with the points left after it", async () => {
    const ledger = [
      { id: "3", points: -50, transaction_type: "redeemed", notes: "Redeemed 50 pts = PHP 50 folio credit", reservation_id: "HVN-2", created_at: "2026-10-22T08:00:00.000Z" },
      { id: "2", points: 25, transaction_type: "adjusted", notes: "Sorry about the noise", reservation_id: null, created_at: "2026-10-01T08:00:00.000Z" },
      { ...response.data.ledger[0], points: 175 },
    ];
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ data: { ...response.data, ledger } })));
    render(<LoyaltyCardPanel />);
    await screen.findByText("Used on your bill");
    const rows = within(screen.getByRole("region", { name: "Points history" }));
    expect(rows.getByRole("button", { name: /Used on your bill.*−50 pts.*150 left/ })).toBeTruthy();
    expect(rows.getByRole("button", { name: /Hotel adjustment.*25 pts.*200 left/ })).toBeTruthy();
    expect(rows.getByRole("button", { name: /Completed stay.*175 pts.*175 left/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Other" }));
    expect(rows.queryByText("Completed stay")).toBeNull();
    fireEvent.click(rows.getByText("Hotel adjustment"));
    expect(screen.getByText("Sorry about the noise")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    fireEvent.change(screen.getByLabelText("Search activity"), { target: { value: "unknown" } });
    fireEvent.click(screen.getByText("Show all activity"));
    fireEvent.change(screen.getByLabelText("Search activity"), { target: { value: "HVN-260921" } });
    expect(rows.getByText("Completed stay")).toBeTruthy();
    expect(rows.queryByText("Hotel adjustment")).toBeNull();
  });

  it("compares the actual tier thresholds without changing membership", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(response)));
    render(<LoyaltyCardPanel guestName="Guest Name" />);
    fireEvent.click(await screen.findByText("Guest Name"));
    fireEvent.click(screen.getByRole("button", { name: "Platinum" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText("₱50,000 in stays")).toBeTruthy();
    expect(dialog.getByText("150 points")).toBeTruthy();
    expect(dialog.getByText("₱40,000 to go")).toBeTruthy();
    fireEvent.click(dialog.getByRole("button", { name: "Done" }));
    expect(screen.getByText("Silver member")).toBeTruthy();
  });

  it("uses Manila month boundaries and restores history when a month is cleared", async () => {
    const ledger = [
      { ...response.data.ledger[0], points: 50, created_at: "2090-01-31T16:00:00.000Z" },
      { ...response.data.ledger[0], id: "old", points: 100, created_at: "2090-01-31T15:59:00.000Z" },
    ];
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ data: { ...response.data, ledger } })));
    render(<LoyaltyCardPanel />);
    fireEvent.click(await screen.findByRole("button", { name: "Jan 2090 · 100 points" }));
    expect(screen.getByText("+100 pts")).toBeTruthy();
    expect(screen.queryByText("+50 pts")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Clear month" }));
    expect(screen.getByText("+50 pts")).toBeTruthy();
  });

  it("leaves unverifiable months blank when the ledger is truncated", async () => {
    const ledger = Array.from({ length: 100 }, (_, i) => ({
      ...response.data.ledger[0], id: String(i), points: 1, created_at: "2090-02-02T00:00:00Z",
    }));
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ data: { ...response.data, ledger } })));
    render(<LoyaltyCardPanel />);
    expect((await screen.findByRole("button", { name: "Jan 2090 · Balance unavailable" })).hasAttribute("disabled")).toBe(true);
    expect(screen.getByText(/Partial history/)).toBeTruthy();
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

    expect(await screen.findByText("Your first completed stay will appear here.")).toBeTruthy();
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
