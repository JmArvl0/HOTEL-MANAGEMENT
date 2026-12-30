// @vitest-environment jsdom
import {afterEach, expect, it, vi} from "vitest";
import {cleanup, fireEvent, render, screen, waitFor, within} from "@testing-library/react";
import {RoomDiscrepancyPanel, RoomDiscrepancyReporter} from "./room-discrepancy-panel";
import type {RoomDiscrepancy} from "@/lib/room-discrepancies";

afterEach(()=>{cleanup();vi.unstubAllGlobals();});
const issue:RoomDiscrepancy = {
  id:"case-a", roomId:"a", roomNumber:"820", status:"open", observedOccupancy:"vacant",
  systemSnapshot:{expectedOccupancy:"occupied",roomStatus:"occupied",housekeeping:"clean",reservationStatus:"checked_in"},
  reason:"Both keys on the desk", reporter:"Mara", reportedAt:"2026-12-29T19:22:00Z",
  handoverId:"h-a", reservationId:null, taskId:null, investigatorId:null, investigatedAt:null, resolutionReason:null, version:3,
};
const investigating:RoomDiscrepancy = {...issue,status:"investigating",investigatedAt:"2026-12-29T19:28:00Z",version:4};
const room={id:"a",number:"820",floor:2,status:"occupied",type:"Queen",administratively_active:true};
const rooms=[room,{...room,id:"b",number:"518",floor:null},{...room,id:"x",number:"500",administratively_active:false}];
const reply=(data:unknown)=>Response.json({data});
const read=(url:string,items:RoomDiscrepancy[])=>url.endsWith("?scope=rooms") ? reply({rooms}) : reply({items,assessedAt:"2026-12-29T19:33:00Z"});
const button=(name:string|RegExp)=>screen.getByRole<HTMLButtonElement>("button",{name});
const note=(value:string)=>fireEvent.change(screen.getByRole("textbox"),{target:{value}});
const click=(name:string|RegExp)=>fireEvent.click(button(name));
const open=async(name:string|RegExp)=>fireEvent.click(await screen.findByRole("button",{name}));

it.each(["owner","manager"])("%s can compare, locate the real floor, and open the trail without changing the hold",async role=>{
  const get=vi.fn(async(url:string)=>read(url,[investigating,{...issue,id:"other",roomId:"b",roomNumber:"518"}]));
  const onFollow=vi.fn();
  vi.stubGlobal("fetch",get);
  render(<RoomDiscrepancyPanel role={role} onFollow={onFollow}/>);
  await screen.findByText(/Floor 2 · Queen/);
  expect(button("Compare").getAttribute("aria-pressed")).toBe("true");
  expect(screen.queryByText("Report issue")).toBeNull();
  click("Floors");
  expect(screen.getByText("Floor 2")).toBeTruthy();
  expect(screen.getByText("Floor not set")).toBeTruthy();
  expect(screen.queryByText("Floor 8")).toBeNull();
  click(/^Investigating/);
  expect(screen.queryByText("Floor not set")).toBeNull();
  click(/Room 820/);
  const modal=within(await screen.findByRole("dialog"));
  expect(modal.queryByRole("textbox")).toBeNull();
  expect(modal.queryByText("Recheck room record")).toBeNull();
  fireEvent.click(modal.getByText("Activity trail"));
  expect(modal.getByText("Room record checked")).toBeTruthy();
  fireEvent.click(modal.getByRole("button",{name:"Follow-up"}));
  expect(onFollow).toHaveBeenCalledWith("h-a","case-a");
  expect(get).toHaveBeenCalledTimes(2);
});

it("keeps the queue filter and search across view changes and clears an empty result",async()=>{
  const get=vi.fn(async(url:string)=>read(url,[issue,{...investigating,id:"other",roomId:"b",roomNumber:"518"}]));
  vi.stubGlobal("fetch",get);
  render(<RoomDiscrepancyPanel role="front_desk"/>);
  await screen.findByText(/Floor 2 · Queen/);
  fireEvent.change(screen.getByRole("searchbox"),{target:{value:"room 518"}});
  await screen.findByText("Review findings");
  click("Floors");
  expect(screen.queryByText("Room 820")).toBeNull();
  click(/^On hold/);
  click("Clear filters");
  expect(screen.getByText("Room 820")).toBeTruthy();
  expect(screen.getByText("Room 518")).toBeTruthy();
  expect(get).toHaveBeenCalledTimes(2);
});

