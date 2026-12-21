// @vitest-environment jsdom
// Admin governance views (rooms, policy): the summary cards,
// filters, and footer all count the same loaded rows, card clicks drive the
// existing filters, and the policy view groups and formats the raw columns.
// Security workspace uses local request samples.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { normalizeRoleCapabilities, PolicyView, RolesView, RoomsView } from "./admin-dashboard-client";
import { SecurityConfigView, PolicyReview } from "@/components/security/haven-security";
import { PasswordResetAuditView } from "@/components/security/reset-inbox";
import type { RecordItem } from "@/lib/types";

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

const rooms: RecordItem[] = [
  { id: "r1", number: "101", floor: 1, type: "Deluxe King", wing: "north", administrative_designation: null, administratively_active: true, status: "occupied", housekeeping: "clean" },
  { id: "r2", number: "102", floor: 1, type: "Deluxe Twin", wing: "north", administrative_designation: "Corner room", administratively_active: false, status: "available", housekeeping: "inspection" },
  { id: "r3", number: "201", floor: 2, type: "Premier Suite", wing: "south", administrative_designation: null, administratively_active: true, status: "dirty", housekeeping: "cleaning" },
];

const policy = {
  id: "policy", key: "default", version: 3, updated_at: "2026-09-01T04:00:00Z",
  hotel_timezone: "Asia/Manila", check_in_time: "14:00:00", check_out_time: "12:00:00", no_show_cutoff_time: "22:00:00",
  minimum_booking_age: 18, valid_id_required: true,
  cancellation_full_refund_days: 7, cancellation_partial_refund_days: 3, cancellation_partial_refund_basis_points: 3000,
  self_service_modification_days: 2, early_check_in_allowed: false, housekeeping_inspection_required: true,
};

const tableRows = () => Array.from(document.querySelectorAll<HTMLTableRowElement>("table tbody tr"));
// HavenSelect is a button + listbox (not a native select): open the trigger,
// then click the option by its visible label.
const triggerFor = (name: string) => screen.getByRole("button", { name });
const openHaven = async (name: string) => {
  fireEvent.click(triggerFor(name));
  return screen.findByRole("listbox");
};
const chooseHaven = async (name: string, option: string | RegExp) => {
  const menu = await openHaven(name);
  fireEvent.click(within(menu).getByRole("option", { name: option }));
};

afterEach(cleanup);

