import { withRepairArtwork } from "./repair-artwork";
import { cleaningPriority, queuePriority } from "@/lib/service-priority";
import { getBookingGroup } from "@/lib/booking-groups";
import { toCentavos, fromCentavos, getBookingTimezone, hotelDateWithin, hotelToday } from "@/lib/booking";
import { demoStore } from "@/lib/demo-store";
import { canAccess, canCollectPayment, canViewGuestContact, canViewReservationFinancials, canViewTransportation } from "@/lib/permissions";
import { supabase } from "@/lib/supabase";
import type { RecordItem, Resource, Role } from "@/lib/types";
import { dueTime, maintenanceStatuses, REQUEST_OVERDUE_MINUTES } from "@/lib/operating-workload";
import { readAllRows } from "@/lib/read-all-rows";
import { roomBoardStates } from "@/lib/room-rack";
import { ROOM_NIGHT_FIELDS, toRoomNights } from "@/lib/room-nights";
import { guestStayContext, type GuestDirectory } from "@/lib/guest-directory";

export const operationalReservationFields = "id,confirmation_number,guest_id,guest_name,guest_email,room_id,room_number,room_type,check_in,check_out,guests,status,source,total,deposit,deposit_required,payment_status,payment_method,special_requests,request_options,expected_arrival,cancellation_reason,identity_status,identity_verified_at,operational_policy_snapshot,created_at";
export const accountingReservationFields = "id,confirmation_number,guest_name,room_type,check_in,check_out,status,source,total,deposit,deposit_required,payment_status,payment_method,cancellation_reason,created_at";
export const departmentRequestFields = "id,reservation_id,request,department,priority,severity,due_at,escalation_status,escalated_at,status,created_at";
const guestDirectoryFields = "id,name,email,phone,loyalty_tier,loyalty_points,lifetime_spend,stays,created_at";

/** Days of departed history kept in the Front Desk reservation list. */
export const FRONT_DESK_HISTORY_DAYS = 90;

/** Runs `.in(...)` reads in bounded chunks so long id lists stay within URL limits. */
async function readInChunks<T>(ids: string[], read: (chunk: string[]) => Promise<T[]>, size = 150): Promise<T[]> {
  const chunks: string[][] = [];
  for (let index = 0; index < ids.length; index += size) chunks.push(ids.slice(index, index + size));
  return (await Promise.all(chunks.map(read))).flat();
}

function isMissingColumn(error: { code?: string; message?: string } | null, column: string) {
  return error?.code === "42703" && Boolean(error.message?.includes(column));
}

/** Adds the board state the dashboards count, so "Ready to assign" on the Rooms page equals "Rooms ready". */
async function withBoardStates(rooms: RecordItem[]): Promise<RecordItem[]> {
  const today = hotelToday();
  const db = supabase!;
  const [stays, orders] = await Promise.all([
    readAllRows<RecordItem>(() => db.from("reservations").select("id,room_id,status,check_in,check_out").not("room_id", "is", null)
      .or(`status.eq.checked_in,and(status.eq.confirmed,check_out.gt.${today})`).order("id")),
    readAllRows<RecordItem>(() => db.from("maintenance_orders").select("id,room_id,room_number,status,serviceability_impact").in("status", maintenanceStatuses).order("id")),
  ]);
  const states = roomBoardStates(rooms, stays, orders, today);
  return rooms.map(room => ({ ...room, board_state: states.get(String(room.id)) }));
}

