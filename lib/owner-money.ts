// Client-safe rules for Haven Money. HAVEN keeps the hotel's own records; Finance pays refunds elsewhere.
import { amountOrNull, cents, hotelDay, pesos, type Drawer, type RefundTrack } from "@/lib/cash-review";
import type { Folio } from "@/lib/folios";
import type { HotelFee } from "@/lib/hotel-operations";

export type FinanceState = "sent" | "accepted" | "paid" | "back";
export type FinanceAnswer = "accepted" | "paid" | "rejected";
export type FinanceRecord = {
  id: string; kind: "refund" | "drawer" | "day"; sourceId: string; day: string; who: string; about: string; reservationId: string;
  amount: number; difference: number | null; state: FinanceState; sentAt: string; wait: number; reference: string; note: string;
  /** What the Owner fixed before the last time this refund was sent again. */ resent?: { count: number; note: string };
  booking?: string; timeZone?: string; requestedAt?: string; updatedAt?: string;
};
export type OnlineCheck = { id: string; late: boolean; guest: string; booking: string; amount: number; at: string; needsSession: boolean; merchant?: string; transaction?: string; timeZone?: string };
export type MoneyDay = { date: string; received: number | null; refunded: number | null; rooms: number | null };
export type OpenDrawer = { id: string; who: string; openedAt: string; opening: number; received: number; refunded: number };
export type PaymentRow = { checkoutAmount?: number; channel?: string; timeZone?: string; id: string; guest: string; booking: string; at: string; method: string; purpose: string; amount: number; status: string; reference: string };
export type StatementCheck = { id: string; start: string; end: string; method: string; expected: number; settled: number; difference: number; note: string };
export type DocumentRow = { id: string; number: string; receipt: boolean; guest: string; at: string; amount: number | null };
export type OwnerMoney = {
  at: string; today: string; folios: Folio[]; drawers: Drawer[]; openDrawers: OpenDrawer[]; records: FinanceRecord[]; unsent: RefundTrack[]; priorRefunds?: RefundTrack[]; online: OnlineCheck[]; days: MoneyDay[];
  payments: PaymentRow[]; totals: { received: number; refunded: number; net: number }; checks: StatementCheck[]; documents: DocumentRow[]; fees: HotelFee[]; limit: { amount: number; version: number };
};

type Money = number | string | null;
export type MoneySource = {
  handoffs: { id: string; kind: string; source_id: string; business_date: string; amount_centavos: Money; payload: Record<string, unknown> | null; status: string; finance_reference: string | null; decision_note: string | null; created_at: string; resent_count?: number; resent_at?: string | null; resent_note?: string | null }[];
  audits: { business_date: string; snapshot: Record<string, unknown> | null }[];
  reviews: { payment_id: string; reason: string; opened_at: string }[];
  payments: { id: string; reservation_id: string | null; cash_shift_id: string | null; purpose: string; method: string | null; reference: string | null; amount: Money; status: string; verified_at: string | null; created_at: string; gateway_checkout_amount: Money; gateway_reference_id: string | null; provider_reference_id?: string | null; gateway_payment_id?: string | null; gateway_channel?: string | null }[];
  stays: { id: string; confirmation_number: string | null; guest_name: string | null }[];
  shifts: { id: string; staff_user_id: string | null; opening_amount: Money; opened_at: string }[];
  staff: { id: string; name: string | null }[];
  checks: { id: string; period_start: string; period_end: string; payment_method: string; expected_amount: Money; settled_amount: Money; variance: Money; notes: string | null }[];
  documents: { id: string; document_number: string; document_type: string; snapshot: Record<string, unknown> | null; created_at: string }[];
};

const KIND: Record<string, FinanceRecord["kind"]> = { refund_request: "refund", cash_shift: "drawer", operating_day: "day" };
const STATE: Record<string, FinanceState> = { ready_for_finance: "sent", accepted: "accepted", paid: "paid", rejected: "back" };
const text = (value: unknown) => typeof value === "string" ? value : "";
// A figure that was never saved stays null, so the screen can say so instead of showing zero.
const figure = (value: unknown) => typeof value === "number" || typeof value === "string" && value.trim() && Number.isFinite(Number(value)) ? amountOrNull(value as Money) : null;

