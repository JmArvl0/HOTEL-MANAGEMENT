// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { HavenGovernance } from "./haven-governance";
import { governanceResponse } from "@/lib/governance-data";
import { directoryFilters, governanceCsv, type GovernanceReport } from "@/lib/governance";
import type { Account } from "@/lib/access";

const person = (id: string, role: Account["role"], extra: Partial<Account> = {}): Account => ({
  id, name: "Person " + id, email: id + "@example.test", role, active: true, account_status: "active", recovery_required: false,
  phone: null, department: null, employee_reference: null, auth_version: 1, created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z", ...extra,
});
const pending = { active: false, account_status: "inactive", recovery_required: true } as const;
const accounts = [
  person("owner", "owner"), person("admin", "admin"),
  person("fd-ok", "front_desk"), person("fd-nolink", "front_desk", pending), person("fd-linked", "front_desk", pending),
  person("fd-blocked", "front_desk", { active: false, account_status: "suspended", recovery_required: true }),
  person("hk-reset", "housekeeping", { recovery_required: true }), person("hk-off", "housekeeping", { active: false, account_status: "inactive" }),
  person("guest-pending", "guest", pending), ...Array.from({ length: 501 }, (_, i) => person("guest-" + i, "guest")),
];
let broken = "";
const db = { from(table: string) {
  let rows: Record<string, unknown>[] = table === "user_accounts" ? accounts : [{ user_id: "fd-linked" }];
  const query = {
    select: () => query, is: () => query, gt: () => query, order: () => query,
    in(_: string, ids: string[]) { rows = rows.filter(row => ids.includes(String(row.id))); return query; },
    range: async (from: number, to: number) => table === broken ? { data: null, error: "down" } : { data: rows.slice(from, to + 1), error: null },
    then(done: (value: unknown) => void) { done({ data: rows, error: null }); },
  };
  return query;
} } as unknown as Parameters<typeof governanceResponse>[1];
const ask = (params = "") => governanceResponse(new Request("http://localhost/api/admin/data?section=reports&" + params), db);
const report = async (params = "") => (await (await ask(params)).json()).data as GovernanceReport;

