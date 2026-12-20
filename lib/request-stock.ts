export interface RequestableInventoryRow {
  id: string;
  quantity: number | string | null;
  name?: string | null;
  reorder_point?: number | string | null;
  unit?: string | null;
}

export interface RequestableStock {
  requestType: string;
  label: string;
  inventoryItemId: string;
  inventoryName: string | null;
  quantity: number | null;
  reorderPoint: number | null;
  unit: string | null;
  state: "in_stock" | "low" | "out" | "unavailable";
}

export function linkedStock(item: RequestableInventoryRow | undefined) {
  const quantity = item?.quantity == null ? NaN : Number(item.quantity);
  const reorderPoint = item?.reorder_point == null ? NaN : Number(item.reorder_point);
  const available = Boolean(item?.name) && Number.isFinite(quantity) && Number.isFinite(reorderPoint);
  return {
    inventoryName: item?.name ?? null,
    quantity: available ? quantity : null,
    reorderPoint: available ? reorderPoint : null,
    unit: item?.unit ?? null,
    state: !available ? "unavailable" as const : quantity <= 0 ? "out" as const : quantity <= reorderPoint ? "low" as const : "in_stock" as const,
  };
}
