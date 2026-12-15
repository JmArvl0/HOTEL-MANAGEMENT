import { afterEach, expect, it, vi } from "vitest";
import { cronSecretMatches } from "./cron-auth";

const request = (authorization?: string) => new Request("https://hotel.example.invalid", {
  headers: authorization ? { authorization } : {},
});

afterEach(() => vi.unstubAllEnvs());

it("accepts only the exact bearer value and rejects missing or different-length headers", () => {
  vi.stubEnv("CRON_SECRET", "  schedule  ");
  expect(cronSecretMatches(request("Bearer schedule"))).toBe(true);
  for (const header of [undefined, "schedule", "Basic schedule", "Bearer schedulE", "Bearer short", "Bearer schedule2", "Bearer schédulE"]) {
    expect(cronSecretMatches(request(header))).toBe(false);
  }
});

it("rejects requests when the secret is absent or blank", () => {
  for (const value of [undefined, "", "   "]) {
    vi.stubEnv("CRON_SECRET", value);
    expect(cronSecretMatches(request("Bearer undefined"))).toBe(false);
  }
});
