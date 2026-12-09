import { describe, expect, it } from "vitest";
import { allStaffPlacements, liveModuleNames } from "./placement-policy";
import { authorizedPlacementContext, fingerprintFacts } from "./placement-context.server";

describe("placement fact authority", () => {
  it("gives every approved placement an explicit safe-source outcome", () => {
    const placements = allStaffPlacements();
    expect(placements).toHaveLength(94);
    for (const { role, module } of placements) {
      const outcome = authorizedPlacementContext(role, module.name);
      if (role === "manager" && module.name === "HAVEN AI") {
        expect(outcome.kind).toBe("forbidden");
        continue;
      }
      if (!liveModuleNames(role).includes(module.name)) {
        expect(outcome.kind).toBe("forbidden");
        continue;
      }
      expect(["supported", "no_safe_source"]).toContain(outcome.kind);
      if (outcome.kind === "supported") expect(outcome.definition.metadata.roles).toContain(role);
    }
  });

  it("does not grant a context to another role", () => {
    expect(authorizedPlacementContext("housekeeping", "Deposit Verification").kind).toBe("forbidden");
    expect(authorizedPlacementContext("guest", "Bookings").kind).toBe("forbidden");
    expect(authorizedPlacementContext("owner", "Transportation").kind).toBe("no_safe_source");
  });

  it("fingerprints fact content without read-time timestamps", () => {
    const facts = [{ id: "x", label: "Open", display: "2", basis: "FACT" as const, source: "HAVEN", asOf: "a" }];
    expect(fingerprintFacts(facts)).toBe(fingerprintFacts([{ ...facts[0], asOf: "b" }]));
    expect(fingerprintFacts(facts)).not.toBe(fingerprintFacts([{ ...facts[0], display: "3" }]));
  });
});
