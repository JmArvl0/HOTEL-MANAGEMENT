import { describe, expect, it } from "vitest";
import { placementTargets } from "./placement-events.server";

describe("placement change routing", () => {
  const targets = placementTargets();
  it("registers only authorized fact placements", () => {
    expect(targets.length).toBeGreaterThan(0);
    expect(targets).not.toContainEqual(expect.objectContaining({ role: "owner", module_name: "Transportation" }));
    expect(targets).not.toContainEqual(expect.objectContaining({ role: "manager", module_name: "HAVEN AI" }));
  });
  it("routes booking changes without refreshing accounting-only guidance", () => {
    expect(targets.find((target) => target.role === "front_desk" && target.module_name === "Bookings")?.source_tables).toContain("reservations");
    expect(targets.find((target) => target.role === "accounting" && target.module_name === "Refunds")?.source_tables).not.toContain("reservations");
  });
});
