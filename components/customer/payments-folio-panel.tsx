"use client";

import { useId, useState, useTransition, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { SlidersHorizontal, X } from "lucide-react";
import { HavenDataToolbar, HavenSearchInput, HavenSelect } from "@/components/ui";
import { TablePagination } from "@/components/ui/table-pagination";
import { BillingOverview } from "@/components/folios/billing-overview";
import type { FolioPaymentState, ReservationCategory } from "@/lib/customer";

const STAY_LABELS: Record<ReservationCategory, string> = {
  current: "Current Stay",
  upcoming: "Upcoming Stays",
  past: "Past Stays",
  cancelled: "Cancelled",
};

const PAYMENT_LABELS: Record<FolioPaymentState, string> = {
  pending: "Pending payment",
  unavailable: "Balance unavailable",
  due: "Balance Due",
  refund: "Refunds",
  settled: "Settled",
};

export type FolioFilters = {
  stay: ReservationCategory | "all";
  payment: FolioPaymentState | "all";
  query: string;
};

export function PaymentsFolioPanel({ filters, stayCounts, paymentCounts, pagination, outstanding, paidToDate, credit, settled, children }: {
  filters: FolioFilters;
  stayCounts: Record<FolioFilters["stay"], number>;
  paymentCounts: Record<FolioFilters["payment"], number>;
  pagination: { page: number; pageCount: number; start: number; end: number; total: number };
  outstanding: number | null;
  paidToDate: number;
  credit: number;
  settled: number;
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const [active, setActive] = useState(filters);
  const [previousFilters, setPreviousFilters] = useState(filters);
  if (previousFilters !== filters) {
    setPreviousFilters(filters);
    setActive(filters);
  }
  const hasActiveFilters = filters.stay !== "all" || filters.payment !== "all" || Boolean(filters.query);
  const total = pagination.total;
  const filterId = useId();
  const [showFilters, setShowFilters] = useState(total > 1 && !hasActiveFilters);
  const selected = [
    filters.query,
    filters.stay !== "all" && STAY_LABELS[filters.stay],
    filters.payment !== "all" && PAYMENT_LABELS[filters.payment],
  ].filter(Boolean).join(" · ");

  const navigate = (next: FolioFilters, page = 1) => {
    const params = new URLSearchParams();
    if (next.stay !== "all") params.set("stay", next.stay);
    if (next.payment !== "all") params.set("pay", next.payment);
    if (next.query.trim()) params.set("q", next.query.trim());
    if (page > 1) params.set("page", String(page));
    const suffix = params.toString();
    setActive(next);
    startTransition(() => {
      router.replace(suffix ? `${pathname}?${suffix}` : pathname, { scroll: false });
    });
  };
  const clearFilters = () => navigate({ stay: "all", payment: "all", query: "" });
  const stayOptions = [
    { value: "all", label: `All stays (${stayCounts.all})` },
    ...Object.entries(STAY_LABELS).map(([value, label]) => ({ value, label: `${label} (${stayCounts[value as ReservationCategory]})` })),
  ];
  const paymentOptions = [
    { value: "all", label: `All payments (${paymentCounts.all})` },
    ...Object.entries(PAYMENT_LABELS).map(([value, label]) => ({ value, label: `${label} (${paymentCounts[value as FolioPaymentState]})` })),
  ];

  return (
    <>
      <button
        className="guest-bill-filters btn btn-soft"
        type="button"
        aria-expanded={showFilters}
        aria-controls={filterId}
        onClick={() => setShowFilters(value => !value)}
      >
        <SlidersHorizontal size={16} aria-hidden="true" />Filters
      </button>
      {total > 1 && (
        <div className="guest-bill-totals" role="region" aria-label="Financial summary" aria-live="polite" aria-atomic="true">
          <BillingOverview guest count={total} amount={outstanding} paid={paidToDate} credit={credit} settled={settled}
            scope={total + (hasActiveFilters ? " matching stays" : " stay records")}
            onSettled={settled > 0 && active.payment !== "settled" ? () => navigate({ ...active, payment: "settled" }) : undefined} />
        </div>
      )}
      <div className="guest-bill-toolbar" id={filterId} hidden={!showFilters}>
        <HavenDataToolbar
          variant="customer"
          label="Filter payment and folio records"
          filtersLayout="compact"
          search={<HavenSearchInput value={active.query} onValueChange={(query) => navigate({ ...active, query })} label="Search folios" placeholder="Booking reference or room" variant="customer" />}
          advancedFilters={
            <>
              <div className="haven-filter folio-filter-control">
                <HavenSelect value={active.stay} onChange={(stay) => navigate({ ...active, stay: stay as FolioFilters["stay"] })} ariaLabel="Stay status" options={stayOptions} />
              </div>
              <div className="haven-filter folio-filter-control">
                <HavenSelect value={active.payment} onChange={(payment) => navigate({ ...active, payment: payment as FolioFilters["payment"] })} ariaLabel="Payment status" options={paymentOptions} />
              </div>
            </>
          }
        />
      </div>
      {hasActiveFilters && (
        <div className="guest-bill-selection">
          <span>{selected}</span>
          <button type="button" onClick={clearFilters}><X size={14} aria-hidden="true" />Clear filters</button>
        </div>
      )}
      <div className="guest-bill-results" aria-busy={pending}>
        {total === 0 ? (
          <div className="customer-empty folio-empty">
            <h2>No folios match these filters</h2>
            <p>Try another stay status, payment state, or booking reference.</p>
            <button className="btn btn-soft" type="button" onClick={clearFilters}>Show all folios</button>
          </div>
        ) : (
          <>
            {children}
            {pagination.pageCount > 1 && (
              <div className="reservation-history-footer folio-footer">
                <TablePagination {...pagination} onPageChange={(page) => navigate(active, page)} noun="folios" />
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}
