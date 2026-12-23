import { demoStore } from "@/lib/demo-store";
import { env } from "@/lib/env";
import { summarizeCollections } from "@/lib/accounting";
import { cashExpected, cashNumber } from "@/lib/cash-shift-display";
import { hotelToday } from "@/lib/booking";
import { supabase } from "@/lib/supabase";
import { bookedOccupancyTrend } from "@/lib/analytics/occupancy";
import { shiftDate, type ReservationLike } from "@/lib/analytics/types";
import { inspectionWaitsForGuest, isAwaitingInspection } from "@/lib/housekeeping-queue";
import { maintenanceBlockedRoomIds, roomBoardStates, type RackReservation } from "@/lib/room-rack";
import { inReservationQueue } from "@/lib/reservation-workspace";
import type { DashboardData, RecordItem, Resource, Role } from "@/lib/types";
import { readAllRows } from "@/lib/read-all-rows";
import { activeApprovals, careStatuses, countOpenRequests, REQUEST_OVERDUE_MINUTES, requestStatuses } from "@/lib/operating-workload";

export const databaseMode = env.databaseMode;

const activeMaintenanceStatuses = new Set(["open", "assigned", "in_progress", "waiting_parts", "deferred"]);
const recentStayFields = "id,confirmation_number,guest_name,room_type,check_in,status,source,payment_status,created_at";

async function getDashboardRows(role: Role, today: string) {
  const operational = role === "manager" || role === "front_desk";
  const department = role === "housekeeping" || role === "maintenance" ? role : null;
  const client = supabase;
  if (!client) {
    const { reservations, rooms, housekeeping_tasks: tasks, invoices, payments, guest_requests: requests, maintenance_orders: maintenance } = demoStore;
    return { reservations, rooms, tasks, invoices, payments, requests, maintenance, recent: reservations.slice(0, 5) };
  }

  const orderField = (resource: Resource, fields: string) => client.from(resource).select(fields)
    .order("created_at", { ascending: false });
  const weekStart = shiftDate(today, -6);
  const reservationScope = [
    "status.eq.checked_in",
    `and(status.eq.confirmed,check_out.gt.${today})`,
    `and(check_in.lte.${today},check_out.gte.${weekStart})`,
    ...(operational || role === "owner" || role === "admin" ? ["and(source.eq.Website,status.in.(pending,confirmed))"] : []),
  ];
  const activeMaintenance = `status.in.(${[...activeMaintenanceStatuses].join(",")})`;
  const startOfDay = `${today}T00:00:00+08:00`;
  const nextDay = `${shiftDate(today, 1)}T00:00:00+08:00`;
  const [reservations, rooms, tasks, invoices, payments, requests, maintenance, recent] = await Promise.all([
    readAllRows(() => orderField("reservations", `${recentStayFields},check_out,room_id`).or(reservationScope.join(",")).returns<RecordItem[]>()),
    readAllRows(() => orderField("rooms", "id,number,status,housekeeping,administratively_active").returns<RecordItem[]>()),
    role === "guest" ? [] : readAllRows(() => orderField("housekeeping_tasks", "id,status,created_at,room_id,inspection_status").or("status.neq.completed,status.is.null,inspection_status.eq.pending").returns<RecordItem[]>()),
    role === "manager"
      ? readAllRows(() => orderField("invoices", "id,reservation_id,paid,balance").returns<RecordItem[]>())
      : role === "front_desk"
        ? readAllRows(() => client.from("invoices").select("id,reservation_id,balance,reservations!inner(id)")
          .or(`check_in.eq.${today},check_out.eq.${today}`, { referencedTable: "reservations" })
          .in("reservations.status", ["confirmed", "checked_in"]).returns<RecordItem[]>())
        : [],
    role === "owner" ? readAllRows(() => orderField("payments", "id,status,purpose,amount,verified_at,created_at").eq("status", "paid")
      .or(`and(verified_at.gte.${startOfDay},verified_at.lt.${nextDay}),and(verified_at.is.null,created_at.gte.${startOfDay},created_at.lt.${nextDay})`).returns<RecordItem[]>()) : [],
    role === "guest" ? [] : readAllRows(() => {
      const query = orderField("guest_requests", "id,status,department,request,due_at,created_at,escalated_at,escalation_status,approval_status,batch_id");
      if (department) return query.eq("department", department).eq("approval_status", "approved").in("status", ["open", "in_progress"]).returns<RecordItem[]>();
      return query.or(`status.neq.completed,status.is.null,escalation_status.eq.escalated${operational ? ",approval_status.eq.pending" : ""}`).returns<RecordItem[]>();
    }),
    readAllRows(() => orderField("maintenance_orders", "id,room_id,room_number,status,serviceability_impact,priority,issue,created_at")
      .or(role === "manager" ? `${activeMaintenance},and(or(status.neq.resolved,status.is.null),priority.in.(urgent,critical))` : activeMaintenance).returns<RecordItem[]>()),
    operational
      ? orderField("reservations", recentStayFields).order("id").limit(5).returns<RecordItem[]>().then(({ data, error }) => {
        if (error) throw error;
        return data ?? [];
      })
      : [],
  ]);
  return { reservations, rooms, tasks, invoices, payments, requests, maintenance, recent };
}

