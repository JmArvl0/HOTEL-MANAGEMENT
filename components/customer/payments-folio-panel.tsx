"use client";

import { useRef, useState, useTransition, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ChevronDown, ChevronRight, SlidersHorizontal, X } from "lucide-react";
import { HavenSearchInput, HavenSelect } from "@/components/ui";
import { TablePagination } from "@/components/ui/table-pagination";
import { Modal } from "@/components/ui/Modal";
import { formatPeso } from "@/lib/format";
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

// Only rendered details for this page and guest-visible directory fields cross
// the server boundary. Invoice data and policy snapshots stay on the server.
export type WalletStay = {
  id: string;
  title: string;
  dates: string;
  reference: string;
  amount: string | null;
  state: FolioPaymentState | "credit";
  status: string;
  thumbnail: ReactNode;
  detail: ReactNode;
};

export function PaymentsFolioPanel({ filters, stayCounts, paymentCounts, pagination, outstanding, paidToDate, credit, settled, stays }: {
  filters: FolioFilters;
  stayCounts: Record<FolioFilters["stay"], number>;
  paymentCounts: Record<FolioFilters["payment"], number>;
  pagination: { page: number; pageCount: number; start: number; end: number; total: number };
  outstanding: number | null;
  paidToDate: number;
  credit: number;
  settled: number;
  stays: WalletStay[];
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
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const current = stays.find(stay => stay.id === selected) ?? stays[0];
  const trigger = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef<HTMLButtonElement>(null);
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
      <div className="wallet-bar">
        {current && <button type="button" ref={trigger} className="wallet-current" aria-haspopup="dialog"
          onClick={event => { returnFocus.current = event.currentTarget; setOpen(true); }}>
          {current.thumbnail}
          <span><b>{current.title}</b><small>{current.dates}</small></span>
          <ChevronDown size={17} aria-hidden="true" />
        </button>}
        <button type="button" className="wallet-all" aria-haspopup="dialog"
          onClick={event => { returnFocus.current = event.currentTarget; setOpen(true); }}>
          <SlidersHorizontal size={16} aria-hidden="true" />All folios
        </button>
      </div>
      <div className="wallet-results" aria-busy={pending}>
        {current ? current.detail : (
          <div className="customer-empty">
            <h2>No folios match these filters</h2>
            <button className="btn btn-soft" type="button" onClick={clearFilters}>Show all folios</button>
          </div>
        )}
      </div>
      <Modal title="Your folios" size="md" isOpen={open} onClose={() => setOpen(false)}
        className="wallet-dialog" confirmDiscard={false} returnFocusRef={returnFocus}>
        <div className="wallet-picker">
          <HavenSearchInput value={active.query} onValueChange={query => navigate({ ...active, query })}
            label="Search folios" placeholder="Room or booking reference" variant="customer" />
          <div className="wallet-filters">
            <HavenSelect value={active.stay} onChange={stay => navigate({ ...active, stay: stay as FolioFilters["stay"] })}
              ariaLabel="Stay status" options={stayOptions} />
            <HavenSelect value={active.payment} onChange={payment => navigate({ ...active, payment: payment as FolioFilters["payment"] })}
              ariaLabel="Payment status" options={paymentOptions} />
          </div>
          {hasActiveFilters && <button type="button" className="wallet-link" onClick={clearFilters}>
            <X size={15} aria-hidden="true" />Clear filters
          </button>}
          <div aria-live="polite" aria-busy={pending}>
            {total > 1 && <section className="wallet-aggregate" aria-label="Financial summary">
              <span>Balance<b>{outstanding == null ? "Unavailable" : formatPeso(outstanding)}</b></span>
              <span>Paid<b>{formatPeso(paidToDate)}</b></span>
              {credit > 0 && <span>Credit<b>{formatPeso(credit)}</b></span>}
              <button type="button" className="wallet-link" disabled={!settled || active.payment === "settled" || pending}
                onClick={() => navigate({ ...active, payment: "settled" })}>Settled ({settled})</button>
            </section>}
            {stays.length === 0 && <p role="status">No matches. Try another room or reference.</p>}
            {stays.map(stay => <button type="button" key={stay.id} className="wallet-stay"
              aria-pressed={current?.id === stay.id} disabled={pending}
              onClick={() => {
                returnFocus.current = trigger.current;
                setSelected(stay.id);
                setOpen(false);
              }}>
              {stay.thumbnail}
              <span><b>{stay.title}</b><small>{stay.dates} · {stay.reference}</small></span>
              <span data-state={stay.state}><b>{stay.amount}</b><small>{stay.status}</small></span>
              <ChevronRight size={16} aria-hidden="true" />
            </button>)}
            {pagination.pageCount > 1 && <TablePagination {...pagination} onPageChange={page => navigate(active, page)} noun="folios" />}
          </div>
        </div>
      </Modal>
    </>
  );
}