export async function listForRole(resource: Resource, role: Role): Promise<RecordItem[]> {
  if (!canAccess(role, resource) || role === "guest") return [];
  if (!supabase) {
    const records = demoStore[resource];
    if (resource === "payments") {
      return records.map((item) => ({
        ...item,
        reservation: demoStore.reservations.find((reservation) => reservation.id === item.reservation_id) ?? null,
      })) as unknown as RecordItem[];
    }
    if (resource === "guest_requests" && ["housekeeping", "maintenance"].includes(role)) return records.filter((item) => item.department === role);
    if (resource === "reservations" && role === "manager") return decorateManagerAttentionDemo(records);
    return records;
  }
  if (resource === "reservations") {
    if (role === "front_desk") {
      // Active and upcoming stays plus a recent window; older history is
      // searched through the paginated Front Office booking page.
      const since = hotelDateWithin(-FRONT_DESK_HISTORY_DAYS, await getBookingTimezone());
      const reservations = await readAllRows(() => supabase!.from("reservations").select(`${operationalReservationFields},checked_in_at,checked_out_at`)
        .or(`status.in.(pending,confirmed,checked_in),check_out.gte.${since}`).order("created_at", { ascending: false }));
      const ids = reservations.map(item => item.id);
      const guestIds = Array.from(new Set(reservations.map(item => item.guest_id).filter(Boolean))) as string[];
      const [invoices, guests] = await Promise.all([
        readInChunks(ids, chunk => readAllRows(() => supabase!.from("invoices").select("id,reservation_id,balance").in("reservation_id", chunk))),
        readInChunks(guestIds, chunk => readAllRows(() => supabase!.from("guests").select("id,phone").in("id", chunk))),
      ]);
      const balances = new Map(invoices.map(invoice => [invoice.reservation_id, invoice.balance]));
      const phones = new Map(guests.map(guest => [guest.id, guest.phone]));
      return reservations.map(item => ({ ...item, folio_balance: balances.get(item.id) ?? null, guest_phone: phones.get(item.guest_id) ?? null })) as RecordItem[];
    }
    if (role === "accounting") {
      const { data, error } = await supabase.from("reservations").select("id,confirmation_number,guest_name,room_type,check_in,check_out,status,source,total,deposit,deposit_required,payment_status,payment_method,cancellation_reason,created_at").order("created_at", { ascending: false });
      if (error) throw error;
      return data as RecordItem[];
    }
    const { data, error } = await supabase.from("reservations").select("id,confirmation_number,guest_id,guest_name,guest_email,room_id,room_number,room_type,check_in,check_out,guests,status,source,total,deposit,deposit_required,payment_status,payment_method,special_requests,expected_arrival,cancellation_reason,identity_status,identity_verified_at,operational_policy_snapshot,checked_in_at,checked_out_at,created_at").order("created_at", { ascending: false });
    if (error) throw error;
    const ids=(data??[]).map(item=>item.id),guestIds=(data??[]).map(item=>item.guest_id).filter(Boolean) as string[];
    const [invoiceResult,guestResult]=await Promise.all([ids.length?supabase.from("invoices").select("reservation_id,balance,status").in("reservation_id",ids):Promise.resolve({data:[]}),guestIds.length?supabase.from("guests").select("id,phone").in("id",guestIds):Promise.resolve({data:[]})]);
    const balances = new Map((invoiceResult.data ?? []).map(invoice => [invoice.reservation_id, invoice.balance]));
    const phones = new Map((guestResult.data ?? []).map(guest => [guest.id, guest.phone]));
    let decorated = (data ?? []).map(item => ({
      ...item,
      folio_balance: balances.get(item.id) ?? null,
      guest_phone: item.guest_id ? phones.get(item.guest_id) ?? null : null,
    })) as RecordItem[];
    if (role === "manager") decorated = await decorateManagerAttention(decorated);
    return decorated;
  }
  if (resource === "guest_requests") {
    let query = supabase.from("guest_requests").select("id,reservation_id,guest_id,request,request_type,repair:requested_action->repair,inventory_item_id,batch_id,approval_status,approval_note,approved_at,department,priority,severity,due_at,escalation_status,escalated_at,manager_resolution,status,completed_at,created_at,reservations(confirmation_number,guest_name,room_type,room_number)");
    if (role === "housekeeping" || role === "maintenance") query = query.eq("department", role);
    const [{ data, error }, policy] = await Promise.all([
      query.order("created_at", { ascending: false }),
      supabase.from("hotel_operational_policies").select("guest_request_overdue_minutes").eq("key", "default").maybeSingle(),
    ]);
    if (error) throw error;
    const minutes = Number(policy.data?.guest_request_overdue_minutes ?? REQUEST_OVERDUE_MINUTES);
    // VIP is only a service tie-break. Never disclose flag notes or fetch flags
    // for the departmental feeds. If this optional lookup fails, use normal order.
    const vip = new Set<string>();
    if (role === "front_desk" || role === "manager") {
      const ids = [...new Set((data ?? []).filter(row => ["open", "in_progress"].includes(row.status))
        .map(row => row.guest_id).filter(Boolean))] as string[];
      const flags = await readInChunks<{ guest_id: string; expires_at: string | null }>(ids, group =>
        readAllRows(() => supabase!.from("guest_operational_flags").select("id,guest_id,expires_at")
          .eq("flag_type", "vip").in("guest_id", group).is("revoked_at", null))).catch(() => []);
      const now = Date.now();
      for (const flag of flags) if (flag.expires_at === null || Date.parse(flag.expires_at) > now) vip.add(flag.guest_id);
    }
    return (data ?? []).map(({ reservations, ...row }) => {
      const item = { ...row, ...queuePriority(row), ...(vip.has(row.guest_id) ? { service_vip: true } : {}), overdue_at: new Date(dueTime(row, minutes)).toISOString() };
      if (role === "housekeeping") {
        const roomContext = Array.isArray(reservations) ? reservations[0] : reservations;
        return { ...item, repair:undefined, guest_id: undefined, reservation: roomContext ? {
          room_number: roomContext.room_number, room_type: roomContext.room_type,
        } : null };
      }
      return { ...item, repair:row.department==="maintenance" && (role==="manager"||role==="front_desk"||role==="maintenance"&&row.approval_status==="approved")?row.repair:undefined, reservation: (reservations ?? null) as unknown as RecordItem | null };
    }) as RecordItem[];
  }
  if (resource === "housekeeping_tasks") {
    const db = supabase;
    const today = hotelToday();
    // Queue work includes outstanding inspections, even when cleaning was finished on an earlier day.
    const buildQueuePage = (cursor: string | null) => {
      const query = db.from("housekeeping_tasks")
        .select("id,room_id,room_number,task,task_type,assignee,assigned_user_id,priority,status,due,notes,reservation_id,guest_request_id,source_type,started_at,completed_at,deferred_at,deferred_reason,inspection_status,inspection_reason,inspected_at,service_outcome,service_outcome_note,service_outcome_at,service_due_at,version,created_at,updated_at")
        .or(`status.is.null,status.not.in.(completed,cancelled),and(status.eq.completed,inspection_status.eq.pending),and(status.eq.completed,completed_at.gte.${today}T00:00:00+08:00)`)
        .order("id").limit(500);
      return cursor === null ? query : query.gt("id", cursor);
    };
    const tasks: NonNullable<Awaited<ReturnType<typeof buildQueuePage>>["data"]> = [];
    let afterId: string | null = null;
    for (;;) {
      const { data, error } = await buildQueuePage(afterId);
      if (error) throw error;
      if (!data?.length) break;
      tasks.push(...data);
      // Changes to tasks on earlier pages do not shift the next page.
      afterId = data[data.length - 1].id;
    }
    const batches = (ids: (string | null)[]) => {
      const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))];
      const groups: string[][] = [];
      for (let start = 0; start < unique.length; start += 75) groups.push(unique.slice(start, start + 75));
      return groups;
    };
    const roomGroups = batches(tasks.map(item => item.room_id));
    const userGroups = batches(tasks.map(item => item.assigned_user_id));
    const [rooms, blocks, arrivals, users, inHouse, policy] = (await Promise.all([
      Promise.all(roomGroups.map(ids => readAllRows(() => db.from("rooms").select("id,type,floor,status,housekeeping,readiness_task_id").in("id", ids)))).then(rows => rows.flat()),
      Promise.all(roomGroups.map(ids => readAllRows(() => db.from("maintenance_orders").select("id,room_id,priority").in("room_id", ids).in("status", ["open", "assigned", "in_progress", "waiting_parts", "deferred"]).in("serviceability_impact", ["blocked", "out_of_service"])))).then(rows => rows.flat()),
      Promise.all(roomGroups.map(ids => readAllRows(() => db.from("reservations").select("id,room_id,check_in,expected_arrival").in("room_id", ids).in("status", ["pending", "confirmed"]).gte("check_in", today).order("check_in").order("expected_arrival", { nullsFirst: false })))).then(rows => rows.flat()),
      Promise.all(userGroups.map(ids => readAllRows(() => db.from("user_accounts").select("id,name").in("id", ids)))).then(rows => rows.flat()),
      Promise.all(roomGroups.map(ids => readAllRows(() => db.from("reservations").select("id,room_id").in("room_id", ids).eq("status", "checked_in")))).then(rows => rows.flat()),
      db.from("hotel_operational_policies").select("check_in_time").eq("key", "default").maybeSingle(),
    ]));
    // Informational only: without the policy, an arrival is simply not flagged as early.
    const standardCheckIn = typeof policy.data?.check_in_time === "string" ? policy.data.check_in_time.slice(0, 5) : null;
    const roomsById = new Map(rooms.map(room => [room.id, room]));
    const namesById = new Map(users.map(user => [user.id, user.name]));
    const blocksByRoom = new Map(blocks.map(order => [order.room_id, order]));
    const arrivalByRoom = new Map<string, typeof arrivals[number]>();
    for (const arrival of arrivals) if (arrival.room_id && !arrivalByRoom.has(arrival.room_id)) arrivalByRoom.set(arrival.room_id, arrival);
    const stayByRoom = new Map(inHouse.map(stay => [stay.room_id, stay.id]));
    const activeStays = new Set(inHouse.map(stay => stay.id));
    const conditions = (await Promise.all(batches(inHouse.map(stay => stay.id)).map(ids => readAllRows(() => db.from("reservation_service_conditions").select("id,reservation_id,set_at").in("reservation_id", ids).eq("condition_type", "dnd").eq("status", "active"))))).flat();
    const dnd = new Map(conditions.map(condition => [condition.reservation_id, condition.set_at]));
    return tasks.sort((a, b) => String(b.created_at ?? "").localeCompare(String(a.created_at ?? ""))).map(item => {
      const room = roomsById.get(item.room_id ?? "");
      const block = blocksByRoom.get(item.room_id);
      const arrival = arrivalByRoom.get(item.room_id ?? "");
      const rating = cleaningPriority({ ...item, next_arrival: arrival?.check_in, next_arrival_time: arrival?.expected_arrival }, "", today);
      const activeReservationId = item.reservation_id && activeStays.has(item.reservation_id)
        ? item.reservation_id : stayByRoom.get(item.room_id) ?? null;
      const inspectionSuperseded = item.inspection_status === "pending" && (
        item.task_type === "guest_request" || item.task_type === "stayover_cleaning"
        || Boolean(room?.readiness_task_id && room.readiness_task_id !== item.id)
      );
      return {
        ...item,
        ...(["pending", "assigned", "in_progress", "deferred"].includes(item.status) && item.task_type !== "inspection"
          && (rating.priority !== "normal" || item.priority == null) ? { priority: rating.priority, priority_reason: item.priority !== rating.priority ? rating.reason : undefined } : {}),
        inspection_status: inspectionSuperseded ? "superseded" : item.inspection_status,
        reservation_id: role === "housekeeping" ? undefined : item.reservation_id,
        assigned_to: namesById.get(item.assigned_user_id ?? "") ?? item.assignee ?? "Unassigned",
        room_type: room?.type ?? null, room_floor: room?.floor ?? null, room_status: room?.status ?? null,
        room_housekeeping: room?.housekeeping ?? null, maintenance_blocked: Boolean(block),
        maintenance_priority: block?.priority ?? null, next_arrival: arrival?.check_in ?? null,
        next_arrival_time: arrival?.expected_arrival ?? null,
        next_arrival_early: Boolean(standardCheckIn && /^\d{2}:\d{2}/.test(arrival?.expected_arrival ?? "") && arrival!.expected_arrival.slice(0, 5) < standardCheckIn),
        active_reservation_id: activeReservationId, dnd_active: activeReservationId ? dnd.has(activeReservationId) : false,
        dnd_set_at: activeReservationId ? dnd.get(activeReservationId) ?? null : null,
      };
    }) as RecordItem[];
  }
  if (resource === "payments") {
    const { data, error } = await supabase.from("payments").select("id,reservation_id,invoice_id,purpose,method,reference,amount,currency,status,submitted_at,verified_at,reviewed_at,decision_reason,proof_original_name,proof_size_bytes,proof_uploaded_at,created_at,gateway_checkout_amount,gateway_channel,reservations(guest_name,confirmation_number,room_type,check_in,check_out,deposit_required,deposit,total,status,user_id)").order("created_at", { ascending: false });
    if (error) throw error;
    return (data ?? []).map(({ reservations, ...item }) => ({ ...item, reservation: ((reservations ?? null) as unknown as RecordItem | null) })) as RecordItem[];
  }
  if (resource === "refunds") {
    // normal_policy_amount + exception_approval_id distinguish the two refund
    // paths: policy-computed (approval null — Accounting processes directly,
    // no Manager step) vs Manager-approved exception. The linked approval's
    // state is batch-fetched so the queue can badge each row.
    const { data, error } = await supabase.from("refund_requests").select("id,reservation_id,invoice_id,reason,paid_deposit,refund_basis_points,eligible_amount,normal_policy_amount,exception_approval_id,status,processed_at,reference,created_at").order("created_at", { ascending: false });
    if (error) throw error;
    const ids = (data ?? []).map((item) => item.id);
    const approvalIds = Array.from(new Set((data ?? []).map((item) => item.exception_approval_id).filter(Boolean))) as string[];
    const [attemptsResult, approvalsResult, handoffResult] = await Promise.all([
      ids.length ? supabase.from("refund_attempts").select("refund_request_id,status,reason,attempted_at").in("refund_request_id", ids) : Promise.resolve({ data: [] }),
      approvalIds.length ? supabase.from("manager_approval_requests").select("id,status,execution_status").in("id", approvalIds) : Promise.resolve({ data: [] }),
      // Finance handoff state is informational: an unavailable table never blocks the queue.
      ids.length ? supabase.from("finance_handoffs").select("source_id,status").eq("kind", "refund_request").in("source_id", ids) : Promise.resolve({ data: [] }),
    ]);
    const attempts = attemptsResult.data ?? [];
    return (data ?? []).map((item) => {
      const own = attempts.filter((attempt) => attempt.refund_request_id === item.id);
      const failure = own.filter((attempt) => attempt.status === "failed").sort((a, b) => String(b.attempted_at).localeCompare(String(a.attempted_at)))[0];
      const approval = approvalsResult.data?.find((value) => value.id === item.exception_approval_id);
      return { ...item, attempts: own.length, processed_amount: item.status === "processed" ? item.eligible_amount : 0, last_failure: failure?.reason ?? null, approval_status: approval?.status ?? null, approval_execution_status: approval?.execution_status ?? null, finance_handoff_status: (handoffResult.data ?? []).find((value) => value.source_id === item.id)?.status ?? null };
    }) as RecordItem[];
  }
  if (resource === "rooms" && ["housekeeping", "maintenance"].includes(role)) {
    const { data, error } = await supabase.from("rooms").select("id,number,floor,type,status,housekeeping,administratively_active,created_at").order("created_at", { ascending: false });
    if (error) throw error;
    return withBoardStates(data as RecordItem[]);
  }
  if (resource === "inventory" && ["housekeeping", "maintenance", "front_desk"].includes(role)) {
    const { data, error } = await supabase.from("inventory").select("id,name,category,quantity,reorder_point,unit,status,created_at").order("created_at", { ascending: false });
    if (error) throw error;
    return data as RecordItem[];
  }
  if (resource === "maintenance_orders") {
    const { data, error } = await supabase.from("maintenance_orders").select("id,room_id,room_number,reservation_id,guest_request_id,target_type,target_label,issue,category,assignee,assigned_user_id,priority,severity,status,serviceability_impact,serviceability_reason,diagnosis,parts_required,parts_status,external_service_required,estimated_completion,waiting_reason,resolution,notes,version,cleanup_required,source_type,created_at,updated_at,resolved_at,completed_at").order("created_at", { ascending: false });
    if (error) throw error;
    if (role === "manager" || role === "maintenance") return await withRepairArtwork(supabase, data ?? []) as RecordItem[];
    return data as RecordItem[];
  }
  if (resource === "invoices") {
    const { data, error } = await supabase.from("invoices").select("id,reservation_id,guest_name,currency,amount,paid,balance,credit_balance,status,method,due_date,created_at").order("created_at", { ascending: false });
    if (error) throw error;
    return data as RecordItem[];
  }
  if (resource === "guests") {
    const records = await readAllRows(() => supabase!.from("guests").select(`${guestDirectoryFields},merged_into_guest_id`).order("created_at", { ascending: false }))
      .catch((error: { code?: string; message?: string }) => {
        if (isMissingColumn(error, "merged_into_guest_id")) return readAllRows(() => supabase!.from("guests").select(guestDirectoryFields).order("created_at", { ascending: false }));
        throw error;
      });
    const activeGuests = (records as RecordItem[]).filter(item => !item.merged_into_guest_id);
    const ids=activeGuests.map(item=>String(item.id));
    let aliasRows:{survivor_guest_id:string;alias_type:string;display_value:string}[]=[];
    // Guest merge support is optional on older deployments.
    if(ids.length&&activeGuests.some(guest=>"merged_into_guest_id" in guest)){aliasRows=await readAllRows(() => supabase!.from("guest_aliases").select("survivor_guest_id,alias_type,display_value")) as typeof aliasRows;}
    const searchByGuest = new Map<string, string[]>();
    for (const alias of aliasRows) searchByGuest.set(alias.survivor_guest_id, [...(searchByGuest.get(alias.survivor_guest_id) ?? []), alias.display_value]);
    return activeGuests.map(guest=>({...guest,merge_alias_search:(searchByGuest.get(String(guest.id)) ?? []).join(" ")})) as RecordItem[];
  }
  // Rooms carry only the type NAME — attach its badge color key so the room-card
  // grid can render the shared room-type badge (one extra query, one small table).
  if (resource === "rooms") {
    const { data, error } = await supabase.from("rooms")
      .select("id,number,floor,type,rate,status,housekeeping,amenities,wing,administratively_active,created_at")
      .order("created_at", { ascending: false });
    if (error) throw error;
    const { data: types } = await supabase.from("room_types").select("name,badge_color_key");
    const colors = new Map((types ?? []).map((type) => [String(type.name), type.badge_color_key]));
    return withBoardStates((data ?? []).map((item) => ({ ...item, room_type_color: colors.get(String(item.type)) ?? null })) as RecordItem[]);
  }
  if (resource === "inventory") {
    const { data, error } = await supabase.from("inventory")
      .select("id,name,category,quantity,reorder_point,unit,status,unit_cost,vendor_id,created_at,updated_at")
      .order("created_at", { ascending: false });
    if (error) throw error;
    return data as RecordItem[];
  }
  if (resource === "staff") {
    const { data, error } = await supabase.from("staff")
      .select("id,name,role,department,shift,attendance,status,created_at")
      .order("created_at", { ascending: false });
    if (error) throw error;
    return data as RecordItem[];
  }
  return [];
}

