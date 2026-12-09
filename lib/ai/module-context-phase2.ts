import { getDashboard } from "@/lib/data";
import { getAnalyticsInputs } from "@/lib/analytics/data";
import { readAllRows } from "@/lib/read-all-rows";
import { demoStore } from "@/lib/demo-store";
import { supabase } from "@/lib/supabase";
import { foundMetrics } from "@/lib/operations";
import type { Role } from "@/lib/types";
import { AI_MODULE_METADATA, type AiModuleId, type ModuleContext, type ModuleFact } from "./module-metadata";

type Phase2ModuleId = Exclude<AiModuleId, "front_desk">;
type RequestRow = { id: string; department: string; status: string; approval_status: string | null; escalation_status: string | null };
type FoundRow = { id: string; status: string };
type PaymentRow = { id: string; status: string; amount: number; purpose: string | null; verified_at: string | null; created_at: string | null };
type InvoiceRow = { id: string; balance: number };
type RefundRow = { id: string; status: string };
const money = (value: number) => new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(value);

/** Only aggregate, role-scoped values leave this module for the AI provider. */
export async function buildPhase2Context(moduleId: Phase2ModuleId, role: Role, now = new Date()): Promise<ModuleContext> {
  if (!AI_MODULE_METADATA[moduleId].roles.includes(role)) throw new Error("Forbidden module context");
  const asOf = now.toISOString();
  const facts: ModuleFact[] = [];
  const add = (key: string, label: string, display: string, source: string) => {
    facts.push({ id: `${moduleId}.${key}`, label, display, basis: "FACT", source, asOf });
  };

  if (moduleId === "housekeeping" || moduleId === "maintenance") {
    const { metrics } = await getDashboard(role);
    if (moduleId === "housekeeping") {
      add("open_tasks", "Open Housekeeping tasks", String(metrics.openTasks), "HAVEN Housekeeping dashboard");
      add("cleaning_rooms", "Rooms being cleaned", String(metrics.roomsCleaning), "HAVEN room care");
      add("awaiting_inspection", "Rooms awaiting inspection", String(metrics.roomsAwaitingInspection), "HAVEN room care");
      add("overdue_tasks", "Overdue Housekeeping tasks", String(metrics.overdueHousekeeping), "HAVEN Housekeeping dashboard");
    } else if (moduleId === "maintenance") {
      add("open_orders", "Open maintenance orders", String(metrics.openMaintenance), "HAVEN Maintenance dashboard");
      add("critical_orders", "Urgent or critical maintenance orders", String(metrics.criticalMaintenance), "HAVEN Maintenance dashboard");
      add("out_of_service_rooms", "Out-of-service rooms", String(metrics.outOfServiceRooms), "HAVEN room board");
    }
  } else if (moduleId === "accounting") {
    const [payments, invoices, refunds] = supabase ? await Promise.all([
      readAllRows<PaymentRow>(() => supabase!.from("payments").select("id,status,amount,purpose,verified_at,created_at")),
      readAllRows<InvoiceRow>(() => supabase!.from("invoices").select("id,balance")),
      readAllRows<RefundRow>(() => supabase!.from("refund_requests").select("id,status")),
    ]) : [demoStore.payments as PaymentRow[], demoStore.invoices as InvoiceRow[], demoStore.refunds as RefundRow[]];
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(now);
    const onDay = (value: string | null) => value && new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date(value)) === today;
    const settledToday = payments.filter((item) => item.status === "paid" && onDay(item.verified_at || item.created_at));
    add("pending_verifications", "Pending payment verifications", String(payments.filter((item) => item.status === "pending_verification").length), "HAVEN payments");
    add("pending_refunds", "Pending refund requests", String(refunds.filter((item) => ["pending", "failed"].includes(item.status)).length), "HAVEN refund requests");
    add("outstanding_balances", "Outstanding folio balances", money(invoices.reduce((sum, item) => sum + Number(item.balance || 0), 0)), "HAVEN invoices");
    add("collections_today", "Collections today", money(settledToday.filter((item) => item.purpose !== "refund").reduce((sum, item) => sum + Number(item.amount || 0), 0)), "HAVEN payments");
    add("refunds_today", "Refunds today", money(settledToday.filter((item) => item.purpose === "refund").reduce((sum, item) => sum + Number(item.amount || 0), 0)), "HAVEN payments");
  } else if (moduleId === "inventory") {
    const inputs = await getAnalyticsInputs();
    const items = inputs.inventoryItems;
    const quantity = (item: typeof items[number]) => Number(item.quantity);
    add("items", "Inventory items", String(items.length), "HAVEN inventory");
    add("out_of_stock", "Out-of-stock items", String(items.filter((item) => quantity(item) <= 0).length), "HAVEN inventory");
    add("low_stock", "Low-stock items", String(items.filter((item) => quantity(item) > 0 && quantity(item) <= Number(item.reorder_point)).length), "HAVEN inventory");
  } else if (moduleId === "guest_requests") {
    const client = supabase;
    const rows: RequestRow[] = client
      ? await readAllRows<RequestRow>(() => {
          const query = client.from("guest_requests").select("id,department,status,approval_status,escalation_status");
          return role === "housekeeping" ? query.eq("department", "housekeeping") : query;
        })
      : demoStore.guest_requests.filter((row) => role !== "housekeeping" || row.department === "housekeeping") as RequestRow[];
    const open = rows.filter((row) => ["open", "in_progress"].includes(row.status));
    add("open", "Open guest requests", String(open.length), "HAVEN guest requests");
    add("escalated", "Escalated guest requests", String(open.filter((row) => row.escalation_status === "escalated").length), "HAVEN guest requests");
    add("pending_approval", "Requests pending approval", String(open.filter((row) => row.approval_status === "pending").length), "HAVEN guest requests");
  } else {
    const client = supabase;
    if (!client) throw new Error("Lost & Found database unavailable");
    const rows = await readAllRows<FoundRow>(() => client.from("lost_found_items").select("id,status"));
    const counts = foundMetrics(rows);
    add("in_custody", "Items in custody", String(counts.inCustody), "HAVEN Lost & Found register");
    add("open_claims", "Open claims", String(counts.openClaims), "HAVEN Lost & Found register");
    add("ready_for_release", "Items authorized for release", String(counts.readyForRelease), "HAVEN Lost & Found register");
  }

  return { moduleId, generatedAt: asOf, facts };
}
