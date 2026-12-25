import type { ReactNode } from "react";
import { folioAmount } from "@/components/front-desk/desk-finance";
import { SideDrawer, SideRoom, SideSlip, SideTicket } from "@/components/ui/modal-parts";
import type { FormValues } from "@/components/ui/FormDialog";
import type { RecordItem } from "@/lib/types";
import { label, pesoExact } from "./manager-dashboard-shared";

/** The live result shown beside each staff question. Each one only repeats what the form will save. */

const titled = (value: unknown) => label(value).replace(/^./, first => first.toUpperCase());
const text = (value: unknown) => String(value ?? "").trim();
const amountOf = (value: unknown) => Math.max(0, Number(value) || 0);
const roomLine = (item: RecordItem) => item.room_number ? `Room ${item.room_number}` : "No room number yet";
const levels = { low: undefined, normal: undefined, high: "warn", urgent: "bad", critical: "bad" } as const;
const levelTone = (value: unknown) => levels[String(value) as keyof typeof levels];

export function Side({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return <><h3>{title}</h3>{children}{note && <p>{note}</p>}</>;
}

/** What the guest owes now. A credit counts as less than zero. */
function owed(invoice?: RecordItem | null) {
  const balance = folioAmount(invoice?.balance);
  return balance === null ? null : balance - (folioAmount(invoice?.credit_balance) ?? 0);
}

/** The folio with one more line on it. `change` is added to what the guest owes. */
export function folioSide({ guest, invoice, name, note, change, foot }: {
  guest: RecordItem; invoice?: RecordItem | null; name: string; note?: string; change: number; foot?: string;
}) {
  const before = owed(invoice), after = before === null ? null : before + change;
  return <Side title="The folio after this" note={foot}>
    <SideSlip title={titled(guest.guest_name ?? "Guest")} sub={roomLine(guest)} lines={[
      ...(before === null ? [] : [{ label: before < 0 ? "Credit now" : "Balance now", value: pesoExact(Math.abs(before)) }]),
      { label: name, note, value: `${change < 0 ? "-" : ""}${pesoExact(Math.abs(change))}`, hot: true },
    ]} total={after === null ? undefined : [after < 0 ? "Guest credit" : "New balance", pesoExact(Math.abs(after))]} />
  </Side>;
}

export const chargeSide = (item: RecordItem, invoice: RecordItem | null | undefined, values: FormValues) =>
  folioSide({ guest: item, invoice, name: text(values.description) || "New charge", note: titled(values.category), change: amountOf(values.amount) });

export function reversalSide(charge: RecordItem, values: FormValues) {
  const full = amountOf(charge.amount), back = text(values.amount) ? amountOf(values.amount) : full;
  return <Side title="The charge after this" note="The original charge stays in the history.">
    <SideSlip title={titled(charge.description ?? "Charge")} sub={charge.category ? titled(charge.category) : undefined} lines={[
      { label: "Charged", value: pesoExact(full) }, { label: "Reversed", value: `-${pesoExact(back)}`, hot: true },
    ]} total={["Left on the folio", pesoExact(Math.max(0, full - back))]} />
  </Side>;
}

export const adjustmentSide = (guest: RecordItem, invoice: RecordItem | null | undefined, values: FormValues) => {
  const adds = values.transactionType === "adjustment" && values.direction === "debit";
  return folioSide({ guest, invoice, name: titled(values.transactionType), note: text(values.reason) || undefined,
    change: amountOf(values.amount) * (adds ? 1 : -1), foot: "This is saved as a new line. Nothing is overwritten." });
};

export const refundSide = (refund: RecordItem, values: FormValues) => <Side title="Refund record">
  <SideSlip title="Refund to the guest" sub={text(values.reference) ? `Reference ${text(values.reference)}` : "No reference yet"} lines={[
    { label: values.payoutMethod ? values.payoutMethod === "gcash" ? "GCash" : titled(values.payoutMethod) : "No method yet", value: pesoExact(refund.eligible_amount), hot: true },
  ]} />
  {values.payoutMethod === "cash" && <p>This comes out of the open drawer.</p>}
</Side>;

export const drawerSide = (values: FormValues) => <Side title="The shared drawer" note={text(values.location) || "Every cashier uses this drawer until it is counted and closed."}>
  <SideDrawer label="Opens with" value={pesoExact(amountOf(values.openingAmount))} />
</Side>;

export const reconciliationSide = (values: FormValues) => <Side title="What will be compared">
  <SideSlip title={values.method === "gcash" ? "GCash" : titled(values.method)} sub={values.periodStart && values.periodEnd ? `${values.periodStart} to ${values.periodEnd}` : "Choose the dates"}
    lines={[{ label: "Statement says", value: pesoExact(amountOf(values.settledAmount)), hot: true }]} />
  <p>HAVEN adds up its own payments for these dates and saves the difference. No guest payment changes.</p>
</Side>;

/** The slip that reaches another team. */
export const ticketSide = ({ to, level, message, empty, from, note }: { to: string; level?: unknown; message?: unknown; empty: string; from?: string; note?: string }) =>
  <Side title={`What ${to} will see`} note={note}>
    <SideTicket to={to} level={level ? titled(level) : undefined} tone={levelTone(level)} text={text(message)} empty={empty} from={from} />
  </Side>;

export const roomFrom = (item: RecordItem) => [item.room_number && `Room ${item.room_number}`, item.guest_name && titled(item.guest_name)].filter(Boolean).join(", ") || undefined;

/** The door of the room, with the status it gets. */
export const doorSide = ({ item, status, tone, line, note }: { item: RecordItem; status: string; tone?: "ok" | "warn" | "bad"; line?: string; note?: string }) =>
  <Side title="The room after this" note={note}>
    <SideRoom top="Room" room={String(item.number ?? item.room_number ?? "")} line={line ?? (item.type || item.room_type ? titled(item.type ?? item.room_type) : undefined)} status={status} tone={tone} />
  </Side>;

export const keySide = (guest: RecordItem, room: string, type?: string, note?: string) => <Side title="The guest's room" note={note}>
  <SideRoom card top={titled(guest.guest_name ?? "Guest")} room={room} line={type} />
</Side>;
