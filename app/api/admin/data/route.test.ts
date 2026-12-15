import { afterEach, expect, it, vi } from "vitest";
import { GET } from "./route";

vi.mock("@/lib/admin-route", () => ({
  adminGuardFailed: () => false,
  guardAdmin: async () => ({ client: { from: () => ({
    select: () => ({ limit: async () => ({ error: { code: "42501", message: "private relation detail" } }) }),
  }) } }),
}));
vi.mock("@/lib/email", () => ({ emailConfigured: () => false }));
vi.mock("@/lib/xendit", () => ({ xenditConfigured: () => false }));

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

it("returns a safe health response and logs only bounded database diagnostics", async () => {
  vi.stubEnv("VERCEL_TOKEN", "");
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const response = await GET(new Request("https://hotel.example.invalid/api/admin/data?section=system"));
  const body = await response.json();
  expect(body.data.db).toMatchObject({ live: false, error: "This service is temporarily unavailable. Please try again shortly." });
  expect(log).toHaveBeenCalledWith("admin.database-health", expect.objectContaining({ code: "42501" }));
  expect(JSON.stringify([body, log.mock.calls])).not.toContain("private relation detail");
});
