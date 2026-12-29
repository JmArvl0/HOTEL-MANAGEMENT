// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { SystemHealth } from "@/lib/system-health";
import AdminOverview from "./admin-overview";

afterEach(cleanup);

const system: SystemHealth = {
  db: { live: true, latencyMs: 21, checkedAt: "2026-12-08T02:00:00Z" },
  activity: { lastAuditAt: "2026-12-08T01:00:00Z", auditEvents24h: 12, pendingApprovals: 0 },
  migrations: { applied: [], appliedCount: 2, localCount: 3, status: "remote_behind", pending: [{ version: "20261208010000", name: "new_policy", appliedAt: null }] },
  storage: { status: "operational" },
  deployment: { provider: "Vercel", environment: "production", commit: null, branch: null, deploymentId: null, buildStatus: "unknown", source: "none" },
};

const data = {
  metrics: { activeUsers: 126, attention: 2, recoveryRequiredUsers: 2, suspendedUsers: 0, failedAuthEvents24h: 0 },
  roleCounts: {},
  recentAudit: [{ id: "audit-1", action: "admin_change_account_status", entity_type: "user_account", created_at: "2026-12-08T01:00:00Z" }],
};

describe("Admin governance overview", () => {
  it("opens the audit log from the latest event and restores Brief by keyboard", () => {
    const onNavigate = vi.fn();
    render(<AdminOverview data={data} system={system} systemState="ready" onNavigate={onNavigate} />);
    const timeline = screen.getByRole("button", { name: "Timeline" });
    fireEvent.click(timeline);
    expect(screen.getByRole("region", { name: "Recent activity" }).textContent).toContain("Account status changed");
    fireEvent.click(screen.getByRole("button", { name: "View audit log" }));
    expect(onNavigate).toHaveBeenCalledWith("audit");
    fireEvent.keyDown(timeline, { key: "Home" });
    expect(screen.getByRole("button", { name: "Brief", pressed: true })).toBeTruthy();
  });

  it("filters real review signals, exposes evidence, and opens the source module", () => {
    const onNavigate = vi.fn();
    render(<AdminOverview data={data} system={system} systemState="ready" onNavigate={onNavigate} />);
    expect(screen.getByRole("heading", { name: "Haven Command" })).toBeTruthy();
    expect(screen.getByText("126")).toBeTruthy();
    const queue = screen.getByRole("region", { name: /Review queue/ });
    expect(within(queue).getAllByRole("button", { name: /require recovery|migration/ })).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: /^System$/ }));
    expect(within(queue).getAllByRole("button", { name: /migration/ })).toHaveLength(1);
    expect(screen.getByRole("heading", { name: /migration pending verification/i })).toBeTruthy();
    expect(screen.getByText(/2 applied; 3 local files/)).toBeTruthy();
    const detail = screen.getByRole("region", { name: /migration pending verification/i });
    fireEvent.click(within(detail).getByRole("button", { name: "Open System Health" }));
    expect(onNavigate).toHaveBeenCalledWith("system");
  });

  it("does not claim an unverified system is healthy or invent review items", () => {
    render(<AdminOverview data={{ ...data, metrics: { ...data.metrics, attention: 0, recoveryRequiredUsers: 0 } }} system={null} systemState="error" onNavigate={() => {}} />);
    expect(screen.getAllByText("System checks unavailable").length).toBeGreaterThan(0);
    expect(screen.getByText("No account or security signals were found. System checks are unavailable.")).toBeTruthy();
    expect(screen.queryByText("Verified healthy")).toBeNull();
  });
});

it("prioritizes a failed probe, routes account and room shortcuts, and keeps pending checks unverified", () => {
  const onNavigate = vi.fn();
  render(<AdminOverview data={data} system={{...system, db:{...system.db, live:false}}} systemState="ready" onNavigate={onNavigate}/>);
  const first = within(screen.getByRole("region", {name:/Review queue/})).getAllByRole("button", {pressed:true});
  expect(first.some(button => /database/i.test(button.textContent ?? ""))).toBe(true);
  fireEvent.click(screen.getByRole("button", {name:/Active accounts/}));
  expect(onNavigate).toHaveBeenLastCalledWith("users");
  fireEvent.click(screen.getByRole("button", {name:/Room configuration/}));
  expect(onNavigate).toHaveBeenLastCalledWith("rooms");
  expect(screen.getByText("Not monitored")).toBeTruthy();
});
