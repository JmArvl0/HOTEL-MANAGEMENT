import { loadOversight } from "@/lib/owner-oversight-data";
import { publicJson } from "@/lib/server-errors";
import { guestDepositsEnabled } from "@/lib/online-checkout";
import { xenditConfigured } from "@/lib/xendit";
import { readAllRows } from "@/lib/read-all-rows";
import { getBookingTimezone, hotelDateWithin } from "@/lib/booking";

import { getAccountingLedger, summarizeCollections } from "@/lib/accounting";
import { ROLE_CAPABILITIES } from "@/lib/admin";
import { guardOwner, ownerGuardFailed } from "@/lib/owner-route";
import { bookedOccupancyTrend } from "@/lib/analytics/occupancy";
import type { ReservationLike } from "@/lib/analytics/types";


type Row = Record<string, unknown>;
const activeMaintenance = new Set(["open", "assigned", "in_progress", "waiting_parts", "deferred"]);
const localDate = (value: unknown, timeZone: string) => value ? new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date(String(value))) : "";
const sum = (rows: Row[], key: string) => rows.reduce((total, row) => total + Number(row[key] || 0), 0);

function redactPartyAudit(snapshot: unknown) {
  if (!snapshot || typeof snapshot !== "object") return snapshot;
  const row = snapshot as Row;
  if (!Array.isArray(row.members)) return snapshot;
  return { ...row, members: row.members.map(member => {
    if (!member || typeof member !== "object") return member;
    const details = { ...member };
    delete details.dateOfBirth;
    delete details.verifiedAgeYears;
    return details;
  }) };
}

