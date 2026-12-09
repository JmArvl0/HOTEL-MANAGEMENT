import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("supabase/migrations/20261208010000_predictive_rate_review_owner_only.sql", "utf8");

describe("predictive rate proposal review is Owner-only at the database boundary", () => {
  it("redefines the review RPC with the predictive-plan Owner check after the lookup", () => {
    expect(migration).toContain("create or replace function public.admin_review_room_rate_plan(");
    expect(migration).toContain("if p.created_from_analytics and actor <> 'owner' then raise exception 'OWNER_AUTHORITY_REQUIRED'; end if;");
    expect(migration.indexOf("RATE_PLAN_NOT_FOUND")).toBeLessThan(migration.indexOf("OWNER_AUTHORITY_REQUIRED"));
  });

  it("keeps Owner/Admin authority for every other rate plan and the service-role-only grant", () => {
    expect(migration).toContain("if actor is null or actor not in ('owner', 'admin') then raise exception 'ADMIN_AUTHORITY_REQUIRED'; end if;");
    expect(migration).toContain("revoke all on function public.admin_review_room_rate_plan(uuid, text, text, uuid) from public, anon, authenticated;");
    expect(migration).toContain("grant execute on function public.admin_review_room_rate_plan(uuid, text, text, uuid) to service_role;");
  });
});
