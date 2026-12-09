// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import GuestRequestsPrototype from "./guest-requests-prototype";

afterEach(cleanup);

const queue = () => screen.getByRole("region", { name: "Request Queue" });

describe("guest requests prototype pagination", () => {
  it("shows four requests per page and navigates to the remaining requests", () => {
    render(<GuestRequestsPrototype />);
    expect(within(queue()).getByText("Page 1 of 2")).toBeTruthy();
    expect(within(queue()).getByRole("button", { name: /Elena Cruz/ })).toBeTruthy();
    expect(within(queue()).queryByRole("button", { name: /Isabel Flores/ })).toBeNull();

    fireEvent.click(within(queue()).getByRole("button", { name: "Next page of submissions" }));
    expect(within(queue()).getByText("Page 2 of 2")).toBeTruthy();
    expect(within(queue()).getByRole("button", { name: /Isabel Flores/ })).toBeTruthy();
    expect(within(queue()).queryByRole("button", { name: /Elena Cruz/ })).toBeNull();
  });

  it("returns to the first page when search changes", () => {
    render(<GuestRequestsPrototype />);
    fireEvent.click(within(queue()).getByRole("button", { name: "Next page of submissions" }));
    fireEvent.change(within(queue()).getByRole("searchbox", { name: "Search guest requests" }), { target: { value: "Elena" } });
    expect(within(queue()).getByRole("button", { name: /Elena Cruz/ })).toBeTruthy();
    expect(within(queue()).getByText("Showing 1 of 1 submissions")).toBeTruthy();
  });

  it("keeps the selected request on its page when returning from detail", () => {
    render(<GuestRequestsPrototype />);
    fireEvent.click(within(queue()).getByRole("button", { name: "Next page of submissions" }));
    fireEvent.click(within(queue()).getByRole("button", { name: /Isabel Flores/ }));
    expect(screen.getByRole("heading", { name: "Isabel Flores" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "All requests" }));
    expect(within(queue()).getByText("Page 2 of 2")).toBeTruthy();
    expect(within(queue()).getByRole("button", { name: /Isabel Flores/ })).toBeTruthy();
  });
});
