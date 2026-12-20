import { expect, it, vi } from "vitest";
import { GET } from "./route";

const requests = vi.hoisted(() => new Map<string, URLSearchParams>());

vi.mock("next-auth", () => ({ getServerSession: async () => ({ user: { role: "front_desk" } }) }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/supabase", async () => {
  // Keep the real query builder so we check the embedded invoice filter too.
  const { createClient } = await import("@supabase/supabase-js");
  return {
    supabase: createClient("https://example.invalid", "test-only", {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: async (input) => {
          const url = new URL(String(input));
          requests.set(url.pathname.split("/").pop()!, url.searchParams);
          return Response.json([]);
        },
      },
    }),
  };
});

it("rejects a nonexistent calendar day before building a rack query", async () => {
  const response = await GET(new Request("http://localhost/api/rack?from=2026-02-30"));
  expect(response.status).toBe(400);
});

it("retains in-house departures and their balances on the first day without extending assigned nights", async () => {
  const response = await GET(new Request("http://localhost/api/rack?from=2026-09-22&days=7"));
  expect(response.status).toBe(200);
  for (const [table, prefix] of [["reservations", ""], ["invoices", "reservations."]]) {
    const params = requests.get(table);
    expect(params?.get(prefix + "or")).toBe("(check_out.gt.2026-09-22,and(status.eq.checked_in,check_out.eq.2026-09-22))");
    expect(params?.has(prefix + "check_out")).toBe(false);
    expect(params?.get(prefix + "check_in")).toBe("lt.2026-09-29");
    expect(params?.get(prefix + "status")).toBe("not.in.(cancelled,no_show)");
  }
  expect(requests.get("reservation_room_assignments")?.get("check_out")).toBe("gt.2026-09-22");
});