const OPEN_MAINTENANCE_STATUSES = ["open", "assigned", "in_progress", "waiting_parts", "deferred"];
const BLOCKING_SERVICEABILITY = ["blocked", "out_of_service"];
const ACTIVE_TRANSPORT_STATUSES = ["REQUESTED", "REVIEWED", "SCHEDULED", "ASSIGNED", "IN_PROGRESS"];

/**
 * Manager oversight decoration for the reservations list — batched lookups only
 * (no per-row queries) that attach the read-only inputs lib/manager-attention
 * derives its issue badges from: authoritative room state, pending approvals,
 * live transportation, unresolved refunds, and escalated guest requests.
 */
async function decorateManagerAttention(reservations: RecordItem[]): Promise<RecordItem[]> {
  if (!supabase) return reservations; // demo mode never reaches here — listForRole routes to the demo twin
  const roomIds = reservations.map((item) => item.room_id).filter(Boolean) as string[];
  const ids = reservations.map((item) => item.id);
  const [rooms, maintenance, approvals, transportation, refunds, escalated] = await Promise.all([
    roomIds.length ? supabase.from("rooms").select("id,number,status,housekeeping,administratively_active").in("id", roomIds) : Promise.resolve({ data: [] as RecordItem[] }),
    roomIds.length ? supabase.from("maintenance_orders").select("room_id").in("room_id", roomIds).in("status", OPEN_MAINTENANCE_STATUSES).in("serviceability_impact", BLOCKING_SERVICEABILITY) : Promise.resolve({ data: [] as RecordItem[] }),
    ids.length ? supabase.from("manager_approval_requests").select("reservation_id,request_type,severity").eq("status", "pending").in("reservation_id", ids) : Promise.resolve({ data: [] as RecordItem[] }),
    ids.length ? supabase.from("transportation_requests").select("reservation_id,service_type,status,pickup_date").in("status", ACTIVE_TRANSPORT_STATUSES).in("reservation_id", ids) : Promise.resolve({ data: [] as RecordItem[] }),
    ids.length ? supabase.from("refund_requests").select("reservation_id").in("status", ["pending", "failed"]).in("reservation_id", ids) : Promise.resolve({ data: [] as RecordItem[] }),
    ids.length ? supabase.from("guest_requests").select("reservation_id").eq("escalation_status", "escalated").neq("status", "completed").in("reservation_id", ids) : Promise.resolve({ data: [] as RecordItem[] }),
  ]);
  return reservations.map((item) => {
    const room = rooms.data?.find((value) => value.id === item.room_id) ?? null;
    const approval = approvals.data?.find((value) => value.reservation_id === item.id) ?? null;
    const transport = transportation.data?.find((value) => value.reservation_id === item.id) ?? null;
    return {
      ...item,
      room_status: room?.status ?? null,
      room_housekeeping: room?.housekeeping ?? null,
      room_administratively_active: room ? room.administratively_active !== false : null,
      room_maintenance_blocked: Boolean(maintenance.data?.some((value) => value.room_id === item.room_id)),
      pending_approval_type: approval?.request_type ?? null,
      pending_approval_severity: approval?.severity ?? null,
      transport_status: transport?.status ?? null,
      transport_pickup_date: transport?.pickup_date ?? null,
      refund_pending: Boolean(refunds.data?.some((value) => value.reservation_id === item.id)),
      escalated_request: Boolean(escalated.data?.some((value) => value.reservation_id === item.id)),
    };
  });
}

