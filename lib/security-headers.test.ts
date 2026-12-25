import { afterEach, describe, expect, it, vi } from "vitest";
// @ts-expect-error The JavaScript Next config has no TypeScript declaration.
import nextConfig from "../next.config.mjs";

async function globalHeaders() {
  const [rule] = await nextConfig.headers();
  expect(rule.source).toBe("/:path*");
  const headers = new Headers();
  for (const { key, value } of rule.headers) headers.append(key, value);
  return headers;
}

describe("HAVEN security headers", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("sets browser protections on all paths and leaves enforcing CSP to individual routes", async () => {
    const headers = await globalHeaders();
    expect(headers.get("Strict-Transport-Security")).toBe("max-age=31536000; includeSubDomains");
    expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(headers.get("X-Frame-Options")).toBe("DENY");
    expect(headers.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(headers.get("Permissions-Policy")).toBe("camera=(self), microphone=(self), geolocation=(self), payment=()");
    expect(headers.has("Content-Security-Policy")).toBe(false);
  });

  it("keeps browser validation compatible with the ban on unsafe-eval", async () => {
    const { z } = await import("zod");
    const { jitless } = z.config();
    try {
      await import("../instrumentation-client");
      expect(z.config().jitless).toBe(true);
      const schema = z.object({ nights: z.number().positive() });
      expect(schema.safeParse({ nights: 1 }).success).toBe(true);
      expect(schema.safeParse({ nights: 0 }).success).toBe(false);
    } finally {
      z.config({ jitless });
    }
  });

  it("reports violations for the app's resource and navigation policies", async () => {
    vi.stubEnv("NEXT_PUBLIC_RIDE_GEOCODER_URL", undefined);
    const headers = await globalHeaders();
    expect(headers.get("Content-Security-Policy-Report-Only")?.split("; ")).toEqual(expect.arrayContaining([
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https://images.unsplash.com https://vztkkugkvqjghftnlxxr.supabase.co https://tile.openstreetmap.org",
      "connect-src 'self' https://vztkkugkvqjghftnlxxr.supabase.co https://photon.komoot.io",
      "frame-src 'self' https://www.google.com",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self' https://*.xendit.co",
      "object-src 'none'",
    ]));
  });

  it("allows only the configured geocoder origin and keeps Fleet links out of resource permissions", async () => {
    vi.stubEnv("NEXT_PUBLIC_RIDE_GEOCODER_URL", "https://geo.example.org/path?q=test");
    vi.stubEnv("HAVEN_FLEET_TRACKING_ORIGINS", "https://track.example.org");
    const csp = (await globalHeaders()).get("Content-Security-Policy-Report-Only");
    expect(csp).toContain("connect-src 'self' https://vztkkugkvqjghftnlxxr.supabase.co https://geo.example.org;");
    expect(csp).not.toContain("track.example.org");
  });
});
