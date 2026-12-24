import type { Resource, Role } from "@/lib/types";

const access: Record<Role, Resource[]> = {
  // Owner has executive read visibility. Generic mutations are blocked separately and
  // departmental execution always uses the explicit capability functions below.
  owner: ["reservations", "rooms", "guests", "guest_requests", "housekeeping_tasks", "maintenance_orders", "invoices", "payments", "refunds", "inventory", "staff"],
  admin: [],
  manager: ["reservations", "rooms", "guests", "guest_requests", "housekeeping_tasks", "maintenance_orders", "inventory"],
  front_desk: ["reservations", "rooms", "guests", "guest_requests", "housekeeping_tasks", "inventory"],
  housekeeping: ["rooms", "guest_requests", "housekeeping_tasks", "inventory"],
  maintenance: ["rooms", "maintenance_orders", "inventory"],
  // Retired role: kept so historical rows and old sessions stay readable. It has no
  // workspace and no action authority; its duties moved to the Manager and Owner.
  accounting: [],
  guest: ["reservations", "invoices"]
};

export const canAccess = (role: Role, resource: Resource) => access[role]?.includes(resource) ?? false;
export const isRole = (role: unknown): role is Role => typeof role === "string" && Object.hasOwn(access, role);
export const isRetiredRole = (role: unknown) => role === "accounting";
export const canUseStaffWorkspace = (role: Role) =>
  role === "manager" || role === "front_desk" || role === "housekeeping" || role === "maintenance";
export const canViewGuestContact = (role: Role) => ["owner", "manager", "front_desk"].includes(role);
export const canEditGuestProfile = (role: Role) => ["owner", "manager", "front_desk"].includes(role);
export const canManageReservation = (role: Role) => role === "front_desk";
export const canViewReservationFinancials = (role: Role) => ["owner", "manager", "front_desk"].includes(role);
// Hotel financial authority: the Owner with no limit, and the designated day-close
// Manager within the Owner's per-correction limit. The RPCs re-check designation and
// the limit. Front Desk keeps cashiering; refund payouts stay with Finance.
const financialAuthority: Role[] = ["manager", "owner"];
const cashHandling: Role[] = ["front_desk"];
export const canCollectPayment = (role: Role) => cashHandling.includes(role);
export const canPostFolioCharge = (role: Role) => role === "front_desk";
// Refund payouts go to Finance through finance_handoffs; the Owner records outcomes there.
const refundPayout: Role[] = [];
export const canProcessRefund = (role: Role) => refundPayout.includes(role);
export const canAdjustFolio = (role: Role) => financialAuthority.includes(role);
export const canAcceptOverpayment = (role: Role) => financialAuthority.includes(role);
// Cash drawer variance review and reconciliation.
export const canReconcileFinancials = (role: Role) => financialAuthority.includes(role);
// Count and close a drawer someone else opened.
export const canCloseAnyCashShift = (role: Role) => financialAuthority.includes(role);
export const canOperateCashShift = (role: Role) => cashHandling.includes(role);
export const canIssueFinancialDocument = (role: Role) => cashHandling.includes(role);
// Owner-only finance: payment-period reconciliation, hotel fees, Xendit exceptions, exports.
export const canReconcilePaymentPeriods = (role: Role) => role === "owner";
export const canSetHotelFees = (role: Role) => role === "owner";
export const canResolveGatewayExceptions = (role: Role) => role === "owner";
export const canExportFinance = (role: Role) => role === "owner";
// Ledger reads: the Owner sees every section; the Manager reads the sections it now
// works in (folio corrections, cash drawer review, refund status).
export const canViewAccountingLedger = (role: Role) => ["owner", "manager"].includes(role);
// Room-type catalog pricing is propose-then-approve: Manager maintains content and
// proposes rates; only Owner/Admin decide them (or set rates directly).
export const canSetRoomTypeRate = (role: Role) => role === "owner" || role === "admin";
export const canProposeRoomTypeRate = (role: Role) => role === "manager";
// Promo codes change what guests pay, so they follow the same split.
export const canProposePromoCode = canProposeRoomTypeRate;
export const canReviewPromoCode = canSetRoomTypeRate;
// Stay rules decide which stays guests can book, so they follow the same split too.
export const canProposeStayRule = canProposeRoomTypeRate;
export const canReviewStayRule = canSetRoomTypeRate;
export const canReviewManagerApprovals = (role: Role) => role === "manager";
export const canRequestManagerApproval = (role: Role) => ["front_desk", "housekeeping", "maintenance"].includes(role);
export const canRequestApprovalType = (role: Role, type: string) => {
  switch (type) {
    case "guest_escalation":
      return role === "front_desk" || role === "housekeeping" || role === "maintenance";
    case "refund_exception":
    case "guest_compensation":
      return role === "front_desk";
    case "room_upgrade":
    case "room_type_exception":
    case "reservation_modification":
    case "early_check_in":
    case "late_checkout":
    case "checkout_exception":
    case "stay_extension":
      return canManageReservation(role);
    default:
      return false;
  }
};
export const canExecuteManagerApproval = (role: Role) => role === "front_desk";
// Manager-approved guest compensation is applied as a folio credit, so the same
// correction authority (and the Manager's limit) applies.
export const canExecuteManagerFinancialApproval = (role: Role) => financialAuthority.includes(role);
export const canCoordinateOperations = (role: Role) => role === "manager";
export const canPerformHousekeeping = (role: Role) => role === "housekeeping";
/** Housekeeping hands over its own work; the Manager and Owner can move anyone's. The database checks whose task it is. */
export const canHandOverHousekeeping = (role: Role) => ["housekeeping", "manager", "owner"].includes(role);
/** Technicians hand over their own repairs; the Manager and Owner can move anyone's. The database checks whose repair it is. */
export const canHandOverRepair = (role: Role) => ["maintenance", "manager", "owner"].includes(role);
export const canDispatchReclean = (role: Role) => role === "front_desk" || role === "manager";
export const canReportHousekeepingMaintenance = canPerformHousekeeping;
// Transportation: Front Desk executes the operational path; Manager may only
// cancel/reject (supervisory exception handling); Owner has read visibility.
// Daily operations reporting: Front Desk generates and submits the day's
// snapshot; only the Manager reviews it.
export const canGenerateFrontDeskReport = (role: Role) => role === "front_desk";
export const canReviewFrontDeskReports = (role: Role) => role === "manager";
export const canViewTransportation = (role: Role) => ["front_desk", "manager", "owner"].includes(role);
export const canOperateTransportation = (role: Role) => role === "front_desk";
export const canCancelTransportation = (role: Role) => ["front_desk", "manager"].includes(role);
// Staff & Duty is operational supervision for the Manager alone: a hotel-wide
// workforce view department staff must not see, and deliberately NOT account
// administration — employee lifecycle stays with Owner/Admin governance.
export const canViewStaffDuty = (role: Role) => role === "manager";
