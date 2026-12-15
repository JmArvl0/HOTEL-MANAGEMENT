import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync("supabase/migrations/20261215110000_maintenance_request_room_number.sql", "utf8");

describe("20261215110000 maintenance request room number", () => {
  it("takes the work order's room number from the room record, then the booking", () => {
    expect(sql).toContain("create or replace function public.create_maintenance_for_guest_request()");
    expect(sql).toMatch(/select number into room_no from rooms where id=r\.room_id/);
    expect(sql).toContain("room_no := coalesce(room_no, r.room_number);");
    expect(sql).toContain("values(r.room_id,room_no,");
  });

  it("keeps the trigger function off public roles", () => {
    expect(sql).toContain("revoke all on function public.create_maintenance_for_guest_request() from public, anon, authenticated;");
  });

  it("only fills missing booking room numbers and audits them", () => {
    expect(sql).toMatch(/where rm\.id=rv\.room_id and rv\.room_id is not null and rv\.room_number is null/);
    expect(sql).toContain("'backfill_reservation_room_number'");
    expect(sql).not.toMatch(/delete from|truncate|drop table/i);
  });
});
