// @vitest-environment jsdom
import {afterEach,expect,it,vi} from "vitest";
import {cleanup,render,screen,fireEvent,waitFor} from "@testing-library/react";
import {ProfilePhotoProvider} from "@/components/ui/profile-photo";
import Hub from "./hotel-operations-panel";
import NightAuditPanel from "./night-audit-panel";
import {RoomDiscrepancyPanel} from "./room-discrepancy-panel";
import EmergencyOccupancyPanel from "./emergency-occupancy-panel";

afterEach(()=>{cleanup();vi.unstubAllGlobals()});
const reply=(data:unknown)=>Response.json({data});
const failed=()=>Response.json({error:"Unavailable"},{status:503});
it("round-trips a linked follow-up to the same room, then clears the investigation when the role changes",async()=>{
 const items=["101","208"].map((number,i)=>({id:"issue"+i,roomNumber:number,roomId:number,handoverId:"h"+i,
   systemSnapshot:{expectedOccupancy:"vacant"},observedOccupancy:"occupied",status:"open",
   reportedAt:"2026-12-30T04:00:00Z",reason:"Bags by the door",version:1}));
 const request=vi.fn(async(url:string)=>reply(url.endsWith("room-discrepancies")?{items}:url.endsWith("assignees")?[]:
   {items:[],rooms:[],guests:[],reservations:[],tasks:[]}));
 vi.stubGlobal("fetch",request);
 const {rerender}=render(<Hub role="front_desk"/>);
 const click=async(name:string|RegExp)=>fireEvent.click(await screen.findByRole("button",{name}));
 await click("Room issues");
 await click("Floors");
 await click(/Room 208/);
 await click("Follow-up");
 await click("Back to room issue");
 expect((await screen.findByRole("dialog")).textContent).toContain("208");
 rerender(<Hub role="housekeeping"/>);
 expect(screen.queryByRole("dialog")).toBeNull();
 expect(screen.queryByRole("button",{name:"Room issues"})).toBeNull();
});
it("returns from carry-forward work to a fresh day assessment and links Owner rules",async()=>{
 const audit={active:true,businessDate:"2026-12-29",calendarDate:"2026-12-30",canManage:true,
   blockers:[],warnings:[{code:"OPEN_HANDOVER_WORK"}],metrics:null,recentCloses:[]};
 const request=vi.fn(async(url:string)=>reply(url.endsWith("night-audit")?audit:url.endsWith("assignees")?[]:
   {items:[],rooms:[],guests:[],reservations:[],tasks:[]}));
 vi.stubGlobal("fetch",request);
 const rules=vi.fn();
 render(<Hub role="owner" initialTab="audit" onRules={rules}/>);
 const click=async(name:string|RegExp)=>fireEvent.click(await screen.findByRole("button",{name}));
 await click(/Open shift follow-ups/);
 await click("Open follow-ups");
 await click("Back to day close");
 await click("Open Rules");
 expect(rules).toHaveBeenCalledWith("audit");
 expect(request.mock.calls.filter(([url])=>url.endsWith("night-audit"))).toHaveLength(2);
});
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
 expect(screen.getByRole("button",{name:/Day close.*Unavailable/}).textContent).toContain("—");
 expect(screen.queryByText("Identity review")).toBeNull();
});
it("opens the required checks from the brief and distinguishes advisories",async()=>{
 const audit={active:true,businessDate:"2026-12-20",calendarDate:"2026-12-21",assessedAt:"2026-12-21T00:00:00Z",
   blockers:[{code:"OPEN_CASH_SHIFT"}],warnings:[{code:"FOLIO_TOTAL_REVIEW"}]};
 vi.stubGlobal("fetch",vi.fn(async(url:string)=>reply(url.endsWith("night-audit")?audit:{items:[]})));
 render(<Hub role="front_desk"/>);
 await screen.findByText("Blocked");
 expect(screen.getByText(/Today Dec 21/)).toBeTruthy();
 expect(screen.getByRole("button",{name:/Dec 20.*Open/})).toBeTruthy();
 fireEvent.click(screen.getByRole("button",{name:"Review day close"}));
 await screen.findByText("1 close blocker");
 expect(screen.getByText("Can carry forward")).toBeTruthy();
 expect(screen.getByText("Check folio totals")).toBeTruthy();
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
 const first=()=>screen.getByRole("region",{name:"Selected concern"}).querySelector("h2")?.textContent;
 expect(first()).toContain("Late pickup");
 const calls=request.mock.calls.length;
 fireEvent.click(screen.getByRole("button",{name:"Filter work"}));
 fireEvent.click(screen.getByRole("option",{name:"Recent follow-ups"}));
 expect(first()).toContain("New linen");
 expect(request).toHaveBeenCalledTimes(calls);
});
it("locks close on assessment failure even after acknowledgement",async()=>{
 const audit={active:true,canManage:true,businessDate:"2026-11-22",calendarDate:"2026-11-23",blockers:[],warnings:[],metrics:null,recentCloses:[],version:1};
 const request=vi.fn().mockResolvedValueOnce(reply(audit)).mockResolvedValueOnce(failed());
 vi.stubGlobal("fetch",request);
 render(<NightAuditPanel role="manager"/>);
 fireEvent.click(await screen.findByRole("button",{name:"Review and close"}));
 fireEvent.click(screen.getByRole("button",{name:"Sign-off"}));
 fireEvent.click(await screen.findByRole("checkbox"));
 fireEvent.click(screen.getByRole("button",{name:"Refresh night audit"}));
 await screen.findByText(/Assessment unavailable/);
 expect(screen.queryByRole("button",{name:"Close operating day"})).toBeNull();
 expect(request).toHaveBeenCalledTimes(2);
});
it("requires a trimmed note and confirmation before resolution",async()=>{
 const request=vi.fn<(url:string,init?:RequestInit)=>Promise<Response>>(async url=>reply(url.endsWith("?scope=rooms")
   ? {rooms:[{id:"r301",number:"301",floor:3,status:"available",type:"Queen",administratively_active:true}]}
   : {items:[{id:"case",roomId:"r301",roomNumber:"301",systemSnapshot:{},status:"investigating",version:3}]}));
 vi.stubGlobal("fetch",request);
 render(<RoomDiscrepancyPanel role="front_desk"/>);
 fireEvent.click(await screen.findByRole("button",{name:"Review findings"}));
 const action=await screen.findByRole<HTMLButtonElement>("button",{name:"Resolve discrepancy"});
 expect(action.disabled).toBe(true);
 fireEvent.change(screen.getByRole("textbox"),{target:{value:"  x "}});
 expect(action.disabled).toBe(true);
 fireEvent.change(screen.getByRole("textbox"),{target:{value:"Room verified"}});
 fireEvent.click(action);
 expect(await screen.findByRole("button",{name:"Confirm resolution"})).toBeTruthy();
 expect(request.mock.calls.map(([url])=>url).sort()).toEqual(["/api/staff/room-discrepancies","/api/staff/room-discrepancies?scope=rooms"]);
 expect(request.mock.calls.every(([,init])=>!init?.method||init.method==="GET")).toBe(true);
});
it("emergency mode restores every stay and expands names",async()=>{
 const items=[true,false].map((registerComplete,i)=>({registerComplete,reservationId:String(i),roomNumber:String(i),declaredCount:2,registeredCount:1,occupants:[{name:"Name "+i}]}));
 vi.stubGlobal("fetch",vi.fn(async()=>reply({items})));
 render(<EmergencyOccupancyPanel/>);
 await screen.findByRole("button",{name:/Room 0.*Name 0/});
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
 fireEvent.click(await screen.findByRole("button",{name:/Cash drawer left open/}));
 fireEvent.click(await screen.findByRole("button",{name:"View Cash & Shifts"}));
 fireEvent.click(screen.getByRole("button",{name:/Check folio totals/}));
 fireEvent.click(screen.getByRole("button",{name:"View guest folios"}));
 expect(onCash).toHaveBeenCalledTimes(1);
 expect(onFolios).toHaveBeenCalledTimes(1);
 fireEvent.click(screen.getByRole("button",{name:"Review checklist"}));
 fireEvent.click(screen.getByRole("button",{name:"Sign-off"}));
 expect(screen.getByRole<HTMLButtonElement>("button",{name:"Close operating day"}).disabled).toBe(true);
});

