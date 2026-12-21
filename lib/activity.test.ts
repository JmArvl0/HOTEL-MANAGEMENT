import { afterEach, describe, expect, it, vi } from "vitest";
import { GET as owner } from "@/app/api/owner/data/route";
import { GET as admin } from "@/app/api/admin/data/route";
import { activityDefaults, activityPage, activityWindow, type ActivitySource } from "./activity";
import { evidence } from "./activity-data";

const state = vi.hoisted(() => ({
  role: "owner", active: true, rows: [] as ActivitySource[], details: [] as string[], ranges: [] as number[],
  fail: false, fields: [] as string[],
}));
vi.mock("next-auth", () => ({ getServerSession: async () => ({ user: { id: "a", role: state.role } }) }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/supabase", () => ({ supabase: {
  from(table: string) {
    const query = {
      select: (fields: string) => { if (table === "audit_logs") state.fields.push(fields); return query; },
      eq: () => query, order: () => query, or: () => query, gte: () => query, lte: () => query,
      single: () => ({ data: { hotel_timezone: "Asia/Manila" } }),
      maybeSingle: () => ({ data: { id: "a", active: state.active, role: state.role } }),
      range: (start: number, end: number) => {
        state.ranges.push(start);
        return { returns: () => ({ count: state.rows.length, data: state.fail ? null : state.rows.slice(start, end + 1) }) };
      },
      in: (_: string, ids: string[]) => {
        state.details.push(...ids);
        return { returns: () => ({ data: ids.map(id => ({ id, before_data: { role: "guest", password_hash: "private" },
          after_data: { role: "front_desk", email: "private", identity: { name: "private" } }, ip_address: "192.0.2.1" })) }) };
      },
    };
    return query;
  },
} }));

const now = new Date("2026-02-20T04:00:00Z");
const row = (id: number, action = "admin_change_user_role", created_at = "2026-02-20T00:00:00Z"): ActivitySource =>
  ({ id, action, created_at, user_id: "a", actor: { name: "Pat Cruz", role: "admin" }, entity_type: "user_account", entity_id: "u-" + id });
const read = (section = "audit", extra = "", get = owner) =>
  get(new Request("http://localhost/api/data?section=" + section + "&asOf=" + now.toISOString() + extra));

afterEach(() => {
  state.rows = []; state.role = "owner"; state.active = true; state.fail = false;
  state.details = []; state.ranges = []; state.fields = [];
});

