/** Client-safe rules for Haven Supplies. Balances come from the database; nothing here changes stock. */
import type { InventoryRisk } from "@/lib/analytics/inventory";

export type Supply = { id: string; name: string; category: string; quantity: number; reorder_point: number; unit: string; updated_at: string };
export type SupplyMovement = { id: string; item_id: string; quantity: number; direction: string; source_type?: string | null; note: string | null; created_at: string };
export type SuppliesData = { items: Supply[]; movements: SupplyMovement[] };

export type OrderLine = { itemId: string; name: string; quantity: number; unit: string; unitCost?: number };
export type SupplyOrder = {
  id: string; status: string; total: number; items: OrderLine[];
  received_quantities?: Record<string, number>; created_at?: string; version?: number; vendor_id?: string | null;
};
export type ReceiptLine = { itemId: string; quantity: number };

export const amount = (value: number) => value.toLocaleString("en-PH", { maximumFractionDigits: 2 });
export const signed = (value: number) => `${value > 0 ? "+" : value < 0 ? "−" : ""}${amount(Math.abs(value))}`;
export const plural = (count: number, one: string, many = `${one}s`) => `${amount(count)} ${count === 1 ? one : many}`;

/** The database can return numeric columns as text. */
export const normalizeSupply = (item: Supply): Supply => ({ ...item, category: item.category?.trim() || "Other", quantity: Number(item.quantity), reorder_point: Number(item.reorder_point) });

export const isLow = (item: Supply) => item.quantity <= item.reorder_point;
const level = (item: Supply) => item.reorder_point > 0 ? item.quantity / item.reorder_point : item.quantity > 0 ? Infinity : 0;
/** Share of the level bar to fill. The minimum always sits at 40%. */
export const levelFill = (item: Supply) => Math.min(100, level(item) * 40);
/** The supply closest to running out comes first. */
export const byUrgency = (a: Supply, b: Supply) => {
  const first = level(a), second = level(b);
  return first === second ? a.name.localeCompare(b.name) : first - second;
};

/** Up to two decimals, as the database stores. Anything else is not a quantity. */
export const parseQuantity = (text: string): number | null => /^\d{1,10}(\.\d{1,2})?$/.test(text.trim()) ? Number(text) : null;

export const canReceive = (order: SupplyOrder) => order.status === "approved" || order.status === "partially_received";
export const outstanding = (order: SupplyOrder) => (order.items ?? [])
  .map(line => ({ ...line, remaining: Number(line.quantity) - Number(order.received_quantities?.[line.itemId] ?? 0) }))
  .filter(line => line.remaining > 0);
export const incoming = (orders: SupplyOrder[], itemId: string) => orders.filter(canReceive).flatMap(outstanding)
  .filter(line => line.itemId === itemId).reduce((sum, line) => sum + line.remaining, 0);

/** Days left at the forecast's three-day rate. Null means there is no recorded use to judge from. */
export function daysLeft(item: Supply, risk?: Pick<InventoryRisk, "predictedConsumption">): number | null {
  const use = risk?.predictedConsumption;
  return !use || use <= 0 ? null : Math.floor(item.quantity / (use / 3));
}

/** Signed change and plain words for a stored movement. */
export function movementText(move: SupplyMovement) {
  const change = move.direction === "restock" ? Number(move.quantity) : -Number(move.quantity);
  if (move.source_type === "purchase_order") return { change, what: "Delivery received", where: "" };
  if (move.source_type === "guest_request") return { change, what: "Guest request completed", where: "" };
  // Saved as "place · reason".
  const [where, ...reason] = (move.note ?? "").split(" · ");
  return reason.length ? { change, what: reason.join(" · "), where } : { change, what: where || "Stock changed", where: "" };
}
