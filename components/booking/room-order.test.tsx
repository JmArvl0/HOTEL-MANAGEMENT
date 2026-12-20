// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { bedKind, RoomOrder } from "./room-order";

afterEach(cleanup);

const option = (name: string, price: number, beds: string, soldOut = false) => ({ price, capacity: 2, soldOut, beds, card: <article key={name}>{name}</article> });
const options = [option("Garden Twin", 11600, "2 twin beds"), option("Deluxe King", 12800, "1 king bed"), option("Ocean Suite", 17800, "1 king bed and lounge", true)];

describe("Room results bar", () => {
  it("reads the bed family from the catalog text", () => {
    expect(["1 king bed", "2 Twin beds", "1 queen bed", "2 single beds", "1 double bed", "Futon"].map(bedKind)).toEqual(["King", "Twin", "Queen", "Twin", "Double", "Other"]);
  });

  it("filters by bed and hides sold-out rooms, then clears", () => {
    render(<RoomOrder summary="3 room types · 6 rooms available" options={options} />);
    expect(screen.getAllByRole("article")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "King" }));
    expect(screen.getAllByRole("article").map(card => card.textContent)).toEqual(["Deluxe King", "Ocean Suite"]);
    expect(screen.getByText("2 of 3 room types shown")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Available only" }));
    expect(screen.getAllByRole("article").map(card => card.textContent)).toEqual(["Deluxe King"]);
    fireEvent.click(screen.getByRole("button", { name: "Twin" }));
    fireEvent.click(screen.getByRole("button", { name: "Twin" }));
    expect(screen.getByRole("button", { name: "All beds" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("offers a way back when nothing matches", () => {
    render(<RoomOrder summary="2 room types" options={[option("Garden Twin", 1, "2 twin beds", true), option("Deluxe King", 2, "1 king bed")]} />);
    fireEvent.click(screen.getByRole("button", { name: "Twin" }));
    fireEvent.click(screen.getByRole("button", { name: "Available only" }));
    expect(screen.getByRole("status").textContent).toContain("No rooms match these filters");
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getAllByRole("article")).toHaveLength(2);
  });

  it("shows no filter chips when there is nothing to filter", () => {
    render(<RoomOrder summary="1 room type" options={[option("Garden Twin", 1, "2 twin beds")]} />);
    expect(screen.queryByRole("group", { name: "Filter rooms" })).toBeNull();
  });
});
