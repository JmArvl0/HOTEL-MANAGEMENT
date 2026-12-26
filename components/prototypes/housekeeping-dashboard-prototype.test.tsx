// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import HousekeepingDashboardPrototype from "./housekeeping-dashboard-prototype";

afterEach(cleanup);

const detail = () => screen.getByRole("region", { name: "Selected room handoff" });

describe("housekeeping dashboard prototype", () => {
  it("moves a turnover through cleaning and inspection before counting it ready", () => {
    render(<HousekeepingDashboardPrototype />);
    expect(within(detail()).getByRole("heading", { name: "Room 402" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Start cleaning" }));
    expect(within(detail()).getByText("Cleaning")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Finish cleaning" }));
    expect(within(detail()).getByText("Inspect now")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Pass inspection" }));
    expect(within(detail()).getByText("Room is ready for Front Desk.")).toBeTruthy();
    expect(screen.getByText("2 sample rooms ready for Front Desk")).toBeTruthy();
  });

  it("requires an inspection failure reason and keeps stayover service out of room readiness", () => {
    render(<HousekeepingDashboardPrototype />);
    fireEvent.click(screen.getByRole("button", { name: /Awaiting inspection/ }));
    expect(within(detail()).getByRole("heading", { name: "Room 317" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Needs reclean" }));
    const request = screen.getByRole("button", { name: "Request reclean" });
    expect(request.hasAttribute("disabled")).toBe(true);
    fireEvent.change(screen.getByRole("textbox", { name: "Reason for reclean" }), { target: { value: "Bathroom mirror needs wiping" } });
    fireEvent.click(request);
    expect(within(detail()).getByText("Reclean")).toBeTruthy();
    expect(screen.getByText("1 sample room ready for Front Desk")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "My work" }));
    fireEvent.click(within(screen.getByRole("region", { name: /Room queue/ })).getByRole("button", { name: /Room 212/ }));
    fireEvent.click(screen.getByRole("button", { name: "Start service" }));
    fireEvent.click(screen.getByRole("button", { name: "Complete service" }));
    expect(within(detail()).getByText("Guest service is complete.")).toBeTruthy();
    expect(screen.getByText("1 sample room ready for Front Desk")).toBeTruthy();
  });
});
