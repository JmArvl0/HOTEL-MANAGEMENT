import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const dashboard = readFileSync("components/owner/owner-dashboard-client.tsx", "utf8");
const theme = readFileSync("app/staff-theme.css", "utf8");

describe("Owner executive workspace layout", () => {
  it("uses Owner-scoped layouts for each information pattern", () => {
    expect(dashboard).toContain("app-shell owner-workspace");
    expect(dashboard).toContain("workspace-body owner-module");
    expect(dashboard).toContain("<HavenMoney startAtRules={moneyRules} startFeeCode={moneyRules ? rulesFeeCode : undefined} />");
    expect(dashboard).toContain("<OwnerOversight");
    expect(dashboard).toContain("<RolesView data={(data as Row)?.catalogue}");
    const roles = readFileSync("components/access/role-explorer.tsx", "utf8");
    expect(roles).toContain('className="rx-desk"');
    expect(roles).toContain('title="Owner authority"');
    expect(dashboard).toContain('openDirectory={filters => setSection("admins"');
    const oversight = readFileSync("components/owner/owner-oversight.tsx", "utf8");
    expect(oversight).toContain("<DepartmentSelector");
    expect(oversight).toContain("<DepartmentFloors");
    expect(oversight).toContain("<OversightFloors");
    expect(oversight).toContain("<Watch");
  });

  it("opens the self-loading policy and payment pages without waiting for executive records", () => {
    const dashboard = readFileSync("components/owner/owner-dashboard-client.tsx", "utf8");
    for (const page of ['<HotelPolicies role="owner"', "<PaymentSettingsPanel"]) expect(dashboard.indexOf(page)).toBeLessThan(dashboard.indexOf("Loading executive records"));
  });

  it("collapses dense executive grids without horizontal page overflow", () => {
    expect(theme).toContain(".app-shell.owner-workspace .owner-metric-grid");
    expect(theme).toContain("@media(max-width:1200px)");
    expect(theme).toContain("@media(max-width:760px)");
    // 2026-10-06 rewrite: the merge emits one selector per rule, so the old
    // grouped selector is asserted in its merged single-selector form.
    expect(theme).toContain(".app-shell.owner-workspace .owner-role-grid{grid-template-columns:repeat(auto-fit,minmax(250px,1fr))");
  });
});
