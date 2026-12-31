// Client-safe rules for Haven Cash Review. The database functions stay the authority for every amount.

export type ReviewDay = "today" | "yesterday" | "earlier";
export type Drawer = {
  id: string; who: string; day: ReviewDay; openedAt: string; closedAt: string; opening: number; received: number; refunded: number; other: number;
  expected: number | null; counted: number | null; difference: number | null; reviewed: boolean; recent: boolean; cashierNote: string; reviewNote: string; reviewer: string;
};
export type LooseCash = { id: string; guest: string; booking: string; reference: string; at: string; amount: number; refund: boolean; note: string; version: number };
export type RefundStage = "back" | "unsent" | "sent" | "accepted" | "paid";
export type RefundTrack = { timeZone?: string; id: string; guest: string; booking: string; amount: number; stage: RefundStage; at: string; requestedAt?: string; sentAt?: string; updatedAt?: string; reason: string; exception: boolean; reference: string; note: string; recent: boolean };
export type CashReview = { assigned: boolean; drawers: Drawer[]; loose: LooseCash[]; refunds: RefundTrack[] };

type Money = number | string | null;
type Stay = { id: string; confirmation_number: string | null; guest_name: string | null };
export type CashReviewSource = {
  shifts: { id: string; staff_user_id: string | null; opening_amount: Money; status: string; opened_at: string; closed_at: string | null; expected_cash: Money; actual_cash: Money; variance: Money; close_notes: string | null; reconciled_by: string | null; reconciliation_notes: string | null }[];
  payments: { id: string; cash_shift_id: string; purpose: string; amount: Money }[];
  loose: { id: string; reservation_id: string; purpose: string; amount: Money; reference: string | null; created_at: string; cash_exception_reviews: { note: string; version: number } | { note: string; version: number }[] | null }[];
  refunds: { id: string; reservation_id: string; reason: string | null; eligible_amount: Money; exception_approval_id: string | null; status: string; processed_at: string | null; reference: string | null; created_at: string }[];
  handoffs: { source_id: string; status: string; finance_reference: string | null; decision_note: string | null; decided_at: string | null; created_at: string; resent_at?: string | null }[];
  stays: Stay[]; staff: { id: string; name: string | null }[];
};

export const STAGES: [RefundStage, string][] = [["back", "Returned by Finance"], ["unsent", "Not sent yet"], ["sent", "Sent to Finance"], ["accepted", "Accepted by Finance"], ["paid", "Paid"]];
export const RECENT_DAYS = 7;
const DAY = 86_400_000;
// Money is added in centavos so the screen matches the stored amounts exactly.
export const cents = (value: Money) => Math.round(Number(value ?? 0) * 100);
export const pesos = (value: number) => value / 100;
export const amountOrNull = (value: Money) => value === null ? null : pesos(cents(value));
export const hotelDay = (at: string, zone: string) => new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(at));

function stageOf(request: CashReviewSource["refunds"][number], handoff?: CashReviewSource["handoffs"][number]): RefundStage {
  // The hotel's own payout record wins: it is what reached the folio.
  if (request.status === "processed" || handoff?.status === "paid") return "paid";
  if (request.status === "failed" || handoff?.status === "rejected") return "back";
  return handoff?.status === "accepted" ? "accepted" : handoff ? "sent" : "unsent";
}

