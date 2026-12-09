// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import HousekeepingPrototype from "./housekeeping-prototype";

afterEach(cleanup);

const account = () => screen.getByRole("combobox", { name: "Preview as" });
const queue = () => screen.getByRole("region", { name: /Shared room queue/ });

describe("housekeeping readiness prototype", () => {
  it("shares a passed inspection with Front Desk without giving Front Desk the release action", () => {
    render(<HousekeepingPrototype />);
    expect(within(screen.getByRole("region", { name: "Selected room handoff" })).getByRole("heading", { name: "Room 205" })).toBeTruthy();
    fireEvent.click(within(queue()).getByRole("button", { name: /Room 205/ }));
    expect(screen.getByRole("heading", { name: "Inspection is the release gate" })).toBeTruthy();
    expect(screen.getByText("Pass to release the room, or fail to request reclean.")).toBeTruthy();
    expect(within(screen.getByRole("region", { name: "Next arrival" })).getByText("2h 15m remaining")).toBeTruthy();
    const progress = screen.getByRole("list", { name: "Room turnover progress" });
    expect(within(progress).getByText("Inspection").closest("li")?.getAttribute("aria-current")).toBe("step");
    expect(within(progress).getByText("Ready").closest("li")?.getAttribute("data-state")).toBe("pending");
    fireEvent.click(screen.getByRole("button", { name: /Pass inspection/ }));
    fireEvent.change(account(), { target: { value: "front_desk" } });
    expect(screen.getByRole("region", { name: "Room readiness: Ready for arrival. Clean · Available" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Ready for Front Desk" })).toBeTruthy();
    expect(within(screen.getByRole("region", { name: "Next arrival" })).getByText("2h 15m remaining")).toBeTruthy();
    expect(screen.getByText(/Complete the reservation's remaining readiness/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Pass inspection/ })).toBeNull();
    expect(within(screen.getByRole("list", { name: "Room turnover progress" })).getByText("Ready").closest("li")?.getAttribute("data-state")).toBe("done");
  });

  it("leaves a repaired room with Housekeeping cleanup and inspection", () => {
    render(<HousekeepingPrototype />);
    fireEvent.change(account(), { target: { value: "maintenance" } });
    fireEvent.click(within(queue()).getByRole("button", { name: /Room 417/ }));
    fireEvent.click(screen.getByRole("button", { name: /Preview repair resolution/ }));
    expect(within(screen.getByRole("region", { name: "Selected room handoff" })).getByText("Cleanup needed")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Room readiness: Cleanup required. Dirty · Vacant" })).toBeTruthy();
    fireEvent.change(account(), { target: { value: "housekeeping" } });
    expect(screen.getByRole("button", { name: /Claim task/ })).toBeTruthy();
  });

  it("requires a reclean reason and keeps the room out of the ready pool", () => {
    render(<HousekeepingPrototype />);
    fireEvent.click(within(queue()).getByRole("button", { name: /Room 205/ }));
    fireEvent.click(screen.getByRole("button", { name: /Fail \/ reclean/ }));
    expect(screen.getByRole("button", { name: "Record failed inspection" }).hasAttribute("disabled")).toBe(true);
    fireEvent.change(screen.getByRole("textbox", { name: "Reason for reclean" }), { target: { value: "Bathroom floor needs another clean" } });
    fireEvent.click(screen.getByRole("button", { name: "Record failed inspection" }));
    expect(screen.getByRole("heading", { name: "Reclean before release" })).toBeTruthy();
    expect(screen.getAllByText("Bathroom floor needs another clean").length).toBeGreaterThan(0);
  });
});