/** Demo-mode twin: derive room readiness from the demo store; the rest stays absent. */
function decorateManagerAttentionDemo(reservations: RecordItem[]): RecordItem[] {
  return reservations.map((item) => {
    const room = demoStore.rooms.find((value) => String(value.number) === String(item.room_number)) ?? null;
    const blocked = room ? demoStore.maintenance_orders.some((order) => String(order.room_number) === String(room.number) && ["open", "in_progress"].includes(String(order.status))) : false;
    return { ...item, room_status: room?.status ?? null, room_housekeeping: room?.housekeeping ?? null, room_administratively_active: room ? true : null, room_maintenance_blocked: blocked };
  });
}

export async function getStaffReservation(id: string, role: Role) {
  if (!canViewReservationFinancials(role)) return null;
  const operational = role !== "accounting";
  if (!supabase) {
    const reservation = demoStore.reservations.find((item) => item.id === id);
    return reservation ? { reservation, group: null, guest: null, invoice: null, payments: [], charges: [], roomNights: [], adjustments: [], refunds: [], refundAttempts: [], documents: [], changeRequests: [], assignments: [], requests: [], room: null, maintenance: [], transportation: [], approvals: [], turnover: null } : null;
  }
  const operationalFields = "id,confirmation_number,guest_id,guest_name,guest_email,room_id,room_number,room_type,check_in,check_out,guests,status,source,total,deposit,deposit_required,payment_status,payment_method,special_requests,request_options,expected_arrival,cancellation_reason,identity_status,identity_verified_at,operational_policy_snapshot,checked_in_at,checked_out_at,nightly_rates,promo_snapshot,discount_amount,created_at,booking_group_id,group_position";
  const readOperational = (fields: string) => supabase!.from("reservations").select(fields).eq("id", id).maybeSingle();
  let result = role === "accounting"
    ? await supabase.from("reservations").select("id,confirmation_number,guest_name,room_type,check_in,check_out,status,source,total,promo_snapshot,discount_amount,deposit,deposit_required,payment_status,payment_method,cancellation_reason,created_at,booking_group_id,group_position").eq("id", id).maybeSingle()
    : await readOperational(`${operationalFields},guest_phone`);
  if (result.error?.code === "42703" && result.error.message.includes("reservations.guest_phone")) result = await readOperational(operationalFields);
  if (result.error) throw result.error;
  const reservation = result.data as unknown as RecordItem | null;
  if (!reservation) return null;
  const [{data:invoice},{data:payments},{data:charges},{data:adjustments},{data:refunds},{data:documents},{data:changeRequests},{data:assignments},{data:requests},{data:room},{data:maintenance},{data:transportation},{data:approvals},{data:turnover},{data:roomNights}] = await Promise.all([
    supabase.from("invoices").select("id,reservation_id,amount,paid,balance,credit_balance,status,method,due_date").eq("reservation_id",id).maybeSingle(),
    supabase.from("payments").select("id,purpose,method,reference,amount,currency,status,submitted_at,verified_at,reviewed_at,decision_reason,created_at,gateway_checkout_amount,gateway_channel").eq("reservation_id",id).order("created_at",{ascending:false}),
    supabase.from("folio_charges").select("id,description,category,amount,status,source,created_at").eq("reservation_id",id).order("created_at",{ascending:false}),
    supabase.from("financial_adjustments").select("id,transaction_type,direction,amount,reason,source_charge_id,created_at").eq("reservation_id",id).order("created_at",{ascending:false}),
    supabase.from("refund_requests").select("id,eligible_amount,refund_basis_points,status,reference,created_at,processed_at").eq("reservation_id",id).order("created_at",{ascending:false}),
    supabase.from("financial_documents").select("id,payment_id,document_number,document_type,created_at,folio_stage:snapshot->>folioStage").eq("reservation_id",id).order("created_at",{ascending:false}),
    operational ? supabase.from("reservation_change_requests").select("id,requested_check_in,requested_check_out,requested_room_type,reason,status,created_at,reviewed_at,calculated_total,payment_difference,original_check_in:amendment_quote->>checkIn,original_check_out:amendment_quote->>checkOut,original_room_type:amendment_quote->>roomType,quoted_rates:amendment_quote->nightlyRates").eq("reservation_id",id).order("created_at",{ascending:false}) : Promise.resolve({data:[]}),
    operational ? supabase.from("reservation_room_assignments").select("id,room_id,room:rooms(number),check_in,check_out,assigned_at,released_at,status,reason,is_upgrade").eq("reservation_id",id).order("assigned_at",{ascending:false}) : Promise.resolve({data:[]}),
    operational ? supabase.from("guest_requests").select("id,request,request_type,requested_check_out,department,priority,status,created_at").eq("reservation_id",id).order("created_at",{ascending:false}) : Promise.resolve({data:[]}),
    reservation.room_id?supabase.from("rooms").select("id,number,type,status,housekeeping,administratively_active").eq("id",reservation.room_id).maybeSingle():Promise.resolve({data:null}),
    reservation.room_id?supabase.from("maintenance_orders").select("id,issue,priority,status,serviceability_impact,estimated_completion,created_at").eq("room_id",reservation.room_id).in("status",["open","assigned","in_progress","waiting_parts","deferred"]):Promise.resolve({data:[]}),
    // Manager oversight extras — read-only, batched into the same Promise.all (no N+1).
    canViewTransportation(role)?supabase.from("transportation_requests").select("id,service_type,status,pickup_location,dropoff_location,pickup_date,pickup_time,return_date,return_time,driver_name,vehicle_type_id,fare_amount").eq("reservation_id",id).order("created_at",{ascending:false}):Promise.resolve({data:[]}),
    (role==="manager"||role==="owner")?supabase.from("manager_approval_requests").select("id,request_type,severity,status,requested_at,requested_action,reason,decision_reason,execution_status,executed_at").eq("reservation_id",id).order("requested_at",{ascending:false}):Promise.resolve({data:[]}),
    operational ? supabase.from("housekeeping_tasks").select("id,task_type,status,started_at,completed_at,inspection_status").eq("reservation_id",id).eq("task_type","checkout_cleaning").order("created_at",{ascending:false}).limit(1) : Promise.resolve({data:[]}),
    supabase.from("room_charge_postings").select(ROOM_NIGHT_FIELDS).eq("reservation_id",id)
  ]);
  const group = await getBookingGroup(reservation.booking_group_id as string | null);
  const refundIds=(refunds??[]).map(item=>item.id);
  const refundAttempts=refundIds.length?((await supabase.from("refund_attempts").select("id,refund_request_id,status,reference,reason,attempted_at").in("refund_request_id",refundIds).order("attempted_at",{ascending:false})).data??[]):[];
  let guest: RecordItem | null = null;
  if (role !== "accounting" && reservation.guest_id) {
    const result = await supabase.from("guests").select("id,name,email,phone,loyalty_tier,preferences,special_requests,nationality,address").eq("id", reservation.guest_id).maybeSingle();
    guest = result.data as RecordItem | null;
  }
  const closedAction = reservation.status === "cancelled" ? "cancel_reservation" : reservation.status === "no_show" ? "reservation_no_show" : null;
  const closed = closedAction && role !== "accounting" ? await supabase.from("audit_logs").select("created_at").eq("entity_type", "reservation").eq("entity_id", id).eq("action", closedAction).order("created_at", { ascending: false }).limit(1).maybeSingle() : null;
  const departureApproval = reservation.status === "checked_out" && Number(invoice?.balance) > 0 && canCollectPayment(role)
    ? await supabase.from("manager_approval_requests").select("id").eq("reservation_id", id)
      .eq("request_type", "checkout_exception").eq("status", "approved").eq("execution_status", "executed").limit(1).maybeSingle()
    : null;
  const history = (assignments ?? []).map(({room, ...assignment}) => ({
    ...assignment, room_number: (Array.isArray(room) ? room[0] : room)?.number ?? null,
  }));
  return { reservation, group, guest, invoice: invoice as RecordItem | null, payments: (payments ?? []) as RecordItem[], charges:(charges??[])as RecordItem[], roomNights:toRoomNights(roomNights??[]), adjustments:(adjustments??[])as RecordItem[], refunds:(refunds??[])as RecordItem[], refundAttempts:refundAttempts as RecordItem[], documents:(documents??[])as RecordItem[], changeRequests:(changeRequests??[])as RecordItem[], assignments:history as RecordItem[], requests:(requests??[])as RecordItem[], room:room as RecordItem|null, maintenance:(maintenance??[])as RecordItem[], transportation:(transportation??[])as RecordItem[], approvals:(approvals??[])as RecordItem[], turnover:(turnover?.[0] ?? null) as RecordItem|null, closedAt: closed?.data?.created_at ?? null, canCollectDepartureBalance: Boolean(departureApproval?.data) };
}

