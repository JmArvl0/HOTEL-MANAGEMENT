// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { RolesView } from "./role-explorer";

afterEach(cleanup);

const catalogue = {
  admin: ["Shared", "User governance"], owner: ["Shared", "Executive oversight"],
  manager: ["Shared", "Approvals"], front_desk: ["Own requests"], accounting: ["Retired role"],
};

describe("Role comparison desk", () => {
  it("opens the selected profile role, filters individual and shared entries and opens a scoped directory", () => {
    const openDirectory = vi.fn();
    render(<RolesView data={catalogue} startRole="front_desk" openDirectory={openDirectory} />);
    expect(screen.getByRole("button", { name: "Selected role" }).textContent).toContain("Front Desk");
    fireEvent.click(screen.getByRole("button", { name: "View Front Desk accounts" }));
    expect(openDirectory).toHaveBeenCalledWith({ role: "front_desk" });
    fireEvent.click(within(screen.getByRole("group", { name: "Choose a role" })).getByRole("button", { name: "Manager" }));
    expect(screen.getAllByText("Shared")).toHaveLength(1);
    const search = screen.getByRole("searchbox");
    fireEvent.change(search, { target: { value: "APPROV" } });
    expect(screen.getByText("Approvals")).toBeTruthy();
    expect(screen.queryByText("Shared")).toBeNull();
    expect(screen.queryByText("User governance")).toBeNull();
    fireEvent.change(search, { target: { value: "none" } });
    expect(screen.getByText("No matching capabilities")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    fireEvent.click(screen.getByRole("button", { name: "Swap roles" }));
    expect(screen.getByRole("button", { name: "Compare with" }).textContent).toContain("Manager");
  });

  it("keeps Owner account links scoped to protected roles and displays actual principles", async () => {
    render(<RolesView data={catalogue} principles={["Executive oversight", "No bypass"]} openDirectory={vi.fn()} />);
    expect(screen.getByRole("button", { name: "View Owner accounts" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "View System Administrator accounts" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Owner authority" }));
    const modal = await screen.findByRole("dialog");
    expect(within(modal).getByText("No bypass")).toBeTruthy();
    fireEvent.click(within(modal).getByRole("button", { name: "Done" }));
    fireEvent.click(screen.getByRole("button", { name: "Front Desk" }));
    expect(screen.queryByRole("button", { name: "View Front Desk accounts" })).toBeNull();
  });

  it("handles retired roles, invalid start roles and one-role catalogues", () => {
    render(<RolesView data={{ accounting: catalogue.accounting }} startRole="missing" />);
    expect(screen.queryByRole("button", { name: "Swap roles" })).toBeNull();
    expect(screen.getByText(/refunds/i)).toBeTruthy();
    expect(screen.queryByRole("searchbox")).toBeNull();
  });
});