type DrawerTotals = { cashThisShift: number; shiftFloat: number; shiftRefunds: number; shiftOpen: boolean; shiftExpected: number | null; shiftUnavailable: boolean };
const NO_DRAWER: DrawerTotals = { cashThisShift: 0, shiftFloat: 0, shiftRefunds: 0, shiftOpen: false, shiftExpected: null, shiftUnavailable: false };

// Single shared drawer: cash accountability reads the property-wide open shift
// (not the caller's own), derived from recorded payments so no stored total
// can drift. cashThisShift/shiftFloat are drawer totals while it is open.
async function getDrawerTotals(role: Role, userId?: string): Promise<DrawerTotals> {
  if (role !== "front_desk") return NO_DRAWER;
  const client = supabase;
  if (!client || !userId) return { ...NO_DRAWER, shiftUnavailable: true };
  try {
    const { data: shift, error } = await client.from("cash_shifts").select("id,opening_amount")
      .eq("status", "open").order("opened_at", { ascending: true }).limit(1).maybeSingle();
    if (error) throw error;
    if (!shift) return NO_DRAWER;
    const receipts = await readAllRows<RecordItem>(() => client.from("payments")
      .select("id,amount,purpose,status").eq("cash_shift_id", shift.id).eq("status", "paid"));
    const opening = cashNumber(shift.opening_amount);
    if (opening === null || receipts.some(row => cashNumber(row.amount) === null)) throw new Error("Incomplete cash totals");
    const totals = summarizeCollections(receipts);
    return { cashThisShift: totals.grossCollected, shiftFloat: opening, shiftRefunds: totals.refundsIssued, shiftOpen: true,
      shiftExpected: cashExpected(opening, totals.netCollections), shiftUnavailable: false };
  } catch {
    // Keep operational queues usable when drawer data cannot be verified.
    return { ...NO_DRAWER, shiftUnavailable: true };
  }
}

