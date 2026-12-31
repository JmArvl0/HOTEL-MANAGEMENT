// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { StaffChangeRequests } from "@/components/manager/staff-change-requests";
import { changeRates } from "@/lib/change-stay";
import type { RecordItem } from "@/lib/types";
import { StayComparison } from "./stay-change";

afterEach(cleanup);

describe("Reservation change comparison", () => {
  it("distinguishes shared and changed nights across months without charging the checkout date", () => {
    const { container } = render(<StayComparison current={{
      roomType: "King", checkIn: "2027-01-29", checkOut: "2027-02-01",
    }} requested={{
      roomType: "Twin", checkIn: "2027-01-30", checkOut: "2027-02-02",
      nightlyRates: changeRates([{ date: "2027-02-01", rate: "4100" }, { date: "2027-01-30", rate: null }]),
    }}/>);
    const day = (date: string) => container.querySelector<HTMLButtonElement>('[data-date="' + date + '"]')!;
    fireEvent.keyDown(screen.getByRole("button", { name: "Compare" }), { key: "ArrowRight" });
    expect(document.activeElement?.textContent).toBe("Calendar");
    expect(day("2027-01-29").getAttribute("aria-label")).toContain("Current stay");
    expect(day("2027-01-30").getAttribute("aria-label")).toContain("Both stays");
    expect(screen.queryByText(/₱/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Next month" }));
    expect(day("2027-02-01").getAttribute("aria-label")).toContain("Requested stay");
    expect(day("2027-02-02").disabled).toBe(true);
    expect(screen.getByText("Requested stay · ₱4,100")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Show Current stay, King/ }));
    expect(day("2027-01-29").getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByText(/₱/)).toBeNull();
  });

  it("shows original terms for an executed change without substituting the later booking", async () => {
    const request = {
      id: "amend", status: "executed", reason: "Late flight",
      original_room_type: "Twin", original_check_in: "2027-01-12", original_check_out: "2027-01-14",
      requested_room_type: "King", requested_check_in: "2027-01-13", requested_check_out: "2027-01-15",
      created_at: "2027-01-02T09:00:00Z", reviewed_at: "2027-01-03T10:00:00Z",
      calculated_total: 8300, payment_difference: 0,
    };
    const reservation = { id: "stay", room_type: "Another room" };
    render(<StaffChangeRequests requests={[request]} reservation={reservation}/>);
    fireEvent.click(screen.getByText("Updated"));
    expect(await screen.findByText("Twin")).toBeTruthy();
    expect(screen.queryByText("Another room")).toBeNull();
    expect(screen.getByText("No change")).toBeTruthy();
    expect(screen.getByText("Late flight")).toBeTruthy();
    const events = within(screen.getByRole("region", { name: "Change timeline" })).getAllByRole("listitem");
    expect(events.map(event => event.textContent)).toEqual([expect.stringContaining("Submitted"), expect.stringContaining("Approved"), "Booking updated"]);
    expect(screen.queryByRole("button", { name: "Apply changes" })).toBeNull();
  });

  it("does not invent historical terms or a free rate when a legacy change lacks a quote", async () => {
    const request: RecordItem = { id: "legacy", status: "rejected", requested_room_type: "Suite", reason: "Change type" };
    render(<StaffChangeRequests requests={[request]} reservation={{ id: "stay", room_type: "King" }}/>);
    fireEvent.click(screen.getByText("Declined"));
    expect(await screen.findByText("Change type")).toBeTruthy();
    expect(screen.queryByText("King")).toBeNull();
    expect(screen.queryByText(/₱/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Calendar" })).toBeNull();
  });
});
