// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import HotelOperationsPrototype from "./hotel-operations-prototype";

afterEach(cleanup);

describe("hotel operations prototype", () => {
  it("keeps departmental records and source context within the selected staff account", () => {
    render(<HotelOperationsPrototype />);
    const account = screen.getByRole("combobox", { name: "Preview account" });
    const list = screen.getByRole("region", { name: "Shift work list" });
    expect(within(list).getByText("Confirm arrival readiness")).toBeTruthy();
    expect(screen.queryByText("Explain a closed drawer variance")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Preview Bookings/ }));
    expect(screen.getByText(/Bookings owns the reservation/)).toBeTruthy();

    fireEvent.change(account, { target: { value: "manager" } });
    expect(within(list).getByText("Explain a closed drawer variance")).toBeTruthy();
    expect(screen.getByText("Review a possible duplicate guest")).toBeTruthy();
    expect(screen.queryByText(/Bookings owns the reservation/)).toBeNull();
    expect(screen.getByText("DECISION BRIEF")).toBeTruthy();
    expect(screen.queryByRole("option", { name: "Accounting" })).toBeNull();

    fireEvent.change(account, { target: { value: "housekeeping" } });
    expect(screen.queryByText("Explain a closed drawer variance")).toBeNull();
  });

  it("filters by account authority, queue, and search without inventing cross-module actions", () => {
    render(<HotelOperationsPrototype />);
    fireEvent.change(screen.getByRole("combobox", { name: "Preview account" }), { target: { value: "housekeeping" } });
    const list = screen.getByRole("region", { name: "Shift work list" });
    expect(within(list).getByText("Inspect a finished turnover")).toBeTruthy();
    expect(within(list).getByText("Deliver an approved guest request")).toBeTruthy();
    expect(within(list).queryByText("Diagnose a blocked room")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Waiting on teams/ }));
    expect(within(list).getByText("Follow up on a room restriction")).toBeTruthy();
    expect(within(list).queryByText("Inspect a finished turnover")).toBeNull();

    fireEvent.change(screen.getByRole("searchbox", { name: "Search shift work" }), { target: { value: "no matching room" } });
    expect(within(list).getByText("No items match")).toBeTruthy();
    fireEvent.click(within(list).getByRole("button", { name: "Clear filters" }));
    expect(within(list).getByText("Inspect a finished turnover")).toBeTruthy();
  });
});
