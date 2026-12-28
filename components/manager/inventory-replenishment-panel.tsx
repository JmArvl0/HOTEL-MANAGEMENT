"use client";

import { useMemo, useState } from "react";
import { Truck } from "lucide-react";
import { ServiceArt } from "@/components/shared/service-art";
import { Modal } from "@/components/ui/Modal";
import { SideSlip } from "@/components/ui/modal-parts";
import { QuantityStepper } from "@/components/manager/quantity-stepper";
import { amount, canReceive, outstanding, plural, type ReceiptLine, type SupplyOrder } from "@/lib/supplies";
import { formatPeso, HOTEL_TIME_ZONE } from "@/lib/format";

export type PoOrder = SupplyOrder;
export type PoReceiptLine = ReceiptLine;
export type PoVendor = { id: string; name: string };
/** Resolves false when nothing was saved, so the entries stay open. */
export type ReceiveOrder = (order: PoOrder, items: PoReceiptLine[]) => boolean | void | Promise<boolean | void>;

const STATUS: Record<string, { label: string; tone?: string }> = {
  draft: { label: "Draft" }, pending_approval: { label: "Waiting for approval", tone: "amber" }, approved: { label: "Ready to receive", tone: "blue" },
  partially_received: { label: "Partly received", tone: "blue" }, received: { label: "Received", tone: "green" }, cancelled: { label: "Cancelled" },
};
const FILTERS: { label: string; has: (order: PoOrder) => boolean }[] = [
  { label: "All", has: () => true }, { label: "To receive", has: canReceive },
  { label: "Not approved", has: order => ["draft", "pending_approval"].includes(order.status) },
  { label: "Received", has: order => order.status === "received" }, { label: "Cancelled", has: order => order.status === "cancelled" },
];
const PAGE = 20;
const orderDate = (order: PoOrder) => order.created_at ? new Date(order.created_at).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric", timeZone: HOTEL_TIME_ZONE }) : "";
export const orderItems = (order: PoOrder) => outstanding(order).map(line => `${amount(line.remaining)} ${line.unit} of ${line.name}`).join(", ");

export function ReceiveDelivery({ order, onReceive, onClose }: { order: PoOrder; onReceive: ReceiveOrder; onClose: () => void }) {
  const lines = outstanding(order);
  const [got, setGot] = useState<Record<string, string>>(() => Object.fromEntries(lines.map(line => [line.itemId, String(line.remaining)])));
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const read = (line: (typeof lines)[number]) => /^\d+$/.test(got[line.itemId] ?? "") && Number(got[line.itemId]) <= line.remaining ? Number(got[line.itemId]) : null;
  const total = lines.reduce((sum, line) => sum + (read(line) ?? 0), 0);
  const wrong = lines.some(line => read(line) === null);
  async function save() {
    if (busy || wrong || !total) return;
    setBusy(true); setFailed(false);
    try {
      const saved = await onReceive(order, lines.map(line => ({ itemId: line.itemId, quantity: read(line) ?? 0 })).filter(line => line.quantity > 0));
      if (saved !== false) onClose();
      else setFailed(true);
    } catch { setFailed(true); } finally { setBusy(false); }
  }
  return <Modal isOpen onClose={() => { if (!busy) onClose(); }} title="Check in delivery" description={[orderDate(order) && `Ordered ${orderDate(order)}`, `order ${order.id.slice(0, 8)}`].filter(Boolean).join(", ")}
 className="staff-task-dialog ax-dialog hs-dialog"
    aside={<>
      <h3>Going into stock</h3>
      <SideSlip title="This delivery" sub={`Order ${order.id.slice(0, 8)}`} lines={lines.map(line => { const value = read(line); return {
        label: line.name, note: value === null ? "Check quantity" : value < line.remaining ? `${amount(line.remaining - value)} stay open` : "All arrived", value: value === null ? "–" : `+${amount(value)}`, hot: value !== null && value < line.remaining }; })} />
      <p>Missing items stay open for the next delivery.</p>
    </>}
    footer={<div className="staff-task-actions">
      <button type="button" className="btn btn-soft" disabled={busy} onClick={onClose}>Cancel</button>
      <button type="button" className="btn btn-accent" disabled={busy || wrong || !total} onClick={() => void save()}>{busy ? "Adding…" : "Add to stock"}</button></div>}>
    <div className="hs-form">
      {failed && <p role="alert" className="hs-note hp-error">Delivery not confirmed. Check the quantities and retry.</p>}
      {lines.map(line => { const value = read(line); return <div className="hp-got" key={line.itemId}><div className="hp-line"><span className="hp-art"><ServiceArt kind={line.name} fallback="package" /></span><strong>{line.name}</strong></div>
        <small id={`got-${line.itemId}`}>{amount(line.remaining)} {line.unit} expected{value !== null && value < line.remaining && `, ${amount(line.remaining - value)} stay open`}</small>
        <QuantityStepper label={`${line.name} received`} value={got[line.itemId] ?? ""} max={line.remaining} step={1} disabled={busy} invalid={value === null} describedBy={`got-${line.itemId}`}
          onChange={next => setGot(all => ({ ...all, [line.itemId]: next }))} />
        {value === null && <span role="alert">Enter a whole quantity from 0 to {amount(line.remaining)}.</span>}</div>; })}
    </div></Modal>;
}

