import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("supabase/migrations/20261201040000_front_desk_arrival_room_suggestions.sql", "utf8");
const route = readFileSync("app/api/front-desk/reservations/[id]/arrival-rooms/route.ts", "utf8");
const dialog = readFileSync("components/manager/front-desk-arrival-dialog.tsx", "utf8");

describe("arrival room suggestions", () => {
  it("uses full-date sellability and keeps the overlap rule in SQL", () => {
    expect(migration).toContain("room_is_sellable(x.id,r.check_in,");
    expect(migration).toContain("ra.check_in<r.check_out and ra.check_out>r.check_in");
    expect(migration).toContain("revoke all on function public.front_desk_arrival_room_suggestions(text) from public,anon,authenticated;");
    expect(migration).toContain("grant execute on function public.front_desk_arrival_room_suggestions(text) to service_role;");
  });

  it("does not change the ready-now move picker rule", () => {
    expect(migration).not.toMatch(/create or replace function public\.front_desk_room_is_eligible/);
    expect(migration).not.toMatch(/create or replace function public\.front_desk_eligible_room_inventory/);
  });

  it("is limited to Front Desk and calls only the suggestion RPC", () => {
    expect(route).toContain('const allowed = new Set(["front_desk"]);');
    expect(route).toContain('supabase.rpc("front_desk_arrival_room_suggestions", { p_reservation_id: id })');
  });

  it("the arrival dialog lists suggestions and labels rooms that are not yet ready", () => {
    expect(dialog).toContain("/arrival-rooms`");
    expect(dialog).toContain('room.readyNow === false ? waitingLabel(room) : "Ready"');
  });
});
