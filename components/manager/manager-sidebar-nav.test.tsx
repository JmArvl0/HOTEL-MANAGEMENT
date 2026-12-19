// @vitest-environment jsdom
// Role-authorized navigation and the shared sidebar presentation.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { AccountSidebar } from "@/components/ui/account-sidebar";
import { badgeLabel, groupedNav, ForecastLinks, nav, NAV_GROUPS } from "./manager-dashboard-client";

function renderNav(section: (typeof nav)[number]["section"], badges = {}) {
  return render(<AccountSidebar id="staff-navigation" userId="test" role="manager" roleLabel="Manager"
    groups={groupedNav(nav)} section={section} badges={badges} onSelect={() => {}}
    onClose={() => {}} onSearch={() => {}} mobile={false}
    detail={section === "insights" && <ForecastLinks role="front_desk" view="occupancy" onSelect={() => {}} />} />);
}

// The dashboard file pulls in recharts via its panel imports; jsdom has no
// ResizeObserver or layout. (Same stubs as approvals-view.test.tsx.)
class ResizeObserverStub { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
Element.prototype.getBoundingClientRect = function () {
  return { width: 800, height: 300, top: 0, left: 0, bottom: 300, right: 800, x: 0, y: 0 } as DOMRect;
};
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
// This jsdom setup ships no localStorage; the sidebar persists open/closed
// categories there.
if (!window.localStorage) {
  const storage = new Map<string, string>();
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, String(value)),
      removeItem: (key: string) => storage.delete(key),
      clear: () => storage.clear(),
    },
  });
}

type NavItem = Parameters<typeof groupedNav>[0][number];
const item = (section: string, group: string): NavItem =>
  ({ label: section, section, icon: () => null, group }) as unknown as NavItem;

describe("sidebar category grouping", () => {
  it("maps every nav module to exactly one known category", () => {
    const ids = NAV_GROUPS.map((group) => group.id);
    expect(new Set(ids).size).toBe(NAV_GROUPS.length);
    for (const entry of nav) expect(ids).toContain(entry.group);
    // No module appears twice in the sidebar.
    expect(nav.length).toBe(new Set(nav.map((entry) => entry.section)).size);
  });
  it("keeps Management restricted to manager-gated modules", () => {
    const management = nav.filter((entry) => entry.group === "management");
    expect(management.length).toBeGreaterThan(0);
    for (const entry of management) expect(entry.roles).toContain("manager");
  });
  it("groups in category order and hides categories with no visible children", () => {
    // Housekeeping's RBAC slice: no Finance or Management modules survive the filter.
    const housekeepingSections = ["overview", "rooms", "guest_requests", "housekeeping_tasks", "inventory", "approvals"];
    const visible = housekeepingSections.map((section) =>
      item(section, nav.find((entry) => entry.section === section)!.group));
    expect(groupedNav(visible).map((group) => group.id)).toEqual(["workspace", "front_office", "operations"]);
    expect(groupedNav([item("folios", "finance")]).map((group) => group.id)).toEqual(["finance"]);
  });
});

describe("sidebar dropdown interaction", () => {
  afterEach(() => { localStorage.clear(); cleanup(); });

  it("lists only the forecast views this person may open", () => {
    renderNav("insights");
    expect(within(screen.getByRole("group", { name: "Predictive Analytics views" })).getAllByRole("button").map(button => button.textContent))
      .toEqual(["Occupancy Forecast", "Inventory Consumption"]);
  });

  it("toggles a category open on click and persists the choice", () => {
    renderNav("overview", {});
    const header = screen.getByRole("button", { name: "Operations" });
    expect(header.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(header);
    expect(header.getAttribute("aria-expanded")).toBe("true");
    expect(JSON.parse(localStorage.getItem("haven:nav:v1:manager:test") ?? "{}").group).toBe("operations");
  });

  it("keeps the active module's category open even when stored collapsed", () => {
    localStorage.setItem("haven-sidebar-groups", JSON.stringify({ operations: false }));
    renderNav("housekeeping_tasks", { housekeeping_tasks: 2 });
    expect(screen.getByRole("button", { name: "Operations" }).getAttribute("aria-expanded")).toBe("true");
    // The housekeeping module button carries the open-task count badge.
    expect(screen.getByTitle("Housekeeping").textContent).toContain("2");
  });
});

describe("sidebar module badges", () => {
  afterEach(() => { localStorage.clear(); cleanup(); });

  it("renders a badge only for modules with pending work", () => {
    renderNav("overview", { guest_requests: 3, housekeeping_tasks: 0 });
    expect(screen.getByTitle("Guest Requests").textContent).toContain("3");
    // Zero pending = no badge element at all, never a "0".
    const housekeeping = screen.getByTitle("Housekeeping");
    expect(housekeeping.querySelectorAll(".sn-count")).toHaveLength(0);
    expect(housekeeping.textContent).not.toContain("0");
  });

  it("caps large counts at 99+", () => {
    expect(badgeLabel(1)).toBe("1");
    expect(badgeLabel(99)).toBe("99");
    expect(badgeLabel(100)).toBe("99+");
    expect(badgeLabel(347)).toBe("99+");
  });

  it("sums module badges on a collapsed category header", () => {
    // Operations stays collapsed (active section is elsewhere).
    renderNav("overview", { housekeeping_tasks: 2, maintenance_orders: 1 });
    const header = screen.getByRole("button", { name: /^Operations/ });
    expect(header.textContent).toContain("3");
  });

  it("shows no category badge when the category has no pending work", () => {
    renderNav("overview", { guest_requests: 3 });
    const header = screen.getByRole("button", { name: /^Operations/ });
    expect(header.querySelectorAll(".sn-count")).toHaveLength(0);
  });
});

describe("Housekeeping overview boundaries", () => {
  it("shows room-readiness activity instead of linking to forbidden reservations", () => {
    const dashboard = readFileSync(resolve(process.cwd(), "components/manager/manager-dashboard-client.tsx"), "utf8");

    expect(dashboard).toContain('allowed.includes("reservations")?<article className="panel arrivals"');
    expect(dashboard).toContain("Room readiness activity");
    expect(dashboard).toContain("onClick={openRooms}>View rooms");
    expect(dashboard).toContain('onOpenRack("board", "arrivals")');
  });
});