describe("RoomsView", () => {
  it("renders summary cards from the loaded rows and drives the status filter", () => {
    render(<RoomsView rows={rooms} configure={() => {}} />);
    const summary = screen.getByRole("group", { name: "Room configuration summary" });
    expect(within(summary).getByText("Rooms on record").tagName).toBe("SPAN");
    const inactiveCard = within(summary).getByRole("button", { name: /Administratively inactive/ });
    expect(inactiveCard.querySelector("b")?.textContent).toBe("1");
    expect(within(summary).getByText("Room types").nextElementSibling?.textContent).toBe("3");
    expect(within(summary).getByText("Floors").nextElementSibling?.textContent).toBe("2");
    // Card == filter: clicking the inactive card narrows the table to room 102.
    fireEvent.click(inactiveCard);
    expect(inactiveCard.getAttribute("aria-pressed")).toBe("true");
    expect(tableRows()).toHaveLength(1);
    expect(within(tableRows()[0]).getByText("102")).toBeTruthy();
    expect(screen.getByText("Showing 1 of 3 rooms")).toBeTruthy();
  });

  it("filters by type and wing, searches, and shows badges for every state column", async () => {
    render(<RoomsView rows={rooms} configure={() => {}} />);
    expect(screen.getByText("Showing 3 of 3 rooms")).toBeTruthy();
    expect(screen.getByText("Corner room")).toBeTruthy();
    // Operational and housekeeping state render as badges (read-only display).
    expect(screen.getByText("occupied")).toBeTruthy();
    expect(screen.getByText("inspection")).toBeTruthy();
    await chooseHaven("Filter by room type", "Deluxe King");
    expect(tableRows()).toHaveLength(1);
    await chooseHaven("Filter by room type", "All types");
    await chooseHaven("Filter by wing", "south");
    expect(tableRows()).toHaveLength(1);
    expect(within(tableRows()[0]).getByText("201")).toBeTruthy();
    await chooseHaven("Filter by wing", "All wings");
    fireEvent.change(screen.getByLabelText("Search rooms"), { target: { value: "corner" } });
    await waitFor(() => expect(tableRows()).toHaveLength(1));
    fireEvent.change(screen.getByLabelText("Search rooms"), { target: { value: "no such room" } });
    expect(await screen.findByText("No rooms match these filters")).toBeTruthy();
    fireEvent.click(screen.getByText("Clear filters"));
    await waitFor(() => expect(tableRows()).toHaveLength(3));
  });

  it("places search first in the toolbar, ahead of the filter selects", () => {
    render(<RoomsView rows={rooms} configure={() => {}} />);
    const search = screen.getByLabelText("Search rooms");
    const firstSelect = document.querySelector(".approval-filters .haven-select-trigger")!;
    expect(search.compareDocumentPosition(firstSelect) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe("PolicyView", () => {
  it("groups the raw policy columns into labeled, formatted sections", () => {
    render(<PolicyView item={policy} edit={() => {}} />);
    expect(screen.getByRole("heading", { name: "Locale and daily schedule" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Cancellation and refunds" })).toBeTruthy();
    // Human labels, not snake_case; values formatted (time, boolean, percent).
    expect(screen.getByText("Check-in time")).toBeTruthy();
    expect(screen.queryByText("check_in_time")).toBeNull();
    expect(screen.getByText("14:00")).toBeTruthy();
    expect(screen.getByText("Valid ID required at check-in")).toBeTruthy();
    expect(screen.getAllByText("Yes").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("Partial refund rate")).toBeTruthy();
    expect(screen.getByText("30%")).toBeTruthy();
    // The version and update stamp are surfaced, and the edit CTA stays.
    expect(screen.getByText(/Version 3 · updated/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Update policy" })).toBeTruthy();
  });

  it("keeps unknown schema keys visible under Additional settings", () => {
    render(<PolicyView item={{ ...policy, future_flag: true } as RecordItem} edit={() => {}} />);
    expect(screen.getByRole("heading", { name: "Additional settings" })).toBeTruthy();
    expect(screen.getByText("Future flag")).toBeTruthy();
  });

  it("offers a scoped edit per RPC-covered card and none for read-only cards", () => {
    const seen: (string | undefined)[] = [];
    render(<PolicyView item={{ ...policy, future_flag: true } as RecordItem} edit={(_x, group) => { seen.push(group); }} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit Locale and daily schedule" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit Cancellation and refunds" }));
    expect(seen).toEqual(["Locale and daily schedule", "Cancellation and refunds"]);
    expect(screen.queryByRole("button", { name: "Edit Additional settings" })).toBeNull();
  });
});

describe("SecurityConfigView", () => {
  const security = {
    id: "default", version: 2,
    persistent_session_enabled: false, idle_timeout_minutes: 30, absolute_session_minutes: 480,
    login_otp_enabled: true, otp_ttl_seconds: 300, otp_resend_cooldown_seconds: 60, otp_max_attempts: 5,
    history: {
      updatedAt: "2026-09-20T04:00:00Z", updatedBy: "Ada (System Administrator)",
      changes: [{ label: "Inactivity timeout", from: "15 min", to: "30 min" }],
    },
  } as unknown as RecordItem;

  // EmailDeliveryPanel fetches live SMTP state; jsdom has no relative-URL
  // fetch, so stub it — the panel renders its checking state instead.
  beforeEach(() => { vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, json: async () => null }))); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it("renders sectional cards with per-card actions and no global save", () => {
    render(<SecurityConfigView refresh={vi.fn()} onRecovery={vi.fn()} item={security} saveSession={() => {}} saveOtp={() => {}} notify={() => {}} />);
    expect(screen.queryByRole("button", { name: /save security configuration/i })).toBeNull();
    expect(screen.getByRole("button", { name: /configure session settings/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /manage otp policy/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /test connection/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /send test email/i })).toBeTruthy();
    // Summary strip uses the shared ModuleSummaryCards (.mod-kpis).
    const summary = screen.getByRole("group", { name: "Security summary" });
    expect(summary.classList.contains("mod-kpis")).toBe(true);
    expect(summary.querySelectorAll("button.mod-kpi").length).toBe(4);
    // No Tailwind utilities: the repo ships hand-written CSS only.
    expect(document.body.innerHTML).not.toMatch(/grid-cols-/);
    fireEvent.click(screen.getByRole("button", { name: /protected access/i }));
    expect(screen.getByText("Enforced")).toBeTruthy();
    expect(screen.getByText("Lax")).toBeTruthy();
    // Audit ledger table with timestamp, admin, setting, from/to.
    const ledger = screen.getByRole("table", { name: "Security configuration audit log" });
    expect(within(ledger).getByText("Inactivity timeout")).toBeTruthy();
    expect(screen.getByText(/Ada \(System Administrator\)/)).toBeTruthy();
    // Zero emojis anywhere in the rendered tree.
    expect(document.body.innerHTML.match(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]/u)).toBeNull();
  });

  it("derives the disabled OTP state from persisted policy, keeping stored values", () => {
    cleanup();
    render(<SecurityConfigView refresh={vi.fn()} onRecovery={vi.fn()} item={{ ...security, login_otp_enabled: false } as RecordItem} saveSession={() => {}} saveOtp={() => {}} notify={() => {}} />);
    const summary = screen.getByRole("group", { name: "Security summary" });
    expect(within(summary).getByText("Disabled")).toBeTruthy();
    expect(within(summary).getByText("Unverified guests")).toBeTruthy();
    expect(screen.getByText(/still need a code/)).toBeTruthy();
    expect(screen.queryByText("Password only")).toBeNull();
    // Card shows Disabled but the stored tuning values survive.
    expect(screen.getByText("5 min")).toBeTruthy();
    expect(screen.getByText("60 sec")).toBeTruthy();
    expect(screen.getByText("5 attempts")).toBeTruthy();
  });

  it("never shows Expired for disabled boolean security policies", () => {
    cleanup();
    render(<SecurityConfigView refresh={vi.fn()} onRecovery={vi.fn()} item={{ ...security, persistent_session_enabled: false, cookie_enabled: false, login_otp_enabled: false } as RecordItem} saveSession={() => {}} saveOtp={() => {}} notify={() => {}} />);
    expect(screen.getAllByText("Disabled").length).toBeGreaterThanOrEqual(2);
    fireEvent.click(screen.getByRole("button", { name: /Idle limit/ }));
    expect(screen.getByText("Hidden")).toBeTruthy();
    expect(screen.getByText(/stored but paused/)).toBeTruthy();
    expect(screen.queryByText("Expired")).toBeNull();
    expect(screen.getByText("Paused")).toBeTruthy();
  });

  it("shows the enabled policy and the real session limits", () => {
    render(<SecurityConfigView refresh={vi.fn()} onRecovery={vi.fn()} item={{ ...security, cookie_enabled: true }} saveSession={vi.fn()} saveOtp={vi.fn()} notify={vi.fn()} />);
    expect(screen.getAllByText("Enabled")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: /Idle limit/ }));
    expect(screen.getByText("Available")).toBeTruthy();
    expect(screen.getByText("8 h")).toBeTruthy();
    expect(screen.queryByText("Expired")).toBeNull();
  });

  it("refreshes mail evidence after a rejected OTP activation", async () => {
    const refresh = vi.fn(), saved = vi.fn();
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: "Connection failed." }, { status: 422 })));
    render(<PolicyReview draft={{ before: { ...security, login_otp_enabled: false }, title: "OTP policy",
      payload: { version: 2, loginOtpEnabled: true, reason: "Changed login policy" } }}
      close={vi.fn()} saved={saved} onRefresh={refresh} />);
    fireEvent.click(triggerFor("Confirm update"));
    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(refresh).toHaveBeenCalledOnce();
    expect(saved).not.toHaveBeenCalled();
  });

  it("only submits reviewed differences and requires a reload on version conflict", async () => {
    const post = vi.fn(async () => Response.json({ error: "Configuration changed. Refresh and try again." }, { status: 409 }));
    vi.stubGlobal("fetch", post);
    const refresh = vi.fn();
    render(<PolicyReview draft={{ before: security, title: "OTP policy", payload: { version: 2, loginOtpEnabled: false, reason: "Changed login policy" } }}
      close={vi.fn()} saved={vi.fn()} onRefresh={refresh} />);
    expect(screen.getByText("On")).toBeTruthy();
    expect(screen.getByText("Off")).toBeTruthy();
    expect(post).not.toHaveBeenCalled();
    fireEvent.click(triggerFor("Confirm update"));
    fireEvent.click(await screen.findByText("Reload policy"));
    expect(post).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("maps StatusBadge operator vocabulary to the correct tones", async () => {
    cleanup();
    const { StatusBadge } = await import("@/components/ui/StatusBadge");
    const { container } = render(<><StatusBadge status="enabled" /><StatusBadge status="disabled" /><StatusBadge status="expired" /><StatusBadge status="passed" /></>);
    const badges = container.querySelectorAll(".haven-status");
    expect(badges[0].textContent).toBe("Enabled");
    expect(badges[0].className).toContain("haven-status--success");
    expect(badges[1].textContent).toBe("Disabled");
    expect(badges[1].className).toContain("haven-status--neutral");
    expect(badges[2].textContent).toBe("Expired");
    expect(badges[2].className).toContain("haven-status--danger");
    expect(badges[3].textContent).toBe("Passed");
  });
});

describe("PasswordResetAuditView", () => {
  const attempts: RecordItem[] = [
    { id: "p1", email: "ada@example.com", ip_address: "203.0.113.7", otp_verified: true, status: "completed", has_selfie: true, created_at: new Date(Date.now() - 60 * 60 * 1000).toISOString() },
    { id: "p2", email: "bob@example.com", ip_address: "198.51.100.9", otp_verified: false, status: "requested", has_selfie: false, created_at: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString() },
    { id: "p3", email: "cid@example.com", ip_address: null, otp_verified: true, status: "failed", has_selfie: true, created_at: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString() },
  ];

  afterEach(() => vi.unstubAllGlobals());
  const entries = () => document.querySelectorAll(".si-entry");
  async function inbox(source = attempts) {
    const requests = vi.fn(async (url: string) => {
      if (url.endsWith("/selfie")) return Response.json({ data: { url: "https://signed.example/selfie.jpg" } });
      const p = new URL(url, "http://localhost").searchParams;
      const rows = source.filter(row => (!p.get("status") || row.status === p.get("status")) && String(row.email).includes(p.get("search") ?? ""));
      return Response.json({ data: { rows, total: rows.length, counts: { requested: 1, otp_verified: 0, completed: 1, failed: 1 },
        today: "2026-12-21", from: "2026-12-20", to: "2026-12-21", zone: "Asia/Manila", asOf: "2026-12-21T08:00:00Z" } });
    });
    vi.stubGlobal("fetch", requests);
    render(<PasswordResetAuditView notify={vi.fn()} onSettings={vi.fn()} />);
    await screen.findByRole("group", { name: "Password reset summary" });
    return requests;
  }

  it("shows one selected attempt, its recorded OTP outcome and legacy selfie action", async () => {
    await inbox();
    expect(screen.getByRole("heading", { name: "Password reset audit" })).toBeTruthy();
    expect(entries()).toHaveLength(3);
    expect(screen.getByRole("heading", { name: "ada@example.com" })).toBeTruthy();
    expect(screen.getByText("203.0.113.7")).toBeTruthy();
    expect(screen.getByText("Verified")).toBeTruthy();
    expect(triggerFor("Inspect selfie")).toBeTruthy();
    fireEvent.click(entries()[1]);
    expect(screen.getByText("No verification recorded")).toBeTruthy();
    expect(screen.getByText(/does not confirm an email/)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/link issued|selfie/i);
    fireEvent.click(entries()[2]);
    expect(screen.getByText("Verified")).toBeTruthy();
    expect(triggerFor("Inspect selfie")).toBeTruthy();
    expect(document.body.innerHTML).not.toContain("recovery-selfies/");
    expect(document.body.innerHTML.match(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]/u)).toBeNull();
  });

  it("does not show legacy media actions when no photo exists", async () => {
    await inbox(attempts.map(row => ({ ...row, has_selfie: false })));
    expect(entries()).toHaveLength(3);
    expect(document.body.textContent).not.toMatch(/selfie/i);
  });

  it("opens the signed-URL selfie preview on inspect", async () => {
    const requests = await inbox();
    fireEvent.click(triggerFor("Inspect selfie"));
    expect(await screen.findByRole("heading", { name: "Selfie on file" })).toBeTruthy();
    expect(screen.getByAltText("Selfie on file for ada@example.com")).toBeTruthy();
    expect(requests).toHaveBeenCalledWith("/api/admin/password-resets/p1/selfie", expect.anything());
  });

  it("shows an honest empty state when the ledger has no rows", async () => {
    await inbox([]);
    expect(screen.getByText("No records for this period")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Inspect selfie" })).toBeNull();
  });

  it("filters results by date, status and search", async () => {
    const requests = await inbox();
    expect(entries()).toHaveLength(3);
    await chooseHaven("Filter by reset status", "Completed");
    await waitFor(() => expect(entries()).toHaveLength(1));
    await chooseHaven("Filter by reset status", "All statuses");
    await waitFor(() => expect(entries()).toHaveLength(3));
    fireEvent.click(triggerFor("All dates"));
    await waitFor(() => expect(requests.mock.calls.at(-1)?.[0]).toContain("period=all"));
    fireEvent.change(screen.getByLabelText("Search reset attempts"), { target: { value: "bob@" } });
    await waitFor(() => expect(entries()).toHaveLength(1));
    expect(entries()[0].textContent).toContain("bob@");
  });
});

describe("RolesView", () => {
  it("sorts the fixed role catalogue and its permissions alphabetically", () => {
    expect(normalizeRoleCapabilities({
      manager: ["Operational oversight", "Approvals"],
      admin: ["User governance", "Administrative audit"],
    })).toEqual([
      ["admin", ["Administrative audit", "User governance"]],
      ["manager", ["Approvals", "Operational oversight"]],
    ]);
  });

  it("does not crash when a previous module payload is rendered during navigation", () => {
    render(<RolesView data={{ metrics: { activeUsers: 12 }, recentAudit: [] }} />);
    expect(screen.getByRole("heading", { name: "Roles and permissions" })).toBeTruthy();
    expect(screen.getByText("Role catalogue unavailable")).toBeTruthy();
  });
});
