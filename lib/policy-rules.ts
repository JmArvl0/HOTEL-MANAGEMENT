import { shiftDate } from "@/lib/analytics/types";
import type { OccupantPolicy } from "@/lib/hotel-operations";
import type { RecordItem } from "@/lib/types";

/** Every hotel rule the policy page can change, in the units people read. */
export type Rules = { full: number; partial: number; percent: number; modification: number; checkIn: string; checkOut: string; noShow: string; age: number; vat: number; service: number; timezone: string; register: string; ageFrom: string };
export type RuleKey = keyof Rules;
/** These two live in their own record, with their own version. */
export const GUEST_CHECK_KEYS: RuleKey[] = ["register", "ageFrom"];

export function rulesFrom(row: RecordItem, guests: OccupantPolicy | null): Rules {
  const time = (key: string) => String(row[key] ?? "00:00").slice(0, 5), percent = (key: string, fallback: number) => Number(row[key] ?? fallback) / 100;
  return { full: Number(row.cancellation_full_refund_days), partial: Number(row.cancellation_partial_refund_days), percent: percent("cancellation_partial_refund_basis_points", 0), modification: Number(row.self_service_modification_days),
    checkIn: time("check_in_time"), checkOut: time("check_out_time"), noShow: time("no_show_cutoff_time"), age: Number(row.minimum_booking_age), vat: percent("vat_rate_bp", 1200), service: percent("service_charge_bp", 1000),
    timezone: String(row.hotel_timezone ?? "Asia/Manila"), register: guests?.registerEffectiveFrom ?? "", ageFrom: guests?.ageEffectiveFrom ?? "" };
}

/** The save route replaces the whole policy, so rules this page does not edit go back unchanged. */
export const policyPayload = (row: RecordItem, rules: Rules, reason: string) => ({
  hotelTimezone: rules.timezone.trim(), checkInTime: rules.checkIn, checkOutTime: rules.checkOut, noShowCutoffTime: rules.noShow,
  validIdRequired: Boolean(row.valid_id_required), minimumBookingAge: rules.age,
  cancellationFullRefundDays: rules.full, cancellationPartialRefundDays: rules.partial, cancellationPartialRefundBasisPoints: Math.round(rules.percent * 100),
  selfServiceModificationDays: rules.modification, earlyCheckInAllowed: Boolean(row.early_check_in_allowed), housekeepingInspectionRequired: Boolean(row.housekeeping_inspection_required),
  vatRateBp: Math.round(rules.vat * 100), serviceChargeBp: Math.round(rules.service * 100), depositSlaHours: Number(row.deposit_sla_hours ?? 4), reason, version: row.version,
});

export const count = (value: number, noun: string) => `${value} ${noun}${value === 1 ? "" : "s"}`;
export const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
export const clock = (time: string) => { const total = minutes(time), hour = Math.floor(total / 60); return `${hour % 12 || 12}:${String(total % 60).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`; };
/** Dragged times land on a quarter hour. The end of the day is 11:59 PM. */
export const toTime = (value: number) => { const total = Math.min(1439, Math.max(0, value >= 1433 ? 1439 : Math.round(value / 15) * 15)); return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`; };
/** Percent of the deposit a guest gets back when cancelling this many days before arrival. */
export const refundPercent = (rules: Rules, days: number) => days >= rules.full ? 100 : days >= rules.partial ? rules.percent : 0;
export const timeZoneOk = (zone: string) => { try { new Intl.DateTimeFormat("en", { timeZone: zone }); return Boolean(zone.trim()); } catch { return false; } };
/** Guest checks need seven days of notice, and cannot be switched off once set. */
export const soonestCheckDate = (today: string) => shiftDate(today, 7);
export const checkDateProblem = (next: string, saved: string, today: string) =>
  next === saved ? null : !next ? "cleared" as const : next < soonestCheckDate(today) ? "too-soon" as const : null;

const OWN_COLUMNS = new Set(["key", "version", "updated_at", "deposit_method", "hotel_timezone", "check_in_time", "check_out_time", "no_show_cutoff_time", "minimum_booking_age", "valid_id_required", "cancellation_full_refund_days", "cancellation_partial_refund_days",
  "cancellation_partial_refund_basis_points", "self_service_modification_days", "early_check_in_allowed", "vat_rate_bp", "service_charge_bp"]);
const OTHER_NAMES: Record<string, string> = { housekeeping_inspection_required: "Manager inspects after a serious repair", incidentals_due: "Incidentals due", pets_allowed: "Pets allowed", smoking_allowed: "Smoking allowed", special_requests_guaranteed: "Special requests guaranteed", deposit_sla_hours: "Hours to verify a deposit",
  transfer_hotel_label: "Pickup point name", transfer_hotel_lat: "Pickup point latitude", transfer_hotel_lon: "Pickup point longitude", gcash_enabled: "GCash deposits", gcash_account_name: "GCash account name", gcash_mobile_number: "GCash mobile number", gcash_qr_storage_path: "GCash QR" };
/** Everything else stored with the policy stays visible, so no setting is ever hidden. */
export const otherSettings = (row: RecordItem) => Object.keys(row).filter(key => !OWN_COLUMNS.has(key)).map(key => {
  const value = row[key], name = OTHER_NAMES[key] ?? key.replaceAll("_", " ").replace(/^./, first => first.toUpperCase());
  return { key, name, value: key === "gcash_qr_storage_path" ? value ? "Added" : "Not added" : typeof value === "boolean" ? value ? "Yes" : "No" : value === null || value === undefined || value === "" ? "Not set" : typeof value === "object" ? JSON.stringify(value) : String(value).replaceAll("_", " ") };
});
