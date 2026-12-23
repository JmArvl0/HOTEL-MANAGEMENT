// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { BookingSearchForm } from "./booking-search-form";

afterEach(cleanup);
describe("Booking search", () => {
  it("moves checkout to the next calendar day when check-in moves forward", () => {
    render(<BookingSearchForm initial={{ checkIn: "2099-09-06", checkOut: "2099-09-08" }}/>);
    fireEvent.change(screen.getByLabelText("Check in"), { target: { value: "2099-09-30" } });
    const checkout = screen.getByLabelText("Check out") as HTMLInputElement;
    expect(checkout.value).toBe("2099-10-01");
    expect(checkout.min).toBe("2099-10-01");
  });
  it("rejects checkout on the arrival date with native form validation", () => {
    render(<BookingSearchForm initial={{ checkIn: "2099-09-06", checkOut: "2099-09-06" }}/>);
    expect((screen.getByLabelText("Check out") as HTMLInputElement).validity.rangeUnderflow).toBe(true);
    expect((screen.getByRole("form") as HTMLFormElement).noValidate).toBe(false);
  });
  it("submits native input edits after the guest count changes", () => {
    render(<BookingSearchForm compact initial={{ checkIn: "2099-09-06", checkOut: "2099-09-08", guests: 2 }} />);
    fireEvent.input(screen.getByLabelText("Check in"), { target: { value: "2099-09-10" } });
    fireEvent.input(screen.getByLabelText("Check out"), { target: { value: "2099-09-13" } });
    fireEvent.change(screen.getByLabelText("Guests"), { target: { value: "3" } });
    expect(Object.fromEntries(new FormData(screen.getByRole<HTMLFormElement>("form")))).toEqual({
      checkIn: "2099-09-10",
      checkOut: "2099-09-13",
      guests: "3",
    });
  });
  it("keeps repeated search forms uniquely labelled and preserves the selected room", () => {
    render(<><BookingSearchForm initial={{ roomType: "Ocean Suite" }}/><BookingSearchForm compact/></>);
    const inputs = screen.getAllByLabelText("Check in");
    expect(inputs[0].id).not.toBe(inputs[1].id);
    expect(document.querySelector<HTMLInputElement>('input[name="roomType"]')?.value).toBe("Ocean Suite");
    expect(screen.getAllByRole("button", { name: "Check availability" })).toHaveLength(2);
  });
  it("links to the several rooms page with the chosen dates", () => {
    render(<BookingSearchForm initial={{ checkIn: "2099-09-06", checkOut: "2099-09-08", guests: 5 }} />);
    expect(screen.getByRole("link", { name: "Book up to 4 rooms together" }).getAttribute("href")).toBe("/booking/several-rooms?checkIn=2099-09-06&checkOut=2099-09-08&guests=5");
    fireEvent.change(screen.getByLabelText("Check out"), { target: { value: "2099-09-10" } });
    expect(screen.getByRole("link", { name: "Book up to 4 rooms together" }).getAttribute("href")).toContain("checkOut=2099-09-10");
    expect(screen.queryByText(/One room per reservation/)).toBeNull();
  });
  it("asks for dates first when none are chosen", () => {
    render(<BookingSearchForm hero emptyDates />);
    expect(screen.queryByRole("link", { name: /rooms together/ })).toBeNull();
    expect(screen.getByText(/Choose your dates, then book up to 4 rooms together/)).toBeTruthy();
  });
  it("starts empty on the landing hero and reports intent once dates are picked", () => {
    const intents: Array<{ checkIn: string; checkOut: string; guests: number }> = [];
    render(<BookingSearchForm emptyDates onIntentChange={(value) => intents.push(value)} />);
    expect((screen.getByLabelText("Check in") as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("Check out") as HTMLInputElement).value).toBe("");
    fireEvent.change(screen.getByLabelText("Check in"), { target: { value: "2099-09-06" } });
    expect((screen.getByLabelText("Check out") as HTMLInputElement).value).toBe("2099-09-07");
    expect(intents.at(-1)).toEqual({ checkIn: "2099-09-06", checkOut: "2099-09-07", guests: 2 });
  });
  it("stays quiet while the fields match the searched stay", () => {
    render(<BookingSearchForm initial={{ checkIn: "2099-09-06", checkOut: "2099-09-08", guests: 2 }} searched={{ checkIn: "2099-09-06", checkOut: "2099-09-08", guests: 2 }} />);
    expect(screen.queryByText(/check availability again/)).toBeNull();
  });
  it("flags stale results when dates are edited without re-checking", () => {
    render(<BookingSearchForm initial={{ checkIn: "2099-09-06", checkOut: "2099-09-08", guests: 2 }} searched={{ checkIn: "2099-09-06", checkOut: "2099-09-08", guests: 2 }} />);
    fireEvent.change(screen.getByLabelText("Check in"), { target: { value: "2099-09-10" } });
    expect(screen.getByRole("status").textContent).toMatch(/check availability again/);
  });
  it("flags stale results when the guest count changes", () => {
    render(<BookingSearchForm initial={{ checkIn: "2099-09-06", checkOut: "2099-09-08", guests: 2 }} searched={{ checkIn: "2099-09-06", checkOut: "2099-09-08", guests: 2 }} />);
    fireEvent.change(screen.getByLabelText("Guests"), { target: { value: "4" } });
    expect(screen.getByRole("status").textContent).toMatch(/check availability again/);
  });
  it("floats the stale notice in the top-centered layer, never inside the compact search grid", () => {
    render(<BookingSearchForm compact initial={{ checkIn: "2099-09-06", checkOut: "2099-09-08", guests: 2 }} searched={{ checkIn: "2099-09-06", checkOut: "2099-09-08", guests: 2 }} />);
    fireEvent.change(screen.getByLabelText("Check in"), { target: { value: "2099-09-10" } });
    const card = screen.getByRole("status");
    const layer = document.getElementById("haven-booking-notice-layer");
    expect(layer?.className).toBe("toast-layer");
    expect(layer?.parentElement).toBe(document.body);
    expect(layer?.contains(card)).toBe(true);
    expect(document.querySelector("form.booking-search.compact")?.contains(card)).toBe(false);
  });
  it("stacks notices raised together in one shared layer", () => {
    const searched = { checkIn: "2099-09-06", checkOut: "2099-09-08", guests: 2 };
    render(<><BookingSearchForm compact initial={searched} searched={searched} /><BookingSearchForm compact initial={searched} searched={searched} /></>);
    for (const checkIn of screen.getAllByLabelText("Check in")) {
      fireEvent.change(checkIn, { target: { value: "2099-09-10" } });
    }
    expect(document.querySelectorAll(".toast-layer")).toHaveLength(1);
    expect(document.querySelectorAll(".toast-layer .toast-card-static")).toHaveLength(2);
  });
});
