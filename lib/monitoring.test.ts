import { afterEach, describe, expect, it, vi } from "vitest";
import { buildErrorRecord, firstInWindow, redact, reportError, safePath } from "@/lib/monitoring";

afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("error monitoring", () => {
  it("masks guest data and secrets before anything leaves", () => {
    const text = redact("Failed for maria@example.com phone +63 917 123 4567 token eyJhbGciOi.eyJzdWIiOi.sig123 key opaqueabcdefghijklmnopqrstuvwxyz0123456789");
    expect(text).not.toContain("maria@example.com");
    expect(text).not.toContain("917 123 4567");
    expect(text).not.toContain("eyJhbGciOi");
    expect(text).not.toContain("opaqueabcdefghijklmnopqrstuvwxyz0123456789");
    expect(redact("long message ".repeat(80))).toHaveLength(300);
  });

  it("keeps the route shape but drops ids and queries", () => {
    expect(safePath("/booking/review/3f2a9c1e-1d2b-4c3d-9e8f-123456789abc?token=abc")).toBe("/booking/review/[id]");
    expect(safePath("/my-reservations/HVN-20261219")).toBe("/my-reservations/[id]");
    expect(safePath("/booking/search")).toBe("/booking/search");
  });

  it("builds one compact record", () => {
    const record = buildErrorRecord({ source: "server", message: "boom", path: "/api/x?y=1", method: "GET", digest: "123" }, new Date("2026-12-19T00:00:00Z"));
    expect(record).toMatchObject({ at: "2026-12-19T00:00:00.000Z", source: "server", message: "boom", path: "/api/x", method: "GET", digest: "123" });
  });

  it("reports a repeated error once a minute", () => {
    expect(firstInWindow("a", 0)).toBe(true);
    expect(firstInWindow("a", 30_000)).toBe(false);
    expect(firstInWindow("a", 61_000)).toBe(true);
  });

  it("logs every new error and posts to the webhook only when one is set", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const fetcher = vi.fn().mockResolvedValue(new Response(null));
    vi.stubGlobal("fetch", fetcher);
    await reportError({ source: "browser", message: "no webhook " + Math.random() });
    expect(log).toHaveBeenCalledWith("[haven-error]", expect.any(String));
    expect(fetcher).not.toHaveBeenCalled();
    vi.stubEnv("ERROR_WEBHOOK_URL", "https://hooks.example.test/x");
    await reportError({ source: "server", message: "with webhook for guest@example.com", path: "/api/booking/holds", method: "POST" });
    expect(fetcher).toHaveBeenCalledTimes(1);
    const body = JSON.parse(fetcher.mock.calls[0][1].body);
    expect(body.text).toContain("POST /api/booking/holds");
    expect(body.text).not.toContain("guest@example.com");
    vi.unstubAllGlobals();
  });

  it("never throws when the webhook fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("ERROR_WEBHOOK_URL", "https://hooks.example.test/x");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    await expect(reportError({ source: "server", message: "webhook down" })).resolves.toBeUndefined();
    vi.unstubAllGlobals();
  });
});
