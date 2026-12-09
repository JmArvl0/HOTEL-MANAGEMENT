import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (file: string) => readFileSync(join(process.cwd(), "supabase/migrations", file), "utf8");
const code = (sql: string) => sql.replace(/--[^\n]*/g, "");

describe("day close without Accounting (20261209020000)", () => {
  const sql = code(read("20261209020000_day_close_without_accounting.sql"));
  it("lets the Owner and designated Managers manage the day while Accounting keeps working", () => {
    expect(sql).toContain("u.role in ('accounting','owner')");
    expect(sql).toContain("u.role='manager' and u.id in (p.day_close_primary_id,p.day_close_backup_id)");
  });
  it("blocks only drawers opened on or before the business date and warns on unreconciled drawers", () => {
    expect(sql).toContain("status='open' and (opened_at at time zone p.hotel_timezone)::date<=p.operating_date");
    expect(sql).toContain("warnings:=warnings||jsonb_build_array(jsonb_build_object('code','UNRECONCILED_CASH_SHIFT'))");
    expect(sql).not.toContain("blockers:=blockers||jsonb_build_array(jsonb_build_object('code','UNRECONCILED_CASH_SHIFT'))");
  });
  it("reports folio totals that differ from their sources as a review warning", () => {
    expect(sql).toContain("folio_review:=hotel_folio_total_review(p.operating_date)");
    expect(sql).toContain("warnings:=warnings||jsonb_build_array(jsonb_build_object('code','FOLIO_TOTAL_REVIEW'");
    expect(sql).toContain("i.terminal_settlement is null");
    expect(sql).toContain("c.category is distinct from 'extension'");
  });
  it("keeps the ledger, arrival and departure blockers", () => {
    for (const code of ["UNRESOLVED_DEPARTURE", "LEDGER_RECONCILIATION_REQUIRED", "FROZEN_RATES_REQUIRED", "CALENDAR_DAY_STILL_OPEN", "CLOSE_CUTOFF_NOT_REACHED"]) expect(sql).toContain(code);
  });
  it("removes the duplicate Accounting close route", () => {
    expect(existsSync(join(process.cwd(), "app/api/accounting/night-audit/close/route.ts"))).toBe(false);
  });
});

describe("stay extension inventory (20261209030000)", () => {
  const sql = code(read("20261209030000_extension_inventory_lock.sql"));
  it("takes the booking-hold room-type lock in both the extension and its preview", () => {
    expect(sql.match(/pg_advisory_xact_lock\(hashtextextended\(lower\([a-z_.]+\), 0\)\)/g)?.length).toBe(3);
    expect(sql.match(/hotel_available_units\(stay\.room_type, stay\.check_out, p_new_check_out, null, stay\.id\) <= 0/g)?.length).toBe(2);
    expect(sql.match(/raise exception 'EXTENSION_INVENTORY_UNAVAILABLE'/g)?.length).toBe(2);
  });
  it("keeps the replay receipt, room conflict and exact-hold preview", () => {
    expect(sql).toContain("insert into front_desk_extension_receipts");
    expect(sql).toContain("raise exception 'EXTENSION_REQUIRES_ROOM_CHANGE'");
    expect(sql).toContain("'roomHeld', guest_room_has_live_exact_hold(stay.room_id, stay.check_out, p_new_check_out)");
  });
});

describe("after-midnight check-in (20261209040000)", () => {
  const sql = code(read("20261209040000_after_midnight_check_in.sql"));
  it("uses one window rule for staff and express check-in", () => {
    expect(sql).toContain("p_operating_date is not null and p_operating_date < p_check_out");
    expect(sql).toContain("p_local_now < p_check_out + coalesce((p_policy->>'checkOutTime')::time,'12:00'::time)");
    expect(sql).toContain("not hotel_check_in_window_open(r.check_out,local_now,open_day,policy) then raise exception'OUTSIDE_CHECKIN_WINDOW'");
    expect(sql).toContain("not hotel_check_in_window_open(r.check_out, local_now, open_day, policy) then");
    expect(sql).not.toContain("local_now::date>=r.check_out");
    expect(sql).not.toContain("local_now::date >= r.check_out");
  });
  it("preserves the other check-in rules", () => {
    for (const rule of ["IDENTITY_VERIFICATION_REQUIRED", "REMAINING_BALANCE_REQUIRED", "EARLY_CHECKIN_NOT_ALLOWED", "ROOM_NOT_READY", "ROOM_UNDER_MAINTENANCE", "ROOM_ALREADY_ASSIGNED", "ROOM_TYPE_EXCEPTION_ACCEPTANCE_REQUIRED", "SELF_CHECKIN_ROOM_NOT_READY", "SELF_CHECKIN_TOO_EARLY"]) expect(sql).toContain(rule);
    expect(sql).toContain("and purpose = 'check_in' and revoked_at is null");
  });
});

describe("same-day sellable rooms (20261209050000)", () => {
  const sql = code(read("20261209050000_same_day_room_sellable.sql"));
  it("drops the housekeeping state but keeps administrative and serviceability blocks", () => {
    expect(sql).not.toContain("housekeeping");
    expect(sql).toContain("coalesce(r.administratively_active,true) and r.status<>'maintenance'");
    expect(sql).toContain("not maintenance_room_is_blocked(r.id)");
  });
});

describe("pre-arrival ID review removal (20261209060000)", () => {
  const sql = code(read("20261209060000_drop_pre_arrival_id_review.sql"));
  it("drops the unused queue and leaves in-person verification alone", () => {
    expect(sql).toContain("drop table if exists public.guest_id_documents;");
    expect(sql).toContain("drop function if exists public.hms_verify_uploaded_id(uuid,text,uuid);");
    expect(sql).not.toContain("verify_guest_identity");
    expect(sql).not.toContain("storage.");
    expect(existsSync(join(process.cwd(), "components/manager/uploaded-id-review.tsx"))).toBe(false);
    expect(existsSync(join(process.cwd(), "app/api/staff/reservations/[id]/verify-id/route.ts"))).toBe(false);
  });
});
