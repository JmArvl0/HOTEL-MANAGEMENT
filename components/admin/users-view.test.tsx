// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { RolesView } from "@/components/access/role-explorer";
import { HavenAccess } from "@/components/access/haven-access";
import { accessResponse } from "@/lib/access-data";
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

const account = (overrides: Partial<RecordItem>) => ({
  email: String(overrides.id) + "@sample.test",
  active: overrides.account_status !== "suspended",
  account_status: "active",
  recovery_required: false,
  auth_version: 1,
  ...overrides,
} as RecordItem);

const rows = [
  account({ id: "u1", name: "Ana Reyes", email: "ana@haven.test", role: "front_desk", department: "front desk", employee_reference: "FD-001" }),
  account({ id: "u2", name: "Ben Lim", email: "ben@haven.test", role: "housekeeping", department: "housekeeping" }),
  account({ id: "u3", name: "Carla Cruz", email: "carla@mail.test", role: "guest", department: null }),
  account({ id: "u4", name: "Dino Tan", email: "dino@haven.test", role: "manager", department: "operations", account_status: "suspended", recovery_required: true }),
];

// Drive the actual directory handler against a local query adapter. No database or credentials.
function directory(records: RecordItem[]) {
  return { from(table: string) {
    let matches = table === "user_accounts" ? [...records] : [];
    const sorts: { key: string; ascending: boolean }[] = [];
    const query = {
      select: () => query,
      order(key: string, opts?: { ascending?: boolean }) { sorts.push({ key, ascending: opts?.ascending ?? true }); return query; },
      eq(key: string, value: unknown) { matches = matches.filter(r => r[key] === value); return query; },
      neq(key: string, value: unknown) { matches = matches.filter(r => r[key] !== value); return query; },
      not(key: string) { matches = matches.filter(r => r[key] != null); return query; },
      in(key: string, values: string[]) { matches = matches.filter(r => values.includes(String(r[key]))); return query; },
      or(condition: string) {
        const clauses = condition.split(",").map(part => part.split('.ilike."%'));
        matches = matches.filter(row => clauses.some(([field, term]) =>
          String(row[field] ?? "").toLowerCase().includes(term.slice(0,-2).toLowerCase())));
        return query;
      },
      range(start: number, end: number) {
        for (const { key, ascending } of sorts.reverse()) {
          matches.sort((left, right) => (ascending ? 1 : -1) * String(left[key]).localeCompare(String(right[key])));
        }
        return { data: matches.slice(start, end + 1), count: matches.length };
      },
      then(done: (value: unknown) => void) { done({ count: matches.length }); },
    };
    return query;
  } } as unknown as Parameters<typeof accessResponse>[1];
}
const tableRows = () => Array.from(document.querySelectorAll<HTMLButtonElement>(".ax-person"));
const renderView = async (records = rows, scope: "admin" | "owner" = "admin", overrides: Partial<React.ComponentProps<typeof HavenAccess>> = {}) => {
  vi.stubGlobal("fetch", async (url: string) => {
    const request = new Request("http://localhost" + url);
    if (url.includes("&account=")) return Response.json({ data: [] });
    return accessResponse(request, directory(records), scope);
  });
  render(<HavenAccess scope={scope} actorId="self" creating={false} setCreating={() => {}} {...overrides} />);
  await screen.findByRole("group", { name: "Accounts summary" });
};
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
const havenOptions = async (name: string) => {
  const menu = await openHaven(name);
  const labels = within(menu).getAllByRole("option").map((o) => o.textContent);
  fireEvent.keyDown(triggerFor(name), { key: "Escape" });
  return labels;
};