it("keeps a failed investigation retry idempotent and resolves only after confirmation against the new version",async()=>{
  const writes:{idempotencyKey:string;reason:string;action:string;expectedVersion:number}[]=[];
  vi.stubGlobal("fetch",vi.fn(async(url:string,init?:RequestInit)=>{
    if(init?.method==="POST"){
      writes.push(JSON.parse(String(init.body)));
      if(writes.length===1)return Response.json({error:"Try again"},{status:503});
      return reply({id:issue.id});
    }
    return read(url,writes.length===3?[]:writes.length===2?[investigating]:[issue]);
  }));
  render(<RoomDiscrepancyPanel role="front_desk"/>);
  await open("Investigate");
  note("  Check the key log  ");
  click("Refresh and investigate");
  await screen.findByRole("alert");
  click("Refresh and investigate");
  await screen.findByText("Resolve discrepancy");
  expect(writes[0]).toMatchObject({action:"investigate",reason:"Check the key log",expectedVersion:3});
  expect(writes[0]).toEqual(writes[1]);
  expect(button("Resolve discrepancy").disabled).toBe(true);
  note("Confirmed at the desk");
  click("Resolve discrepancy");
  click("Back");
  expect(screen.getByDisplayValue("Confirmed at the desk")).toBeTruthy();
  click("Resolve discrepancy");
  expect(writes).toHaveLength(2);
  click("Confirm resolution");
  await screen.findByText("No open room discrepancies.");
  expect(writes[2]).toMatchObject({action:"resolve",reason:"Confirmed at the desk",expectedVersion:4});
  expect(writes[2].idempotencyKey).not.toBe(writes[1].idempotencyKey);
});

it("requires a fresh note after a changed room is rechecked",async()=>{
  const writes:{expectedVersion:number;action:string}[]=[];
  vi.stubGlobal("fetch",vi.fn(async(url:string,init?:RequestInit)=>{
    if(init?.method==="POST"){
      writes.push(JSON.parse(String(init.body)));
      if(writes.length===1)return Response.json({error:"Room changed."},{status:409});
      return reply({id:issue.id});
    }
    return read(url,[{...investigating,version:writes.length===2?5:4}]);
  }));
  render(<RoomDiscrepancyPanel role="front_desk" focusId={issue.id}/>);
  await screen.findByRole("dialog");
  note("Original finding");
  click("Resolve discrepancy");
  click("Confirm resolution");
  await screen.findByRole("alert");
  click("Recheck room record");
  expect(button("Refresh and investigate").disabled).toBe(true);
  note("Double checked");
  click("Refresh and investigate");
  await waitFor(()=>expect(button("Resolve discrepancy").disabled).toBe(true));
  expect(screen.queryByDisplayValue("Original finding")).toBeNull();
  expect(writes[1]).toMatchObject({action:"investigate",expectedVersion:4});
});

it("only offers active rooms without an existing hold in the Front Desk reporter",async()=>{
  const request=vi.fn(async(url:string,init?:RequestInit)=>init?.method==="POST"?reply({id:"new"}):read(url,[issue]));
  vi.stubGlobal("fetch",request);
  render(<RoomDiscrepancyPanel role="front_desk"/>);
  await waitFor(()=>expect(button("Report issue").disabled).toBe(false));
  click("Report issue");
  expect(screen.getAllByRole("option").map(o=>o.textContent)).toEqual(["Select a room","Room 518"]);
  expect(button("Send to Front Desk").disabled).toBe(true);
  fireEvent.change(screen.getByRole("combobox"),{target:{value:"b"}});
  click("Vacant");
  note("All luggage removed");
  click("Send to Front Desk");
  await screen.findByText("Room 518 reported to Front Desk.");
  const post=request.mock.calls.find(([,init])=>init?.method==="POST");
  expect(post?.[0]).toBe("/api/housekeeping/rooms/b/discrepancies");
  expect(JSON.parse(String(post?.[1]?.body))).toMatchObject({taskId:null,reason:"All luggage removed",observedOccupancy:"vacant"});
});

it("keeps Housekeeping reporting scoped to its task, with no queue request",async()=>{
  const request=vi.fn<(url:string,init?:RequestInit)=>Promise<Response>>(async()=>reply({id:"new"}));
  vi.stubGlobal("fetch",request);
  render(<><RoomDiscrepancyPanel role="housekeeping"/><RoomDiscrepancyReporter role="housekeeping" taskId="clean" roomId="r/1" roomNumber="101" roomStatus="available"/></>);
  click("Report occupancy discrepancy");
  click("Occupied");
  note("  x ");
  expect(button("Send to Front Desk").disabled).toBe(true);
  note("Luggage near the door");
  click("Send to Front Desk");
  await screen.findByText("Room 101 reported to Front Desk.");
  expect(request).toHaveBeenCalledTimes(1);
  expect(request.mock.calls[0][0]).toBe("/api/housekeeping/rooms/r%2F1/discrepancies");
  expect(JSON.parse(String(request.mock.calls[0][1]?.body))).toMatchObject({taskId:"clean",observedOccupancy:"occupied"});
});