export async function getDashboard(role: Role, userId?: string): Promise<DashboardData> {
  const today = hotelToday();
  // Refund queue notifications belonged to the retired Accounting role; payouts now go to Finance.
  const refundRole = role === "owner", managerRole = role === "manager", reportRoles = ["manager", "front_desk"].includes(role);
  const none = { data: [] };
  // None of these depends on another, so they are read together.
  const [rows, refundResult, approvalResult, policyResult, reportResult, tripResult, drawer] = await Promise.all([
    getDashboardRows(role, today),
    !refundRole ? none : !supabase ? { data: demoStore.refunds } : supabase.from("refund_requests").select("id,reservation_id,eligible_amount,status,created_at").in("status", ["pending", "failed"]).order("created_at", { ascending: false }),
    supabase && managerRole ? supabase.from("manager_approval_requests").select("id,request_type,related_entity_id,reservation_id,severity,reason,status,requested_at").order("requested_at", { ascending: false }) : none,
    supabase && managerRole ? supabase.from("hotel_operational_policies").select("manager_arrival_risk_minutes,guest_request_overdue_minutes,housekeeping_turnover_overdue_minutes").eq("key", "default").maybeSingle() : { data: null },
    // Daily front desk operations reports: the Manager reviews submissions,
    // Front Desk sees manager returns that need resubmission.
    supabase && reportRoles ? supabase.from("front_desk_reports").select("id,report_date,submitted_at,review_note").eq("status", managerRole ? "submitted" : "returned").order("submitted_at", { ascending: false }).limit(5) : none,
    // Standalone Transportation Service: new guest requests surface for the roles that work them.
    supabase && reportRoles ? supabase.from("transportation_requests").select("id,reservation_id,service_type,pickup_location,dropoff_location,pickup_date,created_at").eq("status", "REQUESTED").order("created_at", { ascending: false }) : none,
    getDrawerTotals(role, userId),
  ]);
  const { reservations, rooms, tasks, invoices, payments, requests, maintenance, recent } = rows;
  const { cashThisShift, shiftFloat, shiftRefunds, shiftOpen, shiftExpected, shiftUnavailable } = drawer;
  const occupied = rooms.filter((record) => record.status === "occupied").length;
  // MGR-002: one shared blocked-room derivation (room_id link with a room
  // number fallback), so metrics, board, and gates can never disagree.
  const blockedMaintenanceRoomIds = maintenanceBlockedRoomIds(
    maintenance.map((order) => ({ room_id: order.room_id, room_number: order.room_number, status: order.status, serviceability_impact: order.serviceability_impact })),
    rooms.map((room) => ({ id: String(room.id), number: room.number }))
  );
  // MGR-001/MGR-002: readiness slices are the board's own state histogram —
  // one derivation (holds + blocks included) feeding Overview, Reports, and
  // the board, so the three surfaces cannot disagree with each other.
  const rackReservations = reservations as unknown as RackReservation[];
  const boardStateById = roomBoardStates(rooms, reservations, maintenance, today);
  const countBoardState = (state: string) => rooms.filter((room) => boardStateById.get(String(room.id)) === state).length;
  const serviceableRooms = rooms.filter((record) => record.administratively_active !== false && !blockedMaintenanceRoomIds.has(record.id)).length;
  const financialRole = ["manager", "front_desk"].includes(role);
  const operationalRole = ["manager", "front_desk"].includes(role);
  const revenue = financialRole && role !== "front_desk" ? invoices.reduce((sum, item) => sum + Number(item.paid || 0), 0) : 0;
  // Occupancy history is BOOKED occupancy — the reservations themselves, one point per
  // hotel day for the trailing week, on the engine's shared night-covering basis
  // (bookedOccupancyTrend). It is measured from reservation stay dates, so it is not the
  // live room rack behind metrics.occupancy/roomMix: a reservation covering tonight whose
  // room Front Desk has not marked occupied counts here and not there. The Reports and
  // Overview surfaces label both accordingly.
  const occupancyTrend = bookedOccupancyTrend(reservations as unknown as ReservationLike[], serviceableRooms, today);
  const activeArrivals = reservations.filter((record) => record.check_in === today && ["confirmed", "checked_in"].includes(String(record.status)));
  const activeDepartures = reservations.filter((record) => record.check_out === today && ["confirmed", "checked_in"].includes(String(record.status)));
  const frontDeskArrivals = role === "front_desk" ? rackReservations.filter(record => inReservationQueue(record, "arrivals", today)) : [];
  const frontDeskDepartures = role === "front_desk" ? rackReservations.filter(record => inReservationQueue(record, "departures", today)) : [];
  const invoiceByReservation = new Map(invoices.map(invoice => [invoice.reservation_id, invoice]));
  const hasBalance = (item: { id: RecordItem["id"] }) => Number(invoiceByReservation.get(item.id)?.balance ?? 0) > 0;
  const online = reservations.filter((record) => record.source === "Website" && ["pending", "confirmed", "checked_in"].includes(String(record.status)));
  const recentReservations = operationalRole
    ? recent.map((record) => ({
        id: record.id, confirmation_number: record.confirmation_number, guest_name: record.guest_name, room_type: record.room_type,
        check_in: record.check_in, status: record.status, source: record.source, payment_status: record.payment_status
      }))
    : [];
  const refunds = (refundResult.data ?? []) as RecordItem[];
  const approvals=(approvalResult.data??[])as RecordItem[];const alertPolicy=policyResult.data??{manager_arrival_risk_minutes:120,guest_request_overdue_minutes:60,housekeeping_turnover_overdue_minutes:180};const now=Date.now();
  const ageMinutes=(value:unknown)=>value?Math.max((now-new Date(String(value)).getTime())/60000,0):0;
  // One rule with the Manager dashboard and the Guest Requests page: a submission is one request.
  const isOpenRequest = (item: RecordItem, approvals = activeApprovals) => requestStatuses.includes(String(item.status)) && approvals.includes(String(item.approval_status));
  const countRequests = (rows: RecordItem[]) => countOpenRequests(rows as unknown as Parameters<typeof countOpenRequests>[0], Number(alertPolicy.guest_request_overdue_minutes ?? REQUEST_OVERDUE_MINUTES), now);
  const openGuestRequests = countRequests(requests.filter(item => isOpenRequest(item)));
  // The same rule as the Tasks page. A room can wait for inspection while a guest still holds it.
  const roomStatusById = new Map(rooms.map(room => [String(room.id), room.status]));
  const inspections = tasks.filter(isAwaitingInspection);
  const openCare = tasks.filter(item => careStatuses.includes(String(item.status)));
  const overdueHousekeeping=openCare.filter(item=>ageMinutes(item.created_at)>Number(alertPolicy.housekeeping_turnover_overdue_minutes));
  const reportNotifications=(reportResult.data??[])as RecordItem[];
  const localDate=(value:unknown)=>value?new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Manila"}).format(new Date(String(value))):"";
  const settledToday=payments.filter(item=>item.status==="paid"&&localDate(item.verified_at||item.created_at)===today);
  const collectionsToday=financialRole?settledToday.filter(item=>item.purpose!=="refund").reduce((sum,item)=>sum+Number(item.amount||0),0):0;
  const depositsReceived=financialRole?settledToday.filter(item=>item.purpose==="reservation_deposit").reduce((sum,item)=>sum+Number(item.amount||0),0):0;
  const refundSummary=financialRole?settledToday.filter(item=>item.purpose==="refund").reduce((sum,item)=>sum+Number(item.amount||0),0):0;
  const notifications: DashboardData["notifications"] = [];
  if (operationalRole) {
    for (const reservation of online.filter((record) => record.status === "confirmed").slice(0, 5)) {
      notifications.push({
        id: `reservation-${reservation.id}`,
        title: "New online reservation confirmed",
        detail: `${reservation.confirmation_number || reservation.id} - ${reservation.guest_name} - ${reservation.check_in}`,
        section: "room_rack",
        createdAt: typeof reservation.created_at === "string" ? reservation.created_at : undefined
      });
    }
  }
  const pendingTrips = (tripResult.data ?? []) as RecordItem[];
  if (operationalRole && supabase) {
    for (const trip of pendingTrips.slice(0, 5)) notifications.push({ id: `transportation-${trip.id}`, title: "New transportation request", detail: `${String(trip.service_type).replaceAll("_", " ")} - ${trip.pickup_location} → ${trip.dropoff_location} - ${trip.pickup_date}`, section: "transportation", createdAt: typeof trip.created_at === "string" ? trip.created_at : undefined });
  }
  if(role==="manager"){
    const maintenanceRooms=blockedMaintenanceRoomIds;
    for(const arrival of activeArrivals.filter(item=>!item.room_id).slice(0,5))notifications.push({id:`manager-unassigned-${arrival.id}`,title:"Arrival awaiting room assignment",detail:`${arrival.confirmation_number||arrival.id} - ${arrival.guest_name}`,section:"room_rack"});
    for(const arrival of activeArrivals){const room=rooms.find(item=>item.id===arrival.room_id);if(room&&(room.housekeeping!=="clean"||room.status==="maintenance"||maintenanceRooms.has(room.id)))notifications.push({id:`manager-room-risk-${arrival.id}`,title:"Arrival room readiness risk",detail:`${arrival.confirmation_number||arrival.id} - Room ${room.number}`,section:"room_rack"});}
    for(const order of maintenance.filter(item=>item.status!=="resolved"&&["urgent","critical"].includes(String(item.priority))).slice(0,5))notifications.push({id:`manager-maintenance-${order.id}`,title:"Critical Maintenance issue",detail:`Room ${order.room_number} - ${order.issue}`,section:"maintenance_orders",createdAt:typeof order.created_at==="string"?order.created_at:undefined});
    for(const request of requests.filter(item=>item.escalation_status==="escalated").slice(0,5))notifications.push({id:`manager-escalation-${request.id}`,title:"Escalated guest issue",detail:`${request.department} - ${request.request}`,section:"approvals",createdAt:typeof request.escalated_at==="string"?request.escalated_at:undefined});
    for(const approval of approvals.filter(item=>item.status==="pending").slice(0,5))notifications.push({id:`manager-approval-${approval.id}`,title:"Manager approval requested",detail:`${String(approval.request_type).replaceAll("_"," ")} - ${approval.reason}`,section:"approvals",createdAt:typeof approval.requested_at==="string"?approval.requested_at:undefined});
    for(const report of reportNotifications)notifications.push({id:`manager-report-${report.id}`,title:"Daily operations report awaiting review",detail:`${report.report_date} - submitted by Front Desk`,section:"reports",createdAt:typeof report.submitted_at==="string"?report.submitted_at:undefined});
  }
  if (role === "front_desk") {
    const maintenanceRooms=blockedMaintenanceRoomIds;
    for(const reservation of activeArrivals.filter(item=>!item.room_id))notifications.push({id:`unassigned-${reservation.id}`,title:"Arrival needs a room assignment",detail:`${reservation.confirmation_number||reservation.id} - ${reservation.guest_name}`,section:"room_rack"});
    for(const reservation of [...activeArrivals,...activeDepartures]){const invoice=invoiceByReservation.get(reservation.id);if(Number(invoice?.balance||0)>0)notifications.push({id:`balance-${reservation.id}`,title:reservation.check_out===today?"Departure has an outstanding balance":"Arrival balance requires attention",detail:`${reservation.confirmation_number||reservation.id} - ${new Intl.NumberFormat("en-PH",{style:"currency",currency:"PHP"}).format(Number(invoice?.balance||0))}`,section:"room_rack"});const room=rooms.find(item=>item.id===reservation.room_id);if(room&&(room.status==="maintenance"||room.housekeeping!=="clean"||maintenanceRooms.has(room.id)))notifications.push({id:`room-block-${reservation.id}`,title:"Assigned room is not ready",detail:`${reservation.confirmation_number||reservation.id} - Room ${room.number}`,section:"room_rack"});}
    for(const request of requests.filter(item=>item.status!=="completed").slice(0,5))notifications.push({id:`request-${request.id}`,title:"Guest request requires coordination",detail:`${request.department} - ${request.request}`,section:"guest_requests",createdAt:typeof request.created_at==="string"?request.created_at:undefined});
    for(const report of reportNotifications)notifications.push({id:`report-returned-${report.id}`,title:"Daily operations report returned by manager",detail:`${report.report_date}${report.review_note?` - ${report.review_note}`:""}`,section:"reports",createdAt:typeof report.submitted_at==="string"?report.submitted_at:undefined});
  }
  // Sidebar module badges — outstanding actionable workload per role, the same
  // domain predicates the module queues use. Counts exist only where the role
  // can act on them; the bell above stays a separate live-alert concept.
  const pendingRequestBatches = operationalRole ? countRequests(requests.filter(item => isOpenRequest(item, ["pending"]))).requests : 0;
  const departmentRequests = role === "housekeeping" || role === "maintenance"
    ? countRequests(requests.filter(item => isOpenRequest(item, ["approved"]) && String(item.department) === role)).requests
    : 0;
  const transportationRequested = operationalRole && supabase ? pendingTrips.length : 0;
  const pendingRefundCount = refundRole ? refunds.length : 0;
  if (refundRole) {
    for (const refund of refunds.slice(0, 5)) notifications.push({ id:`refund-${refund.id}`, title:refund.status==="failed"?"Refund attempt failed - retry required":"Refund sent to Finance", detail:`${refund.reservation_id} - ${new Intl.NumberFormat("en-PH",{style:"currency",currency:"PHP"}).format(Number(refund.eligible_amount||0))}`, section:"refunds", createdAt:typeof refund.created_at==="string"?refund.created_at:undefined });
  }  // Role-aware metric filtering: zero out metrics the role cannot see
  const forbiddenByRole: Record<Role, string[]> = {
    owner: [],
    admin: ['refunds', 'reconciliation', 'pendingRefundCount'],
    manager: ['invoices', 'transactions', 'payments', 'refunds', 'documents', 'balancesAttention', 'pendingRefundCount', 'cashThisShift', 'shiftFloat', 'shiftOpen', 'collectionsToday', 'depositsReceived', 'refundSummary', 'outstandingBalances'],
    front_desk: ['refunds', 'reconciliation', 'staff_duty', 'room_types', 'request_types', 'insights', 'ai', 'housekeeping_tasks', 'maintenance_orders', 'inventory', 'refunds', 'reconciliation', 'pendingRefundCount', 'collectionsToday', 'depositsReceived', 'refundSummary', 'outstandingBalances'],
    housekeeping: ['room_rack', 'guests', 'guest_requests', 'transportation', 'maintenance_orders', 'inventory', 'reports', 'invoices', 'transactions', 'folios', 'payments', 'refunds', 'cash_shifts', 'reconciliation', 'documents', 'staff_duty', 'room_types', 'request_types', 'insights', 'ai', 'occupancy', 'arrivals', 'departures', 'revenue', 'onlineBookings', 'inHouse', 'unassignedArrivals', 'openRequests', 'balancesAttention', 'openMaintenance', 'criticalMaintenance', 'overdueRequests', 'escalatedIssues', 'pendingApprovals', 'collectionsToday', 'depositsReceived', 'refundSummary', 'outstandingBalances', 'cashThisShift', 'shiftFloat', 'shiftOpen', 'pendingRequestBatches', 'transportationRequested', 'pendingRefundCount'],
    maintenance: ['room_rack', 'guests', 'guest_requests', 'transportation', 'housekeeping_tasks', 'inventory', 'reports', 'invoices', 'transactions', 'folios', 'payments', 'refunds', 'cash_shifts', 'reconciliation', 'documents', 'staff_duty', 'room_types', 'request_types', 'insights', 'ai', 'occupancy', 'arrivals', 'departures', 'revenue', 'onlineBookings', 'inHouse', 'unassignedArrivals', 'dirtyRooms', 'openRequests', 'balancesAttention', 'roomsCleaning', 'roomsAwaitingInspection', 'inspectionsWithGuest', 'overdueHousekeeping', 'overdueRequests', 'escalatedIssues', 'pendingApprovals', 'collectionsToday', 'depositsReceived', 'refundSummary', 'outstandingBalances', 'cashThisShift', 'shiftFloat', 'shiftOpen', 'pendingRequestBatches', 'transportationRequested', 'pendingRefundCount'],
    accounting: ['room_rack', 'guests', 'guest_requests', 'transportation', 'housekeeping_tasks', 'maintenance_orders', 'inventory', 'staff_duty', 'room_types', 'request_types', 'insights', 'ai', 'occupancy', 'arrivals', 'departures', 'revenue', 'onlineBookings', 'inHouse', 'unassignedArrivals', 'dirtyRooms', 'outOfServiceRooms', 'openRequests', 'roomsCleaning', 'roomsAwaitingInspection', 'inspectionsWithGuest', 'overdueHousekeeping', 'openMaintenance', 'criticalMaintenance', 'overdueRequests', 'escalatedIssues', 'pendingApprovals', 'cashThisShift', 'shiftFloat', 'shiftOpen', 'pendingRequestBatches', 'departmentRequests', 'transportationRequested'],
    guest: ['occupancy', 'arrivals', 'departures', 'revenue', 'openTasks', 'availableRooms', 'onlineBookings', 'inHouse', 'unassignedArrivals', 'dirtyRooms', 'outOfServiceRooms', 'openRequests', 'balancesAttention', 'roomsCleaning', 'roomsAwaitingInspection', 'inspectionsWithGuest', 'overdueHousekeeping', 'openMaintenance', 'criticalMaintenance', 'overdueRequests', 'escalatedIssues', 'pendingApprovals', 'collectionsToday', 'depositsReceived', 'refundSummary', 'outstandingBalances', 'cashThisShift', 'shiftFloat', 'shiftOpen', 'pendingRequestBatches', 'departmentRequests', 'transportationRequested', 'pendingRefundCount'],
  };

  const metrics: DashboardData["metrics"] = {
    occupancy: Math.round((occupied / Math.max(serviceableRooms, 1)) * 100),
      arrivals: role === "front_desk" ? frontDeskArrivals.length : activeArrivals.length,
      departures: role === "front_desk" ? frontDeskDepartures.length : activeDepartures.length,
      revenue,
      openTasks: openCare.length,
      availableRooms: countBoardState("available"),
      onlineBookings: online.length,
      inHouse: reservations.filter(item=>item.status==="checked_in").length,
      unassignedArrivals: role === "front_desk"
        ? frontDeskArrivals.filter(item => !item.room_id).length
        : activeArrivals.filter(item => !item.room_id).length,
      dirtyRooms: rooms.filter(item=>["dirty","reclean_required"].includes(String(item.housekeeping))).length,
      outOfServiceRooms: blockedMaintenanceRoomIds.size,
      openRequests: openGuestRequests.requests,
      balancesAttention: [...activeArrivals, ...activeDepartures].filter(hasBalance).length,
      ...(role === "front_desk" ? { departureBalancesAttention: frontDeskDepartures.filter(hasBalance).length, shiftRefunds, shiftExpected, shiftUnavailable } : {}),
      roomsCleaning:rooms.filter(item=>item.housekeeping==="cleaning").length,roomsAwaitingInspection:inspections.length,inspectionsWithGuest:inspections.filter(item=>inspectionWaitsForGuest(roomStatusById.get(String(item.room_id)))).length,overdueHousekeeping:overdueHousekeeping.length,openMaintenance:maintenance.filter(item=>activeMaintenanceStatuses.has(String(item.status))).length,criticalMaintenance:maintenance.filter(item=>activeMaintenanceStatuses.has(String(item.status))&&["urgent","critical"].includes(String(item.priority))).length,overdueRequests:openGuestRequests.overdue,escalatedIssues:requests.filter(item=>item.escalation_status==="escalated").length,pendingApprovals:approvals.filter(item=>item.status==="pending").length,collectionsToday,depositsReceived,refundSummary,outstandingBalances:financialRole?invoices.reduce((sum,item)=>sum+Number(item.balance||0),0):0,cashThisShift,shiftFloat,shiftOpen,pendingRequestBatches,departmentRequests,transportationRequested,pendingRefundCount
  };

  // Zero out metrics the role cannot see (role-aware metric filtering).
  for (const key of forbiddenByRole[role] || []) {
    if (key in metrics) (metrics as unknown as Record<string, unknown>)[key] = 0;
  }

  return {
    metrics,
    occupancyTrend,
    roomMix: [{ name: "Occupied", value: countBoardState("occupied"), color: "#084b55" }, { name: "Available", value: countBoardState("available"), color: "#85cbd0" }, { name: "Reserved", value: countBoardState("reserved"), color: "#dfa062" }, { name: "Service", value: countBoardState("dirty") + countBoardState("out_of_service"), color: "#d7d4cb" }],
    recentReservations,
    notifications
  };
}
