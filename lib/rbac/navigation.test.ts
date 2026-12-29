// Navigation domain-separation contracts. config/role-navigation.ts is the
// single structural authority; manager-dashboard-client derives icons only.
// These tests pin the redundancy eliminations: no dead maintenance tab, one
// room grid, retired Accounting role, scoped filer approvals.
import { managerDashboardSource } from "@/lib/testing/manager-dashboard-source";
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NAV_GROUPS, NAV_ITEMS, groupedNav, staffSections } from "@/config/role-navigation";
import { canAccess, canReviewManagerApprovals } from "@/lib/permissions";
import type { Resource, Role } from "@/lib/types";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
const sectionsFor = (role: string) =>
  NAV_ITEMS.filter((item) => !item.roles || (item.roles as string[]).includes(role)).map((item) => item.section);

describe("role navigation structure", () => {
  it("maintenance has no Guest Requests tab (its render path never existed)", () => {
    expect(sectionsFor("maintenance")).not.toContain("guest_requests");
    expect(sectionsFor("maintenance")).toEqual(
      expect.arrayContaining(["overview", "rooms", "maintenance_orders", "inventory"])
    );
  });

  it("guest requests stay with inbox, oversight, and fulfillment roles only", () => {
    const roles = NAV_ITEMS.find((item) => item.section === "guest_requests")?.roles;
    expect(roles).toEqual(["front_desk", "manager", "housekeeping"]);
  });

  it("housekeeping still reaches fulfillment; front desk keeps the inbox", () => {
    expect(sectionsFor("housekeeping")).toContain("guest_requests");
    expect(sectionsFor("front_desk")).toContain("guest_requests");
    expect(sectionsFor("accounting")).not.toContain("guest_requests");
  });

  it("exposes Lost & Found to custody, claim, and approval roles only", () => {
    const item = NAV_ITEMS.find((entry) => entry.section === "lost_found");
    expect(item?.hidden).toBeFalsy();
    expect(item?.label).toBe("Lost & Found");
    expect(item?.roles).toEqual(["manager", "front_desk", "housekeeping"]);
  });

  it("retires the property payment history screen with the Accounting role", () => {
    expect(NAV_ITEMS.find((item) => item.section === "payments")).toBeUndefined();
    expect(canAccess("accounting", "payments")).toBe(false);
    expect(canAccess("owner", "payments")).toBe(true);
    expect(canAccess("front_desk", "payments")).toBe(false);
    expect(canAccess("manager", "payments")).toBe(false);
  });

  it("gives Front Desk the drawer and keeps property billing separate", () => {
    expect(sectionsFor("front_desk")).toContain("cash_shifts");
    for (const section of ["invoices", "transactions", "folios", "payments", "documents"]) expect(sectionsFor("front_desk")).not.toContain(section);
    expect(staffSections("accounting")).toEqual([]);
    for (const role of ["front_desk", "manager", "housekeeping", "maintenance", "accounting"] as const) {
      expect(sectionsFor(role)).not.toContain("invoices");
      expect(canAccess(role, "invoices")).toBe(false);
    }
  });

  it("moves folio corrections, drawer review and refund status to the Manager workspace", () => {
    for (const section of ["folios", "cash_shifts", "reconciliation"]) expect(sectionsFor("manager")).toContain(section);
    for (const section of ["payments", "transactions", "documents", "refunds"]) expect(sectionsFor("manager")).not.toContain(section);
    expect(NAV_ITEMS.find((item) => item.section === "reconciliation")?.label).toBe("Drawer & Refund Review");
  });

  it("approval review authority stays with the manager", () => {
    expect(canReviewManagerApprovals("manager")).toBe(true);
    for (const role of ["front_desk", "housekeeping", "maintenance", "accounting"] as const) {
      expect(canReviewManagerApprovals(role)).toBe(false);
    }
  });

  it("every resource nav section resolves for at least one role with access-map cover", () => {
    const allRoles: Role[] = ["owner", "manager", "front_desk", "housekeeping", "maintenance", "accounting"];
    const resources = ["reservations", "rooms", "guests", "guest_requests", "housekeeping_tasks", "maintenance_orders", "invoices", "payments", "refunds", "inventory", "staff"];
    for (const item of NAV_ITEMS.filter((entry) => resources.includes(entry.section))) {
      const roles = (item.roles ?? allRoles) as Role[];
      expect(
        roles.some((role) => canAccess(role, item.section as Resource)),
        `${item.section} has no role with access-map cover`
      ).toBe(true);
    }
  });

  it("grouping keeps every item in exactly one non-empty group", () => {
    const groups = groupedNav(NAV_ITEMS);
    expect(groups.length).toBe(NAV_GROUPS.length);
    const seen = groups.flatMap((group) => group.items.map((item) => item.section));
    expect(new Set(seen).size).toBe(NAV_ITEMS.length);
  });
});

describe("domain-separation surface contracts", () => {
  it("all room views render through the single unified matrix", () => {
    const client = managerDashboardSource();
    expect(client).toContain("<UnifiedRoomMatrix");
    expect(client).toContain('resource === "rooms" && <UnifiedRoomMatrix');
    expect(client).not.toContain("room-card-grid");
    const matrix = read("components/shared/unified-room-matrix.tsx");
    expect(matrix).toContain("room-card-grid");
    expect(matrix).toContain("<StatusBadge");
  });

  it("housekeeping fulfillment opens on All approved work with separate filters", () => {
    const panel = read("components/manager/guest-requests-panel.tsx");
    expect(panel).toContain('useState<Queue>("all")');
    const workspace = read("lib/request-workspace.ts");
    expect(workspace).toContain('role === "housekeeping"');
    expect(workspace).toContain('item.department === role && item.approval_status === "approved"');
    expect(panel).toContain('<HavenFilterBadges');
  });

  it("exposes recorded payment details without the retired review actions", () => {
    const client = managerDashboardSource();
    expect(client).toContain("View reservation deposits, stay payments, and their settlement status.");
    expect(client).not.toMatch(/verifyDeposit|rejectDeposit/);
  });

  it("defaults the Front Desk execution queue to all accessible requests and retains the requester filter", () => {
    const client = managerDashboardSource();
    const workspace = read("components/manager/approval-workspace.tsx");
    expect(workspace).toContain('role === "front_desk" || role === "manager" ? items');
    expect(workspace).toContain("My requests");
    expect(workspace).toContain("row.item.requested_by === actorId");
    expect(client).toContain("actorId={user.id}");
  });

  it("billing and folio state their distinct purposes", () => {
    const client = managerDashboardSource();
    expect(client).toContain("Staff billing across all stays");
    expect(client).toContain("A guest's own bill lives in Payments & Folio");
    const folio = read("app/(booking)/(customer)/account/payments/page.tsx");
    expect(folio).toContain("<h1>Payments &amp; Folio</h1>");
    expect(folio).toContain("await requireCustomerSession()");
    expect(folio).toContain("getCustomerFinancialSummary(session.user.id)");
    expect(folio).toContain("getCustomerFolioDetails(rows)");
  });

  it("nav structure lives in config, dashboard only adds icons", () => {
    const client = managerDashboardSource();
    expect(client).toContain('from "@/config/role-navigation"');
    expect(client).toContain("NAV_ITEMS.map");
    expect(client).not.toContain('{ label: "Guest Requests"');
  });
});
