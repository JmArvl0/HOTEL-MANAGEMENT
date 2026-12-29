// @vitest-environment jsdom
// Admin governance views (rooms, policy): the summary cards,
// filters, and footer all count the same loaded rows, card clicks drive the
// existing filters, and the policy view groups and formats the raw columns.
// Security workspace uses local request samples.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { normalizeRoleCapabilities, RolesView, RoomsView } from "./admin-dashboard-client";
import { SecurityConfigView } from "@/components/security/haven-security";
import { PolicyReview } from "@/components/security/security-studio";
import { PasswordResetAuditView } from "@/components/security/reset-inbox";
import type { RecordItem } from "@/lib/types";
import {
  ABSOLUTE_SESSION_OPTIONS, IDLE_TIMEOUT_OPTIONS, OTP_TTL_OPTIONS, OTP_COOLDOWN_OPTIONS, OTP_ATTEMPTS_OPTIONS,
} from "@/lib/security-policy";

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

const rooms = [
  { id: "r1", number: "101", floor: 1, type: "Deluxe King", wing: "north", administrative_designation: null, administratively_active: true, status: "occupied", housekeeping: "clean" },
  { id: "r2", number: "102", floor: 1, type: "Deluxe Twin", wing: "north", administrative_designation: "Corner room", administratively_active: false, status: "available", housekeeping: "inspection" },
  { id: "r3", number: "201", floor: 2, type: "Premier Suite", wing: "south", administrative_designation: null, administratively_active: true, status: "dirty", housekeeping: "cleaning" },
].map(room=>({...room,commitments:0,configuration_version:1,amenity_additions:[],amenity_exclusions:[],deactivated_at:null,deactivation_reason:null}));
const roomCards = () => Array.from(document.querySelectorAll<HTMLElement>(".rm-dir .rm-row-open"));

