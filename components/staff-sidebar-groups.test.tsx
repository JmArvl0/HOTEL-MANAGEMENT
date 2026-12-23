// Pins the owner/admin sidebar category IA: every module belongs to exactly one
// category, categories are non-empty, and together they cover the full module
// list (grouping is presentational — nothing may be dropped or duplicated).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { NAV_GROUPS as OWNER_GROUPS } from "./owner/owner-dashboard-client";
import { NAV_GROUPS as ADMIN_GROUPS } from "./admin/admin-dashboard-client";

describe("owner/admin sidebar category grouping", () => {
  it("covers every Owner module exactly once", () => {
    const all = OWNER_GROUPS.flatMap((group) => group.sections);
    for (const group of OWNER_GROUPS) expect(group.sections.length).toBeGreaterThan(0);
    expect(all).toHaveLength(new Set(all).size);
    expect([...all].sort()).toEqual(["admins", "audit", "departments", "exceptions", "financial", "insights", "integration_status",
      "operations", "overview", "payments", "policy", "promo_codes", "reports", "roles", "room_types", "security",
      "transport_services", "transportation", "website_content", "website_location"]);
  });
  it("covers every Admin module exactly once", () => {
    const all = ADMIN_GROUPS.flatMap((group) => group.sections);
    for (const group of ADMIN_GROUPS) expect(group.sections.length).toBeGreaterThan(0);
    expect(all).toHaveLength(new Set(all).size);
    expect([...all].sort()).toEqual(["audit", "insights", "integration_status", "overview", "password_resets", "policy", "promo_codes", "reports", "roles",
      "room_types", "rooms", "security", "security_config", "system", "transport_services", "users", "website_content", "website_location"]);
  });
});

describe("shared sidebar integration", () => {
  it.each(["manager/manager-dashboard-client", "owner/owner-dashboard-client", "admin/admin-dashboard-client", "customer/customer-shell"])(
    "%s delegates navigation to the same account component", (file) => {
      const source = readFileSync(resolve(process.cwd(), "components/" + file + ".tsx"), "utf8");
      expect(source).toContain("<AccountSidebar");
      expect(source).not.toContain("sidebar-collapsed");
      expect(source).toContain("aria-controls=");
      expect(source).toContain("aria-expanded=");
    },
  );
});
