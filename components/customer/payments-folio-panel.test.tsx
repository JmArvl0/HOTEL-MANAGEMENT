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
  children: <article>Current folio page</article>,
};

describe("PaymentsFolioPanel", () => {
  it("is mounted after the page hero so the full hierarchy starts with the banner", () => {
    const page = readFileSync(join(process.cwd(), "app/(booking)/(customer)/account/payments/page.tsx"), "utf8");
    expect(page.indexOf('className="customer-page-title"')).toBeGreaterThan(-1);
    expect(page.indexOf('className="customer-page-title"')).toBeLessThan(page.lastIndexOf("<PaymentsFolioPanel"));
  });

  it("keeps a compact aggregate and filters ahead of multiple stays", () => {
    const { container } = render(<PaymentsFolioPanel {...props} />);
    const summary = container.querySelector('[aria-label="Financial summary"]')!;
    const toolbar = container.querySelector(".haven-data-toolbar")!;
    const list = screen.getByRole("article");
    expect(summary.compareDocumentPosition(toolbar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(toolbar.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(toolbar.classList.contains("filters-compact")).toBe(true);
    expect(screen.getByText("12 stay records")).toBeTruthy();
    expect(screen.getByText("₱4,060.00")).toBeTruthy();
    expect(screen.getByText("₱10,210.00")).toBeTruthy();
    expect(screen.getByText("₱320.00")).toBeTruthy();
    expect(screen.getByText("Current folio page")).toBeTruthy();
  });

  it("keeps unavailable totals distinct and opens settled stays from the matching overview", () => {
    render(<PaymentsFolioPanel {...props} outstanding={null} filters={{ stay: "past", payment: "all", query: "QA" }} />);
    expect(screen.getByText("Unavailable")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Settled.*10/ }));
    expect(replace).toHaveBeenCalledWith("/account/payments?stay=past&pay=settled&q=QA", { scroll: false });
  });

  it("leads with the bill for one stay and discloses the filters on demand", () => {
    render(<PaymentsFolioPanel {...props} pagination={{ page: 1, pageCount: 1, start: 1, end: 1, total: 1 }} />);
    expect(screen.queryByLabelText("Financial summary")).toBeNull();
    expect(screen.queryByRole("button", { name: "Stay status" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Filters" }));
    expect(screen.getByRole("button", { name: "Stay status" })).toBeTruthy();
  });

  it("does not announce a settlement or display invented totals for a search with no matches", () => {
    render(<PaymentsFolioPanel {...props} outstanding={0} paidToDate={0} filters={{ ...props.filters, query: "missing" }}
      pagination={{ page: 1, pageCount: 1, start: 0, end: 0, total: 0 }} />);
    expect(screen.getByText("No folios match these filters")).toBeTruthy();
    expect(screen.queryByText(/settled|₱0/i, { selector: "span, strong" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show all folios" }));
    expect(replace).toHaveBeenCalledWith("/account/payments", { scroll: false });
  });

  it("changes the filter URL and resets the page", () => {
    render(<PaymentsFolioPanel {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "Stay status" }));
    fireEvent.click(screen.getByRole("option", { name: "Upcoming Stays (1)" }));
    expect(replace).toHaveBeenCalledWith("/account/payments?stay=upcoming", { scroll: false });
  });

  it("keeps filters on the next page and clears them together", () => {
    render(<PaymentsFolioPanel {...props} filters={{ stay: "past", payment: "settled", query: "QA-12" }} />);
    fireEvent.click(screen.getByRole("button", { name: "Next page of folios" }));
    expect(replace).toHaveBeenLastCalledWith("/account/payments?stay=past&pay=settled&q=QA-12&page=3", { scroll: false });
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(replace).toHaveBeenLastCalledWith("/account/payments", { scroll: false });
  });
});
