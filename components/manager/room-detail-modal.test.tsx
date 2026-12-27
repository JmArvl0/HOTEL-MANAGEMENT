// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import RoomDetailModal from "./room-detail-modal";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it.each(["manager","front_desk","owner","maintenance","housekeeping"] as const)("keeps guest links and history within the room access rules for %s", async role => {
  const canSeeBooking = role !== "housekeeping" && role !== "maintenance";
  const room = { id:"rm1", number:"204", status:"maintenance", housekeeping:"dirty", type:"King" };
  const onViewGuest = vi.fn();
  const read = vi.fn(async () => Response.json({data:{
    room, roomType: null, bookingVisible:canSeeBooking, blocked:true, tasks:[], assignments:[], orders:[],
    currentStay:null, nextReservation:{id:"r",guest_id:"g",guest_name:"Ana Reyes",status:"confirmed"},
  }}));
  vi.stubGlobal("fetch",read);
  render(<RoomDetailModal room={room} role={role} onClose={vi.fn()} onViewGuest={onViewGuest} onViewReservation={vi.fn()} />);
  const overview = await screen.findByRole("tab",{name:"Overview"});
  expect(screen.getByText("Maintenance must close the repair before this room can be assigned.")).toBeTruthy();
  expect(Boolean(screen.queryByRole("tab",{name:"Booking activity"}))).toBe(canSeeBooking);
  if (canSeeBooking) {
    fireEvent.click(screen.getByRole("button",{name:"Ana Reyes"}));
    expect(onViewGuest).toHaveBeenCalledWith("g");
  } else {
    expect(screen.queryByText("Ana Reyes")).toBeNull();
  }
  fireEvent.keyDown(overview,{key:"End"});
  expect(screen.getByRole("tab",{name:"Maintenance",selected:true})).toBe(document.activeElement);
  expect(read).toHaveBeenCalledOnce();
});

it("keeps room-care outcomes visible with recorded times one click away", async () => {
  const room = { id:"room1", number:"214", status:"available", housekeeping:"clean", type:"King" };
  const tasks = [{ id:"work", task_type:"checkout_cleaning", status:"completed", assigned_to:"Eva", priority:"normal",
    completed_at:"2026-12-24T06:00:00Z", completed_by_name:"Eva", inspection_status:"passed", inspected_by_name:"Nora" }];
  vi.stubGlobal("fetch", async () => Response.json({data:{room, tasks, bookingVisible:false, blocked:false, assignments:[], orders:[]}}));
  render(<RoomDetailModal room={room} role="housekeeping" initialTab="housekeeping" onClose={vi.fn()} onViewReservation={vi.fn()} />);
  expect(await screen.findByText("Inspection passed by Nora")).toBeTruthy();
  const activity = screen.getByText("Activity");
  expect(activity.closest("details")?.open).toBe(false);
  fireEvent.click(activity);
  expect(activity.closest("details")?.open).toBe(true);
  expect(screen.getByText(/Completed · .* by Eva/)).toBeTruthy();
});
