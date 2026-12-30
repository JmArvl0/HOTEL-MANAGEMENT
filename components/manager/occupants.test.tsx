// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import EmergencyOccupancyPanel from "./emergency-occupancy-panel";
import { OCCUPANTS_CHANGED } from "./occupants-events";

const endpoint = "/api/staff/occupants/in-house";
const directory = "/api/staff/room-discrepancies?scope=rooms";
const first = {
  reservationId:"stay-a", confirmationNumber:"HV-001", roomId:"rm-a", roomNumber:"812",
  declaredCount:2, registeredCount:1, registerComplete:false, checkIn:"2026-12-28", checkOut:"2026-12-31",
  occupants:[{name:"Sofia Reyes",type:"adult",status:"present"}],
};
const items = [
  first,
  {...first,reservationId:"stay-b",confirmationNumber:"HV-002",roomId:"rm-b",roomNumber:"Suite A",declaredCount:1,
    registerComplete:true,occupants:[{name:"Ana Diaz",type:"adult",status:"unknown"}]},
  {...first,reservationId:"stay-c",confirmationNumber:null,roomId:null,roomNumber:null,registeredCount:0,occupants:[]},
];
const locations = {rooms:[{id:"rm-a",floor:2},{id:"rm-b",floor:null}]};
const ok = (data:unknown)=>Response.json({data});
const failed = ()=>Response.json({error:"Unavailable"},{status:503});
const register = (list=items)=>ok({items:list,assessedAt:"2026-12-30T06:35:00Z"});
const respond = (url:string)=>url===endpoint ? register() : url===directory ? ok(locations) : ok({members:[]});
const click = (name:string|RegExp)=>fireEvent.click(screen.getByRole("button",{name}));
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.restoreAllMocks();});

it("groups by configured floors, keeps unknown and unassigned stays, and opens the linked booking",async()=>{
  const request = vi.fn(async (url:string)=>respond(url));
  vi.stubGlobal("fetch",request);
  const onReservation = vi.fn();
  render(<EmergencyOccupancyPanel onReservation={onReservation}/>);
  const level = await screen.findByRole("region",{name:"Floor 2"});
  expect(screen.getByRole("button",{name:"Floors"}).getAttribute("aria-pressed")).toBe("true");
  expect(within(level).getByRole("button",{name:/Room 812/})).toBeTruthy();
  expect(screen.queryByText("Floor 8")).toBeNull();
  expect(screen.getByRole("region",{name:"Floor not set"}).textContent).toContain("Suite A");
  expect(screen.getByRole("region",{name:"Unassigned"}).textContent).toContain("No names recorded");
  expect(request.mock.calls.map(([url])=>url)).toEqual([endpoint,directory]);
  click("Room details");
  const dialog = within(await screen.findByRole("dialog"));
  expect(dialog.getByText("1 name missing")).toBeTruthy();
  fireEvent.click(dialog.getByRole("button",{name:"Review reservation"}));
  expect(onReservation).toHaveBeenCalledWith("stay-a");
});

it("keeps the query and sort, while Emergency view and printing ignore every active filter",async()=>{
  vi.stubGlobal("fetch",vi.fn(async (url:string)=>respond(url)));
  const print = vi.spyOn(window,"print").mockImplementation(()=>{});
  render(<EmergencyOccupancyPanel/>);
  await screen.findByRole("region",{name:"Floor 2"});
  click("Register");
  click("Sort stays by");
  fireEvent.click(await screen.findByRole("option",{name:"Guest"}));
  expect(document.querySelector(".or-line")?.textContent).toContain("Ana Diaz");
  fireEvent.change(screen.getByRole("searchbox"),{target:{value:"HV-002"}});
  await waitFor(()=>expect(document.querySelectorAll(".or-line")).toHaveLength(1));
  fireEvent.click(document.querySelector(".or-line summary")!);
  click("Room details");
  const dialog = within(await screen.findByRole("dialog"));
  expect(dialog.queryByRole("button",{name:"Review reservation"})).toBeNull();
  fireEvent.click(dialog.getByRole("button",{name:"Done"}));
  expect(document.querySelector(".or-printout")?.textContent).toContain("Filtered list");
  click("Emergency view");
  expect(document.querySelectorAll(".or-muster details[open]")).toHaveLength(3);
  click("Collapse all");
  expect(document.querySelectorAll(".or-muster details[open]")).toHaveLength(0);
  expect(document.querySelectorAll(".or-printout section")).toHaveLength(3);
  expect(document.querySelector(".or-printout")?.textContent).not.toContain("HV-");
  click("Print / Save as PDF");
  const preview = within(await screen.findByRole("dialog"));
  expect(preview.getByText(/All checked-in stays/)).toBeTruthy();
  expect(print).not.toHaveBeenCalled();
  fireEvent.click(preview.getByRole("button",{name:"Print / Save as PDF"}));
  expect(print).toHaveBeenCalledTimes(1);
  click("Back to register");
  expect((screen.getByRole("searchbox") as HTMLInputElement).value).toBe("HV-002");
  expect(screen.getByRole("button",{name:"Sort stays by"}).textContent).toContain("Guest");
  click("Floors");
  await screen.findByRole("button",{name:/Room Suite A/});
  expect(screen.queryByRole("button",{name:/Room 812/})).toBeNull();
});

it("retains readable stays on directory failure, retries locations and suppresses stale print output",async()=>{
  let locationFailure = true, registerFailure = false;
  vi.stubGlobal("fetch",vi.fn(async (url:string)=>{
    if(url===endpoint && registerFailure || url===directory && locationFailure) return failed();
    return respond(url);
  }));
  render(<EmergencyOccupancyPanel/>);
  await screen.findByText("Retry floors");
  expect(screen.getByRole("button",{name:/Room 812/})).toBeTruthy();
  locationFailure=false;
  click("Retry floors");
  await screen.findByRole("region",{name:"Floor 2"});
  registerFailure=true;
  click("Refresh register");
  await screen.findByText(/Showing the last available register/);
  expect(document.querySelector(".or-printout")).toBeNull();
  expect((screen.getByRole("button",{name:"Print / Save as PDF"}) as HTMLButtonElement).disabled).toBe(true);
});

it("refreshes an open register after a party change without refetching floor metadata or polling",async()=>{
  let changed=false;
  const request=vi.fn(async (url:string)=>url===endpoint && changed ? register(items.slice(1)) : respond(url));
  vi.stubGlobal("fetch",request);
  const {unmount}=render(<EmergencyOccupancyPanel/>);
  await screen.findByRole("region",{name:"Floor 2"});
  changed=true;
  act(()=>{window.dispatchEvent(new Event(OCCUPANTS_CHANGED));});
  await waitFor(()=>expect(screen.queryByRole("button",{name:/Room 812/})).toBeNull());
  unmount();
  window.dispatchEvent(new Event(OCCUPANTS_CHANGED));
  expect(request.mock.calls.map(([url])=>url)).toEqual([endpoint,directory,endpoint]);
});

it("opens the emergency shortcut without requesting room or guest profiles",async()=>{
  const request=vi.fn(async (url:string)=>respond(url));
  vi.stubGlobal("fetch",request);
  render(<EmergencyOccupancyPanel focusId="emergency"/>);
  await screen.findByText("All checked-in stays");
  expect(screen.queryByRole("searchbox")).toBeNull();
  expect(request.mock.calls.map(([url])=>url)).toEqual([endpoint]);
});