function showRoomDirectory() {
  render(<RoomsView rows={rooms} types={[]} configure={()=>{}} badge={room=>room.type} adminLine={()=>"Inactive"}/>);
  fireEvent.click(triggerFor("Directory"));
  fireEvent.click(triggerFor("Filters"));
}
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
  it("keeps the search across views and opens the right room from the amenity comparison", async () => {
    const configure = vi.fn();
    const suite = { ...rooms[2], amenity_additions: ["Coffee maker"] };
    render(<RoomsView rows={[rooms[0], suite]} types={[]} configure={configure} badge={room => room.type} adminLine={() => "Inactive"} />);
    expect(triggerFor("Floor Studio").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(triggerFor("Floor 2"));
    expect(within(screen.getByRole("complementary", { name: "Selected room" })).getByText("Room 201")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Search rooms"), { target: { value: "Coffee maker" } });
    fireEvent.click(triggerFor("Directory"));
    await waitFor(() => expect(roomCards()).toHaveLength(1));
    fireEvent.click(triggerFor("Workshop"));
    expect(screen.getByText("Coffee maker")).toBeTruthy();
    expect(screen.queryByText("101")).toBeNull();
    fireEvent.click(triggerFor("Room 201 details"));
    const dialog = screen.getByRole("dialog", { name: "Room details" });
    expect(dialog.querySelector<HTMLElement>(".modal-body")?.tabIndex).toBe(0);
    fireEvent.click(within(dialog).getByRole("button", { name: "Configure room" }));
    expect(configure).toHaveBeenCalledWith(suite);
  });

  it("renders filter totals from the loaded rows and drives the status filter", () => {
    showRoomDirectory();
    const summary = screen.getByRole("group", { name: "Room configuration summary" });
    expect(within(summary).getByText("Rooms on record").tagName).toBe("SPAN");
    const inactiveCard = within(summary).getByRole("button", { name: /Administratively inactive/ });
    expect(inactiveCard.querySelector("b")?.textContent).toBe("1");
    expect(within(summary).getByText("Room types").nextElementSibling?.textContent).toBe("3");
    expect(within(summary).getByText("Floors").nextElementSibling?.textContent).toBe("2");
    fireEvent.click(inactiveCard);
    expect(inactiveCard.getAttribute("aria-pressed")).toBe("true");
    expect(roomCards()).toHaveLength(1);
    expect(within(roomCards()[0]).getByText("102")).toBeTruthy();
    expect(screen.getByText("Showing 1 of 3 rooms")).toBeTruthy();
  });

  it("filters by type and wing, searches, and shows read-only room and housekeeping status", async () => {
    showRoomDirectory();
    expect(screen.getByText("Showing 3 of 3 rooms")).toBeTruthy();
    expect(screen.getByText("Corner room")).toBeTruthy();
    expect(screen.getByText("occupied")).toBeTruthy();
    expect(screen.getByText("inspection")).toBeTruthy();
    await chooseHaven("Filter by room type", "Deluxe King");
    expect(roomCards()).toHaveLength(1);
    await chooseHaven("Filter by room type", "All types");
    await chooseHaven("Filter by wing", "south");
    expect(roomCards()).toHaveLength(1);
    expect(within(roomCards()[0]).getByText("201")).toBeTruthy();
    await chooseHaven("Filter by wing", "All wings");
    fireEvent.change(screen.getByLabelText("Search rooms"), { target: { value: "corner" } });
    await waitFor(() => expect(roomCards()).toHaveLength(1));
    fireEvent.change(screen.getByLabelText("Search rooms"), { target: { value: "no such room" } });
    expect(await screen.findByText("No rooms match these filters")).toBeTruthy();
    fireEvent.click(screen.getByText("Clear filters"));
    await waitFor(() => expect(roomCards()).toHaveLength(3));
  });

  it("places search first in the toolbar, ahead of the filter selects", () => {
    showRoomDirectory();
    const search = screen.getByLabelText("Search rooms");
    const firstSelect = document.querySelector(".rm-filters .haven-select-trigger")!;
    expect(search.compareDocumentPosition(firstSelect) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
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

  const mail = {
    configured: true, codesConfigured: true, sender: "Haven",
    checks: [{ kind: "connection", result: "failed", at: "2026-09-20T04:00:00Z" },
      { kind: "send", result: "passed", at: "2026-09-19T04:00:00Z" }],
  };
  function setup(item: RecordItem = security) {
    const refresh = vi.fn(), onRecovery = vi.fn(), notify = vi.fn();
    render(<SecurityConfigView refresh={refresh} onRecovery={onRecovery} item={item} notify={notify} />);
    return { refresh, onRecovery, notify };
  }
  beforeEach(() => { vi.stubGlobal("fetch", vi.fn(async () => Response.json({ data: mail }))); });
  afterEach(() => { vi.unstubAllGlobals(); });

  function choices(name: string) {
    return Array.from((screen.getByLabelText(name) as HTMLSelectElement).options, option => Number(option.value));
  }

  it("offers one OTP switch and the allowed code settings even with routine codes off", () => {
    setup();
    fireEvent.click(triggerFor("Edit OTP"));
    const controls = screen.getByRole("group", { name: "Code at every sign-in" });
    expect(within(controls).getAllByRole("button")).toHaveLength(2);
    fireEvent.click(within(controls).getByRole("button", { name: "Off" }));
    expect(screen.getByText(/Unverified guests.*Password resets still use codes/)).toBeTruthy();
    expect(choices("Code lifetime")).toEqual(OTP_TTL_OPTIONS);
    expect(choices("Resend delay")).toEqual(OTP_COOLDOWN_OPTIONS);
    expect(choices("Wrong attempts")).toEqual(OTP_ATTEMPTS_OPTIONS);
  });

  it("pauses session limits without resetting saved timeouts or offering a second persistence switch", async () => {
    const { refresh } = setup({ ...security, cookie_enabled: true, persistent_session_enabled: true });
    fireEvent.click(triggerFor("Next"));
    fireEvent.click(triggerFor("Edit sessions"));
    expect(choices("Idle sign-out")).toEqual(IDLE_TIMEOUT_OPTIONS);
    expect(choices("Maximum session")).toEqual(ABSOLUTE_SESSION_OPTIONS);
    const controls = screen.getByRole("group", { name: "Sign-in time limits" });
    expect(screen.getAllByRole("button", { name: "Off" })).toHaveLength(1);
    fireEvent.click(within(controls).getByRole("button", { name: "Off" }));
    fireEvent.change(screen.getByLabelText("Reason for change"), { target: { value: "Browser-only sessions" } });
    fireEvent.click(triggerFor("Review changes"));
    fireEvent.click(triggerFor("Confirm update"));
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    const write = vi.mocked(fetch).mock.calls.find(([, init]) => init?.method === "PATCH");
    expect(JSON.parse(String(write?.[1]?.body))).toMatchObject({
      cookieEnabled: false, persistentSessionEnabled: true, idleTimeoutMinutes: 30, absoluteSessionMinutes: 480,
    });
  });

  it("keeps the audit and review history one click away from the sign-in journey", async () => {
    const { onRecovery } = setup({ ...security, recoveryCount: 0 });
    expect(screen.getByText("0 in 24 h")).toBeTruthy();
    fireEvent.click(triggerFor("Password reset audit"));
    expect(onRecovery).toHaveBeenCalledOnce();
    const stages = screen.getByRole("group", { name: "Sign-in stages" });
    expect(within(stages).getAllByRole("button")).toHaveLength(4);
    await screen.findByRole("heading", { name: "Email connection failed" });
    fireEvent.click(screen.getByRole("button", { name: /protected access/i }));
    expect(screen.getByText("Enforced")).toBeTruthy();
    expect(screen.getByText("Lax")).toBeTruthy();
    expect(screen.queryByText("Edit OTP")).toBeNull();
    fireEvent.click(triggerFor("Policy history"));
    const ledger = screen.getByRole("table", { name: "Security configuration audit log" });
    expect(within(ledger).getByText("Inactivity timeout")).toBeTruthy();
    expect(screen.getByText(/Ada \(System Administrator\)/)).toBeTruthy();
    expect(document.body.innerHTML).not.toMatch(/grid-cols-/);
    expect(document.body.innerHTML.match(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]/u)).toBeNull();
  });

  it("previews staff separately when OTP is off and retains guest verification and stored limits", async () => {
    setup({ ...security, login_otp_enabled: false });
    await screen.findByRole("heading", { name: "Email connection failed" });
    expect(screen.getByText("Disabled")).toBeTruthy();
    expect(screen.getByText(/still need a code/)).toBeTruthy();
    expect(screen.queryByText("Password only")).toBeNull();
    expect(screen.getByText("5 min")).toBeTruthy();
    expect(screen.getByText("60 sec")).toBeTruthy();
    expect(screen.getByText("5 attempts")).toBeTruthy();
    fireEvent.keyDown(triggerFor("New guest"), { key: "ArrowRight" });
    expect(screen.getByText("No sign-in code")).toBeTruthy();
    expect(triggerFor("Staff").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(triggerFor("New guest"));
    expect(screen.getByText("Codes may be delayed")).toBeTruthy();
  });

  it("shows browser-only sessions as paused, keeping saved limits visible", () => {
    setup({ ...security, cookie_enabled: false });
    fireEvent.click(screen.getByRole("button", { name: /Session Paused/ }));
    expect(screen.getByText("Hidden")).toBeTruthy();
    expect(screen.getByText(/stored but paused/)).toBeTruthy();
    expect(screen.queryByText("Expired")).toBeNull();
    expect(screen.getByText("8 h")).toBeTruthy();
  });

  it("validates session limits, previews the draft and preserves it when returning from review", () => {
    setup({ ...security, cookie_enabled: true });
    fireEvent.click(triggerFor("Next"));
    expect(screen.getByText("Available")).toBeTruthy();
    fireEvent.click(triggerFor("Edit sessions"));
    fireEvent.change(screen.getByLabelText("Maximum session"), { target: { value: "15" } });
    fireEvent.click(triggerFor("Review changes"));
    expect(screen.getByRole("alert").textContent).toContain("idle limit");
    fireEvent.change(screen.getByLabelText("Maximum session"), { target: { value: "120" } });
    expect(screen.getByText("Maximum session of 2 h.")).toBeTruthy();
    fireEvent.click(triggerFor("Review changes"));
    expect(screen.getByRole("alert").textContent).toContain("3 to 500");
    fireEvent.change(screen.getByLabelText("Reason for change"), { target: { value: "Shorter shifts" } });
    fireEvent.click(triggerFor("Review changes"));
    expect(screen.getByRole("table", { name: "Proposed security changes" }).textContent).toContain("2 h");
    fireEvent.click(triggerFor("Back to edit"));
    expect(screen.getByDisplayValue("Shorter shifts")).toBeTruthy();
    expect((screen.getByLabelText("Maximum session") as HTMLSelectElement).value).toBe("120");
    fireEvent.click(triggerFor("Cancel"));
    expect(screen.getByText(/Keep editing/i)).toBeTruthy();
  });

  it("only writes after review and sends all stored fields with the reviewed version", async () => {
    const refresh = setup({ ...security, cookie_enabled: true, persistent_session_enabled: true }).refresh;
    const calls = vi.mocked(fetch).mock.calls;
    fireEvent.click(triggerFor("Edit OTP"));
    fireEvent.click(triggerFor("Off"));
    fireEvent.change(screen.getByLabelText("Code lifetime"), { target: { value: "600" } });
    fireEvent.change(screen.getByLabelText("Reason for change"), { target: { value: "  Login update  " } });
    fireEvent.click(triggerFor("Review changes"));
    expect(calls.some(([, init]) => init?.method === "PATCH")).toBe(false);
    fireEvent.click(triggerFor("Confirm update"));
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    const writes = calls.filter(([, init]) => init?.method === "PATCH");
    expect(writes).toHaveLength(1);
    expect(writes[0][0]).toBe("/api/admin/security-policy");
    expect(JSON.parse(String(writes[0][1]?.body))).toEqual({
      loginOtpEnabled: false, otpTtlSeconds: 600, otpResendCooldownSeconds: 60, otpMaxAttempts: 5,
      persistentSessionEnabled: true, cookieEnabled: true, idleTimeoutMinutes: 30, absoluteSessionMinutes: 480,
      reason: "Login update", version: 2,
    });
  });

  it("distinguishes a dated SMTP handshake, an explicit email and an inbox receipt", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ data: {
      ...mail, checks: [{ ...mail.checks[0], result: "passed", at: new Date(Date.now() - 86401000).toISOString() }, mail.checks[1]],
    } })));
    setup();
    await screen.findByRole("heading", { name: "Connection check expired" });
    const writes = () => vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method === "POST");
    fireEvent.click(triggerFor("Test connection"));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(JSON.parse(String(writes()[0][1]?.body))).toEqual({ action: "verify" });
    fireEvent.click(triggerFor("Email delivery"));
    await screen.findByText("Submitted");
    expect(screen.queryByText("Delivered")).toBeNull();
    fireEvent.click(triggerFor("Send test email"));
    expect(writes()).toHaveLength(1);
    expect(screen.getByText(/signed-in administrator address/)).toBeTruthy();
    fireEvent.click(triggerFor("Send test"));
    await waitFor(() => expect(writes()).toHaveLength(2));
    expect(JSON.parse(String(writes()[1][1]?.body))).toEqual({ action: "send" });
    expect(vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method !== "POST").length).toBeGreaterThanOrEqual(2);
  });

  it("shows missing mail evidence separately from a failed test and enables recovery", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json({}, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ data: { ...mail, checks: [] } })));
    setup();
    await screen.findByRole("heading", { name: "Email status unavailable" });
    fireEvent.click(triggerFor("Retry"));
    await screen.findByRole("heading", { name: "Check the mail connection" });
    fireEvent.click(triggerFor("Email delivery"));
    expect(screen.getByText("No checks recorded.")).toBeTruthy();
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

  it("switches from the selected attempt to an expandable timeline without another ledger or photo request", async () => {
    const requests = await inbox();
    expect(triggerFor("Desk").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(entries()[1]);
    fireEvent.click(triggerFor("Timeline"));
    expect(screen.queryByText("198.51.100.9")).toBeNull();
    fireEvent.click(entries()[1]);
    expect(entries()[1].getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("198.51.100.9")).toBeTruthy();
    fireEvent.click(entries()[2]);
    expect(screen.queryByText("198.51.100.9")).toBeNull();
    expect(screen.getByText("Reset failed")).toBeTruthy();
    fireEvent.click(triggerFor("Desk"));
    expect(screen.getByRole("heading", { name: "cid@example.com" })).toBeTruthy();
    expect(requests).toHaveBeenCalledTimes(1);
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
