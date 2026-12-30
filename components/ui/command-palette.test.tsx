// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NAV_ITEMS, staffSections } from "@/config/role-navigation";
import { CommandPalette, type CommandItem } from "./command-palette";
import { availablePins, pinnable } from "./command-palette-items";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const commands = (): CommandItem[] => [
  { id: "overview", label: "My Stay", category: "Navigation", hint: "Your next steps", onSelect: vi.fn() },
  { id: "reservations", label: "My Reservations", category: "Navigation", keywords: ["bookings"], onSelect: vi.fn() },
  { id: "notifications", label: "Notifications", category: "Actions", onSelect: vi.fn() },
  { id: "signout", label: "Sign Out", category: "Actions", onSelect: vi.fn() },
];
const booking: CommandItem = {
  id: "stay-private", category: "Reservations", label: "Señor López", hint: "HV-205 · Room 405",
  details: { status: "In house", rows: [["Booking", "HV-205"], ["Room", "405"], ["Balance due", "₱850"]] },
  onSelect: vi.fn(),
};
const search = () => screen.getByRole("combobox", { name: "Search workspace" });
const button = (name: string) => screen.getByRole("button", { name });
const find = (value: string) => fireEvent.change(search(), { target: { value } });

describe("Command palette", () => {
  it("previews a desktop selection before invoking its existing action once", () => {
    const items = commands();
    const close = vi.fn();
    render(<CommandPalette isOpen onClose={close} items={items} />);
    fireEvent.click(screen.getByRole("option", { name: "My Reservations" }));
    expect(screen.getByRole("complementary", { name: "Preview" }).textContent).toContain("My Reservations");
    expect(items[1].onSelect).not.toHaveBeenCalled();
    fireEvent.click(button("Open page"));
    expect(items[1].onSelect).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledOnce();
  });

  it("changes to one-tap Quick on small screens without losing the query", () => {
    let narrow = false;
    const listeners = new Set<() => void>();
    vi.stubGlobal("matchMedia", (q: string) => ({
      matches: narrow && q === "(max-width: 700px)",
      addEventListener: (_: string, fn: () => void) => listeners.add(fn),
      removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
    }));
    const items = commands();
    render(<CommandPalette isOpen onClose={vi.fn()} items={items} />);
    find("bookings");
    expect(screen.getByRole("complementary")).toBeTruthy();
    act(() => {
      narrow = true;
      for (const listener of listeners) listener();
    });
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(screen.getByDisplayValue("bookings")).toBeTruthy();
    fireEvent.click(screen.getByRole("option"));
    expect(items[1].onSelect).toHaveBeenCalledOnce();
  });

  it("does not show bookings until typed, supports folded text, room and reference, and resets filters", () => {
    render(<CommandPalette isOpen onClose={vi.fn()} items={[...commands(), booking]} />);
    expect(screen.queryByText(booking.label)).toBeNull();
    fireEvent.click(button("Bookings"));
    expect(screen.queryByRole("option")).toBeNull();
    expect(screen.getByText("Find a booking")).toBeTruthy();
    for (const query of ["Lopez 405", "hv205", "room 405"]) {
      find(query);
      expect(screen.getByRole("option", { name: /López/ })).toBeTruthy();
      expect(screen.getByText("₱850")).toBeTruthy();
    }
    find("nobody");
    fireEvent.click(button("Reset search"));
    expect(screen.queryByText(booking.label)).toBeNull();
    expect(screen.getByRole("option", { name: /My Stay/ })).toBeTruthy();
  });

  it("follows keyboard selection, skips composing text and handles Escape only once", () => {
    const items = commands();
    const close = vi.fn();
    render(<CommandPalette isOpen onClose={close} items={items} />);
    fireEvent.click(button("Pages"));
    fireEvent.keyDown(search(), { key: "ArrowUp" });
    const selected = screen.getByRole("option", { selected: true });
    expect(selected.textContent).toBe("My Reservations");
    expect(search().getAttribute("aria-activedescendant")).toBe(selected.id);
    fireEvent.keyDown(search(), { key: "Enter", isComposing: true });
    expect(close).not.toHaveBeenCalled();
    fireEvent.keyDown(search(), { key: "Enter" });
    expect(items[1].onSelect).toHaveBeenCalledOnce();
    fireEvent.keyDown(search(), { key: "Escape" });
    expect(close).toHaveBeenCalledTimes(2);
  });

  it("persists shortcut IDs only and respects changes in account, role and menu", () => {
    const items = [...commands(), booking];
    const view = (pinScope: string, list = items) => <CommandPalette isOpen items={list} pinScope={pinScope} onClose={vi.fn()} />;
    const { rerender } = render(view("guest:1"));
    fireEvent.click(button("Edit pins"));
    const editor = within(screen.getByRole("dialog", { name: "Edit pins" }));
    expect(editor.queryByText("Sign Out")).toBeNull();
    expect(editor.queryByText(booking.label)).toBeNull();
    fireEvent.click(editor.getByRole("button", { name: "My Stay" }));
    fireEvent.click(editor.getByRole("button", { name: "Notifications" }));
    fireEvent.click(editor.getByRole("button", { name: "Save pins" }));
    const pinned = () => within(screen.getByRole("group", { name: "Pinned" })).getAllByRole("option").map(row => row.textContent);
    expect(pinned()).toEqual(["Notifications"]);
    expect(localStorage.length).toBe(1);
    expect(JSON.parse(localStorage.getItem(localStorage.key(0)!)!)).toEqual(["notifications"]);
    rerender(view("guest:2"));
    expect(pinned()[0]).toContain("My Stay");
    rerender(view("manager:1"));
    expect(pinned()[0]).toContain("My Stay");
    rerender(view("guest:1"));
    expect(pinned()).toEqual(["Notifications"]);
    rerender(view("guest:1", items.filter(item => item.id !== "notifications")));
    expect(screen.queryByText("Notifications")).toBeNull();
  });

  it("never turns untrusted persistence into booking or sign-out shortcuts", () => {
    localStorage.setItem("haven.command-pins.v1.guest:1", JSON.stringify([booking.id, "signout", "missing", "overview", "overview"]));
    render(<CommandPalette isOpen items={[...commands(), booking]} pinScope="guest:1" onClose={vi.fn()} />);
    expect(within(screen.getByRole("group", { name: "Pinned" })).getAllByRole("option")).toHaveLength(1);
    expect(screen.queryByText(booking.label)).toBeNull();
  });

  it.each([
    ["manager", "nav-hotel_operations"],
    ["front_desk", "nav-reservations"],
    ["housekeeping", "nav-housekeeping_tasks"],
    ["maintenance", "nav-maintenance_orders"],
  ] as const)("only offers current %s destinations, including after a permission change", (role, first) => {
    const allowed = staffSections(role);
    const items = NAV_ITEMS.filter(item => allowed.includes(item.section) &&
      (!item.hidden || (item.section === "rooms" && role === "housekeeping")))
      .map<CommandItem>(item => ({
        label: item.label, id: "nav-" + item.section, category: "Navigation", onSelect: vi.fn(),
      }));
    expect(items.every(pinnable)).toBe(true);
    const scope = role + ":test";
    expect(availablePins(items, null, scope)[0]).toEqual(first);
    const saved = ["nav-users", "nav-financial", "nav-ai", first];
    expect(availablePins(items, saved, scope)).toEqual([first]);
    expect(availablePins(items.filter(item => item.id !== first), saved, scope)).not.toContain(first);
  });

  it.each([["admin", "action-create-staff"], ["owner", "nav-operations"]])(
    "selects defaults for %s and excludes sign-out and unrecognized shortcuts", (role, first) => {
      const items = ["arbitrary", "action-signout", "nav-overview", first].map<CommandItem>(id => ({
        id, label: id, category: id.startsWith("nav-") ? "Navigation" : "Actions", onSelect: vi.fn(),
      }));
      expect(availablePins(items, ["action-signout", "arbitrary"], role + ":test")).toEqual([first]);
    });

  it("keeps search available if storage is unavailable and preserves the query on cancel", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw Error("Storage blocked"); });
    render(<CommandPalette isOpen items={commands()} pinScope="guest:1" onClose={vi.fn()} />);
    find("my");
    fireEvent.click(button("Edit pins"));
    fireEvent.keyDown(screen.getByRole("dialog", { name: "Edit pins" }), { key: "Escape" });
    expect(screen.getByDisplayValue("my")).toBeTruthy();
    fireEvent.click(button("Edit pins"));
    fireEvent.click(button("Save pins"));
    expect(screen.getByRole("status").textContent).toContain("until you close");
  });

  it("requires confirmation before signing out", () => {
    const items = commands();
    render(<CommandPalette isOpen onClose={vi.fn()} items={items} />);
    find("sign out");
    fireEvent.keyDown(search(), { key: "Enter" });
    expect(items[3].onSelect).not.toHaveBeenCalled();
    const confirm = within(screen.getByRole("dialog", { name: "Sign out?" }));
    fireEvent.click(confirm.getByRole("button", { name: "Sign out" }));
    expect(items[3].onSelect).toHaveBeenCalledOnce();
  });
});
