// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { MenuFamilies } from "@/config/menu-families";
import { PageTabs } from "./page-tabs";

type Page = "folios" | "cash" | "review" | "requests" | "types" | "escalations" | "reports";
const families: MenuFamilies<Page> = [
  { main: "folios", label: "Billing & Cash", tabs: [["folios", "Guest Folios"], ["cash", "Cash & Shifts"], ["review", "Drawer Review"]], paired: ["reports"] },
  { main: "requests", linked: ["types"], paired: ["escalations"] },
];
const names: Partial<Record<Page, string>> = { requests: "Guest Requests" };
const open = vi.fn();
const at = (page: Page) => <><input aria-label="Search" /><PageTabs families={families} page={page} nameOf={key => names[key]} onOpen={open} /></>;
const current = () => document.querySelector('[aria-current="page"]')?.textContent;
afterEach(() => { cleanup(); open.mockClear(); });

it("shows the pages of a menu entry, marks the open one and opens another", () => {
  render(at("cash"));
  expect(screen.getByRole("navigation", { name: "Billing & Cash pages" })).toBeTruthy();
  expect(screen.getAllByRole("button").map(tab => tab.textContent)).toEqual(["Guest Folios", "Cash & Shifts", "Drawer Review"]);
  expect(current()).toBe("Cash & Shifts");
  fireEvent.click(screen.getByRole("button", { name: "Drawer Review" }));
  expect(open).toHaveBeenLastCalledWith("review");
});

it("moves with the arrow keys, Home and End", () => {
  render(at("cash"));
  const tab = screen.getByRole("button", { name: "Cash & Shifts" });
  for (const [key, page] of [["ArrowRight", "review"], ["ArrowLeft", "folios"], ["Home", "folios"], ["End", "review"]]) {
    tab.focus();
    fireEvent.keyDown(tab, { key });
    expect(open, key).toHaveBeenLastCalledWith(page);
  }
});

it("uses the shared Glide indicator and keeps text labels available with icons", () => {
  const { rerender } = render(at("folios"));
  const first = screen.getByRole("button", { name: "Guest Folios" });
  expect(first.querySelector('svg[aria-hidden="true"]')).toBeTruthy();
  const marker = first.parentElement?.querySelector(':scope > span[aria-hidden="true"]');
  expect(marker).toBeTruthy();
  fireEvent.keyDown(first, { key: "ArrowLeft", altKey: true });
  expect(open).not.toHaveBeenCalled();
  rerender(at("cash"));
  expect(first.parentElement?.querySelector(":scope > span")).toBe(marker);
  expect(current()).toBe("Cash & Shifts");
});

it("keeps the entry's own tab marked on a page that switches by itself", () => {
  render(at("reports"));
  expect(current()).toBe("Guest Folios");
});

it("gives a page without a tab a way back, and shows nothing elsewhere", () => {
  const { rerender } = render(at("types"));
  fireEvent.click(screen.getByRole("button", { name: "Guest Requests" }));
  expect(open).toHaveBeenCalledWith("requests");
  for (const page of ["requests", "escalations"] as const) {
    rerender(at(page));
    expect(screen.queryByRole("navigation"), page).toBeNull();
  }
});

it("takes the focus a page change dropped, and never takes it from a field", () => {
  const { rerender } = render(at("folios"));
  expect(document.activeElement).toBe(document.body);
  rerender(at("review"));
  expect(document.activeElement?.textContent).toBe("Drawer Review");
  screen.getByRole("textbox").focus();
  rerender(at("cash"));
  expect(document.activeElement).toBe(screen.getByRole("textbox"));
});