export function buildCashReview(source: CashReviewSource, today: string, zone: string): Omit<CashReview, "assigned"> {
  const names = new Map(source.staff.map(person => [person.id, person.name || "Staff"])), stays = new Map(source.stays.map(stay => [stay.id, stay]));
  const ago = (at: string) => Math.round((Date.parse(today) - Date.parse(hotelDay(at, zone))) / DAY);
  const guest = (id: string) => ({ guest: stays.get(id)?.guest_name || "Guest", booking: stays.get(id)?.confirmation_number || id });
  const moved = new Map<string, { received: number; refunded: number }>();
  for (const payment of source.payments) {
    const total = moved.get(payment.cash_shift_id) ?? { received: 0, refunded: 0 };
    total[payment.purpose === "refund" ? "refunded" : "received"] += cents(payment.amount);
    moved.set(payment.cash_shift_id, total);
  }
  const drawers = source.shifts.map((shift): Drawer => {
    const closedAt = shift.closed_at ?? shift.opened_at, days = ago(closedAt), { received, refunded } = moved.get(shift.id) ?? { received: 0, refunded: 0 };
    const sum = cents(shift.opening_amount) + received - refunded;
    return {
      id: shift.id, who: names.get(shift.staff_user_id ?? "") ?? "Staff", day: days <= 0 ? "today" : days === 1 ? "yesterday" : "earlier", openedAt: shift.opened_at, closedAt,
      opening: pesos(cents(shift.opening_amount)), received: pesos(received), refunded: pesos(refunded),
      // The total stored at closing decides. A gap to today's payment records is shown, never hidden.
      other: shift.expected_cash === null ? 0 : pesos(cents(shift.expected_cash) - sum),
      expected: amountOrNull(shift.expected_cash), counted: amountOrNull(shift.actual_cash), difference: amountOrNull(shift.variance),
      reviewed: shift.status === "reconciled", recent: days <= RECENT_DAYS, cashierNote: shift.close_notes ?? "", reviewNote: shift.reconciliation_notes ?? "", reviewer: names.get(shift.reconciled_by ?? "") ?? "",
    };
  });
  const sent = new Map(source.handoffs.map(handoff => [handoff.source_id, handoff]));
  const refunds = source.refunds.filter(request => request.status !== "cancelled" && cents(request.eligible_amount) > 0).map((request): RefundTrack => {
    const handoff = sent.get(request.id), stage = stageOf(request, handoff);
    const at = stage === "paid" ? request.processed_at ?? handoff?.decided_at ?? request.created_at : stage === "back" || stage === "accepted" ? handoff?.decided_at ?? request.created_at : handoff?.resent_at ?? handoff?.created_at ?? request.created_at;
    const sentAt = handoff?.resent_at ?? handoff?.created_at;
    const updatedAt = stage === "paid" ? request.processed_at ?? handoff?.decided_at : stage === "sent" ? sentAt : handoff?.decided_at;
    return { timeZone: zone, id: request.id, ...guest(request.reservation_id), amount: pesos(cents(request.eligible_amount)), stage, at, requestedAt: request.created_at, sentAt, updatedAt: updatedAt ?? undefined, reason: request.reason ?? "", exception: Boolean(request.exception_approval_id),
      reference: handoff?.finance_reference ?? request.reference ?? "", note: handoff?.decision_note ?? "", recent: ago(at) <= RECENT_DAYS };
  });
  const loose = source.loose.map((payment): LooseCash => {
    const review = [payment.cash_exception_reviews].flat()[0];
    return { id: payment.id, ...guest(payment.reservation_id), reference: payment.reference ?? "", at: payment.created_at, amount: pesos(cents(payment.amount)), refund: payment.purpose === "refund", note: review?.note ?? "", version: review?.version ?? 0 };
  });
  const size = (drawer: Drawer) => drawer.difference === null ? Infinity : Math.abs(drawer.difference), order = STAGES.map(([stage]) => stage);
  return {
    drawers: drawers.sort((a, b) => Number(a.reviewed) - Number(b.reviewed) || (a.reviewed ? 0 : size(b) - size(a) || 0) || b.closedAt.localeCompare(a.closedAt)),
    loose: loose.sort((a, b) => Number(Boolean(a.note)) - Number(Boolean(b.note)) || b.at.localeCompare(a.at)),
    refunds: refunds.sort((a, b) => order.indexOf(a.stage) - order.indexOf(b.stage) || b.at.localeCompare(a.at)),
  };
}

export const drawerWord = ({ difference }: Drawer) => difference === null ? "No count" : difference < 0 ? "Short" : difference > 0 ? "Over" : "Exact";
export const drawerTone = (drawer: Drawer) => drawer.reviewed ? "ok" : drawer.difference === 0 ? "warn" : "bad";
export const refundTone = ({ stage }: RefundTrack) => stage === "back" ? "bad" : stage === "paid" ? "ok" : stage === "unsent" ? "warn" : "held";
export const addAmounts = (rows: { amount: number }[]) => pesos(rows.reduce((sum, row) => sum + cents(row.amount), 0));
/** The database asks for a reason only when the count is off. */
export const needsReason = (drawer: Drawer) => drawer.difference !== 0;
