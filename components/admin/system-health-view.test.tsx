// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { services, diagnostic } from "./pulse/services";
import { reminderResult } from "./pulse/automations";
import { SystemHealthView } from "./admin-dashboard-client";
import type { SystemHealth } from "@/lib/system-health";

// The dashboard module imports panels that read layout/motion APIs jsdom lacks.
class ResizeObserverStub { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
if (!window.matchMedia) {
  Object.assign(window, {
    matchMedia: (query: string) => ({
      matches: false, media: query, onchange: null,
      addListener: () => {}, removeListener: () => {},
      addEventListener: () => {}, removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}

const health = (overrides: Partial<SystemHealth> = {}): SystemHealth => ({
  db: { live: true, latencyMs: 142, checkedAt: "2026-09-24T08:30:00.000Z" },
  activity: { lastAuditAt: "2026-09-24T08:12:00.000Z", auditEvents24h: 37, pendingApprovals: 2 },
  migrations: {
    applied: [
      { version: "20260924010000", name: "system_health_ledger", appliedAt: "2026-09-24T08:30:00.000Z" },
      { version: "20260923010000", name: "stay_extension_exception", appliedAt: "2026-09-24T08:30:00.000Z", approximate: true },
    ],
    appliedCount: 2,
    localCount: 2,
    status: "in_sync",
  },
  application: { environment: "Production", version: "1.0.0", commit: "abc1234" },
  storage: { status: "operational" },
  email: { status: "configured" },
  gateway: { xenditConfigured: true },
  recentProbes: [
    { action: "security_policy_updated", entity: "security_policy", at: "2026-09-24T08:12:00.000Z", actor: "Ada (System Administrator)" },
    { action: "admin_create_staff", entity: "user_account", at: "2026-09-24T07:58:00.000Z", actor: null },
  ],
  automations: [
    { name: "Guest reminders", schedule: "Daily 01:05 UTC", lastRun: null, lastRunLabel: "Last send", lastStatus: "unknown" },
    { name: "Analytics generation", schedule: "Daily 18:35 UTC", lastRun: null, lastRunLabel: "Last run", lastStatus: "unknown" },
  ],
  // Tier 1 only: no VERCEL_TOKEN, so the newest build's outcome is unknown and
  // the card reports the facts of the deployment serving the request.
  deployment: {
    provider: "Vercel",
    environment: "production",
    commit: "abc1234",
    branch: "main",
    deploymentId: "dpl_test",
    buildStatus: "unknown",
    source: "environment",
  },
  domain: { status: "not_connected" },
  issues: [],
  ...overrides,
});

const migrationRows = () => Array.from(document.querySelectorAll<HTMLTableRowElement>('table[aria-label="Applied migrations"] tbody tr'));

afterEach(cleanup);

describe("SystemHealthView", () => {
  const click = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));
  const openLedger = () => click(/^Migration ledger$/);
  const closeDialog = () => fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", {name: "Done"}));
  it("filters the eight services and updates selected evidence without refetching", () => {
    const refresh = vi.fn();
    render(<SystemHealthView data={health()} onRefresh={refresh} />);
    expect(screen.getByRole("heading", { name: "System health" })).toBeTruthy();
    expect(screen.getByText(/Last checked ·/)).toBeTruthy();
    expect(screen.getByText(/Updates every minute while visible/)).toBeTruthy();
    expect(document.querySelectorAll(".hp-tiles .hp-service")).toHaveLength(8);
    expect(document.querySelectorAll(".mod-kpi")).toHaveLength(4);
    expect(within(screen.getByRole("region", { name: "Guest experience" })).getAllByRole("button")).toHaveLength(4);
    expect(within(screen.getByRole("region", { name: "Infrastructure" })).getAllByRole("button")).toHaveLength(4);
    click(/Healthy/);
    click(/^Database/);
    expect(screen.getByText("142 ms")).toBeTruthy();
    expect(screen.getByText("Pending approvals").nextElementSibling?.textContent).toBe("2");
    closeDialog();
    click(/^Xendit sandbox/);
    expect(screen.getByText("/api/webhooks/xendit")).toBeTruthy();
    closeDialog();
    click(/^Critical/);
    expect(screen.getByText("No services in this group")).toBeTruthy();
    click(/Show all/);
    expect(document.querySelectorAll(".hp-tiles .hp-service")).toHaveLength(8);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("separates serving release evidence from the newest build and preserves unknowns", () => {
    render(<SystemHealthView data={health({ deployment: { ...health().deployment!, latestBranch: "preview", latestCommit: "def5678", buildStatus: "building" } })} onRefresh={vi.fn()} />);
    click(/^Deployment/);
    expect(screen.getByText("production · main · abc1234")).toBeTruthy();
    expect(screen.getByText("preview · def5678 · building")).toBeTruthy();
    closeDialog();
    click(/^Public domain/);
    expect(screen.getByText("Not connected")).toBeTruthy();
    closeDialog();
    click(/^Room photos/);
    expect(screen.getByText("room-photos")).toBeTruthy();
    closeDialog();
    click(/^Application/);
    expect(screen.getByText("1.0.0")).toBeTruthy();
  });

  it("keeps outdated mail tests out of healthy checks and excludes personal activity from copied details", () => {
    const record = health({email:{status:"configured",connection:{kind:"connection",result:"passed",at:"2020-01-01T00:00:00Z"}}});
    const mail = services(record).find(item => item.key === "email")!;
    expect(mail.state).toBe("unknown");
    expect(diagnostic(record,mail,true)).toContain("Previous result");
    expect(diagnostic(record,mail,true)).not.toContain("Ada");
    record.email!.connection!.at = record.db.checkedAt;
    expect(services(record).find(item => item.key === "email")!.state).toBe("healthy");
  });

  it("reports missing configuration and links to security without claiming delivery", () => {
    const goSection = vi.fn();
    render(<SystemHealthView data={health({ email: { status:"not_configured" }, gateway: { xenditConfigured: false } })} onRefresh={vi.fn()} goSection={goSection} />);
    click(/^Email delivery/);
    expect(screen.getByText("SMTP").nextElementSibling?.textContent).toBe("Not configured");
    expect(screen.getByRole("button", {name:/Test connection/}).hasAttribute("disabled")).toBe(true);
    click(/Open security/);
    expect(goSection).toHaveBeenCalledWith("security_config");
    click(/^Xendit sandbox/);
    expect(screen.getByText("Checkout").nextElementSibling?.textContent).toBe("Unknown");
  });

  it("does not mistake unavailable history and counts for zero or all-pending", () => {
    render(<SystemHealthView data={health({
      db: { live: false, latencyMs: null, checkedAt: health().db.checkedAt },
      migrations: { applied: [], appliedCount: null, localCount: 50, status: "unknown" },
      activity: { lastAuditAt: null, pendingApprovals: null, auditEvents24h: null }, recentProbes: null,
    })} onRefresh={vi.fn()} />);
    expect(screen.getByRole("alert").textContent).toContain("Database unreachable");
    click(/^Database/);
    expect(screen.getByText("Pending approvals").nextElementSibling?.textContent).toBe("Unknown");
    click(/^Review audit trail$/);
    fireEvent.click(screen.getByRole("tab", {name:"Migrations"}));
    expect(within(screen.getByRole("dialog")).getByText(/Comparison unavailable/)).toBeTruthy();
    expect(screen.queryByText(/View pending files/)).toBeNull();
    fireEvent.click(screen.getByRole("tab", {name:/Audit trail/}));
    expect(screen.getByText("Audit history unavailable")).toBeTruthy();
    expect(screen.getByText(/Count unavailable/)).toBeTruthy();
  });

  it("distinguishes a stale snapshot and unavailable data from a successful refresh", async () => {
    const refresh = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const notify = vi.fn();
    const {rerender} = render(<SystemHealthView data={health()} stale notify={notify} onRefresh={refresh} />);
    expect(screen.getByRole("alert").textContent).toContain("Previous results");
    expect(screen.getByRole("button", { name: "Retry failed reminders" }).hasAttribute("disabled")).toBe(true);
    click(/Run checks/);
    await waitFor(() => expect(notify).toHaveBeenCalledWith(expect.stringContaining("Refresh failed"),"warning"));
    expect(notify).not.toHaveBeenCalledWith(expect.anything(),"success");
    click(/Run checks/);
    await waitFor(() => expect(notify).toHaveBeenCalledWith("System checks updated.","success"));
    rerender(<SystemHealthView data={undefined} stale onRefresh={refresh}/>);
    expect(screen.getByRole("button", {name:"Retry"})).toBeTruthy();
    rerender(<SystemHealthView data={{} as SystemHealth} onRefresh={refresh}/>);
    expect(screen.getByRole("status", {name:"Loading panel"})).toBeTruthy();
  });

  it("confirms a manual retry before dispatch and surfaces partial failures", async () => {
    const refresh = vi.fn();
    const post = vi.fn(async () => Response.json({ data: { preArrival: {sent:2, skipped:0, error:1}, preDeparture:{sent:0, skipped:1, error:0} } }));
    vi.stubGlobal("fetch",post);
    try {
      render(<SystemHealthView data={health()} onRefresh={refresh}/>);
      click(/^Run Guest reminders/);
      click(/^Cancel$/);
      click(/^Retry failed reminders$/);
      expect(post).not.toHaveBeenCalled();
      click(/^Retry failed$/);
      expect(await screen.findByText(/2 sent · 1 skipped · 1 error/)).toBeTruthy();
      expect(post).toHaveBeenCalledWith("/api/guest-reminders?retryFailed=1", {method:"POST"});
      expect(refresh).toHaveBeenCalledOnce();
    } finally { vi.unstubAllGlobals(); }
  });

  it("distinguishes missing, successful and partial outcomes", () => {
    expect(reminderResult({}).warning).toBe(true);
    expect(reminderResult({preArrival:{sent:1,skipped:1,error:0},preDeparture:{sent:2,skipped:0,error:0}})).toEqual({warning:false,text:"3 sent · 1 skipped · 0 errors"});
    expect(reminderResult({preArrival:{sent:1,skipped:1,error:0},preDeparture:{sent:2,skipped:0,error:1}}).warning).toBe(true);
  });

  it("reports a single send as sent and respects the server cooldown", () => {
    const jobs = health().automations!;
    const navigate = vi.fn();
    render(<SystemHealthView data={health({ automations: [
      {...jobs[0], lastRun: health().db.checkedAt, lastStatus:"succeeded"},
      {...jobs[1], lastRun: health().db.checkedAt, lastStatus:"failed",cooldownUntil:"2026-09-24T09:00:00Z"},
    ] })} onRefresh={vi.fn()} goSection={navigate}/>);
    expect(screen.getByText(/Last send/)).toBeTruthy();
    expect(screen.getByText("Sent")).toBeTruthy();
    expect(screen.getByText("Failed")).toBeTruthy();
    expect(screen.getByText(/Next run available/)).toBeTruthy();
    expect(screen.queryByRole("button", {name:/Run Analytics/})).toBeNull();
    click(/View forecast accuracy/);
    expect(navigate).toHaveBeenCalledWith("insights");
  });

  it("shows both sides of drift and keeps pending files read-only", () => {
    render(<SystemHealthView data={health({ migrations: { ...health().migrations, status:"remote_behind",
      pending:[{version:"20260925010000",name:"local_change",appliedAt:null}], remoteOnly:[health().migrations.applied[0]] } })} onRefresh={vi.fn()}/>);
    openLedger();
    click(/^Pending$/);
    expect(screen.getByText("local change")).toBeTruthy();
    click(/^Differences$/);
    expect(screen.getByRole("table",{ name: "Migration differences" }).textContent).toContain("Remote only");
    click(/^Unknown dates$/);
    expect(screen.getByText("All applied versions have a recorded date.")).toBeTruthy();
    click(/^View pending files$/);
    expect(screen.getByRole("dialog").textContent).toContain("20260925010000_local_change.sql");
  });

  it("keeps the migration search on the shared input without a toolbar card", () => {
    render(<SystemHealthView data={health()} onRefresh={() => {}} />);
    openLedger();
    const search = screen.getByLabelText("Search migrations");
    // Shared HavenSearchInput; no bordered toolbar wrapper around it (D-026).
    expect(search.closest(".haven-data-toolbar,.reservation-filters,.table-tools")).toBeNull();
  });

  it("renders the migration ledger rows with dates and the applied count", () => {
    render(<SystemHealthView data={health()} onRefresh={() => {}} />);
    openLedger();
    expect(migrationRows()).toHaveLength(2);
    expect(screen.getByText("system health ledger")).toBeTruthy();
    expect(screen.getByText("2 applied · 2 local")).toBeTruthy();
    expect(document.querySelectorAll(".system-health-table--migrations .haven-status")).toHaveLength(2);
    // Date column: exact date renders, approximate rows carry the marker.
    expect(screen.getByRole("columnheader", { name: "Date" })).toBeTruthy();
    expect(document.querySelector('[aria-label="approximate date"]')).toBeTruthy();
  });

  it("names the actor behind each audit-trail action", () => {
    render(<SystemHealthView data={health()} onRefresh={() => {}} />);
    click(/^Audit trail$/);
    expect(screen.getByRole("columnheader", { name: "By" })).toBeTruthy();
    expect(screen.getByText("Ada (System Administrator)")).toBeTruthy();
  });

  it("allots the By column its own width with word-safe wrapping", () => {
    const css = readFileSync(resolve(process.cwd(), "components/admin/system-health.css"), "utf8");
    // By is fixed so actor names never shred mid-word; Entity absorbs slack.
    expect(css).toMatch(/--sys-col-by:\s*220px/);
    expect(css).toMatch(/\.system-health-table--audit \.col-by\{[^}]*width:\s*var\(--sys-col-by\)/);
    const byRule = css.match(/\.system-health-table--audit td:last-child\{[^}]*\}/)![0];
    expect(byRule).toMatch(/overflow-wrap:\s*break-word/);
    expect(byRule).not.toMatch(/anywhere/);
    expect(css).toMatch(/\.system-health-table \.col-by\{[^}]*width:\s*auto/);
  });

  it("searches the migration ledger without refetching", async () => {
    const onRefresh = vi.fn();
    render(<SystemHealthView data={health()} onRefresh={onRefresh} />);
    openLedger();
    fireEvent.change(screen.getByLabelText("Search migrations"), { target: { value: "stay_extension" } });
    // HavenSearchInput debounces — wait for the filtered rows.
    await waitFor(() => expect(migrationRows()).toHaveLength(1));
    fireEvent.change(screen.getByLabelText("Search migrations"), { target: { value: "nothing matches" } });
    expect(await screen.findByText("No migrations match this search")).toBeTruthy();
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it("switches ledger tabs without triggering a probe refetch", () => {
    const onRefresh = vi.fn();
    render(<SystemHealthView data={health()} onRefresh={onRefresh} />);
    openLedger();
    fireEvent.click(screen.getByRole("tab", { name: "Audit trail" }));
    expect(screen.getByText("security policy updated")).toBeTruthy();
    expect(screen.getByText(/37 in the last 24 hours/)).toBeTruthy();
    closeDialog();
    click(/^Payment configuration$/);
    expect(screen.getByText(/Refresh checks to verify payment/)).toBeTruthy();
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it("navigates tools and ledger tabs by keyboard", () => {
    render(<SystemHealthView data={health()} onRefresh={vi.fn()} />);
    const first = screen.getByRole("button", { name: "Migration ledger" });
    first.focus();
    fireEvent.keyDown(first, { key: "ArrowRight" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Payment configuration" }));
    fireEvent.keyDown(document.activeElement!, { key: "Home" });
    expect(document.activeElement).toBe(first);
    openLedger();
    const migrations = screen.getByRole("tab", {name:"Migrations"});
    fireEvent.keyDown(migrations, { key: "ArrowRight" });
    const audit = screen.getByRole("tab", { name: "Audit trail" });
    expect(audit.getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(audit);
    fireEvent.keyDown(audit, { key: "Home" });
    expect(migrations.getAttribute("aria-selected")).toBe("true");
  });

  it("uses native design-system classes with zero Tailwind utilities", () => {
    render(<SystemHealthView data={health()} onRefresh={() => {}} />);
    expect(document.body.innerHTML).not.toMatch(/grid-cols-|text-emerald|text-muted|text-primary|sm:|lg:/);
  });

  it("carries zero emoji characters in the rendered tree", () => {
    render(<SystemHealthView data={health()} onRefresh={() => {}} />);
    expect(document.body.innerHTML.match(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]/u)).toBeNull();
  });

  it("never carries secret values in the health payload", () => {
    const payload = JSON.stringify(health());
    for (const marker of ["DATABASE_URL", "DIRECT_URL", "SERVICE_ROLE_KEY", "SMTP_PASSWORD", "NEXTAUTH_SECRET", "PAYMONGO_SECRET_KEY", "sk_test_", "sk_live_", "BEGIN PRIVATE", "postgres://", "postgresql://"]) expect(payload).not.toContain(marker);
  });

  it("renders migration versions as monospace code, not bold body text", () => {
    render(<SystemHealthView data={health()} onRefresh={() => {}} />);
    openLedger();
    const cell = screen.getByText("20260924010000");
    expect(cell.tagName).toBe("CODE");
    expect(cell.classList.contains("version-code")).toBe(true);
  });

  it("pairs the ledger search with a live count in a transparent row", () => {
    render(<SystemHealthView data={health()} onRefresh={() => {}} />);
    openLedger();
    const row = document.querySelector(".system-health-searchrow")!;
    expect(row.textContent).toMatch(/2 of 2 shown/);
    expect(screen.getByLabelText("Search migrations").closest(".system-health-searchrow")).toBe(row);
  });

  it("keeps pagination on the shared TablePagination primitive", () => {
    render(<SystemHealthView data={health()} onRefresh={() => {}} />);
    openLedger();
    expect(document.querySelector(".table-pagination")).toBeTruthy();
    expect(document.querySelector(".sys-pagination-btn")).toBeNull();
  });

  it("scopes ledger table rules to real shell tokens", () => {
    const css = readFileSync(resolve(process.cwd(), "components/admin/system-health.css"), "utf8");
    // No Tailwind palette literals, no invented tokens — the brief's
    // --bg-card/--border-subtle/--text-muted family does not exist here.
    for (const banned of ["bg-emerald-", "text-emerald-", "--bg-card", "--border-subtle", "--text-muted", "--text-main", "--bg-hover", "--bg-subtle"]) {
      expect(css).not.toContain(banned);
    }
    expect(css).toContain(".system-health-table th");
    expect(css).toContain(".system-health-table .version-code");
    expect(css).toContain("var(--font-mono)");
    // Transparent search row: flex layout only, never a bordered card (D-026).
    const searchRule = css.match(/\.system-health-searchrow\{[^}]*\}/)![0];
    expect(searchRule).not.toMatch(/background|border|box-shadow|padding/);
  });

  it("opens ledger evidence on demand and keeps both tab panels mounted", () => {
    render(<SystemHealthView data={health()} onRefresh={() => {}} />);
    expect(screen.queryByRole("dialog")).toBeNull();
    openLedger();
    const ledger = screen.getByRole("region", { name: "System health ledger" });
    const content = ledger.querySelector(".system-health-ledger-content")!;
    expect(within(ledger).getByRole("tablist", { name: "System health ledgers" })).toBeTruthy();
    expect(content.querySelector("#sys-panel-migrations")).toBeTruthy();
    expect(content.querySelector("#sys-panel-payment")).toBeNull();
    expect(content.querySelector("#sys-panel-audit")).toBeTruthy();
    // Tables use fixed layout to fit the grid column, so they must not sit in
    // .table-scroll — its global `table{min-width:560px}` floor (responsive.css)
    // would force overflow inside the ledger column.
    expect(ledger.querySelector(".table-scroll")).toBeNull();
  });

  it("never leaks unscoped shell selectors onto the admin app", () => {
    // Both module stylesheets are imported by admin-dashboard-client.tsx, which
    // renders every admin section, so Next.js applies them app-wide. Unscoped
    // header/panel-heading rules beat the themes' own rules for every other
    // section — keep selectors namespaced to .sys-* / .sec-*. Since Stage 3b
    // the shared PageHeader owns the header; module rules may only add gaps.
    const leaks = [
      /^\.page-title h1\{/m,
      /^\.page-title \.title-actions\{/m,
      /^\.page-header h1\{/m,
      /^\.sys-health-title h1\{/m,
      /^\.panel-heading h3\{/m,
    ];
    for (const file of ["system-health.css", "security-config.css"]) {
      const css = readFileSync(resolve(process.cwd(), "components/admin", file), "utf8");
      for (const leak of leaks) expect(css).not.toMatch(leak);
    }
    // Security Configuration headings carry unwrapped icons and depend on a flex
    // row for the icon/label gap; that rule must live in that module, not leak in.
    expect(readFileSync(resolve(process.cwd(), "components/admin/security-config.css"), "utf8"))
      .toContain(".sec-panel .panel-heading h3");
  });

  it("shows checkout readiness separately from changes to the selected preview", () => {
    render(<SystemHealthView data={health({
      payments: {
        status: "Active", configuredBy: "Owner", lastUpdated: "2026-09-24T08:30:00.000Z", depositMethod: "xendit", version: 2,
      },
    })} onRefresh={() => {}} />);
    click(/^Payment configuration$/);
    expect(screen.getByText("Guests can pay online now")).toBeTruthy();
    click(/^When off$/);
    expect(screen.getByText("Online checkout unavailable")).toBeTruthy();
    expect(screen.getByText("Guests can pay online now")).toBeTruthy();
    click(/^Back to services$/);
    expect(screen.getByRole("group", { name: "System health tools" })).toBeTruthy();
  });

  it("lets an Admin switch the exclusive deposit method from Payment Configuration", async () => {
    const requests: string[] = [];
    const notify = vi.fn();
    vi.stubGlobal("fetch", vi.fn(async (url: unknown) => {
      requests.push(String(url));
      return Response.json({ data: { version: 3 } });
    }));
    try {
      render(<SystemHealthView data={health({
        payments: {
          status: "Active", configuredBy: "Owner", lastUpdated: "2026-09-24T08:30:00.000Z", depositMethod: "xendit", version: 2,
        },
      })} onRefresh={() => {}} notify={notify} />);
      click(/^Payment configuration$/);
      click(/^Turn off$/);
      fireEvent.change(screen.getByLabelText(/Reason for change/), { target: { value: "Guest demand for instant GCash." } });
      expect(requests).toEqual([]);
      fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Turn off" }));
      await waitFor(() => expect(notify).toHaveBeenCalledWith(expect.stringMatching(/Online payment is off/)));
      expect(requests).toEqual(["/api/admin/deposit-method"]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("wraps pending filenames instead of truncating them", () => {
    const css = readFileSync(resolve(process.cwd(), "components/admin/system-health.css"), "utf8");
    const rule = css.match(/\.sys-pending-file\{[^}]*\}/)![0];
    expect(rule).toMatch(/overflow-wrap:anywhere/);
    expect(rule).not.toMatch(/text-overflow|line-clamp/);
  });


  it("distinguishes an empty audit trail from an unavailable payment configuration", () => {
    render(<SystemHealthView data={health({recentProbes:[]})} onRefresh={vi.fn()}/>);
    click(/^Audit trail$/);
    expect(screen.getByText("No audit events yet")).toBeTruthy();
    closeDialog();
    click(/^Payment configuration$/);
    expect(screen.getByText(/Refresh checks to verify payment/)).toBeTruthy();
  });

  it("opens the payment destination requested from policies once the first snapshot arrives", () => {
    const onPaymentsOpened = vi.fn();
    const props = { openPayments:true, onPaymentsOpened, onRefresh:vi.fn() };
    const { rerender } = render(<SystemHealthView {...props} />);
    expect(onPaymentsOpened).not.toHaveBeenCalled();
    const data = health({ payments: {
      status:"Inactive", configuredBy:"Admin", lastUpdated:null, depositMethod:"off", version:4,
    } });
    rerender(<SystemHealthView {...props} data={data} />);
    expect(onPaymentsOpened).toHaveBeenCalledOnce();
    rerender(<SystemHealthView {...props} data={data} openPayments={false} />);
    expect(screen.getByRole("button", { name:"Turn on" })).toBeTruthy();
    expect(screen.queryByRole("button", { name:"Change history" })).toBeNull();
    rerender(<SystemHealthView {...props} data={data} openPayments={false} stale />);
    expect(screen.queryByRole("button", { name:"Turn on" })).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("Refresh checks");
  });

  it("keeps the open service in view when a new check changes its severity", () => {
    const previous = health();
    const { rerender } = render(<SystemHealthView data={previous} onRefresh={vi.fn()} />);
    click(/^Unknown/);
    click(/^Email delivery/);
    expect(screen.getByRole("dialog").textContent).toContain("Unverified");
    const next = health({ email:{ status:"configured", connection:{
      kind:"connection", result:"passed", at:previous.db.checkedAt,
    } } });
    rerender(<SystemHealthView data={next} onRefresh={vi.fn()} />);
    expect(screen.getByRole("dialog").textContent).toContain("Test passed");
    closeDialog();
    expect(screen.queryByRole("button", { name:/^Email delivery/ })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Show all" }));
    click(/^Show all$/);
    expect(screen.getByRole("button", { name:/^Email delivery.*Test passed/ })).toBeTruthy();
  });

  it("blocks confirmation if a reminder cooldown starts while the prompt is open", () => {
    const { rerender } = render(<SystemHealthView data={health()} onRefresh={vi.fn()} />);
    click(/^Run Guest reminders/);
    const data = health({ automations:[{...health().automations![0], cooldownUntil:"2026-09-24T09:00:00Z"}] });
    rerender(<SystemHealthView data={data} onRefresh={vi.fn()} />);
    expect(screen.getByRole("button", { name:"Confirm run" }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("alert").textContent).toContain("Conditions changed");
  });

  it("opens the permitted integration destination from Services", () => {
    const goSection = vi.fn();
    render(<SystemHealthView data={health()} goSection={goSection} onRefresh={vi.fn()} />);
    click(/^Integration status$/);
    expect(goSection).toHaveBeenCalledWith("integration_status");
  });
});
