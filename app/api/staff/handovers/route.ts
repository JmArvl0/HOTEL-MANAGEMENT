import { publicJson } from "@/lib/server-errors";
import { validationBody } from "@/lib/errors";
import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { canAccess, canOperateCashShift } from "@/lib/permissions";
import { getCashDrawerShifts } from "@/lib/accounting";
import { handoverSourceId, type SourceOption } from "@/lib/operational-handover";
import type { Role } from "@/lib/types";
import { OPERATIONAL_ROLES, operationsAction } from "@/lib/operations";

async function context() {
  const session = await getServerSession(authOptions);
  if (!session || session.user.disabled) return publicJson({ error: "Please sign in to continue." }, { status: 401 });
  if (!OPERATIONAL_ROLES.includes(session.user.role)) return publicJson({ error: "Please sign in with an authorized staff account to continue." }, { status: 403 });
  if (!supabase) return publicJson({ error: "This service is temporarily unavailable. Please try again shortly." }, { status: 503 });
  return { user: session.user, client: supabase };
}
// Load only small reference labels when the create form needs them. A typed ID
// still goes through the same department and ownership checks in the submit RPC.
async function sourceOptions(client: NonNullable<typeof supabase>, role: Role, actor: string, source: string) {
  const deny = () => publicJson({ error: "Source list unavailable for this role." }, { status: 403 });
  const send = (rows: SourceOption[]) => publicJson({ data: rows });
  try {
    switch (source) {
      case "reservation": {
        if (!canAccess(role, "reservations")) return deny();
        const { data, error } = await client.from("reservations").select("id,confirmation_number")
          .in("status", ["pending", "confirmed", "checked_in"]).order("created_at", { ascending: false }).limit(100);
        if (error) throw error;
        return send((data ?? []).map(row => ({ id: row.id, label: row.confirmation_number || row.id })));
      }
      case "guest_request": {
        if (!canAccess(role, "guest_requests")) return deny();
        let query = client.from("guest_requests").select("id,request_type,department");
        if (role === "housekeeping") query = query.eq("department", role);
        const { data, error } = await query.order("created_at", { ascending: false }).limit(100);
        if (error) throw error;
        return send((data ?? []).map(row => ({ id: row.id, department: row.department, label: (row.request_type || "Guest request").replaceAll("_", " ") })));
      }
      case "housekeeping": {
        if (!canAccess(role, "housekeeping_tasks")) return deny();
        const { data, error } = await client.from("housekeeping_tasks").select("id,room_number,task_type")
          .in("status", ["pending", "assigned", "in_progress", "deferred"]).order("created_at", { ascending: false }).limit(100);
        if (error) throw error;
        return send((data ?? []).map(row => ({ id: row.id, label: `Room ${row.room_number} · ${String(row.task_type).replaceAll("_", " ")}` })));
      }
      case "maintenance": {
        if (!canAccess(role, "maintenance_orders")) return deny();
        const { data, error } = await client.from("maintenance_orders").select("id,room_number,category")
          .order("created_at", { ascending: false }).limit(100);
        if (error) throw error;
        return send((data ?? []).map(row => ({ id: row.id, label: [row.room_number && "Room " + row.room_number, row.category || "Maintenance"].filter(Boolean).join(" · ") })));
      }
      case "cash_shift": {
        if (!canOperateCashShift(role)) return deny();
        const shifts = await getCashDrawerShifts(actor);
        return send(shifts.map(row => ({ id: String(row.id), label: [row.location || "Drawer", row.status].join(" · ") })));
      }
      default: return publicJson({ error: "Unknown source type." }, { status: 400 });
    }
  } catch {
    return publicJson({ error: "Source suggestions are unavailable." }, { status: 503 });
  }
}

export async function GET(request: Request) {
  const ctx = await context(); if (ctx instanceof NextResponse) return ctx;
  const source = new URL(request.url).searchParams.get("source");
  if (source) return sourceOptions(ctx.client, ctx.user.role, ctx.user.id, source);
  const manager = ctx.user.role === "manager";
  let handovers = ctx.client.from("shift_handovers").select("id,department,summary,source_type,source_id,follow_up_user_id,submitted_by,submitted_at,acknowledged_at,resolved_at,resolution,version").order("submitted_at", { ascending: false }).limit(100);
  let staff = ctx.client.from("user_accounts").select("id,name,role").eq("active", true).in("role", OPERATIONAL_ROLES).order("name");
  if (!manager) { handovers = handovers.eq("department", ctx.user.role); staff = staff.eq("role", ctx.user.role); }
  const results = await Promise.all([handovers, staff]);
  if (results.some(r => r.error)) return publicJson({ error: "Handovers are unavailable right now. Try again shortly, or contact the system administrator." }, { status: 503 });
  return publicJson({ data: { handovers: results[0].data, staff: results[1].data } });
}
export async function POST(request: Request) {
  const ctx = await context(); if (ctx instanceof NextResponse) return ctx;
  const parsed = operationsAction.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return publicJson(validationBody(parsed.error, { error: parsed.error.issues[0]?.message ?? "Check the form." }), { status: 400 });
  const v = parsed.data;
  let rpc: string; let args: Record<string, unknown>;
  if (v.action === "schedule" || v.action === "cancel_schedule") {
    return publicJson({ error: "Schedules belong to a separate workflow." }, { status: 403 });
  } else if (v.action === "handover") {
    let sourceId: string;
    try { sourceId = await handoverSourceId(ctx.client, v.sourceType, v.sourceId); }
    catch { return publicJson({ error: "Unable to check the source record. Try again shortly." }, { status: 503 }); }
    rpc = "submit_shift_handover"; args = { p_actor: ctx.user.id, p_id: v.id, p_summary: v.summary, p_source_type: v.sourceType, p_source_id: sourceId, p_follow_up: v.followUpId };
  } else {
    rpc = "act_shift_handover"; args = { p_actor: ctx.user.id, p_id: v.id, p_version: v.version, p_action: v.action, p_resolution: v.note };
  }
  const { data, error } = await ctx.client.rpc(rpc, args);
  if (error) {
    const message = error.message.includes("SOURCE") ? "Choose an existing source record that belongs to your department."
      : error.message.includes("HANDOVER_STALE") ? "This record changed. Refresh before editing again."
      : "Unable to save. Check your access and refresh for the latest record.";
    return publicJson({ error: message }, { status: error.message.includes("FORBIDDEN") ? 403 : 409 });
  }
  return publicJson({ data });
}
