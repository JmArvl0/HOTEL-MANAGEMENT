import { describe, expect, it } from "vitest";
import { NAV_ITEMS, canOpenSection, sectionFromQuery, sectionFromView, staffSections } from "@/config/role-navigation";

// Room operations, reservation processing and guest profiles have distinct
// navigation entries while the legacy rooms route remains renderable.
describe("room rack navigation", () => {
  it("opens the fused rack when both underlying resources are permitted", () => {
    expect(canOpenSection(["overview", "reservations", "rooms"], "room_rack")).toBe(true);
  });

  it("keeps the fused rack closed when either resource is unavailable", () => {
    expect(canOpenSection(["overview", "reservations"], "room_rack")).toBe(false);
    expect(canOpenSection(["overview", "rooms"], "room_rack")).toBe(false);
    expect(canOpenSection(["overview"], "room_rack")).toBe(false);
    expect(canOpenSection(["overview"], "hotel_operations")).toBe(false);
  });
  it("exposes Room Management to front office roles only", () => {
    const rack = NAV_ITEMS.find((item) => item.section === "room_rack");
    expect(rack?.label).toBe("Room Management");
    expect(rack?.group).toBe("front_office");
    expect(rack?.roles?.sort()).toEqual(["front_desk", "manager", "owner"]);
    expect(rack?.hidden).toBeFalsy();
  });

  it("keeps the legacy room grid hidden from the sidebar", () => {
    for (const section of ["rooms"] as const) {
      const item = NAV_ITEMS.find((i) => i.section === section);
      expect(item, section).toBeDefined();
      expect(item?.hidden).toBe(true);
    }
  });

  it("separates room and reservation modules", () => {
    const visible = NAV_ITEMS.filter(
      (i) => ["room_rack", "reservations", "rooms"].includes(i.section) && !i.hidden
    );
    expect(visible.map((i) => i.section)).toEqual(["room_rack", "reservations"]);
    expect(NAV_ITEMS.find(i => i.section === "guests")?.label).toBe("Guest Management");
  });
});

describe("page addresses", () => {
  it.each(["housekeeping", "front_desk"] as const)("opens every page a %s user is allowed", role => {
    for (const section of staffSections(role)) {
      expect(sectionFromView(role, section)).toBe(section);
      expect(sectionFromQuery(role, new URLSearchParams({ view: section }))).toBe(section);
    }
  });

  it("falls back to the Dashboard for an unknown, missing or repeated view", () => {
    for (const view of [undefined, "", "nope", "constructor", "Reservations", ["reservations"], ["reservations", "guests"]])
      expect(sectionFromView("front_desk", view), String(view)).toBe("overview");
    expect(sectionFromQuery("front_desk", new URLSearchParams(""))).toBe("overview");
    expect(sectionFromQuery("front_desk", new URLSearchParams("view=reservations&view=guests"))).toBe("overview");
  });

  it("never opens a page the role cannot open", () => {
    for (const view of ["maintenance_orders", "inventory", "folios", "staff_duty", "ai"])
      expect(sectionFromView("front_desk", view), view).toBe("overview");
    expect(sectionFromView("housekeeping", "reservations")).toBe("overview");
  });

  it("leaves the other roles without page addresses", () => {
    for (const role of ["manager", "maintenance", "owner", "admin", "guest"] as const)
      expect(sectionFromView(role, "rooms"), role).toBe("overview");
  });
});
