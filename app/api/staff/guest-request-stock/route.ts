import { requirePermission } from "@/lib/authorization";
import { resolveRequestableStock } from "@/lib/inventory-request-options";
import { canAccess } from "@/lib/permissions";
import { readAllRows } from "@/lib/read-all-rows";
import { publicJson } from "@/lib/server-errors";
import { supabase } from "@/lib/supabase";

export async function GET() {
  const access = await requirePermission(
    (role) => canAccess(role, "guest_requests") && canAccess(role, "inventory"),
    "Guest request stock access required."
  );
  if (access.error) return access.error;
  if (!supabase) return publicJson({ error: "Requestable stock is unavailable." }, { status: 503 });
  const client = supabase;

  try {
    const [catalog, inventory] = await Promise.all([
      readAllRows(() => client.from("guest_request_catalog")
        .select("id,value,label,active,inventory_item_id,pre_arrival_requestable")
        .eq("active", true)
        .not("inventory_item_id", "is", null)
        .order("sort_order")),
      readAllRows(() => client.from("inventory")
        .select("id,name,quantity,reorder_point,unit")
        .order("name")),
    ]);
    return publicJson({ data: { requestable: resolveRequestableStock(catalog, inventory), inventory } }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return publicJson({ error: "Unable to load requestable stock." }, { status: 503 });
  }
}
