// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { RoomSelectDialog } from "./room-select-dialog";
import { RoomPicker } from "./room-picker";
import { RoomAssignmentHistory } from "../manager/room-assignment-history";

const rooms = [
  { id: "r1", number: "105", type: "Twin", floor: 1 },
  { id: "r2", number: "203", type: "Twin", floor: 2 },
  { id: "r3", number: "208", type: "Twin", floor: 2 },
];
const stay = { guest: "Guest", currentRoom: "202", currentType: "Twin", transfer: true,
  history: <RoomAssignmentHistory assignments={[{ id: "a", room_number: "202", room_id: "internal-room", status: "active", check_in: "2026-12-30", check_out: "2027-01-02" }]} /> };
const tap = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
afterEach(cleanup);

it("distinguishes ready arrival suggestions from rooms awaiting care in both views", () => {
  const options = [
    { ...rooms[0], readyNow:true },
    { ...rooms[1], readyNow:false, housekeeping:"dirty" },
    { ...rooms[2], readyNow:false, housekeeping:"inspection" },
  ];
  render(<RoomPicker rooms={options} arrival={{preferredRoom:"105"}} compact selected="203" onSelect={() => {}} />);
  expect(screen.getByRole("radio",{name:/Room 105.*Suggested room.*Ready/})).toBeTruthy();
  expect(screen.getByRole("radio",{name:/Room 203.*Needs cleaning/})).toBeTruthy();
  expect(screen.getByRole("radio",{name:/Room 208.*Not ready yet/})).toBeTruthy();
  tap("Compare");
  expect(screen.getByText("Needs cleaning")).toBeTruthy();
});

it("takes upgrade requests to approval without assigning the selected room", () => {
  const onUpgrade = vi.fn(), onClose = vi.fn(), onSelect = vi.fn();
  render(<RoomSelectDialog isOpen rooms={rooms} stay={{...stay,onUpgrade}} onSelect={onSelect} onClose={onClose} title="Transfer room"/>);
  tap("Request upgrade");
  expect(onClose).toHaveBeenCalledOnce();
  expect(onUpgrade).toHaveBeenCalledOnce();
  expect(onSelect).not.toHaveBeenCalled();
});

it("keeps room and floor across comparison, shows history and requires a reason before transferring", () => {
  const save = vi.fn();
  render(<RoomSelectDialog isOpen rooms={rooms} stay={stay} onSelect={save} onClose={() => {}} title="Transfer room"/>);
  expect(screen.getByRole("button",{name:"Floors"}).getAttribute("aria-pressed")).toBe("true");
  fireEvent.change(screen.getByLabelText("Floor"), {target:{value:"Floor 2"}});
  const pick = () => screen.getByRole<HTMLInputElement>("radio", { name: /203/ });
  fireEvent.click(pick());
  tap("Compare");
  expect(screen.getByLabelText<HTMLSelectElement>("Choose room").value).toBe("203");
  tap("Next room");
  tap("Floors");
  expect(screen.getByRole<HTMLInputElement>("radio", {name:/208/}).checked).toBe(true);
  expect(screen.getAllByRole("radio")).toHaveLength(2);
  fireEvent.click(screen.getByText("Room history"));
  expect(screen.queryByText("internal-room")).toBeNull();
  tap("Room details");
  const details = within(screen.getByRole("dialog",{name:"Room details"}));
  fireEvent.click(details.getByRole("button",{name:"Review transfer"}));
  tap("Move to room 208");
  expect(screen.getByRole("alert").textContent).toMatch(/at least 3/);
  expect(save).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("Reason for transfer"), {target:{value:"  Near the lift  "}});
  tap("Move to room 208");
  expect(save).toHaveBeenCalledWith("208","Near the lift");
  expect(save).toHaveBeenCalledTimes(1);
});

it("allows recovery after failed inventory and clears a removed choice before assignment", async () => {
  const load = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({rooms}).mockResolvedValueOnce({rooms:rooms.slice(1)});
  const save = vi.fn();
  render(<RoomSelectDialog isOpen rooms={[]} loadRooms={load} stay={{...stay,transfer:false}} onSelect={save} onClose={() => {}} title="Reassign room"/>);
  await screen.findByRole("alert");
  tap("Refresh rooms");
  fireEvent.click(await screen.findByRole("radio",{name:/105/}));
  tap("Refresh rooms");
  const choice = await screen.findByRole("radio",{name:/203/});
  expect(screen.queryByRole("radio",{name:/105/})).toBeNull();
  expect(screen.getByRole<HTMLButtonElement>("button",{name:"Review assignment"}).disabled).toBe(true);
  fireEvent.click(choice);
  tap("Review assignment");
  tap("Assign room 203");
  expect(save).toHaveBeenCalledWith("203","");
});
