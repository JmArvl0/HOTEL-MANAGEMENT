import { ReceiptText } from "lucide-react";
import { FolioCard } from "@/components/customer/guest-folio";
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
  for (const record of records) {
    const searchable = `${record.confirmation_number ?? record.id} ${record.room_type} ${record.status} ${record.payment_status}`;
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
      const { balance, paid } = guestFolioAmounts(record);
      outstanding = balance == null || outstanding == null ? null : outstanding + balance;
      paidToDate += paid;
      filtered.push(record);
    }
  }
  const { rows, ...pagination } = paginateTableRows(filtered, Number(param("page") ?? 1), 4);
  const cards = await getCustomerFolioDetails(rows);

  return (
    <div className="customer-content--payments">
      <section className="customer-page-title">
        <h1>Payments &amp; folio</h1>
        <p className="guest-finance-description">Stay totals, verified payments, remaining balances and refunds.</p>
      </section>
      {records.length === 0 ? (
        <div className="customer-empty">
          <ReceiptText />
          <h2>No financial records yet</h2>
          <p>Folios appear after a reservation is created.</p>
        </div>
      ) : (
        <PaymentsFolioPanel filters={filters} pagination={pagination} outstanding={outstanding} paidToDate={paidToDate} stayCounts={stayCounts} paymentCounts={paymentCounts}>
          {cards.map((record) => <FolioCard key={record.id} record={record} emailAvailable={emailAvailable} photos={catalog.find(room => room.name === record.room_type)?.photos} />)}
        </PaymentsFolioPanel>
      )}
    </div>
  );
}
