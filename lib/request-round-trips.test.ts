import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Every trip to the database costs real time, more when the site and the database are in
// different regions. This runs the real session check and guards against a stand-in database
// and counts the trips a request must wait for one after another ("waves").
const USER = "11111111-1111-4111-8111-111111111111", SESSION = "session-1";
const jar = vi.hoisted(() => ({ cookie: "" }));
// The library reads the cookie through Next in a real request; here it gets the same cookie directly.
vi.mock("next-auth", async original => {
  const real = await original<typeof import("next-auth")>();
  const response = { getHeader() {}, setCookie() {}, setHeader() {} };
  return { ...real, getServerSession: (options: never) => real.getServerSession({ headers: {}, cookies: { "haven.session-token": jar.cookie } } as never, response as never, options) };
});
vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://database.test");
vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-key");
vi.stubEnv("NEXTAUTH_URL", "http://localhost:3000");
vi.stubEnv("NEXTAUTH_SECRET", "round-trip-test-secret-round-trip-test");

type Row = Record<string, unknown>;
const requests: string[] = [];
let waves = 0, account: Row, activity: Row | null, tables: Record<string, Row[]>;
let waiting: (() => void)[] = [];
// Answers arrive together once nothing new is asked, so each wave is one trip deep.
function flush(seen = -1) {
  setTimeout(() => {
    if (waiting.length !== seen) return flush(waiting.length);
    const ready = waiting; waiting = []; waves++;
    ready.forEach(answer => answer());
  }, 4);
}
function answer(url: URL, init?: RequestInit) {
  const headers = new Headers(init?.headers), name = url.pathname.replace("/rest/v1/", "");
  const one = headers.get("accept")?.includes("vnd.pgrst.object");
  const all = tables[name] ?? (name === "user_accounts" ? [account] : name === "auth_session_activity" ? activity ? [activity] : [] : []);
  const from = Number(url.searchParams.get("offset") ?? 0), size = Number(url.searchParams.get("limit") ?? 1000);
  const rows = all.slice(from, from + size), total = headers.get("prefer")?.includes("count=exact") ? all.length : "*";
  const range = { "Content-Type": "application/json", "Content-Range": rows.length ? `${from}-${from + rows.length - 1}/${total}` : `*/${total}` };
  if (init?.method === "HEAD") return new Response(null, { headers: range });
  if (name.startsWith("rpc/")) return Response.json({});
  if (init?.method === "POST") return new Response(null, { status: 201 });
  return one && !rows[0] ? Response.json({ code: "PGRST116", message: "none", details: "0 rows" }, { status: 406 }) : Response.json(one ? rows[0] : rows, { headers: range });
}
vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(String(input instanceof Request ? input.url : input));
  requests.push(`${init?.method ?? "GET"} ${url.pathname.replace("/rest/v1/", "")}${url.searchParams.get("select")?.includes("auth_version") ? "?session" : ""}`);
  return new Promise<Response>(resolve => { waiting.push(() => resolve(answer(url, init))); if (waiting.length === 1) flush(); });
});

async function count(run: () => Promise<Response>) {
  requests.length = 0; waves = 0;
  const response = await run();
  return { status: response.status, waves, requests: requests.length };
}
const reads = (name: string) => requests.filter(request => request.endsWith(` ${name}`)).length;
async function signIn(role: string) {
  account = { id: USER, name: "Test", email: "t@example.test", role, active: true, recovery_required: false, auth_version: 1 };
  activity = { session_id: SESSION, user_id: USER, last_seen_at: new Date().toISOString() };
  const { encode } = await import("next-auth/jwt"), now = Math.floor(Date.now() / 1000);
  jar.cookie = await encode({ secret: process.env.NEXTAUTH_SECRET!, token: { sub: USER, role, authVersion: 1, activityId: SESSION, loginIssuedAt: now } as never });
}

