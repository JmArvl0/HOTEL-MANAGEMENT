// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ExceptionIntake } from "./exception-intake";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function open(status = "checked_in", checkoutOnly = false, balance = 300, result = () => Response.json({ data: { id: "approval-1" } })) {
  const onClose = vi.fn();
  const onSent = vi.fn();
  const submit = vi.fn<(url: string, init: RequestInit) => Response>(result);
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url === "/api/resources/rooms") return Response.json({ data: [{ type: "Garden Twin" }, { type: "Deluxe" }] });
    return submit(url, init);
  });
  render(<ExceptionIntake reservation={{
    id: "stay-1", guest_name: "Ana Cruz", confirmation_number: "HV-101", room_type: "Garden Twin",
    check_in: "2026-12-26", check_out: "2026-12-28", status,
  }} checkoutOnly={checkoutOnly} balance={balance} onClose={onClose} onSent={onSent} />);
  return { submit, onClose, onSent };
}
const change = (element: HTMLElement, value: string) => fireEvent.change(element, { target: { value } });
const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
const select = (type: string) => change(screen.getByRole("combobox", { name: "Request" }), type);
const explain = () => change(screen.getByRole("textbox", { name: "Reason" }), "  Guest requested a change.  ");

describe("Front Desk exception requests", () => {
  it("reviews the unpaid balance and preserves the payment arrangement on edit before sending once", async () => {
    const { submit, onSent } = open("checked_in", true, 300.05);
    expect(screen.queryByRole("combobox")).toBeNull();
    explain();
    expect(button("Review request").disabled).toBe(true);
    change(screen.getByLabelText("Payment arrangement"), "Company invoice");
    fireEvent.click(button("Review request"));
    expect(screen.getByText(/₱300.05 stays on the folio/)).toBeTruthy();
    expect(submit).not.toHaveBeenCalled();
    fireEvent.click(button("Edit"));
    expect(screen.getByDisplayValue("Company invoice")).toBeTruthy();
    fireEvent.click(button("Review request"));
    fireEvent.click(button("Send to Manager"));
    await waitFor(() => expect(onSent).toHaveBeenCalledTimes(1));
    expect(submit).toHaveBeenCalledTimes(1);
    const [url, init] = submit.mock.calls[0];
    expect(url).toBe("/api/manager/approvals");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({
      type: "checkout_exception", severity: "high", department: "front_desk",
      relatedEntityType: "reservation", relatedEntityId: "stay-1", reservationId: "stay-1",
      reason: "Guest requested a change.", requestedAction: { arrangement: "Company invoice" },
    });
  });

  it("only proposes a new type and reason for a mid-stay upgrade and leaves pricing to the server", async () => {
    const { submit, onSent } = open("checked_in", false, 0);
    expect(screen.queryByRole("option", { name: /Checkout with|Refund exception|Change dates/ })).toBeNull();
    select("room_upgrade");
    const type = await screen.findByRole("combobox", { name: "Requested room type" });
    expect(screen.queryByRole("option", { name: "Garden Twin" })).toBeNull();
    change(type, "Deluxe");
    change(screen.getByRole("combobox", { name: /Why change rooms/ }), "guest_larger_room");
    explain();
    fireEvent.click(button("Review request"));
    expect(screen.getByText(/must agree to any additional charge/)).toBeTruthy();
    fireEvent.click(button("Send to Manager"));
    await waitFor(() => expect(onSent).toHaveBeenCalledTimes(1));
    expect(JSON.parse(String(submit.mock.calls[0][1].body)).requestedAction)
      .toEqual({ requestedRoomType: "Deluxe", reasonCode: "guest_larger_room" });
  });

  it("prevents unchanged dates and preserves an amendment while the user cancels discard", async () => {
    const { onClose } = open("confirmed");
    expect(screen.queryByRole("option", { name: /Stay extension|Room upgrade|Checkout with/ })).toBeNull();
    select("reservation_modification");
    await screen.findByRole("combobox", { name: "Requested room type" });
    explain();
    expect(button("Review request").disabled).toBe(true);
    change(screen.getByLabelText("New checkout"), "2026-12-30");
    fireEvent.click(button("Cancel"));
    fireEvent.click(button("Keep editing"));
    expect(screen.getByDisplayValue("2026-12-30")).toBeTruthy();
    expect(button("Review request").disabled).toBe(false);
    fireEvent.click(button("Cancel"));
    fireEvent.click(button("Discard"));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("rejects an extension that does not add a night and sends just the requested checkout", async () => {
    const { submit, onSent } = open();
    select("stay_extension");
    explain();
    change(screen.getByLabelText("New checkout"), "2026-12-28");
    expect(button("Review request").disabled).toBe(true);
    change(screen.getByLabelText("New checkout"), "2026-12-29");
    fireEvent.click(button("Review request"));
    fireEvent.click(button("Send to Manager"));
    await waitFor(() => expect(onSent).toHaveBeenCalledOnce());
    expect(JSON.parse(String(submit.mock.calls[0][1].body)).requestedAction).toEqual({ requestedCheckOut: "2026-12-29" });
  });

  it("validates cents and blocks a second submission if the result is unknown", async () => {
    const { submit, onSent, onClose } = open("no_show", false, 0, () => Response.json({}, { status: 503 }));
    select("refund_exception");
    explain();
    const amount = screen.getByLabelText(/Refund amount/);
    change(amount, "600.005");
    expect(button("Review request").disabled).toBe(true);
    change(amount, "600.05");
    fireEvent.click(button("Review request"));
    fireEvent.click(button("Send to Manager"));
    expect(await screen.findByText(/could not be confirmed/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Send to Manager|Edit/ })).toBeNull();
    fireEvent.click(button("Close"));
    expect(onClose).toHaveBeenCalledOnce();
    expect(submit).toHaveBeenCalledOnce();
    expect(onSent).not.toHaveBeenCalled();
  });
});
