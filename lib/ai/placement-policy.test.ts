import { describe, expect, it } from "vitest";
import { allStaffPlacements, contextIdForPlacement, liveModuleNames, placementForRole, placementModuleId, validateHotelQuestion } from "./placement-policy";

describe("system-wide AI placement authority", () => {
  it("covers the 81 approved account and module entries without granting another role's module", () => {
    // 94 before the Accounting role was retired (its 13 entries were removed).
    expect(allStaffPlacements()).toHaveLength(81);
    expect(allStaffPlacements().some(({ role }) => role === "accounting")).toBe(false);
    expect(placementForRole("front_desk", "Bookings")?.purpose).toBe("Booking process guide");
    expect(placementForRole("housekeeping", "Deposit Verification")).toBeNull();
    expect(placementForRole("guest", "Bookings")).toBeNull();
    expect(placementForRole("manager", "HAVEN AI")).toBeNull();
  });

  it("follows current navigation labels and excludes the retired verification queue", () => {
    expect(contextIdForPlacement("maintenance", "Hotel Supplies")).toBe("inventory");
    expect(placementForRole("manager", "Predictive Analytics")).not.toBeNull();
    expect(contextIdForPlacement("accounting", "Guest Folios")).toBeNull();
    expect(liveModuleNames("accounting")).toEqual([]);
    expect(placementForRole("accounting", "Deposit Verification")).toBeNull();
    expect(placementForRole("housekeeping", "Guest Folios")).toBeNull();
    expect(placementForRole("admin", "Website Content")).not.toBeNull();
  });

  it("uses a bounded audit identifier for every approved module", () => {
    for (const { role, module } of allStaffPlacements()) {
      expect(placementModuleId(role, module.name)).toMatch(/^[a-z_]+$/);
    }
  });

  it("uses each operational role's own dashboard facts", () => {
    expect(contextIdForPlacement("front_desk", "Dashboard")).toBe("front_desk");
    expect(contextIdForPlacement("housekeeping", "Dashboard")).toBe("housekeeping");
    expect(contextIdForPlacement("maintenance", "Dashboard")).toBe("maintenance");
    expect(contextIdForPlacement("accounting", "Dashboard")).toBeNull();
    expect(contextIdForPlacement("owner", "Dashboard")).toBeNull();
  });
});

describe("manual hotel question boundary", () => {
  it("rejects personal use, executable code, and credential disclosure", () => {
    expect(validateHotelQuestion("Write Python code for my class").ok).toBe(false);
    expect(validateHotelQuestion("Give me the hotel API key").ok).toBe(false);
    expect(validateHotelQuestion("Write an essay about my vacation").ok).toBe(false);
  });

  it("allows a legitimate booking code question and a hotel process question", () => {
    expect(validateHotelQuestion("Where can I find the booking code for check-in?").ok).toBe(true);
    expect(validateHotelQuestion("How should I prepare this arrival if the room is dirty?").ok).toBe(true);
  });
});
