// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PaymentsFolioPanel } from "./payments-folio-panel";

const replace = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  usePathname: () => "/account/payments",
}));

afterEach(() => {
  cleanup();
  replace.mockClear();
});

const props = {
  filters: { stay: "all", payment: "all", query: "" } as const,
  stayCounts: { all: 12, current: 1, upcoming: 1, past: 9, cancelled: 1 },
  paymentCounts: { all: 12, pending: 0, due: 1, refund: 1, settled: 10, unavailable: 0 },
  pagination: { page: 2, pageCount: 3, start: 5, end: 8, total: 12 },
  outstanding: 4060,
  paidToDate: 10210,
  credit: 320,
  settled: 10,
  stays: [
    { id: "stay1", title: "Deluxe King", dates: "Dec 20 – 22", reference: "HVN-0001", amount: "₱300",
      state: "due" as const, status: "Balance due", thumbnail: null, detail: <article>Current folio page</article> },
    { id: "stay2", title: "Garden Twin", dates: "Dec 21 – 23", reference: "HVN-0002", amount: "₱0",
      state: "settled" as const, status: "Settled", thumbnail: null, detail: <article>Garden bill</article> },
  ],
};

describe("PaymentsFolioPanel", () => {
  it("is mounted after the guest heading", () => {
    const page = readFileSync(join(process.cwd(), "app/(booking)/(customer)/account/payments/page.tsx"), "utf8");
    expect(page.indexOf('className="customer-page-title"')).toBeGreaterThan(-1);
    expect(page.indexOf('className="customer-page-title"')).toBeLessThan(page.lastIndexOf("<PaymentsFolioPanel"));
  });

  it("shows one bill, with scoped totals and filters available in the picker", () => {
    render(<PaymentsFolioPanel {...props} />);
    expect(screen.queryByLabelText("Financial summary")).toBeNull();
    expect(screen.getByText("Current folio page")).toBeTruthy();
    expect(screen.queryByText("Garden bill")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "All folios" }));
    expect(screen.getByRole("dialog", { name: "Your folios" })).toBeTruthy();
    expect(screen.getByText("₱4,060")).toBeTruthy();
    expect(screen.getByText("₱10,210")).toBeTruthy();
    expect(screen.getByText("₱320")).toBeTruthy();
    expect(screen.getByRole("searchbox", { name: "Search folios" })).toBeTruthy();
  });

  it("returns keyboard focus to the new stay after picking by reference", () => {
    render(<PaymentsFolioPanel {...props} />);
    fireEvent.click(screen.getByRole("button", { name: /Deluxe King/ }));
    fireEvent.click(screen.getByRole("button", { name: /Garden Twin.*HVN-0002/ }));
    expect(screen.getByText("Garden bill")).toBeTruthy();
    expect(screen.queryByText("Current folio page")).toBeNull();
    const selected = screen.getByRole("button", { name: /Garden Twin/ });
    expect(document.activeElement).toBe(selected);
    fireEvent.click(selected);
    expect(screen.getByRole("button", { name: /HVN-0002/ }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(document.activeElement).toBe(selected);
  });

  it("keeps unavailable totals distinct and opens settled stays from the matching overview", () => {
    render(<PaymentsFolioPanel {...props} outstanding={null} filters={{ stay: "past", payment: "all", query: "QA" }} />);
    fireEvent.click(screen.getByRole("button", { name: "All folios" }));
    expect(screen.getByText("Unavailable")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Settled.*10/ }));
    expect(replace).toHaveBeenCalledWith("/account/payments?stay=past&pay=settled&q=QA", { scroll: false });
  });

  it("leads with the bill for one stay and discloses the filters on demand", () => {
    render(<PaymentsFolioPanel {...props} pagination={{ page: 1, pageCount: 1, start: 1, end: 1, total: 1 }} />);
    expect(screen.queryByLabelText("Financial summary")).toBeNull();
    expect(screen.queryByRole("button", { name: "Stay status" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "All folios" }));
    expect(screen.getByRole("button", { name: "Stay status" })).toBeTruthy();
  });

  it("does not announce a settlement or display invented totals for a search with no matches", () => {
    render(<PaymentsFolioPanel {...props} outstanding={0} paidToDate={0} filters={{ ...props.filters, query: "missing" }}
      stays={[]} pagination={{ page: 1, pageCount: 1, start: 0, end: 0, total: 0 }} />);
    expect(screen.getByText("No folios match these filters")).toBeTruthy();
    expect(screen.queryByText(/settled|₱0/i, { selector: "span, strong" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show all folios" }));
    expect(replace).toHaveBeenCalledWith("/account/payments", { scroll: false });
  });

  it("changes the filter URL and resets the page", () => {
    render(<PaymentsFolioPanel {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "All folios" }));
    fireEvent.click(screen.getByRole("button", { name: "Stay status" }));
    fireEvent.click(screen.getByRole("option", { name: "Upcoming Stays (1)" }));
    expect(replace).toHaveBeenCalledWith("/account/payments?stay=upcoming", { scroll: false });
  });

  it("keeps filters on the next page and clears them together", () => {
    render(<PaymentsFolioPanel {...props} filters={{ stay: "past", payment: "settled", query: "QA-12" }} />);
    fireEvent.click(screen.getByRole("button", { name: "All folios" }));
    fireEvent.click(screen.getByRole("button", { name: "Next page of folios" }));
    expect(replace).toHaveBeenLastCalledWith("/account/payments?stay=past&pay=settled&q=QA-12&page=3", { scroll: false });
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(replace).toHaveBeenLastCalledWith("/account/payments", { scroll: false });
  });
});