// Read-only room dossier: current state, room-type facts, physical booking history
// (reservation_room_assignments), housekeeping and maintenance history. Booking data
// is only gathered for roles that may see reservations and guest contact at all;
// housekeeping/maintenance receive the operational sections only.
export async function getRoomDetail(id: string, role: Role) {
  if (!canAccess(role, "rooms")) return null;
  const bookingVisible = canAccess(role, "reservations") && canViewGuestContact(role);
  if (!supabase) {
    const room = demoStore.rooms.find((item) => item.id === id);
    if (!room) return null;
    const reservations = bookingVisible ? demoStore.reservations.filter((item) => String(item.room_number) === String(room.number)) : [];
    const tasks = demoStore.housekeeping_tasks.filter((item) => String(item.room_number) === String(room.number));
    const orders = demoStore.maintenance_orders.filter((item) => String(item.room_number) === String(room.number));
    return { room, roomType: null, bookingVisible, currentStay: reservations.find((item) => item.status === "checked_in") ?? null, nextReservation: reservations.find((item) => ["pending", "confirmed"].includes(String(item.status))) ?? null, assignments: reservations.map((reservation) => ({ id: String(reservation.id), room_id: id, check_in: reservation.check_in, check_out: reservation.check_out, status: "completed", reason: null, is_upgrade: false, reservation })), tasks, orders: orders.map((order) => ({ ...order, assigned_to: order.assignee ?? "Unassigned", events: [] })), blocked: orders.some((order) => ["open", "assigned", "in_progress", "waiting_parts", "deferred"].includes(String(order.status)) && ["blocked", "out_of_service"].includes(String(order.serviceability_impact ?? "serviceable"))) };
  }
  const roomFields = "id,number,floor,type,status,housekeeping,amenities,wing,administratively_active,updated_at";
  const configurationFields = "rate,administrative_designation,deactivated_at,deactivation_reason,configuration_version";
  const roomResult = await supabase.from("rooms").select(bookingVisible ? `${roomFields},${configurationFields}` : roomFields).eq("id", id).maybeSingle();
  if (roomResult.error) throw roomResult.error;
  const room = roomResult.data as RecordItem | null;
  if (!room) return null;
  const [{data: roomType}, {data: assignments}, {data: currentStay}, {data: nextReservation}, {data: tasks}, {data: orders}] = await Promise.all([
    supabase.from("room_types").select(bookingVisible ? "name,description,max_guests,beds,size_sqm,base_rate,amenities,photo_urls" : "name,description,max_guests,beds,size_sqm,amenities,photo_urls").eq("name", String(room.type)).maybeSingle(),
    bookingVisible ? supabase.from("reservation_room_assignments").select("id,room_id,check_in,check_out,assigned_at,released_at,status,reason,is_upgrade,reservations(id,confirmation_number,guest_name,status,check_in,check_out,checked_in_at,checked_out_at)").eq("room_id", id).order("check_in", { ascending: false }).limit(25) : Promise.resolve({ data: [] }),
    bookingVisible ? supabase.from("reservations").select("id,confirmation_number,guest_id,guest_name,check_in,check_out,guests,status,checked_in_at").eq("room_id", id).eq("status", "checked_in").maybeSingle() : Promise.resolve({ data: null }),
    bookingVisible ? supabase.from("reservations").select("id,confirmation_number,guest_id,guest_name,check_in,check_out,guests,status,expected_arrival").eq("room_id", id).in("status", ["pending", "confirmed"]).gt("check_out", hotelToday()).order("check_in", { ascending: true }).limit(1).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from("housekeeping_tasks").select("id,task,task_type,assignee,assigned_user_id,priority,status,notes,started_at,completed_at,completed_by,deferred_at,deferred_reason,inspection_status,inspected_by,inspected_at,created_at").eq("room_id", id).order("created_at", { ascending: false }).limit(15),
    supabase.from("maintenance_orders").select("id,issue,category,assignee,assigned_user_id,priority,status,serviceability_impact,serviceability_reason,diagnosis,resolution,created_at,started_at,resolved_at,completed_at").eq("room_id", id).order("created_at", { ascending: false }).limit(15)
  ]);
  const userIds = Array.from(new Set([...(tasks ?? []).flatMap((task) => [task.assigned_user_id, task.completed_by, task.inspected_by]), ...(orders ?? []).map((order) => order.assigned_user_id)].filter(Boolean))) as string[];
  const activeOrderIds = (orders ?? []).filter((order) => !["resolved", "completed", "cancelled"].includes(String(order.status))).map((order) => order.id);
  const [usersResult, eventsResult] = await Promise.all([
    userIds.length ? supabase.from("user_accounts").select("id,name").in("id", userIds) : Promise.resolve({ data: [] }),
    activeOrderIds.length ? supabase.from("maintenance_order_events").select("id,order_id,event_type,from_status,to_status,note,created_at").in("order_id", activeOrderIds).order("created_at", { ascending: false }) : Promise.resolve({ data: [] })
  ]);
  const name = (userId: string | null | undefined) => usersResult.data?.find((user) => user.id === userId)?.name ?? null;
  const decoratedTasks = (tasks ?? []).map((task) => ({ ...task, assigned_to: name(task.assigned_user_id) ?? task.assignee ?? "Unassigned", completed_by_name: name(task.completed_by), inspected_by_name: name(task.inspected_by) }));
  const decoratedOrders = (orders ?? []).map((order) => ({ ...order, assigned_to: name(order.assigned_user_id) ?? order.assignee ?? "Unassigned", events: (eventsResult.data ?? []).filter((event) => event.order_id === order.id) }));
  return {
    room,
    roomType: roomType as RecordItem | null,
    bookingVisible,
    currentStay: currentStay as RecordItem | null,
    nextReservation: nextReservation as RecordItem | null,
    assignments: (assignments ?? []).map(({ reservations, ...assignment }) => ({ ...assignment, reservation: ((reservations ?? null) as unknown as RecordItem | null) })) as RecordItem[],
    tasks: decoratedTasks as unknown as RecordItem[],
    orders: decoratedOrders as unknown as RecordItem[],
    blocked: (orders ?? []).some((order) => ["open", "assigned", "in_progress", "waiting_parts", "deferred"].includes(String(order.status)) && ["blocked", "out_of_service"].includes(String(order.serviceability_impact)))
  };
}