export function buildMoney(source: MoneySource, drawers: Drawer[], refunds: RefundTrack[], today: string, zone: string): Pick<OwnerMoney, "records" | "unsent" | "priorRefunds" | "online" | "days" | "openDrawers" | "payments" | "checks" | "documents"> {
  const stays = new Map(source.stays.map(stay => [stay.id, stay])), names = new Map(source.staff.map(person => [person.id, person.name || "Staff"]));
  const drawerOf = new Map(drawers.map(drawer => [drawer.id, drawer])), refundOf = new Map(refunds.map(refund => [refund.id, refund])), paymentOf = new Map(source.payments.map(payment => [payment.id, payment]));
  const guest = (id: string | null) => ({ guest: stays.get(id ?? "")?.guest_name || "Guest", booking: stays.get(id ?? "")?.confirmation_number || id || "" });
  const records = source.handoffs.map((row): FinanceRecord => {
    const kind = KIND[row.kind], state = STATE[row.status], refund = refundOf.get(row.source_id), reservationId = text(row.payload?.reservationId), sentAt = row.resent_at ?? row.created_at;
    if (!kind || !state) throw new Error("UNKNOWN_FINANCE_RECORD");
    return {
      id: row.id, kind, sourceId: row.source_id, day: row.business_date, reservationId, amount: pesos(Number(row.amount_centavos)), difference: kind === "drawer" ? figure(row.payload?.variance) : null,
      ...(kind === "refund" && { timeZone: zone, booking: refund?.booking ?? guest(reservationId).booking, requestedAt: refund?.requestedAt,
        updatedAt: refund?.stage === state || refund?.stage === "paid" ? refund.updatedAt : undefined }),
      who: kind === "refund" ? refund?.guest ?? guest(reservationId).guest : kind === "drawer" ? drawerOf.get(row.source_id)?.who ?? "Staff" : "", about: kind === "refund" ? refund?.exception ? "Approved exception" : refund?.reason || "Hotel refund policy" : "",
      // The hotel's own payout record wins: it is what reached the folio.
      state: refund?.stage === "paid" ? "paid" : state, sentAt, wait: Math.max(Math.round((Date.parse(today) - Date.parse(hotelDay(sentAt, zone))) / 86_400_000), 0),
      reference: row.finance_reference ?? refund?.reference ?? "", note: row.decision_note ?? "", ...(row.resent_count && { resent: { count: row.resent_count, note: row.resent_note ?? "" } }),
    };
  });
  const known = new Set(records.map(record => record.sourceId));
  return {
    records: records.sort((a, b) => b.wait - a.wait || a.sentAt.localeCompare(b.sentAt)),
    // Earlier payouts may predate Finance handoffs. Keep them visible without offering a second payout.
    priorRefunds: refunds.filter(refund => refund.stage === "paid" && !known.has(refund.id)),
    unsent: refunds.filter(refund => refund.stage !== "paid" && !known.has(refund.id)),
    online: source.reviews.map((review): OnlineCheck => {
      const payment = paymentOf.get(review.payment_id);
      if (!payment) throw new Error("REVIEW_PAYMENT_MISSING");
      return { id: review.payment_id, late: review.reason === "capture_after_release", ...guest(payment.reservation_id), amount: pesos(cents(payment.gateway_checkout_amount ?? payment.amount)), at: review.opened_at, timeZone: zone, needsSession: !payment.gateway_reference_id,
        merchant: payment.provider_reference_id || undefined, transaction: payment.gateway_payment_id || undefined };
    }).sort((a, b) => Number(b.late) - Number(a.late) || a.at.localeCompare(b.at)),
    days: source.audits.map(({ business_date, snapshot }) => ({ date: business_date, received: figure(snapshot?.received), refunded: figure(snapshot?.refunds), rooms: figure(snapshot?.roomAccrual) })).sort((a, b) => b.date.localeCompare(a.date)),
    openDrawers: source.shifts.map(shift => {
      const paid = source.payments.filter(payment => payment.cash_shift_id === shift.id && payment.status === "paid");
      const add = (back: boolean) => pesos(paid.filter(payment => (payment.purpose === "refund") === back).reduce((sum, payment) => sum + cents(payment.amount), 0));
      return { id: shift.id, who: names.get(shift.staff_user_id ?? "") ?? "Staff", openedAt: shift.opened_at, opening: pesos(cents(shift.opening_amount)), received: add(false), refunded: add(true) };
    }),
    payments: source.payments.map(row => ({ id: row.id, ...guest(row.reservation_id), at: row.verified_at ?? row.created_at,
      ...(row.method?.startsWith("gateway_") && { timeZone: zone, channel: row.gateway_channel || undefined,
        checkoutAmount: row.gateway_checkout_amount == null ? undefined : pesos(cents(row.gateway_checkout_amount)) }),
      method: row.method ?? "", purpose: row.purpose, amount: pesos(cents(row.amount)), status: row.status, reference: row.reference ?? "" })).sort((a, b) => b.at.localeCompare(a.at)),
    checks: source.checks.map(row => ({ id: row.id, start: row.period_start, end: row.period_end, method: row.payment_method, expected: pesos(cents(row.expected_amount)), settled: pesos(cents(row.settled_amount)), difference: pesos(cents(row.variance)), note: row.notes ?? "" })),
    documents: source.documents.map(({ snapshot, ...row }) => {
      const receipt = row.document_type === "receipt", payment = Array.isArray(snapshot?.payments) ? snapshot.payments[0] as Record<string, unknown> | undefined : undefined;
      return { id: row.id, number: row.document_number, receipt, guest: text(snapshot?.guestName) || "Guest", at: row.created_at, amount: figure(receipt ? payment?.amount : snapshot?.folioAmount) };
    }),
  };
}

