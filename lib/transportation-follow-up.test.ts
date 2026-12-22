import { describe, expect, it } from "vitest";
import { followUpInput, openFollowUp } from "./transportation-follow-up";
const id = "11111111-1111-4111-8111-111111111111";
const input = { eventId: id, previousId: null, leg: "RETURN", action: "ESCALATED", note: "  Called supervisor  ", nextAt: "2026-12-22T10:00:00.000Z" };

describe("manual contact records", () => {
  it("accepts a scheduled escalation and trims staff notes", () => {
    expect(followUpInput.parse(input)).toEqual({ ...input, note: "Called supervisor" });
  });
  it.each([{ actorId: id }, { linkId: id }, { action: "ASSIGN" }, { leg: "ALL" }, { note: " " }, { note: "x".repeat(1001) },
    { nextAt: "2026-12-22T10:00" }, { action: "RESOLVED", previousId: id }, { action: "RESOLVED", nextAt: null }])("rejects invalid or unauthorized fields %j", fields => {
    expect(followUpInput.safeParse({ ...input, ...fields }).success).toBe(false);
  });
  it("closes a follow-up without scheduling another one", () => {
    const resolution = followUpInput.parse({ ...input, action: "RESOLVED", previousId: id, nextAt: null });
    expect(openFollowUp({ event_id: id, recorded_at: input.nextAt, next_follow_up_at: null, action: resolution.action })).toBeUndefined();
  });
});