function show(openAccount?: (account: Account) => void) {
  const openDirectory = vi.fn();
  vi.stubGlobal("fetch", async (url: string) => governanceResponse(new Request("http://localhost" + url), db));
  render(<HavenGovernance actorId="admin" openDirectory={openDirectory} openAccount={openAccount} />);
  return openDirectory;
}
afterEach(() => { cleanup(); broken = ""; vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("governance report data", () => {
  it("counts every account once, beyond the first database page", async () => {
    const { summary } = await report();
    expect(summary.total).toBe(accounts.length);
    expect(Object.values(summary.states).reduce((a, b) => a + b)).toBe(summary.total);
    expect(summary.roles.reduce((n, row) => n + row.total, 0)).toBe(summary.total);
    expect(summary.checks).toEqual({ link: 1, reset: 1, block: 1, power: 2 });
    expect(summary.roles.map(row => row.role)).toContain("maintenance");
    expect(summary.roles.map(row => row.role)).not.toContain("accounting");
  });
  it("opens a list of the same size for every number", async () => {
    const { summary } = await report();
    for (const row of summary.roles) {
      expect((await report("role=" + row.role)).total).toBe(row.total);
      for (const [state, count] of Object.entries(row.states)) expect((await report(new URLSearchParams({ role: row.role, state }).toString())).total).toBe(count);
    }
    for (const [state, count] of Object.entries(summary.states)) expect((await report(new URLSearchParams({ state }).toString())).total).toBe(count);
    for (const [check, count] of Object.entries(summary.checks)) expect((await report("check=" + check)).total).toBe(count);
  });
  it("starts with the most blocked staff role, exceptions first, and clamps old pages", async () => {
    const first = await report();
    expect(first.selection.role).toBe("front_desk");
    expect(first.rows.at(-1)?.id).toBe("fd-ok");
    const last = await report("role=guest&page=9999");
    expect(last.page).toBe(last.pageCount);
    expect(last.rows).toHaveLength(2);
  });
  it("lists only staff without a working setup link", async () => {
    expect((await report("check=link")).rows.map(row => row.id)).toEqual(["fd-nolink"]);
  });
  it("rejects unknown filters and hides counts when a source fails", async () => {
    expect((await ask("state=Unknown")).status).toBe(400);
    vi.spyOn(console, "error").mockImplementation(() => {});
    broken = "account_recovery_tokens";
    const response = await ask();
    expect(response.status).toBe(503);
    expect(await response.json()).not.toHaveProperty("data");
  });
  it("carries the list to the directory and exports the same totals", async () => {
    expect(directoryFilters({ role: "", state: "", check: "link" })).toEqual({ status: "pending" });
    expect(directoryFilters({ role: "manager", state: "Inactive", check: "" })).toEqual({ role: "manager", status: "inactive", recovery: "no" });
    const { summary } = await report();
    expect(governanceCsv(summary).split("\r\n").at(-1)).toBe(`"All accounts","503","3","1","1","1","${accounts.length}"`.replace('"503"', `"${summary.states.Active}"`));
  });
});

describe("Haven Governance", () => {
  it("filters from a status, a check and a role", async () => {
    const openDirectory = show();
    await screen.findByText("Person fd-nolink");
    fireEvent.click(within(screen.getByRole("group", { name: "Accounts by sign-in status" })).getByRole("button", { name: /Suspended/ }));
    await screen.findByText("Person fd-blocked");
    expect(screen.queryByText("Person fd-nolink")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Setup link needed/ }));
    await screen.findByText("Person fd-nolink");
    fireEvent.click(screen.getByRole("button", { name: "By role" }));
    fireEvent.click(screen.getByRole("button", { name: /Maintenance/ }));
    await screen.findByText("No one has this role.");
    fireEvent.click(screen.getByRole("button", { name: /Open in Users/ }));
    expect(openDirectory).toHaveBeenCalledWith({ role: "maintenance" });
  });
  it("uses the existing guarded dialog and locks protected accounts", async () => {
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Issue link, Person fd-nolink" }));
    expect(await screen.findByRole("dialog")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: /System permissions/ }));
    await screen.findByText("Person owner");
    expect(screen.getByText("Protected")).toBeTruthy();
    expect(screen.getByText("You")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Person owner/ })).toBeNull();
  });
  it("shows no numbers after a failed first check, then recovers", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    broken = "user_accounts";
    show();
    expect((await screen.findByRole("alert")).textContent).toContain("Accounts could not be checked");
    expect(screen.queryByText("Can sign in")).toBeNull();
    broken = "";
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByText("Can sign in");
  });

  it("links profiles, keeps role filters and resets pagination when switching lists", async () => {
    const openAccount = vi.fn();
    const openDirectory = show(openAccount);
    fireEvent.click(await screen.findByRole("button", { name: "View profile, Person fd-nolink" }));
    expect(openAccount).toHaveBeenCalledWith(expect.objectContaining({ id: "fd-nolink" }));
    fireEvent.click(screen.getByRole("button", { name: /Can sign in/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Next page of accounts" }));
    await screen.findByText("Showing 6–10 of 504 accounts");
    fireEvent.keyDown(screen.getByRole("button", { name: "Review first" }), { key: "ArrowRight" });
    expect(screen.getByRole("button", { name: "By role" }).getAttribute("aria-pressed")).toBe("true");
    await screen.findByText("Person fd-blocked");
    fireEvent.click(screen.getByText("Role capabilities"));
    expect(screen.getByText("Reservations")).toBeTruthy();
    const filters = screen.getByRole("group", { name: "Filter Front Desk by status" });
    fireEvent.click(within(filters).getByRole("button", { name: /Suspended/ }));
    await screen.findByText("Person fd-blocked");
    expect(screen.queryByText("Person fd-nolink")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Open in Users/ }));
    expect(openDirectory).toHaveBeenCalledWith({ role: "front_desk", status: "suspended" });
  });

  it("opens an export sheet with only role and status totals for CSV and print", async () => {
    show();
    const trigger = await screen.findByRole("button", { name: "Export" });
    fireEvent.click(trigger);
    expect(screen.getByRole("dialog").textContent).toContain("No names or emails");
    const create = vi.fn(() => "blob:report");
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const OriginalUrl = URL;
    vi.stubGlobal("URL", class extends OriginalUrl {
      static createObjectURL = create;
      static revokeObjectURL = () => {};
    });
    fireEvent.click(screen.getByRole("button", { name: "Download CSV" }));
    expect(create).toHaveBeenCalledWith(expect.any(Blob));
    expect(click).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
    const print = vi.spyOn(window, "print").mockImplementation(() => {});
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("button", { name: "Print or save as PDF" }));
    await vi.waitFor(() => expect(print).toHaveBeenCalledTimes(1));
    const table = screen.getByText("Accounts by role and status").closest("table");
    expect(table?.textContent).toContain("All accounts");
    expect(table?.textContent).not.toContain("Person");
  });

  it("opens a narrow detail sheet, preserves the queue after a guarded action and dismisses it", async () => {
    show();
    await screen.findByText("Person fd-nolink");
    const panel = screen.getByRole("region", { name: "Setup link needed" });
    panel.style.display = "none";
    fireEvent.click(screen.getByRole("button", { name: /Password reset needed/ }));
    const sheet = await screen.findByRole("dialog");
    fireEvent.click(await within(sheet).findByRole("button", { name: "Issue link, Person hk-reset" }));
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    expect((await screen.findByRole("dialog")).textContent).toContain("Person hk-reset");
    fireEvent.keyDown(document, { key: "Escape" });
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});
