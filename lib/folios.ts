import { toRoomNights, type RoomNight, type RoomNightRow } from "@/lib/room-nights";

// Client-safe rules for Haven Folios. The database functions stay the authority for every amount.

export type FolioWhen = "today" | "left" | "closed" | "tomorrow" | "later" | "upcoming";
export type FolioCharge = { id: string; name: string; amount: number; removed: number };
export type FolioFix = { id: string; kind: string; amount: number; reason: string; at: string; chargeId: string | null };
export type Folio = {
  confirmation?: string | null;
  roomType?: string | null;
  id: string; reservationId: string; guest: string; room: string | null; when: FolioWhen; stay: { status: string; checkIn: string; checkOut: string } | null;
  /** The arrival date passed and the guest is still not checked in. */ missed: boolean;
  overstay: boolean; closed: boolean; booking: number; released: number; charges: FolioCharge[]; nights: RoomNight[]; fixes: FolioFix[]; total: number; paid: number; due: number; credit: number;
};
export type FolioDesk = { today: string; assigned: boolean; limit: number; folios: Folio[] };

type Money = number | string | null;
export type FolioSource = {
  invoices: { id: string; reservation_id: string; guest_name: string | null; amount: Money; paid: Money; balance: Money; credit_balance: Money; status: string; settled?: string | null }[];
  stays: { id: string; status: string; check_in: string; check_out: string; room_number: string | null; confirmation_number?: string | null; room_type?: string | null }[];
  charges: { id: string; invoice_id: string; description: string; amount: Money }[];
  adjustments: { id: string; invoice_id: string; transaction_type: string; direction: string; amount: Money; reason: string | null; source_charge_id: string | null; created_at: string }[];
  nights: (RoomNightRow & { reservation_id: string })[];
};

// Money is added in centavos so the screen matches the stored amounts exactly.
const cents = (value: Money) => Math.round(Number(value ?? 0) * 100);
const pesos = (value: number) => value / 100;
const RANK: Record<FolioWhen, number> = { today: 0, left: 1, closed: 2, tomorrow: 3, later: 4, upcoming: 5 };

export function whenOf(stay: { status: string; check_out: string } | undefined, today: string): FolioWhen {
  if (!stay || stay.status === "checked_out") return "left";
  if (stay.status === "cancelled" || stay.status === "no_show") return "closed";
  if (stay.status !== "checked_in") return "upcoming";
  if (stay.check_out <= today) return "today";
  const tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  return stay.check_out === tomorrow ? "tomorrow" : "later";
}

/** The room charge a cancelled or missed booking no longer owes, in centavos.
 * Cancelling settles the folio: the unused booking is released and any fee is added, and that amount stands.
 * An online checkout that was abandoned or expired cancels the booking without settling its folio,
 * so only what was charged on top of the booking is still money to collect. */
function releasedOf(balance: number, over: boolean, settled: unknown, added: number) {
  return over && !settled ? balance - Math.min(balance, Math.max(added, 0)) : 0;
}
const signed = (row: { direction: string; amount: Money }) => row.direction === "credit" ? -cents(row.amount) : cents(row.amount);
const addedTo = (charges: { amount: Money }[], fixes: Parameters<typeof signed>[0][]) =>
  charges.reduce((sum, row) => sum + cents(row.amount), 0) + fixes.reduce((sum, row) => sum + signed(row), 0);

/** An invoice read with its stay, for a total that must agree with the folios. */
export type OpenBalance = { balance: Money; settled: string | null; reservations: { status: string } | null;
  folio_charges: { amount: Money }[]; financial_adjustments: Parameters<typeof signed>[0][] };
/** What is still money to collect on one invoice, in pesos. */
export const owedOn = (row: OpenBalance) => pesos(cents(row.balance) - releasedOf(cents(row.balance),
  ["cancelled", "no_show"].includes(row.reservations?.status ?? ""), row.settled, addedTo(row.folio_charges, row.financial_adjustments)));