/** Hotel orders kept for reference. New orders belong to Supply Chain. */
export default function PurchaseOrderList({ orders, vendors, onReceive, onCancel, receivingOnly = false }: {
  receivingOnly?: boolean; orders: PoOrder[]; vendors: PoVendor[]; onReceive: ReceiveOrder; onCancel: (order: PoOrder) => void;
}) {
  const [filter, setFilter] = useState(0);
  const [limit, setLimit] = useState(PAGE);
  const [receivingId, setReceivingId] = useState("");
  const vendorName = useMemo(() => new Map(vendors.map(vendor => [vendor.id, vendor.name])), [vendors]);
  const receiving = orders.find(order => order.id === receivingId && canReceive(order));
  const eligible = receivingOnly ? orders.filter(canReceive) : orders;
  const visible = eligible.filter(receivingOnly ? canReceive : FILTERS[filter].has);
  const lineText = (order: PoOrder) => (order.items ?? []).map(line => {
    const got = order.received_quantities ?? {};
    if (order.status === "received" && !Object.keys(got).length) return `${line.name}: ${amount(Number(line.quantity))} ordered, receipt details not kept`;
    return canReceive(order) || order.status === "received" ? `${line.name}: ${amount(Number(got[line.itemId] ?? 0))} of ${amount(Number(line.quantity))} received` : `${line.name}: ${amount(Number(line.quantity))} ${line.unit}`;
  });
  return <section className="si-box hs-list hp-orders" aria-label="Deliveries">
    <header><h2>{receivingOnly ? "Ready to receive" : "Delivery history"}</h2></header>
    {!receivingOnly && <div className="gv-pills" role="group" aria-label="Show deliveries">{FILTERS.map((item, index) =>
      <button key={item.label} type="button" aria-pressed={filter === index} onClick={() => { setFilter(index); setLimit(PAGE); }}>{item.label}<b>{orders.filter(item.has).length}</b></button>)}</div>}
    {visible.length ? <ul>{visible.slice(0, limit).map(order => { const status = STATUS[order.status] ?? { label: order.status.replace(/_/g, " ") };
      return <li key={order.id}><span className="hp-art">{order.items?.length ? <ServiceArt kind={order.items[0].name} fallback="package" /> : <Truck size={20} aria-hidden />}</span>
        <div className="gv-name">{lineText(order).map((text, index) => <strong key={index}>{text}</strong>)}
          <small>{[order.vendor_id && (vendorName.get(order.vendor_id) ?? "Supplier"), orderDate(order), `Order ${order.id.slice(0, 8)}`, !receivingOnly && formatPeso(Number(order.total ?? 0))].filter(Boolean).join(", ")}</small></div>
        <span className="gv-pill" data-tone={status.tone}>{status.label}</span>
        <div className="hp-acts">{!receivingOnly && ["draft", "pending_approval", "approved"].includes(order.status) && <button type="button" className="si-button" onClick={() => onCancel(order)}>Cancel order</button>}
          {canReceive(order) && <button type="button" className="si-button primary" onClick={() => setReceivingId(order.id)}>Check in</button>}</div></li>; })}</ul>
      : <div className="si-empty"><h3>{eligible.length ? "Nothing matches" : "No deliveries"}</h3><p>{eligible.length ? "Choose another filter." : receivingOnly ? "Approved orders appear here when they are ready to receive." : "Hotel orders appear here."}</p></div>}
    {visible.length > limit && <button type="button" className="si-button hp-more" onClick={() => setLimit(value => value + PAGE)}>Show {plural(Math.min(PAGE, visible.length - limit), "more delivery", "more deliveries")}</button>}
    {receiving && <ReceiveDelivery key={`${receiving.id}-${receiving.version}`} order={receiving} onReceive={onReceive} onClose={() => setReceivingId("")} />}
  </section>;
}
