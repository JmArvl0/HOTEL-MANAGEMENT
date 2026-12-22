// @vitest-environment jsdom
import {afterEach,expect,it,vi} from "vitest";
import {cleanup,render,screen,fireEvent,waitFor} from "@testing-library/react";
import Hub from "./hotel-operations-panel";
import NightAuditPanel from "./night-audit-panel";
import {RoomDiscrepancyPanel} from "./room-discrepancy-panel";
import EmergencyOccupancyPanel from "./emergency-occupancy-panel";

afterEach(()=>{cleanup();vi.unstubAllGlobals()});
const reply=(data:unknown)=>Response.json({data});
const failed=()=>Response.json({error:"Unavailable"},{status:503});
it.each(["maintenance","housekeeping"] as const)("limits %s to follow-up data",async role=>{
 const request=vi.fn(async(url:string)=>reply(url.endsWith("assignees")?[]:{items:[],rooms:[],reservations:[]}));
 vi.stubGlobal("fetch",request);
 render(<Hub role={role}/>);
 await waitFor(()=>expect(request).toHaveBeenCalled());
 expect(request.mock.calls.every(([url])=>url.startsWith("/api/staff/handover"))).toBe(true);
 expect(screen.queryByText("Day close")).toBeNull();
});
it("distinguishes missing counts and hides identity review from Front Desk",async()=>{
 vi.stubGlobal("fetch",vi.fn(async(url:string)=>url.endsWith("night-audit")?failed():reply({items:[]})));
 render(<Hub role="front_desk"/>);
 await screen.findByText(/Some sections could not refresh/);
 expect(screen.getByRole("button",{name:/Close blockers/}).textContent).toContain("—");
 expect(screen.queryByText("Identity review")).toBeNull();
});
it("opens the required checks from the brief and distinguishes advisories",async()=>{
 const audit={active:true,businessDate:"2026-12-20",calendarDate:"2026-12-21",assessedAt:"2026-12-21T00:00:00Z",
   blockers:[{code:"OPEN_CASH_SHIFT"}],warnings:[{code:"FOLIO_TOTAL_REVIEW"}]};
 vi.stubGlobal("fetch",vi.fn(async(url:string)=>reply(url.endsWith("night-audit")?audit:{items:[]})));
 render(<Hub role="front_desk"/>);
 await screen.findByText("Close blocked");
 expect(screen.getByText(/Prior day open/)).toBeTruthy();
 fireEvent.click(screen.getByRole("button",{name:/Day close.*Review checks/}));
 await screen.findByText("1 close blocker");
 expect(screen.getByText("1 advisory check")).toBeTruthy();
 expect(screen.queryByText("Ready for close review")).toBeNull();
});
it("reorders active follow-ups without fetching them again",async()=>{
 const rows=[
   {id:"a",text:"Late pickup",status:"open",due_at:"2026-12-20T09:00:00Z",updated_at:"2026-12-20T08:00:00Z"},
   {id:"b",text:"New linen",status:"open",due_at:null,updated_at:"2026-12-20T10:00:00Z"}
 ];
 const request=vi.fn(async(url:string)=>reply(url.includes("handover")?{items:rows}:{items:[],active:false}));
 vi.stubGlobal("fetch",request);
 render(<Hub role="front_desk"/>);
 await screen.findByText("New linen");
 const first=()=>screen.getByRole("group",{name:"Order follow-ups"}).closest("section")?.querySelector(".ops-copy")?.textContent;
 expect(first()).toContain("Late pickup");
 const calls=request.mock.calls.length;
 fireEvent.click(screen.getByRole("button",{name:"Recent"}));
 expect(first()).toContain("New linen");
 expect(request).toHaveBeenCalledTimes(calls);
});
it("locks close on assessment failure even after acknowledgement",async()=>{
 const audit={active:true,canManage:true,businessDate:"2026-11-22",calendarDate:"2026-11-23",blockers:[],warnings:[],metrics:null,recentCloses:[],version:1};
 const request=vi.fn().mockResolvedValueOnce(reply(audit)).mockResolvedValueOnce(failed());
 vi.stubGlobal("fetch",request);
 render(<NightAuditPanel role="manager"/>);
 fireEvent.click(await screen.findByRole("checkbox"));
 fireEvent.click(screen.getByRole("button",{name:"Refresh night audit"}));
 await screen.findByText(/Assessment unavailable/);
 expect(screen.queryByRole("button",{name:"Close operating day"})).toBeNull();
 expect(request).toHaveBeenCalledTimes(2);
});
it("requires a trimmed note and confirmation before resolution",async()=>{
 const request=vi.fn(async()=>reply({items:[{id:"case",roomNumber:"301",systemSnapshot:{},status:"investigating",version:3}]}));
 vi.stubGlobal("fetch",request);
 render(<RoomDiscrepancyPanel role="front_desk"/>);
 const action=await screen.findByRole<HTMLButtonElement>("button",{name:"Resolve discrepancy"});
 expect(action.disabled).toBe(true);
 fireEvent.change(screen.getByRole("textbox"),{target:{value:"  x "}});
 expect(action.disabled).toBe(true);
 fireEvent.change(screen.getByRole("textbox"),{target:{value:"Room verified"}});
 fireEvent.click(action);
 expect(await screen.findByRole("button",{name:"Confirm resolution"})).toBeTruthy();
 expect(request).toHaveBeenCalledTimes(1);
});
it("emergency mode restores every stay and expands names",async()=>{
 const items=[true,false].map((registerComplete,i)=>({registerComplete,reservationId:String(i),roomNumber:String(i),declaredCount:2,registeredCount:1,occupants:[{name:"Name "+i}]}));
 vi.stubGlobal("fetch",vi.fn(async()=>reply({items})));
 render(<EmergencyOccupancyPanel/>);
 await screen.findByText("Name 0");
 fireEvent.click(screen.getByText("Incomplete only"));
 expect(screen.queryByText("Name 0")).toBeNull();
 fireEvent.click(screen.getByText("Emergency view"));
 expect(screen.getByText("Name 0").closest("details")?.open).toBe(true);
});