describe("Haven Activity guarded reads", () => {
  it("counts past the old caps and hydrates only the requested page", async () => {
    state.rows = Array.from({ length: 507 }, (_, i) => row(507 - i));
    const result = await read("audit", "&page=102");
    expect(result.status).toBe(200);
    const { data } = await result.json();
    expect(state.ranges).toEqual([0, 500]);
    expect(state.fields[0]).not.toMatch(/before_data|after_data|ip_address/);
    expect(state.details).toEqual(["2", "1"]);
    expect(data.counts).toEqual({ all: 507, accounts: 507, failed: 0, privileged: 507 });
    expect(data.rows[0].changes).toEqual([{ field: "Role", before: "guest", after: "front desk" }]);
    expect(data.rows[0].address).toBe("192.0.2.1");
    expect(JSON.stringify(data)).not.toContain("private");
  });

  it("separates Admin and Owner activity and limits security to relevant events", async () => {
    state.rows = [row(8, "owner_update_payment_destination"), row(7, "admin_create_room"),
      { ...row(6, "auth_login_failed"), entity_id: "someone@example.com", actor: null, user_id: null },
      row(5, "otp_verification_failed"), row(4, "otp_verification_succeeded"), row(3, "change_own_password"),
      { ...row(2, "change_status"), entity_type: "room" }, row(1)];
    const audit = (await (await read()).json()).data;
    expect(audit.total).toBe(8);
    const security = (await (await read("security", "&queue=failed")).json()).data;
    expect(security.counts).toMatchObject({ all: 6, failed: 2, accounts: 1 });
    expect(security.rows.map((r: ActivitySource) => r.id)).toEqual(["6", "5"]);
    expect(security.rows[0]).toMatchObject({ record: null, actor: "No actor recorded" });
    expect(JSON.stringify(security)).not.toContain("someone@");
    state.role = "admin";
    const report = (await (await read("security", "&role=owner", admin)).json()).data;
    expect(report.total).toBe(5);
    expect(report.rows.every((item: { address: string | null }) => item.address === null)).toBe(true);
    expect(report.actions).not.toContain("owner_update_payment_destination");
    expect((await (await read("audit", "", admin)).json()).data.total).toBe(6);
    expect((await read()).status).toBe(403);
  });

  it("partitions each interval by permitted category before interval selection, across both periods", async () => {
    state.rows = [row(9, "admin_create_room"), row(8, "security_policy_updated"), row(7, "auth_login_failed"),
      row(6, "account_recovery_completed"), row(5), row(4, "owner_update_payment_destination"),
      row(3, "admin_create_room", "2026-02-19T00:00:00Z"), row(2, "auth_login_failed", "2026-02-19T00:00:00Z"),
      row(1, "otp_verification_failed", "2026-02-19T05:00:00Z")];
    const extra = "&compare=previous&interval=10";
    const audit = (await (await read("audit", extra)).json()).data;
    expect(audit.total).toBe(6);
    expect(audit.bins[0].byCategory.Authentication).toBe(1);
    expect(audit.bins[10].byCategory).toEqual({ Operations: 1, Configuration: 2, Access: 1, Recovery: 1, Authentication: 1 });
    for (const bin of [...audit.bins, ...audit.comparison]) {
      expect(Object.values<number>(bin.byCategory).reduce((n, v) => n + v, 0)).toBe(bin.count);
    }
    state.role = "admin";
    const security = (await (await read("security", extra, admin)).json()).data;
    expect(security.bins[10].byCategory).toEqual({ Configuration: 1, Access: 1, Recovery: 1, Authentication: 1 });
    expect(security.comparison[10].byCategory).toEqual({ Configuration: 0, Access: 0, Recovery: 0, Authentication: 1 });
    expect(security.categories).not.toContain("Operations");
    const filtered = (await (await read("security", extra + "&category=Authentication&search=login", admin)).json()).data;
    expect(filtered.bins[10].byCategory).toEqual({ Authentication: 1 });
    expect(filtered.bins[0].count).toBe(0);
    expect(filtered.comparison[10].count).toBe(1);
    expect(filtered.total).toBe(1);
  });

  it("compares adjacent rolling periods once, keeps filters and returns only current event details", async () => {
    state.rows = [row(5), row(4, undefined, "2026-02-19T04:00:00Z"), row(3, undefined, "2026-02-19T03:59:59Z"),
      row(2, "auth_login_failed", "2026-02-18T10:00:00Z"), row(1, undefined, "2026-02-18T04:00:00Z")];
    const { data } = await (await read("audit", "&compare=previous&queue=accounts")).json();
    expect(data.total).toBe(2);
    expect(data.counts.all).toBe(2);
    expect(state.details).toEqual(["5", "4"]);
    expect(data.comparison.map((item: { count: number }) => item.count)).toEqual([1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
    expect((await read("audit", "&compare=bad")).status).toBe(400);
  });

  it("matches the hotel cutoff for a partial day and compares complete past dates in full", async () => {
    state.rows = [row(4), row(3, undefined, "2026-02-19T04:00:01Z"), row(2, undefined, "2026-02-19T04:00:00Z"),
      row(1, undefined, "2026-02-18T15:59:59Z")];
    const compare = async (day: string) => (await (await read("audit",
      "&compare=previous&period=custom&from=" + day + "&to=" + day)).json()).data;
    expect((await compare("2026-02-20")).comparison).toMatchObject([{ date: "2026-02-19", count: 1 }]);
    expect((await compare("2026-02-19")).comparison).toMatchObject([{ date: "2026-02-18", count: 1 }]);
    expect((await (await read()).json()).data.comparison).toBeNull();
  });

  it("enforces protected roles and distinguishes incomplete data from a zero count", async () => {
    state.role = "front_desk";
    expect((await read()).status).toBe(403);
    expect((await read("audit", "", admin)).status).toBe(403);
    state.role = "owner"; state.active = false;
    expect((await read()).status).toBe(401);
    expect(state.ranges).toHaveLength(0);
    state.active = true; state.fail = true;
    expect((await read()).status).toBe(503);
    state.fail = false;
    expect((await (await read()).json()).data.counts.all).toBe(0);
  });

  it("validates the calendar, range and filters before reading records", async () => {
    for (const extra of ["&period=custom&from=2026-02-30&to=2026-02-30", "&period=custom&from=2026-01-20&to=2026-02-20",
      "&period=custom&from=2026-02-21&to=2026-02-21", "&interval=12", "&queue=other", "&page=-1"]) {
      expect((await read("audit", extra)).status).toBe(400);
    }
    expect(state.ranges).toHaveLength(0);
  });
});

describe("Activity evidence", () => {
  it("keeps hotel midnight, actor search and unfiltered counts in the same time frame", () => {
    const query = { ...activityDefaults, period: "custom", from: "2026-02-18", to: "2026-02-19", search: "pat", interval: "2026-02-18" };
    const window = activityWindow(query, "Asia/Manila", now)!;
    const data = activityPage(["2026-02-19T16:00:00Z", "2026-02-19T15:59:59Z", "2026-02-17T16:00:00Z",
      "2026-02-17T15:59:59Z"].map((at, i) => row(i, undefined, at)), "owner", "audit", query, window);
    expect(data.bins.map(b => b.count)).toEqual([1, 1]);
    expect(data.counts.all).toBe(2);
    expect(data.rows.map(item => item.id)).toEqual(["2"]);
  });
  it("excludes unknown snapshot fields, addresses for Admin, private notes and unchanged values", () => {
    expect(evidence({ id: "1", before_data: { status: "active", active: true, members: [{}] },
      after_data: { status: "suspended", active: true, reason: "private@example.com", token: "private" }, ip_address: "192.0.2.1" }, "admin"))
      .toEqual({ changes: [{ field: "Status", before: "active", after: "suspended" }], reason: null, address: null });
  });
});