export const FINANCE_STATE: Record<FinanceState, string> = { sent: "Sent to Finance", accepted: "Accepted by Finance", paid: "Paid by Finance", back: "Returned by Finance" };
/** A returned refund can only go through the separate correction and resend flow. */
export const answersFor = ({ kind, state }: FinanceRecord): FinanceAnswer[] =>
  kind === "refund" ? state === "sent" ? ["accepted", "paid", "rejected"] : state === "accepted" ? ["paid", "rejected"] : [] : state === "sent" ? ["accepted", "rejected"] : [];
export const canResend = (record: FinanceRecord) => record.kind === "refund" && record.state === "back";
export const withFinance = (record: FinanceRecord) => record.kind === "refund" && (record.state === "sent" || record.state === "accepted");
export const addUpMoney = (rows: { amount: number }[]) => pesos(rows.reduce((sum, row) => sum + cents(row.amount), 0));

/** Extra money a guest paid, unless a refund for all of it is already on its way or came back. */
export function extraPaid(folios: Folio[], records: FinanceRecord[]) {
  const refunding = new Map<string, number>();
  for (const record of records) if (record.kind === "refund" && record.state !== "paid") refunding.set(record.reservationId, (refunding.get(record.reservationId) ?? 0) + cents(record.amount));
  return folios.filter(folio => folio.credit > 0 && cents(folio.credit) > (refunding.get(folio.reservationId) ?? 0));
}

export const STATEMENT_METHODS: [string, string][] = [["cash", "Cash"], ["card", "Card"], ["bank_transfer", "Bank transfer"], ["gcash", "GCash"], ["gateway_xendit", "Xendit"]];
const METHOD: Record<string, string> = { ...Object.fromEntries(STATEMENT_METHODS), gateway_paymongo: "PayMongo", manual_gcash: "GCash", manual_bank_transfer: "Bank transfer", noncash: "Not cash" };
export const words = (value: string) => value.replaceAll("_", " ").replace(/^./, first => first.toUpperCase());
export const methodName = (method: string) => METHOD[method.toLowerCase()] ?? (method ? words(method) : "Method not saved");
