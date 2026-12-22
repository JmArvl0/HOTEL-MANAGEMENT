import { createHash } from "node:crypto";
import type { AdminContext } from "./admin-route";
import { planPublish, type GuestServicesSnapshot, type PublishInput, type StockItem, type StoredService } from "./guest-services";
import { canConfigurePreArrival, preArrivalServices } from "./inventory-request-options";
import { readAllRows } from "./read-all-rows";
import { logServerError } from "./server-errors";

type Context = Pick<AdminContext, "client" | "role">;
const columns = "id,value,label,department,active,sort_order,inventory_item_id,pre_arrival_requestable";
const askedDays = 30;

async function readServices(db: Context["client"]) {
  const { data, error } = await db.from("guest_request_catalog").select(columns).order("active", { ascending: false }).order("sort_order").order("label");
  if (error || !data) throw error ?? new Error("Guest services unavailable");
  return data as StoredService[];
}
const versionOf = (rows: StoredService[]) => createHash("sha256")
  .update(JSON.stringify(rows.map(row => columns.split(",").map(key => row[key as keyof StoredService])).sort((a, b) => String(a[0]).localeCompare(String(b[0])))))
  .digest("hex");
/** Counts and stock are extras. When one fails it is reported as unknown and the list still opens. */
const optional = <T>(name: string, read: Promise<T>) => read.catch(error => { logServerError(name, error); return null; });

export async function guestServicesSnapshot({ client, role }: Context): Promise<GuestServicesSnapshot> {
  const canConfigureBooking = canConfigurePreArrival(role);
  const since = new Date(Date.now() - askedDays * 86_400_000).toISOString();
  const [services, asks, stock] = await Promise.all([
    readServices(client),
    optional("guest-services.asked", readAllRows<{ request_type: string }>(() => client.from("guest_requests").select("request_type").gte("created_at", since))),
    canConfigureBooking ? optional("guest-services.stock", readAllRows<StockItem>(() => client.from("inventory").select("id,name,quantity").order("name"))) : null,
  ]);
  const asked = new Map<string, number>();
  for (const row of asks ?? []) asked.set(row.request_type, (asked.get(row.request_type) ?? 0) + 1);
  return {
    services: services.map(row => ({ ...row, asked: asks ? asked.get(row.value) ?? 0 : null })),
    stock: stock?.map(item => ({ id: item.id, name: item.name, quantity: Number(item.quantity) || 0 })) ?? null,
    alwaysAtBooking: preArrivalServices().map(option => option.label),
    version: versionOf(services), canConfigureBooking,
  };
}

type Published = { undeleted: number } | { error: string; status: number };

/** One upsert is one statement, so guests see the whole new list or the old one, never half of it. */
export async function publishGuestServices({ client, role }: Context, input: PublishInput & { version: string }): Promise<Published> {
  const existing = await readServices(client);
  if (versionOf(existing) !== input.version) return { error: "Someone else changed this list. Load the latest list and try again.", status: 409 };
  const plan = planPublish(existing, input, canConfigurePreArrival(role));
  if ("error" in plan) return plan;
  const { error } = await client.from("guest_request_catalog").upsert(plan.rows, { onConflict: "id" });
  if (error) {
    if (error.code === "23503") return { error: "That stock item no longer exists. Load the latest list and try again.", status: 409 };
    if (error.code === "23505") return { error: "That stock item is still linked to another service. Unlink it and publish, then link it here.", status: 409 };
    throw error;
  }
  if (!plan.deleted.length) return { undeleted: 0 };
  // Past requests keep their own text, never a link to this table.
  const removed = await client.from("guest_request_catalog").delete().in("id", plan.deleted);
  if (removed.error) logServerError("guest-services.delete", removed.error);
  return { undeleted: removed.error ? plan.deleted.length : 0 };
}
