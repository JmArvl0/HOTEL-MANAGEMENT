import { beforeEach, expect, it, vi } from "vitest";
import { GET } from "./route";

const { answers, denied } = vi.hoisted(() => ({ answers: {} as Record<string, unknown>, denied: { value: null as Response | null } }));
vi.mock("@/lib/admin-route", () => ({
  guardAdmin: async () => denied.value ?? ({ actorId: "a", role: "admin", client: { from: (table: string) => {
    const query: Record<string, unknown> = { then: (done: (value: unknown) => void) => done(answers[table]) };
    for (const step of ["select", "eq", "not", "order", "limit", "maybeSingle", "single"]) query[step] = () => query;
    return query;
  } } }),
  adminGuardFailed: (value: unknown) => value instanceof Response,
}));
vi.mock("@/lib/server-errors", async original => ({ ...await original<object>(), logServerError: vi.fn() }));

const person = "11111111-1111-4111-8111-111111111111";
const ask = (id = person) => GET(new Request("http://localhost"), { params: Promise.resolve({ id }) });
beforeEach(() => {
  denied.value = null;
  Object.assign(answers, {
    cash_shifts: { data: { opened_at: "2026-12-21T01:30:00Z" }, error: null },
    hotel_operational_policies: { data: { day_close_primary_id: "someone", day_close_backup_id: person }, error: null },
    housekeeping_tasks: { count: 2, error: null }, maintenance_orders: { count: 1, error: null },
  });
});

it("reports the open drawer, the day-close duty and unfinished tasks", async () => {
  const response = await ask();
  expect(await response.json()).toEqual({ data: { drawerOpenedAt: "2026-12-21T01:30:00Z", dayClose: "backup", tasks: 3 } });
  expect(response.headers.get("cache-control")).toContain("no-store");
});
it("never reports a clean slate when one check fails", async () => {
  answers.maintenance_orders = { count: null, error: { message: "down" } };
  expect((await ask()).status).toBe(503);
});
it("refuses other roles and unknown ids", async () => {
  expect((await ask("x")).status).toBe(404);
  denied.value = new Response(null, { status: 403 });
  expect((await ask()).status).toBe(403);
});