function guestStayCounts(stays: RecordItem[]) {
  const count = (status: string) => stays.filter((stay) => String(stay.status) === status).length;
  return {
    current: count("checked_in"),
    upcoming: stays.filter((stay) => ["pending", "confirmed"].includes(String(stay.status))).length,
    completed: count("checked_out"),
    cancelled: count("cancelled"),
    noShow: count("no_show"),
  };
}

// Read-only consolidated guest profile: identity, stay history grouped by state,
// service history (requests, transportation, room assignments, approvals) and
// preferences gathered ONLY from explicitly saved records. Financial totals are
// attached solely for roles that may see reservation financials; payment proofs
// and identity documents are never selected anywhere.
export async function getStaffGuestProfile(id: string, role: Role) {
  if (!canViewGuestContact(role)) return null;
  const financialVisible = canViewReservationFinancials(role);
  if (!supabase) {
    const guest = demoStore.guests.find((item) => item.id === id) ?? null;
    if (!guest) return null;
    const stays = demoStore.reservations.filter((item) => item.guest_name === guest.name);
    const ids = stays.map((stay) => String(stay.id));
    const invoiceRows = financialVisible ? demoStore.invoices.filter((invoice) => ids.includes(String(invoice.reservation_id))) : [];
    const sum = (key: string) => fromCentavos(invoiceRows.reduce((total, row) => total + toCentavos(Number(row[key] || 0)), 0));
    return {
      guest, stays, stayCounts: guestStayCounts(stays),
      requests: demoStore.guest_requests.filter((request) => ids.includes(String(request.reservation_id))),
      transportation: [], assignments: [], approvals: [], invoices: invoiceRows,
      financial: financialVisible ? { billed: sum("amount"), paid: sum("paid"), outstanding: sum("balance") } : null,
      requestOptions: [], financialVisible, partyHistory: [] as RecordItem[],
    };
  }
  const requestedGuest=await supabase.from("guests").select("id,merged_into_guest_id").eq("id",id).maybeSingle();
  const mergeAvailable=!isMissingColumn(requestedGuest.error,"merged_into_guest_id");
  if(requestedGuest.error&&mergeAvailable)throw requestedGuest.error;
  if(mergeAvailable&&!requestedGuest.data)return null;
  const canonicalId=requestedGuest.data?.merged_into_guest_id??id;
  const aliasesResult=mergeAvailable?await supabase.from("guest_aliases").select("source_guest_id,alias_type,display_value").eq("survivor_guest_id",canonicalId).order("created_at",{ascending:false}):{data:[],error:null};
  if(aliasesResult.error)throw aliasesResult.error;
  const mergedGuestIds=Array.from(new Set([canonicalId,...(aliasesResult.data??[]).map(alias=>alias.source_guest_id)]));
  const guestResult = await supabase.from("guests").select("id,name,email,phone,loyalty_tier,loyalty_points,lifetime_spend,stays,preferences,special_requests,nationality,address,created_at").eq("id", canonicalId).maybeSingle();
  if (guestResult.error) throw guestResult.error;
  const guest = guestResult.data as RecordItem | null;
  if (!guest) return null;
  const stayResult = await supabase.from("reservations").select("id,confirmation_number,room_id,room_number,room_type,check_in,check_out,guests,status,source,total,deposit,deposit_required,payment_status,special_requests,request_options,expected_arrival,identity_status,identity_verified_at,checked_in_at,checked_out_at,cancellation_reason,created_at").in("guest_id", mergedGuestIds).order("created_at", { ascending: false });
  if (stayResult.error) throw stayResult.error;
  const stays = (stayResult.data ?? []) as RecordItem[];
  let partyHistory: RecordItem[] = [];
  if (["front_desk", "manager", "owner"].includes(role)) {
    const memberships = await supabase.from("reservation_guests").select("reservation_id,role,removed_at").in("guest_id", mergedGuestIds).is("removed_at", null);
    // Legacy memberships have no soft-removal field. Only that exact missing
    // column permits the older read; other database failures must still surface.
    const membershipResult = isMissingColumn(memberships.error, "removed_at")
      ? await supabase.from("reservation_guests").select("reservation_id,role").in("guest_id", mergedGuestIds)
      : memberships;
    if (membershipResult.error) throw membershipResult.error;
    const partyIds = Array.from(new Set((membershipResult.data ?? []).map(row => row.reservation_id).filter(value => !stays.some(stay => stay.id === value))));
    if (partyIds.length) {
      const history = await supabase.from("reservations").select("id,confirmation_number,room_type,check_in,check_out,status").in("id", partyIds).order("check_in", { ascending: false });
      if (history.error) throw history.error;
      partyHistory = (history.data ?? []).map(row => ({ ...row, party_role: membershipResult.data!.find(member => member.reservation_id === row.id)?.role })) as RecordItem[];
    }
  }
  const ids = stays.map((stay) => String(stay.id));
  const [{ data: requests }, { data: transportation }, { data: assignments }, { data: approvals }, { data: invoices }] = await Promise.all([
    ids.length ? supabase.from("guest_requests").select("id,reservation_id,request,department,priority,severity,status,created_at").in("reservation_id", ids).order("created_at", { ascending: false }) : Promise.resolve({ data: [] }),
    ids.length && canViewTransportation(role) ? supabase.from("transportation_requests").select("id,reservation_id,service_type,status,pickup_location,dropoff_location,pickup_date,pickup_time,driver_name,fare_amount,created_at").in("reservation_id", ids).order("created_at", { ascending: false }) : Promise.resolve({ data: [] }),
    ids.length ? supabase.from("reservation_room_assignments").select("id,reservation_id,room_id,check_in,check_out,assigned_at,released_at,status,reason,is_upgrade").in("reservation_id", ids).order("assigned_at", { ascending: false }) : Promise.resolve({ data: [] }),
    ids.length && (role === "manager" || role === "owner") ? supabase.from("manager_approval_requests").select("id,reservation_id,request_type,severity,status,requested_at,reason,decision_reason").in("reservation_id", ids).order("requested_at", { ascending: false }) : Promise.resolve({ data: [] }),
    ids.length && financialVisible ? supabase.from("invoices").select("id,reservation_id,amount,paid,balance,credit_balance,status").in("reservation_id", ids) : Promise.resolve({ data: [] }),
  ]);
  const invoiceRows = (invoices ?? []) as RecordItem[];
  const sum = (key: string) => fromCentavos(invoiceRows.reduce((total, row) => total + toCentavos(Number(row[key] || 0)), 0));
  return {
    guest, mergedAliases:(aliasesResult.data??[]).map(alias=>({id:alias.source_guest_id,type:alias.alias_type,value:alias.display_value})), stays, stayCounts: guestStayCounts(stays), partyHistory,
    requests: (requests ?? []) as RecordItem[],
    transportation: (transportation ?? []) as RecordItem[],
    assignments: (assignments ?? []) as RecordItem[],
    approvals: (approvals ?? []) as RecordItem[],
    invoices: invoiceRows,
    financial: financialVisible ? { billed: sum("amount"), paid: sum("paid"), outstanding: sum("balance") } : null,
    // Explicit saved request options across bookings — display only, never inferred.
    requestOptions: Array.from(new Set(stays.flatMap((stay) => Array.isArray(stay.request_options) ? stay.request_options.map((option) => String(option)) : []))),
    financialVisible,
  };
}

