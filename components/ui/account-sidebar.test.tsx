// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Home } from "lucide-react";
import { AccountSidebar } from "./account-sidebar";

const groups = [
  { id: "workspace", label: "Workspace", items: [{ section: "overview", label: "Dashboard", icon: Home }] },
  { id: "operations", label: "Operations", items: [
    { section: "hotel_operations", label: "Hotel Operations", icon: Home },
    { section: "approvals", label: "Approvals", icon: Home },
  ] },
];

const key = "haven:nav:v1:maintenance:one";
function sidebar(section = "overview", userId = "one", onSelect = vi.fn()) {
  return <AccountSidebar id="staff-navigation" userId={userId} role="maintenance" roleLabel="Maintenance"
    groups={groups} section={section} onSelect={onSelect} mobile={false} onClose={() => {}} onSearch={() => {}} />;
}
afterEach(() => { cleanup(); localStorage.clear(); });

describe("account navigation", () => {
  it("keeps submenu rows mounted when the active page changes", () => {
    const { rerender } = render(sidebar("hotel_operations"));
    const first = screen.getByTitle("Hotel Operations");
    const next = screen.getByTitle("Approvals");
    fireEvent.click(next);
    rerender(sidebar("approvals"));
    expect(screen.getByTitle("Hotel Operations")).toBe(first);
    expect(screen.getByTitle("Approvals")).toBe(next);
    expect(next.getAttribute("aria-current")).toBe("page");
    expect(first.hasAttribute("aria-current")).toBe(false);
  });

  it("ignores a saved shortcut to a page that is gone or not allowed, scopes settings by user and restores the rail", () => {
    localStorage.setItem(key, JSON.stringify({ layout: "compact", pins: ["transport_services", "approvals"], recent: ["transport_services"] }));
    const { rerender } = render(sidebar());
    expect(screen.getByRole("navigation", { name: "Sections" })).toBeTruthy();
    rerender(sidebar("overview", "two"));
    expect(screen.getByRole("navigation", { name: "Modules" })).toBeTruthy();
    localStorage.setItem(key, JSON.stringify({ layout: "expanded", pins: ["transport_services", "approvals"], recent: ["transport_services"] }));
    rerender(sidebar());
    expect(screen.getAllByTitle("Approvals")).toHaveLength(1);
    fireEvent.click(screen.getByText("Recent"));
    expect(screen.getByText("No recent pages yet.")).toBeTruthy();
    expect(screen.queryByText("transport_services")).toBeNull();
    fireEvent.click(screen.getByText("Pinned"));
    expect(screen.getAllByTitle("Approvals")).toHaveLength(1);
  });

  it("closes the temporary menu on selection without changing the saved mode", () => {
    localStorage.setItem(key, JSON.stringify({ layout: "auto" }));
    const select = vi.fn();
    render(sidebar("hotel_operations", "one", select));
    const drawer = screen.getByLabelText("Maintenance navigation");
    fireEvent.click(screen.getByTitle("Show menu"));
    expect(drawer.dataset.open).toBe("true");
    fireEvent.click(screen.getByTitle("Approvals"));
    expect(select).toHaveBeenCalledWith("approvals");
    expect(drawer.dataset.open).toBeUndefined();
    expect(JSON.parse(localStorage.getItem(key) ?? "{}")).toMatchObject({ layout: "auto", recent: ["approvals"] });
  });

  it("keeps the workspace in place by changing only the overlay, including on Escape", () => {
    localStorage.setItem(key, JSON.stringify({ layout: "auto" }));
    render(sidebar("hotel_operations"));
    const menu = screen.getByLabelText("Maintenance navigation");
    const trigger = screen.getByTitle("Show menu");
    const row = screen.getByTitle("Hotel Operations");
    fireEvent.click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(menu.hasAttribute("data-open")).toBe(false);
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(trigger);
    expect(screen.getByTitle("Hotel Operations")).toBe(row);
  });

  it("shows one row for pages that share an entry, and opens it for shortcuts saved before they did", () => {
    localStorage.setItem(key, JSON.stringify({ pins: ["approvals", "hotel_operations"], recent: ["approvals"] }));
    const select = vi.fn();
    const families = [{ main: "hotel_operations", label: "Operations & Approvals", tabs: [["hotel_operations", "Operations"], ["approvals", "Approvals"]] }] as const;
    render(<AccountSidebar id="staff-navigation" userId="one" role="maintenance" roleLabel="Maintenance" groups={groups} families={families}
      section="approvals" onSelect={select} mobile={false} onClose={() => {}} onSearch={() => {}} badges={{ hotel_operations: 3 }} />);
    const row = screen.getByTitle("Operations & Approvals: Operations, Approvals");
    expect(row.getAttribute("aria-current")).toBe("page");
    expect(row.textContent).toContain("3");
    expect(screen.queryByTitle("Approvals")).toBeNull();
    fireEvent.click(row);
    expect(select).toHaveBeenCalledWith("hotel_operations");
    expect(screen.getByRole("button", { name: /^All pages/ }).textContent).toBe("All pages2");

    fireEvent.click(screen.getByRole("button", { name: /^All pages/ }));
    fireEvent.click(screen.getByLabelText("Unpin Operations & Approvals"));
    expect(JSON.parse(localStorage.getItem(key) ?? "{}").pins).toEqual([]);
  });

  it("lets users pin a destination from All pages without navigating", () => {
    const select = vi.fn();
    render(sidebar("overview", "one", select));
    fireEvent.click(screen.getByText("All pages"));
    fireEvent.click(screen.getByText("Operations"));
    fireEvent.click(screen.getByLabelText("Pin Approvals"));
    fireEvent.click(screen.getByText("My shortcuts"));
    const nav = within(screen.getByRole("navigation", { name: "Modules" }));
    expect(nav.getAllByTitle("Approvals")).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem(key) ?? "{}").pins[0]).toBe("approvals");
    expect(select).not.toHaveBeenCalled();
  });
});