const policy = { key: "default", hotel_timezone: "Asia/Manila", manager_correction_limit: 1000, manager_correction_limit_version: 1, day_close_primary_id: null, day_close_backup_id: null };
const security = { cookie_enabled: true, idle_timeout_minutes: 30, absolute_session_minutes: 480, version: 1 };
beforeEach(() => { tables = { hotel_operational_policies: [policy], security_policies: [security], rooms: [{ id: "R1", number: "101" }], reservations: [{ id: "RSV-1", status: "confirmed", check_in: "2099-01-01", check_out: "2099-01-02" }],
  invoices: [{ id: "I-1", reservation_id: "RSV-1", guest_name: "Guest", amount: 100, paid: 0, balance: 100, credit_balance: 0, status: "unpaid" }], payments: [{ id: "P-1", reservation_id: "RSV-1", cash_shift_id: null, purpose: "stay_payment", method: "cash", amount: 5, status: "paid", created_at: "2026-12-01T00:00:00Z" }],
  cash_shifts: [{ id: "S-1", staff_user_id: USER, opening_amount: 100, status: "closed", opened_at: "2026-12-01T00:00:00Z", closed_at: "2026-12-01T08:00:00Z", expected_cash: 100, actual_cash: 100, variance: 0 }] }; });
beforeAll(async () => { await import("@/lib/auth"); }, 30_000);

// name, role, most waves allowed, call. Before 2026-12-23 these took 2, 9, 6, 4, 3, 3, 4, 7, 9 and 4 waves.
const money = async () => (await import("@/app/api/owner/money/route")).GET();
const ownerData = async (section: string) => (await import("@/app/api/owner/data/route")).GET(new Request(`http://localhost/api/owner/data?section=${section}`));
const dashboard = async () => (await import("@/app/api/manager_dashboard/route")).GET();
const routes: [string, string, number, () => Promise<Response>][] = [
  ["session status", "owner", 1, async () => (await import("@/app/api/auth/session-status/route")).GET()],
  ["Haven Money", "owner", 3, money],
  ["owner operations", "owner", 3, () => ownerData("operations")],
  ["owner exceptions", "owner", 2, () => ownerData("exceptions")],
  ["transportation", "owner", 2, async () => (await import("@/app/api/transportation/route")).GET()],
  ["night audit", "owner", 2, async () => (await import("@/app/api/staff/night-audit/route")).GET()],
  ["AI placement", "owner", 3, async () => { const { NextRequest } = await import("next/server"); return (await import("@/app/api/ai/placement/route")).GET(new NextRequest("http://localhost/api/ai/placement?module=Dashboard")); }],
  ["manager dashboard", "manager", 2, dashboard],
  ["desk dashboard", "front_desk", 3, dashboard],
  ["guest folios", "manager", 2, async () => (await import("@/app/api/manager/folios/route")).GET()],
];

describe("database trips per request", () => {
  it.each(routes)("%s", async (name, role, most, run) => {
    await signIn(role);
    const result = await count(run);
    if (process.env.SHOW_TRIPS) console.log(name, JSON.stringify(result), requests.join(", "));
    expect(result.status).toBe(200);
    expect(result.waves).toBeLessThanOrEqual(most);
    expect(reads("user_accounts?session")).toBe(1);
  }, 30_000);
});

describe("the faster check still asks the database every time", () => {
  it("reads the account, policy and activity again on the next request", async () => {
    await signIn("owner");
    for (let turn = 0; turn < 2; turn++) {
      expect((await count(money)).status).toBe(200);
      expect(["user_accounts?session", "security_policies", "auth_session_activity"].map(reads)).toEqual([1, 1, 1]);
    }
  });
  it.each<[string, () => void]>([
    ["a suspended account", () => { account.active = false; }],
    ["an account that must recover", () => { account.recovery_required = true; }],
    ["a revoked session", () => { account.auth_version = 2; }],
    ["an idle session", () => { activity!.last_seen_at = new Date(Date.now() - 31 * 60_000).toISOString(); }],
    ["an unreadable policy", () => { tables.security_policies = []; }],
  ])("refuses %s right after a good request", async (_name, change) => {
    await signIn("owner");
    expect((await count(money)).status).toBe(200);
    change();
    expect((await count(money)).status).toBe(401);
    expect(reads("invoices")).toBe(0);
  });
  it("uses the new role at once when a role changes", async () => {
    await signIn("owner");
    account.role = "front_desk";
    expect((await count(money)).status).toBe(403);
  });
});