const applyFilter = (label: string, value: string) => {
  fireEvent.click(triggerFor("Filters"));
  fireEvent.change(within(screen.getByRole("dialog")).getByLabelText("Filter by " + label), { target: { value } });
  fireEvent.click(triggerFor("Apply filters"));
};

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Haven Access", () => {
  it("renders every account and lists the role catalogue and only recorded departments", async () => {
    await renderView();
    expect(tableRows()).toHaveLength(4);
    expect(await havenOptions("Filter by role")).toEqual(
      ["All roles", "Owner", "System Administrator", "Manager", "Front Desk", "Housekeeping", "Maintenance", "Accounting", "Guest"],
    );
    fireEvent.click(triggerFor("Filters"));
    const departmentLabels = Array.from((screen.getByLabelText("Filter by department") as HTMLSelectElement).options, o => o.textContent);
    expect(departmentLabels).toEqual(
      ["All departments", "front desk", "housekeeping", "operations"],
    );
    // Departments without a value (guests) never appear.
    expect(departmentLabels?.some((text) => text === "—")).toBe(false);
  });

  it("narrows by role", async () => {
    await renderView();
    await chooseHaven("Filter by role", "Front Desk");
    await waitFor(() => expect(tableRows()).toHaveLength(1));
    expect(within(tableRows()[0]).getByText("Ana Reyes")).toBeTruthy();
    expect(screen.getByText("Showing 1 of 4 accounts")).toBeTruthy();
  });

  it("narrows by status and by recovery requirement", async () => {
    await renderView();
    applyFilter("status", "suspended");
    await waitFor(() => expect(tableRows()).toHaveLength(1));
    expect(within(tableRows()[0]).getByText("Dino Tan")).toBeTruthy();

    applyFilter("status", "");
    await waitFor(() => expect(tableRows()).toHaveLength(4));
    // Suspended is Dino's state, so a pending password does not also list the account here.
    applyFilter("recovery state", "yes");
    await screen.findByText("No accounts match these filters");
    await waitFor(() => expect(tableRows()).toHaveLength(0));
  });

  it("counts setup pending and recovery required apart, as Haven Governance does", async () => {
    await renderView([account({ id: "new", name: "New Hire", email: "new@haven.test", role: "housekeeping", active: false, account_status: "inactive", recovery_required: true }),
      account({ id: "reset", name: "Lost Password", email: "lost@haven.test", role: "front_desk", recovery_required: true })]);
    const card = (name: RegExp) => within(screen.getByRole("group", { name: "Accounts summary" })).getByRole("button", { name });
    expect(card(/Setup pending/).querySelector("b")?.textContent).toBe("1");
    expect(card(/Recovery required/).querySelector("b")?.textContent).toBe("1");
    fireEvent.click(card(/Recovery required/));
    await waitFor(() => expect(tableRows()).toHaveLength(1));
    expect(tableRows()[0].textContent).toContain("Lost Password");
  });

  it("searches name, email, and employee reference case-insensitively", async () => {
    await renderView();
    const search = screen.getByLabelText("Search accounts");
    fireEvent.change(search, { target: { value: "ana" } });
    await waitFor(() => expect(tableRows()).toHaveLength(1));
    expect(tableRows()[0].textContent).toContain("Ana Reyes");
    fireEvent.change(search, { target: { value: "CARLA@MAIL" } });
    await waitFor(() => expect(tableRows()[0]?.textContent).toContain("Carla Cruz"));
    fireEvent.change(search, { target: { value: "FD-001" } });
    await waitFor(() => expect(tableRows()[0]?.textContent).toContain("Ana Reyes"));
    fireEvent.change(search, { target: { value: "no such person" } });
    await waitFor(() => expect(tableRows()).toHaveLength(0));
  });

  it("renders status controls that match the filter counts and drive the filters", async () => {
    await renderView();
    const summary = screen.getByRole("group", { name: "Accounts summary" });
    // Counts derive from the same predicates as the selects: 3 active, 1
    // suspended, 0 recovery-required, 3 staff among the 4 accounts.
    expect(within(summary).getByRole("button", { name: /All/ }).querySelector("b")?.textContent).toBe("4");
    expect(within(summary).getByRole("button", { name: /Active/ }).querySelector("b")?.textContent).toBe("3");
    const suspendedCard = within(summary).getByRole("button", { name: /Suspended/ });
    expect(suspendedCard.querySelector("b")?.textContent).toBe("1");
    expect(within(summary).getByRole("button", { name: /Recovery required/ }).querySelector("b")?.textContent).toBe("0");
    fireEvent.click(triggerFor("Filters"));
    expect(screen.getByText("3 staff · 1 guest")).toBeTruthy();
    fireEvent.click(triggerFor("Cancel"));
    // Card == filter: clicking Suspended applies the status filter.
    fireEvent.click(suspendedCard);
    expect(suspendedCard.getAttribute("aria-pressed")).toBe("true");
    await waitFor(() => expect(tableRows()).toHaveLength(1));
    expect(within(tableRows()[0]).getByText("Dino Tan")).toBeTruthy();
    expect(screen.getByText("Showing 1 of 4 accounts")).toBeTruthy();
  });

  it("shows the clear-filters empty state and restores every row", async () => {
    await renderView();
    fireEvent.change(screen.getByLabelText("Search accounts"), { target: { value: "no such person" } });
    expect(await screen.findByText("No accounts match these filters")).toBeTruthy();
    fireEvent.click(screen.getByText("Clear filters"));
    await waitFor(() => expect(tableRows()).toHaveLength(4));
    expect(screen.getByText("Showing 4 of 4 accounts")).toBeTruthy();
  });

  it("places search first in the toolbar, ahead of the filter selects", async () => {
    await renderView();
    const search = screen.getByLabelText("Search accounts");
    const firstSelect = triggerFor("Filter by role");
    expect(search.compareDocumentPosition(firstSelect) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("keeps protected accounts read-only and restricts the Owner list and active count", async () => {
    const privileged = [
      account({ id: "a", name: "Admin One", role: "admin", recovery_required: true }),
      account({ id: "b", name: "Owner Two", role: "owner" }),
    ];
    await renderView([...privileged, ...rows], "owner");
    expect(tableRows()).toHaveLength(2);
    expect(screen.getByRole("button", { name: /^Active/ }).querySelector("b")?.textContent).toBe("1");
    fireEvent.click(tableRows()[0]);
    expect(screen.getByText("Issue setup link")).toBeTruthy();
    expect(screen.queryByText("Change role")).toBeNull();
    fireEvent.click(triggerFor("Next account"));
    expect(screen.getByText(/Owner access is protected/)).toBeTruthy();
    expect(screen.queryByText("Change status")).toBeNull();
    fireEvent.click(triggerFor("Done"));
    fireEvent.click(screen.getByRole("button", { name: /^Active/ }));
    await waitFor(() => expect(tableRows()).toHaveLength(1));
    expect(tableRows()[0].textContent).toContain("Owner Two");
  });

  it("pages beyond five accounts and filters the entire directory by department", async () => {
    await renderView([...rows, account({ id: "u5", name: "Fifth", role: "guest" }),
      account({ id: "u6", name: "Sixth", role: "admin", department: "Admin" })]);
    expect(tableRows()).toHaveLength(5);
    fireEvent.click(within(screen.getByRole("navigation", { name: "accounts pagination" })).getAllByRole("button").at(-1)!);
    await waitFor(() => expect(tableRows()[0]?.textContent).toContain("Sixth"));
    fireEvent.click(tableRows()[0]);
    expect(screen.getByText(/Only an Owner/)).toBeTruthy();
    expect(screen.queryByText("Reset access")).toBeNull();
    fireEvent.click(triggerFor("Done"));
    applyFilter("department", "operations");
    await waitFor(() => expect(tableRows()[0]?.textContent).toContain("Dino"));
    expect(screen.queryByText("Issue setup link")).toBeNull();
  });

  it("loads history on request only and resets the panel when switching people", async () => {
    await renderView();
    fireEvent.click(tableRows()[0]);
    const request = vi.spyOn(globalThis, "fetch");
    fireEvent.click(triggerFor("Permissions"));
    expect(screen.getByText("Room assignment")).toBeTruthy();
    expect(request).not.toHaveBeenCalled();
    fireEvent.click(triggerFor("History"));
    expect(await screen.findByText("No account changes recorded.")).toBeTruthy();
    expect(request.mock.calls[0][0]).toContain("&account=u1");
    fireEvent.click(triggerFor("Next account"));
    expect(triggerFor("Details").getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByText("No account changes recorded.")).toBeNull();
    fireEvent.click(triggerFor("History"));
    expect(await screen.findByText("No account changes recorded.")).toBeTruthy();
    expect(request.mock.calls[1][0]).toContain("&account=u2");
    request.mockRestore();
  });

  it("shows shared permissions once and swaps roles without changing the catalogue", async () => {
    render(<RolesView data={{ admin: ["Shared", "User governance"], manager: ["Shared", "Approvals"], guest: ["Own requests"] }} />);
    expect(screen.getAllByText("Shared")).toHaveLength(1);
    expect(triggerFor("Selected role").textContent).toContain("System Administrator");
    fireEvent.click(triggerFor("Swap roles"));
    expect(triggerFor("Selected role").textContent).toContain("Manager");
    expect(triggerFor("Compare with").textContent).toContain("System Administrator");
    await chooseHaven("Compare with", "Guest");
    expect(screen.queryByText("User governance")).toBeNull();
    expect(screen.getByText("Own requests")).toBeTruthy();
  });

  it("retains the same one-time link when clipboard access is blocked", async () => {
    await renderView();
    const post = vi.fn().mockResolvedValue(Response.json({ data: {
      recoveryUrl: "https://example.test/recover/sample", expiresAt: "2026-12-21T09:30:00Z",
    } }));
    const get = globalThis.fetch;
    vi.stubGlobal("fetch", (url: string, init: RequestInit) => init.method === "POST" ? post(url, init) : get(url, init));
    fireEvent.click(tableRows()[0]);
    fireEvent.click(screen.getByText("Reset access"));
    fireEvent.change(screen.getByLabelText("Reason for this change"), { target: { value: "Requested by recipient" } });
    fireEvent.click(screen.getByRole("button", { name: "Issue one-time link" }));
    fireEvent.click(await screen.findByText("Copy link"));
    const input = await screen.findByLabelText("One-time link") as HTMLInputElement;
    expect(input.value).toBe("https://example.test/recover/sample");
    expect(post).toHaveBeenCalledTimes(1);
    expect(JSON.parse(post.mock.calls[0][1].body)).toMatchObject({ version: 1, action: "recovery" });
    fireEvent.click(screen.getByText("Done"));
    expect(screen.queryByLabelText("One-time link")).toBeNull();
  });

  it("copies the one-time link the older way when the browser blocks the clipboard", async () => {
    await renderView();
    const get = globalThis.fetch;
    vi.stubGlobal("fetch", (url: string, init: RequestInit) => init.method === "POST"
      ? Response.json({ data: { recoveryUrl: "https://example.test/recover/sample", expiresAt: "2026-12-21T09:30:00Z" } }) : get(url, init));
    let copied = "";
    document.execCommand = vi.fn(() => { copied = (document.activeElement as HTMLTextAreaElement).value; return true; });
    fireEvent.click(tableRows()[0]);
    fireEvent.click(screen.getByText("Reset access"));
    fireEvent.change(screen.getByLabelText("Reason for this change"), { target: { value: "Requested by recipient" } });
    fireEvent.click(screen.getByRole("button", { name: "Issue one-time link" }));
    fireEvent.click(await screen.findByText("Copy link"));
    await screen.findByText("Link copied.");
    expect(copied).toBe("https://example.test/recover/sample");
    expect(screen.queryByLabelText("One-time link")).toBeNull();
    expect(document.querySelector("textarea[aria-hidden]")).toBeNull();
    Reflect.deleteProperty(document, "execCommand");
  });

  it("names the open drawer, unfinished tasks and day-close duty before access is removed", async () => {
    await renderView();
    const get = globalThis.fetch;
    let answer = () => Response.json({ data: { drawerOpenedAt: "2026-12-21T01:30:00Z", dayClose: "backup", tasks: 2 } });
    const asked: string[] = [];
    vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
      if (!url.includes("/open-work")) return get(url, init);
      asked.push(url);
      return Promise.resolve(answer());
    });
    fireEvent.click(tableRows()[0]);
    fireEvent.click(screen.getByText("Change status"));
    expect(asked).toEqual([]);
    const choose = (value: string) => {
      const control = screen.getByLabelText("New status");
      fireEvent.focus(control);
      fireEvent.input(control, { target: { value } });
      fireEvent.change(control, { target: { value } });
    };
    choose("suspended");
    const note = await screen.findByText("Settle this first");
    expect(note.parentElement!.textContent).toMatch(/cash drawer is still open since .*backup Manager for closing the day/);
    expect(note.parentElement!.textContent).toContain("2 unfinished tasks stay assigned to them");
    expect(asked[0]).toMatch(/^\/api\/admin\/users\/[^/]+\/open-work$/);
    // It informs; it never blocks a removal that cannot wait.
    expect((screen.getByRole("button", { name: "Suspend account" }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByText("Cancel"));
    fireEvent.click(triggerFor("Discard"));

    answer = () => Response.json({ error: "x" }, { status: 503 });
    fireEvent.click(screen.getByText("Change role"));
    expect(await screen.findByText(/Open work could not be checked/)).toBeTruthy();
    answer = () => Response.json({ data: { drawerOpenedAt: null, dayClose: null, tasks: 1 } });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText(/1 unfinished task stays assigned to them/)).toBeTruthy();
    expect(screen.queryByText(/cash drawer|closing the day/)).toBeNull();
  });

  it("sorts across pages before slicing, resets paging and keeps the restricted scope", async () => {
    const records = [...rows, account({ id: "u6", name: "Zoe", role: "owner" }), account({ id: "u5", name: "Emil", role: "admin" })];
    await renderView(records);
    fireEvent.click(triggerFor("Next page of accounts"));
    await waitFor(() => expect(tableRows()[0]?.textContent).toContain("Zoe"));
    fireEvent.click(triggerFor("Sort by account"));
    await waitFor(() => expect(tableRows()).toHaveLength(5));
    expect(tableRows()[0].textContent).toContain("Zoe");
    expect(triggerFor("Sort by account").getAttribute("aria-description")).toBe("Descending");
    fireEvent.click(triggerFor("Sort by role"));
    await waitFor(() => expect(tableRows()[0]?.textContent).toContain("Emil"));
    const response = await accessResponse(new Request("http://localhost/?sort=name&dir=desc"), directory(records), "owner");
    const { data } = await response.json();
    expect(data.rows.map((r: RecordItem) => r.id)).toEqual(["u6", "u5"]);
    for (const bad of ["sort=auth_version", "dir=unknown"]) {
      expect((await accessResponse(new Request("http://localhost/?" + bad), directory(records), "admin")).status).toBe(400);
    }
  });

  it("compares permissions from the directory and from its selected profile", async () => {
    const onCompare = vi.fn();
    await renderView(rows, "admin", { onCompare });
    fireEvent.click(triggerFor("Compare Guest permissions"));
    expect(onCompare).toHaveBeenCalledWith("guest");
    fireEvent.click(tableRows()[1]);
    fireEvent.click(triggerFor("Permissions"));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Compare roles" }));
    expect(onCompare).toHaveBeenLastCalledWith("housekeeping");
  });

  it("opens only the exact report target and suppresses protected task links", async () => {
    await renderView(rows, "admin", { actorId: "u2", openAccount: { id: "u2", action: "recovery" } });
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText("Ben Lim")).toBeTruthy();
    expect(dialog.getByText(/Your account/)).toBeTruthy();
    expect(dialog.queryByText("Issue one-time link")).toBeNull();
    fireEvent.click(triggerFor("Done"));
    cleanup();
    await renderView(rows, "admin", { openAccount: { id: "missing", action: "status" } });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText(/no longer in the results/)).toBeTruthy();
  });

  it("resolves report actions using fresh account information and returns to that profile", async () => {
    await renderView(rows, "admin", { startWith: { q: rows[0].email as string }, openAccount: { id: "u1", action: "status" } });
    expect(screen.getByLabelText("New status")).toBeTruthy();
    fireEvent.click(triggerFor("Cancel"));
    expect(within(screen.getByRole("dialog")).getByText("Ana Reyes")).toBeTruthy();
    fireEvent.click(triggerFor("Done"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("exposes only assignable staff roles and keeps protected roles out of conversion", async () => {
    await renderView();
    fireEvent.click(tableRows()[2]);
    fireEvent.click(triggerFor("Convert to staff"));
    const role = screen.getByLabelText("New role") as HTMLSelectElement;
    const values = Array.from(role.options, o => o.value).filter(Boolean);
    expect(values.sort()).toEqual(["front_desk", "housekeeping", "maintenance", "manager"]);
    fireEvent.change(role, { target: { value: "front_desk" } });
    expect(within(screen.getByRole("dialog")).getByText("Room assignment")).toBeTruthy();
  });
});
