// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import NotFound from "./not-found";
import CustomerNotFound from "./(booking)/(customer)/not-found";
import NotificationsPage from "./(booking)/(customer)/account/notifications/page";

vi.mock("@/lib/customer-auth", () => ({ requireCustomerSession: async () => ({ user: { id: "g" } }) }));
vi.mock("@/lib/notifications", () => ({ getCustomerNotifications: async () => [{ id: "n", title: "Reservation confirmed", detail: "HVN-1", href: "/", createdAt: "2026-12-24T07:00:00Z" }] }));
afterEach(() => cleanup());

it("a wrong link never says a reservation is missing", () => {
  render(<NotFound />);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Page not found");
  expect(screen.queryByText(/reservation not found/i)).toBeNull();
  expect(screen.getByRole("link", { name: "Go to Home" }).getAttribute("href")).toBe("/");
});

it("a missing booking inside the account leads back to My reservations", () => {
  render(<CustomerNotFound />);
  expect(screen.getByRole("link", { name: "My reservations" }).getAttribute("href")).toBe("/my-reservations");
});

it("notifications use hotel time on any server", async () => {
  render(await NotificationsPage());
  expect(screen.getByText(/Dec 24, 2026/).textContent).toMatch(/3:00\s?PM/i);
});
