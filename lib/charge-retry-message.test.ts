import { afterEach, expect, it, vi } from "vitest";
import { fetchPublic, readResponse } from "./client-errors";

afterEach(() => vi.unstubAllGlobals());

it("tells staff to check the folio when a charge is not confirmed", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
  const body = await readResponse(await fetchPublic("/api/front-desk/reservations/r1/charge", { method: "POST" }));
  expect(body).toMatchObject({ outcome: "unknown", error: "We couldn't confirm the charge. Check the folio. If it isn't there, try again with the same details." });
});
