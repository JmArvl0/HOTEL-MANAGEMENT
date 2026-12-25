import { z } from "zod";
import { adminGuardFailed, guardAdmin } from "@/lib/admin-route";
import type { OpenWork } from "@/lib/access";
import { logServerError, publicJson } from "@/lib/server-errors";

/** What stays behind when this person loses access or changes role. Shown before the change; it never blocks it. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const context = await guardAdmin();
  if (adminGuardFailed(context)) return context;
  const id = z.string().uuid().safeParse((await params).id);
  if (!id.success) return publicJson({ error: "Account unavailable." }, { status: 404 });
  const unfinished = (table: "housekeeping_tasks" | "maintenance_orders") => context.client.from(table)
    .select("id", { count: "exact", head: true }).eq("assigned_user_id", id.data).not("status", "in", "(completed,resolved,cancelled)");
  const [drawer, cover, cleaning, repairs] = await Promise.all([
    context.client.from("cash_shifts").select("opened_at").eq("staff_user_id", id.data).eq("status", "open")
      .order("opened_at").limit(1).maybeSingle(),
    context.client.from("hotel_operational_policies").select("day_close_primary_id,day_close_backup_id").eq("key", "default").single(),
    unfinished("housekeeping_tasks"), unfinished("maintenance_orders"),
  ]);
  if (drawer.error || cover.error || cleaning.error || repairs.error || cleaning.count === null || repairs.count === null) {
    logServerError("admin.open_work", drawer.error ?? cover.error ?? cleaning.error ?? repairs.error);
    return publicJson({ error: "Open work could not be checked." }, { status: 503 });
  }
  const { day_close_primary_id: main, day_close_backup_id: backup } = cover.data;
  const data: OpenWork = {
    drawerOpenedAt: drawer.data?.opened_at ?? null,
    dayClose: main === id.data ? "main" : backup === id.data ? "backup" : null,
    tasks: cleaning.count + repairs.count,
  };
  return publicJson({ data }, { headers: { "Cache-Control": "private, no-store" } });
}