export function buildFolios(source: FolioSource, today: string): Folio[] {
  const stays = new Map(source.stays.map(stay => [stay.id, stay]));
  const group = <T extends { invoice_id: string }>(rows: T[]) => { const map = new Map<string, T[]>(); for (const row of rows) map.set(row.invoice_id, [...map.get(row.invoice_id) ?? [], row]); return map; };
  const nightsBy = Map.groupBy(source.nights, row => row.reservation_id);
  const chargesBy = group(source.charges), fixesBy = group(source.adjustments);
  const folios = source.invoices.map((invoice): Folio => {
    const stay = stays.get(invoice.reservation_id), adjustments = fixesBy.get(invoice.id) ?? [], charges = chargesBy.get(invoice.id) ?? [];
    const added = addedTo(charges, adjustments);
    const when = whenOf(stay, today), released = releasedOf(cents(invoice.balance), when === "closed", invoice.settled, added), due = cents(invoice.balance) - released;
    return {
      id: invoice.id, reservationId: invoice.reservation_id, guest: invoice.guest_name || "Guest", room: stay?.room_number ?? null, when,
      stay: stay ? { status: stay.status, checkIn: stay.check_in, checkOut: stay.check_out } : null,
      missed: when === "upcoming" && stay!.check_in < today,
      confirmation: stay?.confirmation_number, roomType: stay?.room_type,
      overstay: stay?.status === "checked_in" && stay.check_out < today, closed: due === 0 && (invoice.status === "cancelled" || released > 0),
      // What the booking itself costs: the stored total without later charges and corrections.
      released: pesos(released), booking: pesos(cents(invoice.amount) - released - added),
      charges: charges.map(row => ({ id: row.id, name: row.description, amount: pesos(cents(row.amount)),
        removed: pesos(adjustments.filter(fix => fix.source_charge_id === row.id && fix.transaction_type === "reversal").reduce((sum, fix) => sum + cents(fix.amount), 0)) })),
      nights: toRoomNights(nightsBy.get(invoice.reservation_id) ?? []),
      fixes: adjustments.map(row => ({ id: row.id, kind: row.transaction_type, amount: pesos(signed(row)), reason: row.reason ?? "", at: row.created_at, chargeId: row.source_charge_id })),
      total: pesos(cents(invoice.amount) - released), paid: pesos(cents(invoice.paid) + cents(invoice.credit_balance)), due: pesos(due), credit: pesos(cents(invoice.credit_balance)),
    };
  });
  const open = (folio: Folio) => folio.due ? 0 : folio.credit ? 1 : 2;
  return folios.sort((a, b) => Number(!isDue(a)) - Number(!isDue(b)) || open(a) - open(b) || RANK[a.when] - RANK[b.when] || b.due - a.due || (a.room ?? "").localeCompare(b.room ?? "", undefined, { numeric: true }) || a.id.localeCompare(b.id));
}

/** A balance the hotel should be collecting. A guest who has not arrived still has time to pay. */
export const isDue = (folio: Folio) => folio.due > 0 && folio.when !== "upcoming";
export const isSettled = (folio: Folio) => !folio.due && !folio.credit;
export const folioTone = (folio: Folio) => folio.credit ? "held" : !folio.due ? "ok" : folio.when === "tomorrow" || folio.when === "later" || folio.when === "upcoming" ? "warn" : "bad";
export const addUp = (folios: Folio[], key: "due" | "credit") => pesos(folios.reduce((sum, folio) => sum + cents(folio[key]), 0));

export type FixKind = "charge" | "credit" | "add" | "off";
export const chargeLeft = (charge: FolioCharge) => pesos(Math.max(cents(charge.amount) - cents(charge.removed), 0));
export const fixKinds = (folio: Folio): FixKind[] => folio.closed || folio.released ? [] : [
  ...(folio.total > 0 && folio.charges.some(charge => chargeLeft(charge) > 0) ? ["charge" as const] : []), ...(folio.total > 0 ? ["credit" as const] : []), "add", ...(folio.due > 0 ? ["off" as const] : [])];

/** Reads "1,250.50". Anything that is not a plain peso amount is null. */
export function readAmount(text: string) {
  const plain = text.trim();
  if (!/^(?:\d{1,8}|\d{1,3}(?:,\d{3}){1,2})(\.\d{1,2})?$/.test(plain)) return null;
  const value = Number(plain.replace(/,/g, ""));
  return value > 0 && value <= 10_000_000 ? value : null;
}
// A downward adjustment and a credit use different accounting transaction types.
export type CorrectionKind = FixKind | "reduce";
export const mostFor = (folio: Folio, kind: CorrectionKind, charge?: FolioCharge) =>
  kind === "charge" ? charge ? chargeLeft(charge) : 0 : kind === "off" ? folio.due : kind === "add" ? 10_000_000 : folio.total;

/** The balance after a correction, computed the way the database does it. */
export function balanceAfter(folio: Folio, kind: CorrectionKind, amount: number) {
  const total = Math.max(cents(folio.total) + (kind === "add" ? cents(amount) : -cents(amount)), 0), net = cents(folio.paid);
  return { due: pesos(Math.max(total - net, 0)), credit: pesos(Math.max(net - total, 0)) };
}
export function fixRequest(folio: Folio, kind: CorrectionKind, amount: number, reason: string, chargeId: string) {
  if (kind === "charge") return { url: `/api/accounting/charges/${chargeId}/reverse`, body: { amount, reason } };
  const transactionType = kind === "add" || kind === "reduce" ? "adjustment" : kind === "off" ? "write_off" : "credit";
  return { url: "/api/accounting/adjustments", body: { reservationId: folio.reservationId, transactionType, direction: kind === "add" ? "debit" : "credit", amount, reason } };
}
