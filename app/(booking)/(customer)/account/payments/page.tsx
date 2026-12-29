import { ReceiptText } from "lucide-react";
import Link from "next/link";
import { walletStays } from "@/components/customer/guest-folio";
import { PaymentsFolioPanel, type FolioFilters } from "@/components/customer/payments-folio-panel";
import { requireCustomerSession } from "@/lib/customer-auth";
import { emailConfigured } from "@/lib/email";
import { getRoomCatalog, hotelToday } from "@/lib/booking";
import {
  FOLIO_PAY_FILTERS,
  FOLIO_STAY_FILTERS,
  financialPaymentState,
  guestFolioAmounts,
  getCustomerFinancialSummary,
  getCustomerFolioDetails,
  reservationCategory,
  type FolioPaymentState,
  type ReservationCategory,
} from "@/lib/customer";
import { paginateTableRows } from "@/lib/table-pagination";

export default async function PaymentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await requireCustomerSession();
  const [records, raw, catalog] = await Promise.all([
    getCustomerFinancialSummary(session.user.id),
    searchParams,
    getRoomCatalog().catch(() => []),
  ]);
  // Decided once per render: whether the receipt email path has a provider.
  // When it does not, the action says so instead of failing on click.
  const emailAvailable = emailConfigured();
  const param = (key: string) => {
    const value = raw[key];
    return Array.isArray(value) ? value[0] : value;
  };
  const stay = param("stay") ?? null;
  const pay = param("pay") ?? null;
  const filters: FolioFilters = {
    stay: FOLIO_STAY_FILTERS.includes(stay as ReservationCategory) ? stay as ReservationCategory : "all",
    payment: FOLIO_PAY_FILTERS.includes(pay as FolioPaymentState) ? pay as FolioPaymentState : "all",
    query: param("q") ?? "",
  };
  const search = filters.query.trim().toLocaleLowerCase("en");
  const stayCounts = { all: 0, current: 0, upcoming: 0, past: 0, cancelled: 0 };
  const paymentCounts = { all: 0, pending: 0, due: 0, refund: 0, settled: 0, unavailable: 0 };
  const filtered: typeof records = [];
  const today = hotelToday();
  let outstanding: number | null = 0;
  let paidToDate = 0;
  let credit = 0;
  let settled = 0;
  for (const record of records) {
    const room = record.status === "checked_in" ? record.room_number ?? "" : "";
    const searchable = `${record.confirmation_number ?? record.id} ${record.room_type} ${room} ${record.status} ${record.payment_status}`;
    if (search && !searchable.toLocaleLowerCase("en").includes(search)) continue;
    const stayState = reservationCategory(record, today);
    const paymentState = financialPaymentState(record);
    const matchesStay = filters.stay === "all" || filters.stay === stayState;
    const matchesPayment = filters.payment === "all" || filters.payment === paymentState;
    if (matchesPayment) {
      stayCounts.all++;
      stayCounts[stayState]++;
    }
    if (matchesStay) {
      paymentCounts.all++;
      paymentCounts[paymentState]++;
    }
    if (matchesStay && matchesPayment) {
      const { balance, paid, credit: folioCredit } = guestFolioAmounts(record);
      outstanding = balance == null || outstanding == null ? null : outstanding + balance;
      paidToDate += paid;
      credit += folioCredit;
      if (paymentState === "settled") settled++;
      filtered.push(record);
    }
  }
  // Order before pagination so distant bookings never hide the current stay.
  const ordered = FOLIO_STAY_FILTERS.flatMap(category => {
    const group = filtered.filter(record => reservationCategory(record, today) === category);
    return category === "upcoming" ? group.reverse() : group;
  });
  const { rows, ...pagination } = paginateTableRows(ordered, Number(param("page") ?? 1), 4);
  const cards = await getCustomerFolioDetails(rows);

  return (
    <div className="customer-content--payments">
      <section className="customer-page-title">
        <h1>Payments &amp; Folio</h1>
      </section>
      {records.length === 0 ? (
        <div className="customer-empty">
          <ReceiptText />
          <h2>No folios yet</h2>
          <p>Your charges will appear after you book a stay.</p>
          <Link href="/account/find-room" className="btn btn-accent">Find a room</Link>
        </div>
      ) : (
        <PaymentsFolioPanel filters={filters} pagination={pagination} outstanding={outstanding} paidToDate={paidToDate}
          credit={credit} settled={settled} stayCounts={stayCounts} paymentCounts={paymentCounts}
          stays={walletStays(cards, emailAvailable, catalog)} />
      )}
    </div>
  );
}