it("keeps the fee directory read-only for managers",async()=>{
 vi.stubGlobal("fetch",vi.fn(async(url:string)=>reply(url.endsWith("hotel-fees")?
   [{code:"BED",name:"Extra bed",unit_amount:1500,active:true}]:{items:[],active:false})));
 render(<Hub role="manager"/>);
 fireEvent.click(screen.getByRole("button",{name:"Fee catalog"}));
 expect(await screen.findByRole("button",{name:/Extra bed/i})).toBeTruthy();
 expect(screen.queryByRole("button",{name:/Edit in Haven Money|Haven Money · Rules|Post quoted fee/})).toBeNull();
});

it("routes the Owner's chosen fee to its versioned Rules editor",async()=>{
 const onRules=vi.fn();
 vi.stubGlobal("fetch",async()=>reply([{code:"BED",name:"Extra bed",unit_amount:1500,active:true,version:3}]));
 render(<Hub role="owner" initialTab="fees" onRules={onRules}/>);
 fireEvent.click(await screen.findByRole("button",{name:"Edit in Haven Money"}));
 expect(onRules).toHaveBeenCalledWith("fees","BED");
});

it("prioritizes a room hold, links to the right issue and keeps Owner read-only there",async()=>{
 const issue={id:"case",roomNumber:"412",systemSnapshot:{expectedOccupancy:"vacant"},observedOccupancy:"occupied",status:"open",reason:"Luggage in room",version:2};
 const get=vi.fn(async(url:string)=>reply(url.endsWith("room-discrepancies")?{items:[issue]}:
   url.includes("handover?")?{items:[{id:"a",assigned_role:"maintenance",text:"Check the sink",status:"open",due_at:"2024-12-20T09:00:00Z"}]}:{items:[],active:false}));
 vi.stubGlobal("fetch",get);
 render(<Hub role="owner"/>);
 await screen.findByText("Occupied");
 expect(screen.getByText("Vacant")).toBeTruthy();
 expect(screen.getByText("Check the sink")).toBeTruthy();
 expect(get.mock.calls.some(([url])=>url.includes("duplicates"))).toBe(false);
 fireEvent.click(screen.getByRole("button",{name:"View issue"}));
 await screen.findByRole("dialog",{name:/Room 412/});
 expect(screen.queryByRole("textbox")).toBeNull();
 expect(screen.queryByText("Refresh and investigate")).toBeNull();
});
it("keeps a department search local and opens its follow-up and linked room",async()=>{
 const onRoom=vi.fn();
 const items=[{id:"note",room_id:"room",assigned_role:"housekeeping",text:"Extra towels\nBring two sets.",status:"open",archived:false}];
 const request=vi.fn(async(url:string)=>reply(url.includes("references")?{rooms:[{id:"room",number:"106"}],tasks:[],guests:[],assignees:[],reservations:[]}:url.endsWith("assignees")?[]:{items}));
 vi.stubGlobal("fetch",request);
 render(<Hub role="housekeeping" onRoom={onRoom}/>);
 await screen.findByText("Room 106");
 const calls=request.mock.calls.length;
 fireEvent.change(screen.getByRole("searchbox"),{target:{value:"106"}});
 expect(screen.getByText("Extra towels")).toBeTruthy();
 expect(request.mock.calls).toHaveLength(calls);
 fireEvent.click(screen.getByRole("button",{name:"Open follow-up"}));
 await screen.findByRole("dialog",{name:/Department follow-up/});
 fireEvent.click(await screen.findByRole("button",{name:/Room 106$/}));
 expect(onRoom).toHaveBeenCalledWith("room");
 expect(request.mock.calls.every(([url])=>url.startsWith("/api/staff/handover"))).toBe(true);
});
it("routes the new follow-up shortcut directly to the editor",async()=>{
 vi.stubGlobal("fetch",vi.fn(async(url:string)=>reply(url.endsWith("assignees")?[]:{items:[],rooms:[],guests:[],reservations:[],tasks:[]})));
 render(<Hub role="maintenance"/>);
 fireEvent.click(screen.getByRole("button",{name:"New follow-up"}));
 expect(await screen.findByRole("dialog",{name:"New follow-up"})).toBeTruthy();
 expect(screen.getByRole("textbox",{name:"Note"})).toBeTruthy();
});