export async function GET(request: Request) {
  const context = await guardOwner();
  if (ownerGuardFailed(context)) return context;
  const section = new URL(request.url).searchParams.get("section") ?? "overview";
  const db = context.client;
  try {
    if (section === "operations" || section === "departments") {
      return publicJson({ data: await loadOversight(db, section === "departments") });
    }
    if (section === "financial") {
      const ledger = await getAccountingLedger("owner");
      return publicJson({ data: ledger });
    }
    if (section === "admins") {
      const { data, error } = await db.from("user_accounts").select("id,email,name,role,active,account_status,recovery_required,phone,department,employee_reference,auth_version,created_at,updated_at").in("role", ["owner", "admin"]).order("created_at");
      if (error) throw error;
      return publicJson({ data });
    }
    if (section === "roles") return publicJson({ data: { catalogue: ROLE_CAPABILITIES, ownerPrinciples: ["Broad executive visibility", "Admin and protected-role governance", "Critical policy authority", "Owner-level exception authorization", "No routine departmental execution", "No audit or financial-history bypass"] } });
    if (section === "policy") {
      const { data, error } = await db.from("hotel_operational_policies").select("*").eq("key", "default").single();
      if (error) throw error;
      const { data: policyTrail } = await db.from("audit_logs")
        .select("id,user_id,action,created_at,after_data").eq("entity_type", "hotel_operational_policy")
        .order("created_at", { ascending: false }).limit(20);
      const policyActors = [...new Set(((policyTrail ?? []) as Row[]).map((entry) => String(entry.user_id || "")).filter(Boolean))];
      const { data: policyUsers } = policyActors.length
        ? await db.from("user_accounts").select("id,name,role").in("id", policyActors)
        : { data: [] };
      return publicJson({ data: {
        policy: data,
        trail: (policyTrail ?? []).map((entry) => ({
          ...entry,
          actorName: policyUsers?.find((u) => u.id === entry.user_id)?.name ?? "Unknown",
        })),
      } });
    }
    if (section === "payments") {
      const { data: policy, error: policyError } = await db.from("hotel_operational_policies")
        .select("deposit_method,version,updated_at")
        .eq("key", "default").maybeSingle();
      if (policyError) throw policyError;
      if (!policy) return publicJson({ error: "Payment settings unavailable." }, { status: 503 });
      const { data: trail } = await db.from("audit_logs")
        .select("id,user_id,action,created_at,after_data").eq("entity_type", "hotel_payment_destination")
        .order("created_at", { ascending: false }).limit(20);
      const actors = [...new Set(((trail ?? []) as Row[]).map((entry) => String(entry.user_id || "")).filter(Boolean))];
      const { data: users } = actors.length
        ? await db.from("user_accounts").select("id,name,role").in("id", actors)
        : { data: [] };
      const latest = ((trail ?? []) as Row[])[0];
      return publicJson({ data: {
        depositMethod: guestDepositsEnabled(policy.deposit_method) ? "xendit" : "off",
        version: policy.version,
        xenditConfigured: xenditConfigured(),
        lastUpdated: latest?.created_at ?? policy.updated_at ?? null,
        lastUpdatedBy: users?.find((u) => u.id === latest?.user_id)?.name ?? null,
        trail: (trail ?? []).map((entry) => ({
          id: entry.id,
          created_at: entry.created_at,
          action: entry.action,
          reason: entry.after_data?.reason ?? null,
          actorName: users?.find((u) => u.id === entry.user_id)?.name ?? "Unknown",
        })),
      } });
    }
    if (section === "audit" || section === "security") {
      let query = db.from("audit_logs").select("id,user_id,action,entity_type,entity_id,before_data,after_data,ip_address,created_at").order("created_at", { ascending: false }).limit(150);
      if (section === "security") query = query.or("action.ilike.admin_%,action.ilike.owner_%,action.ilike.%recovery%,action.ilike.%password%,action.ilike.%role%,action.ilike.%status%");
      const { data, error } = await query;
      if (error) throw error;
      return publicJson({ data: data.map(row => row.action === "reservation_party_update"
        ? { ...row, before_data: redactPartyAudit(row.before_data), after_data: redactPartyAudit(row.after_data) }
        : row) });
    }
    if (section === "exceptions") {
      // Embed only the display fields. A bounded page never needs an unbounded IN list.
      // The ungenerated client infers arrays even for these to-one foreign keys.
      type Relation<T> = T | T[] | null;
      const one = <T>(value: Relation<T>) => Array.isArray(value) ? value[0] : value;
      type Person = Relation<{ name: string }>;
      type Case = Row & {
        stay: Relation<{ confirmation_number: string; guest_name: string; room_type: string; room_number: string | null;
          check_in: string; check_out: string; status: string }>;
        requester: Person; escalator: Person; reviewer: Person; executor: Person;
      };
      const [rows, timeZone] = await Promise.all([
        readAllRows<Case>(() => db.from("manager_approval_requests").select(`
          id,request_type,related_entity_type,related_entity_id,reservation_id,department,severity,reason,
          requested_action,normal_policy_result,requested_by,requested_at,status,reviewed_by,reviewed_at,
          decision_reason,execution_status,executed_by,executed_at,guest_accepted_at,version,authority_level,
          owner_escalated_by,owner_escalated_at,owner_escalation_reason,owner_reviewed_by,owner_reviewed_at,
          stay:reservations!reservation_id(confirmation_number,guest_name,room_type,room_number,check_in,check_out,status),
          requester:user_accounts!requested_by(name),escalator:user_accounts!owner_escalated_by(name),
          reviewer:user_accounts!owner_reviewed_by(name),executor:user_accounts!executed_by(name)
        `).eq("authority_level", "owner")),
        getBookingTimezone(),
      ]);
      const items = rows.map(({ stay: reservation, requester, escalator, reviewer, executor, ...row }) => {
        const stay = one(reservation);
        return {
          ...row, reservation_reference: stay?.confirmation_number ?? row.reservation_id, guest_name: stay?.guest_name,
          current_room: stay?.room_number, current_room_type: stay?.room_type, reservation_status: stay?.status,
          stay_dates: stay ? stay.check_in + " to " + stay.check_out : null,
          requester_name: one(requester)?.name, escalator_name: one(escalator)?.name, reviewer_name: one(reviewer)?.name,
          executor_name: one(executor)?.name,
        };
      });
      return publicJson({ data: { items, timeZone, at: Date.now() } });
    }

    // Overview reads only what it reports: active/upcoming stays plus 90 days
    // of departures (arrivals, departures, 7-day trend), and only folios that
    // still carry a balance or credit (the totals ignore zero rows).
    const since = hotelDateWithin(-90, await getBookingTimezone());
    const [policyResult, reservationResult, roomResult, taskResult, maintenanceResult, requestResult, invoiceResult, paymentResult, userResult, approvalResult, auditResult] = await Promise.all([
      db.from("hotel_operational_policies").select("hotel_timezone,housekeeping_turnover_overdue_minutes,guest_request_overdue_minutes").eq("key", "default").maybeSingle(),
      readAllRows(() => db.from("reservations").select("id,confirmation_number,room_id,room_number,room_type,check_in,check_out,status,source,total,created_at").or(`status.in.(pending,confirmed,checked_in),check_out.gte.${since}`).order("created_at", { ascending: false })).then(data => ({ data, error: null })),
      readAllRows(() => db.from("rooms").select("id,number,floor,type,status,housekeeping,administratively_active").order("number")).then(data => ({ data, error: null })),
      readAllRows(() => db.from("housekeeping_tasks").select("id,room_id,room_number,task,priority,status,created_at,completed_at").order("created_at", { ascending: false })).then(data => ({ data, error: null })),
      readAllRows(() => db.from("maintenance_orders").select("id,room_id,room_number,issue,priority,severity,status,serviceability_impact,assigned_user_id,created_at,completed_at").order("created_at", { ascending: false })).then(data => ({ data, error: null })),
      readAllRows(() => db.from("guest_requests").select("id,department,priority,severity,status,escalation_status,created_at,due_at").order("created_at", { ascending: false })).then(data => ({ data, error: null })),
      readAllRows(() => db.from("invoices").select("id,reservation_id,amount,paid,balance,credit_balance,status,created_at").or("balance.gt.0,credit_balance.gt.0").order("created_at", { ascending: false })).then(data => ({ data, error: null })),
      readAllRows(() => db.from("payments").select("id,reservation_id,purpose,method,amount,status,verified_at,created_at").order("created_at", { ascending: false })).then(data => ({ data, error: null })),
      readAllRows(() => db.from("user_accounts").select("id,role,active,account_status,recovery_required,created_at")).then(data => ({ data, error: null })),
      readAllRows(() => db.from("manager_approval_requests").select("id,request_type,department,severity,status,execution_status,authority_level,requested_at").order("requested_at", { ascending: false })).then(data => ({ data, error: null })),
      db.from("audit_logs").select("id,action,entity_type,entity_id,created_at").order("created_at", { ascending: false }).limit(12)
    ]);
    for (const result of [reservationResult, roomResult, taskResult, maintenanceResult, requestResult, invoiceResult, paymentResult, userResult, approvalResult, auditResult]) if (result.error) throw result.error;
    const timeZone = policyResult.data?.hotel_timezone ?? "Asia/Manila";
    const today = localDate(new Date(), timeZone);
    const reservations = (reservationResult.data ?? []) as Row[], rooms = (roomResult.data ?? []) as Row[], tasks = (taskResult.data ?? []) as Row[], maintenance = (maintenanceResult.data ?? []) as Row[], requests = (requestResult.data ?? []) as Row[], invoices = (invoiceResult.data ?? []) as Row[], payments = (paymentResult.data ?? []) as Row[], users = (userResult.data ?? []) as Row[], approvals = (approvalResult.data ?? []) as Row[];
    const blockedOrders = maintenance.filter((row) => activeMaintenance.has(String(row.status)) && ["blocked", "out_of_service"].includes(String(row.serviceability_impact)));
    const blockedRoomIds = new Set(blockedOrders.map((row) => row.room_id));
    const serviceableRooms = rooms.filter((row) => row.administratively_active !== false && !blockedRoomIds.has(row.id));
    const occupied = rooms.filter((row) => row.status === "occupied").length;
    const now = Date.now(), taskOverdue = Number(policyResult.data?.housekeeping_turnover_overdue_minutes ?? 180), requestOverdue = Number(policyResult.data?.guest_request_overdue_minutes ?? 60);
    const ageMinutes = (value: unknown) => value ? Math.max((now - new Date(String(value)).getTime()) / 60000, 0) : 0;
    const overdueTasks = tasks.filter((row) => row.status !== "completed" && ageMinutes(row.created_at) > taskOverdue);
    const overdueRequests = requests.filter((row) => row.status !== "completed" && ((row.due_at && new Date(String(row.due_at)).getTime() < now) || ageMinutes(row.created_at) > requestOverdue));
    const settled = payments.filter((row) => row.status === "paid");
    const financial = { ...summarizeCollections(settled), outstandingBalance: sum(invoices, "balance"), folioCredit: sum(invoices, "credit_balance") };
    // Booked occupancy on the engine's shared night-covering basis — see
    // bookedOccupancyTrend. Not the live room rack in metrics.occupancy.
    const occupancySeries = bookedOccupancyTrend(reservations as unknown as ReservationLike[], serviceableRooms.length, today);
    const trend = occupancySeries.map((point) => {
      const dayPayments = settled.filter((row) => localDate(row.verified_at || row.created_at, timeZone) === point.date);
      return { day: point.date, occupancy: point.occupancy, collected: sum(dayPayments.filter((row) => row.purpose !== "refund"), "amount"), refunded: sum(dayPayments.filter((row) => row.purpose === "refund"), "amount") };
    });
    const roleCounts = Object.fromEntries(Object.keys(ROLE_CAPABILITIES).map((role) => [role, users.filter((row) => row.role === role).length]));
    const departmentSummary = {
      frontDesk: { arrivals: reservations.filter((row) => row.check_in === today && ["confirmed", "checked_in"].includes(String(row.status))).length, departures: reservations.filter((row) => row.check_out === today && ["confirmed", "checked_in"].includes(String(row.status))).length, unassignedArrivals: reservations.filter((row) => row.check_in === today && row.status === "confirmed" && !row.room_id).length },
      housekeeping: { open: tasks.filter((row) => row.status !== "completed").length, overdue: overdueTasks.length },
      maintenance: { open: maintenance.filter((row) => activeMaintenance.has(String(row.status))).length, critical: maintenance.filter((row) => activeMaintenance.has(String(row.status)) && ["urgent", "critical"].includes(String(row.priority || row.severity))).length, blockedRooms: blockedRoomIds.size },
      guestService: { open: requests.filter((row) => row.status !== "completed").length, overdue: overdueRequests.length, escalated: requests.filter((row) => ["escalated", "coordinated"].includes(String(row.escalation_status))).length },
      accounting: { outstandingBalance: financial.outstandingBalance, refundsIssued: financial.refundsIssued },
      management: { pending: approvals.filter((row) => row.status === "pending" && row.authority_level !== "owner").length, ownerEscalations: approvals.filter((row) => row.status === "pending" && row.authority_level === "owner").length }
    };
    const data = { timeZone, today, metrics: { occupancy: Math.round((occupied / Math.max(serviceableRooms.length, 1)) * 100), occupied, availableRooms: rooms.filter((row) => row.administratively_active !== false && row.status === "available" && row.housekeeping === "clean" && !blockedRoomIds.has(row.id)).length, blockedRooms: blockedRoomIds.size, outOfServiceRooms: blockedOrders.filter((row) => row.serviceability_impact === "out_of_service").length, overdueHousekeeping: overdueTasks.length, criticalMaintenance: departmentSummary.maintenance.critical, unresolvedEscalations: departmentSummary.guestService.escalated, activeStaff: users.filter((row) => row.role !== "guest" && row.active).length, inactiveStaff: users.filter((row) => row.role !== "guest" && !row.active).length, securityWarnings: users.filter((row) => row.recovery_required || row.account_status === "suspended").length, pendingOwnerExceptions: departmentSummary.management.ownerEscalations }, financial, trend, roleCounts, departmentSummary, risks: { blockedRooms: blockedOrders.slice(0, 20), overdueHousekeeping: overdueTasks.slice(0, 20), overdueGuestRequests: overdueRequests.slice(0, 20), criticalMaintenance: maintenance.filter((row) => activeMaintenance.has(String(row.status)) && ["urgent", "critical"].includes(String(row.priority || row.severity))).slice(0, 20) }, recentAudit: auditResult.data ?? [] };
    return publicJson({ data });
  } catch {
    return publicJson({ error: "Unable to load executive governance data." }, { status: 500 });
  }
}
