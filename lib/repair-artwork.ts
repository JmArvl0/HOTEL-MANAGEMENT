import type { supabase } from "./supabase";
import { isEquipment } from "./repair-priority";

type Order = { id: string; guest_request_id?: string | null };
type Artwork = { equipment?: string };

/** Preserve explicit picker choices even if a custom description omits the equipment.
 * Only read the key. A failed lookup leaves the text-based fallback and actions available. */
export async function withRepairArtwork<T extends Order>(db: NonNullable<typeof supabase>, orders: T[]): Promise<(T & Artwork)[]> {
  const keys = new Map<string, string>();
  for (let offset = 0; offset < orders.length; offset += 120) {
    const group = orders.slice(offset, offset + 120);
    const guestIds = group.flatMap(order => order.guest_request_id ? [order.guest_request_id] : []);
    const staffIds = group.filter(order => !order.guest_request_id).map(order => order.id);
    await Promise.all([
      async () => {
        if (!staffIds.length) return;
        const { data } = await db.from("maintenance_order_events")
          .select("order_id,equipment:metadata->repair->>equipment").eq("event_type", "reported").in("order_id", staffIds);
        for (const row of data ?? []) if (typeof row.equipment === "string" && isEquipment(row.equipment))
          keys.set(row.order_id, row.equipment);
      },
      async () => {
        if (!guestIds.length) return;
        const { data } = await db.from("guest_requests")
          .select("id,equipment:requested_action->repair->>equipment").eq("department", "maintenance").in("id", guestIds);
        for (const row of data ?? []) if (typeof row.equipment === "string" && isEquipment(row.equipment))
          keys.set(row.id, row.equipment);
      },
    ].map(load => load().catch(() => undefined)));
  }
  return orders.map(order => {
    const equipment = keys.get(order.guest_request_id || order.id);
    return equipment ? { ...order, equipment } : order;
  });
}
