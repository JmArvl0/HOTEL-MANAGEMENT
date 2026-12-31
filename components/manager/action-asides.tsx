import type { ReactNode } from "react";
import { folioAmount } from "@/components/front-desk/desk-finance";
import { SideDrawer, SideRoom, SideSlip } from "@/components/ui/modal-parts";
import type { FormValues } from "@/components/ui/FormDialog";
import type { RecordItem } from "@/lib/types";
import { label, pesoExact } from "./manager-dashboard-shared";

/** The live result shown beside each staff question. Each one only repeats what the form will save. */

const titled = (value: unknown) => label(value).replace(/^./, first => first.toUpperCase());
const text = (value: unknown) => String(value ?? "").trim();
const amountOf = (value: unknown) => Math.max(0, Number(value) || 0);
const roomLine = (item: RecordItem) => item.room_number ? `Room ${item.room_number}` : "No room number yet";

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

export const drawerSide = (values: FormValues) => <Side title="The shared drawer" note={text(values.location) || "Every cashier uses this drawer until it is counted and closed."}>
  <SideDrawer label="Opens with" value={pesoExact(amountOf(values.openingAmount))} />
</Side>;

export const reconciliationSide = (values: FormValues) => <Side title="What will be compared">
  <SideSlip title={values.method === "gcash" ? "GCash" : titled(values.method)} sub={values.periodStart && values.periodEnd ? `${values.periodStart} to ${values.periodEnd}` : "Choose the dates"}
    lines={[{ label: "Statement says", value: pesoExact(amountOf(values.settledAmount)), hot: true }]} />
  <p>HAVEN adds up its own payments for these dates and saves the difference. No guest payment changes.</p>
</Side>;

export const keySide = (guest: RecordItem, room: string, type?: string, note?: string) => <Side title="The guest's room" note={note}>
  <SideRoom card top={titled(guest.guest_name ?? "Guest")} room={room} line={type} />
</Side>;