export async function getStaffGuestDirectory(today: string, role: Role): Promise<GuestDirectory> {
  const guests = await listForRole("guests", role);
  const [stays, flags, aliases] = supabase ? await Promise.all([
    readAllRows(() => supabase!.from("reservations").select("id,guest_id,status,room_number,room_type,check_in,check_out,checked_out_at,expected_arrival")
      .in("status", ["pending", "confirmed", "checked_in", "checked_out"])),
    readAllRows(() => supabase!.from("guest_operational_flags").select("guest_id,flag_type,expires_at").is("revoked_at", null))
      .catch((error: { code?: string; message?: string }) => {
        if (error.code === "PGRST205" && error.message?.includes("guest_operational_flags")) return null;
        throw error;
      }),
    readAllRows(() => supabase!.from("guest_aliases").select("source_guest_id,survivor_guest_id"))
      .catch((error: { code?: string; message?: string }) => {
        if (error.code === "PGRST205" && error.message?.includes("guest_aliases")) return [];
        throw error;
      }),
  ]) : [demoStore.reservations, null, []];
  const canonicalIds = new Map(aliases.map(alias => [String(alias.source_guest_id), String(alias.survivor_guest_id)]));
  const guestIdsByName = new Map(supabase ? [] : guests.map(guest => [String(guest.name), String(guest.id)]));
  const staysByGuest = new Map<string, RecordItem[]>();
  for (const stay of stays as RecordItem[]) {
    const sourceId = String(stay.guest_id ?? guestIdsByName.get(String(stay.guest_name)) ?? "");
    const guestId = canonicalIds.get(sourceId) ?? sourceId;
    if (!guestId) continue;
    const linked = staysByGuest.get(guestId) ?? [];
    linked.push(stay);
    staysByGuest.set(guestId, linked);
  }
  const flagsByGuest = new Map<string, Set<string>>();
  const now = Date.now();
  for (const flag of flags ?? []) {
    if (flag.expires_at && Date.parse(flag.expires_at) <= now) continue;
    const guestId = canonicalIds.get(flag.guest_id) ?? flag.guest_id;
    const linked = flagsByGuest.get(guestId) ?? new Set<string>();
    linked.add(flag.flag_type);
    flagsByGuest.set(guestId, linked);
  }
  return {
    today,
    flagsAvailable: flags !== null,
    rows: guests.map(guest => {
      const { current, next, lastCheckout } = guestStayContext(staysByGuest.get(String(guest.id)) ?? [], today);
      const nextArrival = next ? String(next.check_in).slice(0, 10) : null;
      return {
        guest,
        inHouse: Boolean(current),
        currentCheckout: current?.check_out ? String(current.check_out).slice(0, 10) : null,
        roomType: (current ?? next)?.room_type ? String((current ?? next)?.room_type) : null,
        arrivalTime: next?.expected_arrival ? String(next.expected_arrival) : null,
        currentRoom: current?.room_number ? String(current.room_number) : null,
        arrivingToday: nextArrival === today,
        nextArrival,
        nextRoom: next?.room_number ? String(next.room_number) : null,
        lastCheckout,
        flags: Array.from(flagsByGuest.get(String(guest.id)) ?? []),
      };
    }),
  };
}