it("routes blocking drawer work and advisory folio checks to the correct workspaces",async()=>{
 const onCash=vi.fn(),onFolios=vi.fn();
 vi.stubGlobal("fetch",vi.fn(async()=>reply({active:true,canManage:true,businessDate:"2026-12-20",calendarDate:"2026-12-21",
   blockers:[{code:"OPEN_CASH_SHIFT"}],warnings:[{code:"FOLIO_TOTAL_REVIEW"}],recentCloses:[]})));
 render(<NightAuditPanel role="manager" onCash={onCash} onFolios={onFolios}/>);
 fireEvent.click(await screen.findByRole("button",{name:"View Cash & Shifts"}));
 fireEvent.click(screen.getByRole("button",{name:"View guest folios"}));
 expect(onCash).toHaveBeenCalledTimes(1);
 expect(onFolios).toHaveBeenCalledTimes(1);
 expect(screen.getByRole<HTMLButtonElement>("button",{name:"Close operating day"}).disabled).toBe(true);
});

it("keeps the fee directory read-only for managers",async()=>{
 vi.stubGlobal("fetch",vi.fn(async(url:string)=>reply(url.endsWith("hotel-fees")?
   [{code:"BED",name:"Extra bed",unit_amount:1500,active:true}]:{items:[],active:false})));
 render(<Hub role="manager"/>);
 fireEvent.click(screen.getByRole("button",{name:"Fee catalog"}));
 expect(await screen.findByText("Extra bed")).toBeTruthy();
 expect(screen.queryByText("Edit fee")).toBeNull();
 expect(screen.queryByText("Save fee definition")).toBeNull();
});