it("only looks up linked guest photos for the selected stay and skips ambiguous occupants", async () => {
 const occupants=["Jo Cruz","Jay Lee","Jay Lee"].map(name=>({name,type:"adult",status:"present"}));
 const stay={occupants,registerComplete:true,reservationId:"RSV-174",roomNumber:"302",registeredCount:3,declaredCount:3};
 const viewer="1e72b743-d637-46c9-aa23-4087a3deeb3f";
 const request=vi.fn(async(url:string,init?:RequestInit)=>{
   if(url.endsWith("/photo")&&init?.method==="POST")return Response.json({self:null,photos:{},guests:{"GST-0":"https://example.test/guest.webp"}});
   if(url.endsWith("/guests"))return reply({status:"checked_in",members:occupants.map(({name,type},i)=>({name,occupantType:type,guestId:"GST-"+i}))});
   return reply({items:[stay]});
 });
 vi.stubGlobal("fetch",request);
 render(<ProfilePhotoProvider viewerId={viewer}><EmergencyOccupancyPanel/></ProfilePhotoProvider>);
 const row=await screen.findByRole("button",{name:/Room 302/});
 expect(request.mock.calls.map(([url])=>url)).toEqual(["/api/staff/occupants/in-house"]);
 fireEvent.click(row);
 const dialog=await screen.findByRole("dialog");
 await waitFor(()=>expect(dialog.querySelectorAll("img")).toHaveLength(1));
 const photoLookups=request.mock.calls.filter(([url])=>url.endsWith("/photo"));
 expect(photoLookups).toHaveLength(1);
 expect(JSON.parse(String(photoLookups[0][1]?.body)).guestIds).toEqual(["GST-0"]);
});
