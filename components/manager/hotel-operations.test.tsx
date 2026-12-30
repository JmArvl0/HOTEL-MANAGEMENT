// @vitest-environment jsdom
import {afterEach,describe,it,expect,vi} from "vitest";
import {cleanup,render,screen,waitFor,fireEvent,renderHook,act} from "@testing-library/react";
import { OCCUPANTS_CHANGED } from "./occupants-events";
import ReservationPartyPanel from "./reservation-party-panel";
import NightAuditPanel from "./night-audit-panel";
import {OperatingDateBanner} from "./hotel-operations-panel";
import {useHotelResource} from "./hotel-operations-client";
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
describe("hotel operation screens",()=>{
 it("shows operating-day failures and recovers after an explicit retry",async()=>{
  const request=vi.fn().mockResolvedValueOnce({ok:false,json:async()=>({error:"Please contact the system administrator."})}).mockResolvedValueOnce({ok:true,json:async()=>({data:{active:true,lagging:true,businessDate:"2026-11-02",calendarDate:"2026-11-03",timezone:"Asia/Manila"}})});
  vi.stubGlobal("fetch",request);render(<OperatingDateBanner/>);
  expect(await screen.findByRole("alert")).toHaveProperty("textContent",expect.stringContaining("Operating day unavailable"));
  fireEvent.click(screen.getByRole("button",{name:"Retry operating day"}));
  await screen.findByText(/Operating day 2026-11-02 remains open/);
  expect(screen.queryByRole("alert")).toBeNull();expect(request).toHaveBeenCalledTimes(2);
 });
 it("keeps the latest view when an older resource response arrives late",async()=>{
  const pending=new Map<string,(response:Response)=>void>();
  vi.stubGlobal("fetch",vi.fn((url:string)=>new Promise<Response>(resolve=>pending.set(url,resolve))));
  const view=renderHook(({url})=>useHotelResource<string>(url),{initialProps:{url:"/current"}});
  await waitFor(()=>expect(pending.has("/current")).toBe(true));
  view.rerender({url:"/archived"});await waitFor(()=>expect(pending.has("/archived")).toBe(true));
  await act(async()=>pending.get("/archived")!(new Response(JSON.stringify({data:"archived"}),{status:200})));
  expect(view.result.current.data).toBe("archived");
  await act(async()=>pending.get("/current")!(new Response(JSON.stringify({data:"current"}),{status:200})));
  expect(view.result.current.data).toBe("archived");
 });
 it("retains the occupant draft when another worker changes the version",async()=>{
  const request=vi.fn().mockResolvedValueOnce({ok:true,json:async()=>({data:{version:0,capacity:2,members:[{guestId:"g",name:"Guest",role:"primary"}]}})}).mockResolvedValueOnce({ok:false,json:async()=>({error:"This record changed. Refresh before editing again."})});
  vi.stubGlobal("fetch",request);render(<ReservationPartyPanel reservationId="r" editable />);
  await screen.findByText("Guest");
  fireEvent.click(screen.getByRole("button",{name:"Add companion"}));
  fireEvent.change(screen.getByLabelText("Companion name"),{target:{value:"Ana"}});
  fireEvent.click(screen.getByRole("button",{name:"Add to register"}));
  fireEvent.click(screen.getByRole("button",{name:"Save staying guests"}));
  await screen.findByRole("alert");expect(screen.getByText("Ana")).toBeTruthy();
  expect(JSON.parse(request.mock.calls[1][1].body).expectedVersion).toBe(0);
 });
 it("sends only writable occupant fields when saving the roster",async()=>{
  const request=vi.fn()
   .mockResolvedValueOnce({ok:true,json:async()=>({data:{version:0,capacity:2,declaredCount:2,members:[{occupantId:"11111111-1111-4111-8111-111111111111",guestId:"g",name:"Guest",role:"primary",occupantType:"adult",dateOfBirth:null,nationality:null,idVerified:false,ageVerified:false,attendanceStatus:"expected",removedAt:null}]}})})
   .mockResolvedValueOnce({ok:true,json:async()=>({data:{version:1,capacity:2,declaredCount:2,members:[]}})});
  vi.stubGlobal("fetch",request);render(<ReservationPartyPanel reservationId="r" editable />);
  await screen.findByText("Guest");
  fireEvent.click(screen.getByRole("button",{name:"Add companion"}));
  fireEvent.change(screen.getByLabelText("Companion name"),{target:{value:"Ana"}});
  fireEvent.click(screen.getByRole("button",{name:"Add to register"}));
  fireEvent.click(screen.getByRole("button",{name:"Save staying guests"}));
  await screen.findByText("Staying guests saved.");
  const payload=JSON.parse(request.mock.calls[1][1].body);
  expect(payload.members).toHaveLength(2);
  expect(payload.members[0]).not.toHaveProperty("idVerified");
  expect(payload.members[0]).not.toHaveProperty("ageVerified");
  expect(payload.members[0]).not.toHaveProperty("attendanceStatus");
  expect(payload.members[0]).not.toHaveProperty("removedAt");
 });
 it("lets Front Desk complete a one-person register without adding a companion",async()=>{
  const member={occupantId:"11111111-1111-4111-8111-111111111111",guestId:"g",name:"Solo guest",role:"primary",occupantType:"unknown",dateOfBirth:null,nationality:null,idVerified:false,ageVerified:false,attendanceStatus:"expected"};
  const party={version:3,status:"confirmed",capacity:1,declaredCount:1,complete:false,members:[member]};
  const request=vi.fn().mockResolvedValueOnce({ok:true,json:async()=>({data:party})}).mockResolvedValueOnce({ok:true,json:async()=>({data:{...party,version:4,complete:true,members:[{...member,occupantType:"adult"}]}})});
  vi.stubGlobal("fetch",request);render(<ReservationPartyPanel reservationId="solo" editable />);
  await screen.findByText("Solo guest");
  fireEvent.click(screen.getByRole("button",{name:"Edit staying guests"}));
  fireEvent.change(screen.getByRole("combobox",{name:"Age group"}),{target:{value:"adult"}});
  fireEvent.click(screen.getByRole("checkbox",{name:"I confirmed this list names everyone included in the reservation."}));
  fireEvent.click(screen.getByRole("button",{name:"Save staying guests"}));
  await screen.findByText("Staying guests saved.");
  const payload=JSON.parse(request.mock.calls[1][1].body);
  expect(payload.completeRegister).toBe(true);expect(payload.expectedVersion).toBe(3);
  expect(payload.members).toHaveLength(1);expect(payload.members[0]).toMatchObject({occupantId:member.occupantId,guestId:"g",occupantType:"adult"});
 });
 it("lets Front Desk verify an already-checked ID again for a changed arrival date",async()=>{
  const occupantId="11111111-1111-4111-8111-111111111111";
  const member={occupantId,guestId:"g",name:"Sample guest",role:"primary",idVerified:true,ageVerified:false,occupantType:"unknown",attendanceStatus:"expected"};
  const party={version:4,status:"confirmed",capacity:1,declaredCount:1,complete:true,primaryGuestId:"g",checkInDate:"2026-11-22",hotelDate:"2026-11-22",minimumBookingAge:18,primaryAgeIssue:"PRIMARY_AGE_UNVERIFIED",members:[member]};
  const request=vi.fn()
   .mockResolvedValueOnce(new Response(JSON.stringify({data:party})))
   .mockResolvedValueOnce(new Response(JSON.stringify({data:{ageVerified:true}})))
   .mockResolvedValueOnce(new Response(JSON.stringify({data:{...party,primaryAgeIssue:null,members:[{...member,ageVerified:true}]}})));
  vi.stubGlobal("fetch",request);
  render(<ReservationPartyPanel reservationId="sample" editable />);
  fireEvent.click(await screen.findByRole("button",{name:"Verify age again"}));
  expect(screen.queryByText(/Age verified/)).toBeNull();
  fireEvent.change(screen.getByLabelText("Evidence type"),{target:{value:"age"}});
  fireEvent.change(screen.getByLabelText("Age on the check-in date"),{target:{value:"18"}});
  const save=screen.getByRole("button",{name:"Save age verification"}) as HTMLButtonElement;
  expect(save.disabled).toBe(true);
  fireEvent.click(screen.getByRole("checkbox",{name:/checked this guest’s government-issued ID/}));
  fireEvent.click(save);
  await screen.findByText("ID and age evidence recorded.");
  expect(screen.getByText(/Age verified/)).toBeTruthy();
  expect(JSON.parse(request.mock.calls[1][1].body)).toMatchObject({
   verifiedAgeYears:18,expectedCheckIn:"2026-11-22",expectedVersion:4,idChecked:true,
  });
 });
 it("separates verified age from list confirmation",async()=>{
  const member={occupantId:"11111111-1111-4111-8111-111111111111",guestId:"g",name:"QA E2e Maple",role:"primary",occupantType:"unknown",attendanceStatus:"expected",idVerified:true,ageVerified:true};
  const party={version:5,status:"confirmed",capacity:1,declaredCount:1,complete:false,members:[member]};
  const request=vi.fn().mockResolvedValueOnce(Response.json({data:party})).mockResolvedValueOnce(Response.json({data:{...party,complete:true,version:6}}));
  vi.stubGlobal("fetch",request);
  render(<ReservationPartyPanel reservationId="qa" editable/>);
  await screen.findByText(/Age verified/);
  expect(screen.queryByText(/Age group not provided/)).toBeNull();
  expect(screen.getByText(/Guest list awaiting confirmation/)).toBeTruthy();
  expect(request).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button",{name:"Edit staying guests"}));
  fireEvent.click(screen.getByRole("checkbox",{name:/I confirmed this list/}));
  fireEvent.click(screen.getByRole("button",{name:"Save staying guests"}));
  await screen.findByText("Staying guests saved.");
  expect(screen.queryByText(/Guest list awaiting confirmation/)).toBeNull();
  expect(screen.getByText(/Age verified/)).toBeTruthy();
  expect(screen.getByText("Register complete")).toBeTruthy();
  expect(JSON.parse(request.mock.calls[1][1].body)).toMatchObject({completeRegister:true,expectedVersion:5,members:[{occupantType:"unknown"}]});
 });
 it("requires confirmation before changing attendance and tells the register only on success",async()=>{
  const occupant={name:"Mia Tan",occupantId:"person-1",role:"primary",occupantType:"adult",attendanceStatus:"expected"};
  const party={version:2,status:"checked_in",capacity:1,declaredCount:1,complete:true,members:[occupant]};
  const writes:unknown[]=[];
  const changed=vi.fn();
  window.addEventListener(OCCUPANTS_CHANGED,changed);
  try {
   vi.stubGlobal("fetch",async(url:string,init:RequestInit)=>{
    if(url.endsWith("/presence"))writes.push(JSON.parse(String(init.body)));
    return Response.json({data:url.endsWith("/guests")?party:{dndActive:false}});
   });
   render(<ReservationPartyPanel reservationId="stay" editable canSetDnd/>);
   const press=(name:string)=>fireEvent.click(screen.getByRole("button",{name}));
   await screen.findByText("Mia Tan");
   press("Record arrival");
   expect(screen.getByText("Record arrival for Mia Tan?")).toBeTruthy();
   press("Cancel");
   expect(changed).not.toHaveBeenCalled();
   expect(writes).toHaveLength(0);
   press("Record arrival");
   press("Record arrival");
   await screen.findByText("Arrival recorded.");
   expect(changed).toHaveBeenCalledOnce();
   expect(writes).toEqual([{action:"arrive",expectedVersion:2,idempotencyKey:expect.any(String)}]);
   await screen.findByText("Do Not Disturb inactive");
   press("Do Not Disturb inactive");
   expect(screen.getByRole("button",{name:"Set DND"})).toHaveProperty("disabled",true);
   fireEvent.change(screen.getByLabelText("Service note"),{target:{value:"Guest is resting"}});
   expect(screen.getByRole("button",{name:"Record arrival"})).toHaveProperty("disabled",true);
   press("Cancel");
   expect(screen.getByRole("button",{name:"Record arrival"})).toHaveProperty("disabled",false);
  } finally { window.removeEventListener(OCCUPANTS_CHANGED,changed); }
 });
 it("guides an empty Bookings review register to the primary guest first",async()=>{
  const party={version:0,status:"confirmed",capacity:2,declaredCount:2,complete:false,primaryGuestId:"g",primaryGuestName:"Primary Guest",members:[]};
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue({ok:true,json:async()=>({data:party})}));
  render(<ReservationPartyPanel reservationId="r" editable/>);
  const addPrimary=await screen.findByRole("button",{name:"Add primary guest"});
  expect(screen.getByText("Register incomplete")).toBeTruthy();
  expect(screen.getByText("0 of 2 registered")).toBeTruthy();
  expect(screen.getByRole("button",{name:"Add companion"})).toHaveProperty("disabled",true);
  expect(screen.queryByLabelText("Companion name")).toBeNull();
  fireEvent.click(addPrimary);
  expect(screen.getByLabelText("Occupant name")).toHaveProperty("value","Primary Guest");
  expect(screen.getByRole("button",{name:"Save staying guests"})).toBeTruthy();
 });
 it("reveals the Bookings review companion editor only when requested",async()=>{
  const primary={occupantId:"11111111-1111-4111-8111-111111111111",guestId:"g",name:"Primary Guest",role:"primary",occupantType:"adult",dateOfBirth:null,nationality:null,idVerified:true,ageVerified:false,attendanceStatus:"expected"};
  const party={version:1,status:"confirmed",capacity:2,declaredCount:2,complete:false,primaryGuestId:"g",primaryGuestName:"Primary Guest",members:[primary]};
  const request=vi.fn().mockResolvedValue({ok:true,json:async()=>({data:party})});
  vi.stubGlobal("fetch",request);render(<ReservationPartyPanel reservationId="r" editable/>);
  const addCompanion=await screen.findByRole("button",{name:"Add companion"});
  expect(addCompanion).toHaveProperty("disabled",false);
  expect(screen.queryByLabelText("Companion name")).toBeNull();
  fireEvent.click(addCompanion);
  fireEvent.change(screen.getByLabelText("Companion name"),{target:{value:"Ana"}});
  fireEvent.click(screen.getByRole("button",{name:"Add to register"}));
  expect(screen.getByText("Ana", { selector: "strong" })).toBeTruthy();
  expect(screen.getByText(/Companion ·/)).toBeTruthy();
  expect(screen.getByRole("button",{name:"Save staying guests"})).toBeTruthy();
  expect(request).toHaveBeenCalledTimes(1);
 });
 it("never gives Front Desk a financial close button or financial totals",async()=>{
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue({ok:true,json:async()=>({data:{active:true,businessDate:"2026-11-03",version:1,blockers:[],warnings:[],metrics:null,recentCloses:[]}})}));
  render(<NightAuditPanel role="front_desk" />);await screen.findByText("Operating day Nov 3, 2026");
  expect(screen.queryByRole("button",{name:"Close operating day"})).toBeNull();expect(screen.queryByText("Net receipts")).toBeNull();
 });
 it("explains a close blocker in plain words and opens the booking that causes it",async()=>{
  const assessment={active:true,canManage:true,businessDate:"2026-11-03",version:3,blockers:[{code:"UNRESOLVED_DEPARTURE",reservationId:"stay-1"},{code:"NEW_SERVER_CHECK"}],warnings:[{code:"UNRECONCILED_CASH_SHIFT"}],metrics:null,recentCloses:[]};
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(Response.json({data:assessment})));
  const onReservation=vi.fn();
  render(<NightAuditPanel role="manager" onReservation={onReservation} />);
  fireEvent.click(await screen.findByRole("button",{name:/Departure still open/}));
  await screen.findByText(/A guest due to leave is still checked in. Front Desk checks the guest out/);
  fireEvent.click(screen.getByRole("button",{name:"Open booking stay-1"}));
  expect(onReservation).toHaveBeenCalledWith("stay-1");
  expect(screen.getByText("new server check")).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:/Drawer review pending/}));
  expect(screen.getByText(/closed drawer still needs variance review/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:"Back"}));
  expect(screen.queryByText(/Ask the Owner to assign you/)).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"Review checklist"}));
  fireEvent.click(screen.getByRole("button",{name:"Sign-off"}));
  expect(screen.getByRole<HTMLButtonElement>("button",{name:"Close operating day"}).disabled).toBe(true);
 });
it("lists the room charges a close will post and reports how many were posted",async()=>{
  const assessment={active:true,canManage:true,businessDate:"2027-01-05",version:1,blockers:[],warnings:[],metrics:{roomAccrual:2732},recentCloses:[],
   roomCharges:[{reservationId:"a",guest:"Ana Reyes",room:"508",roomType:"Deluxe King",amount:1232},{reservationId:"b",guest:"Ben Cruz",room:"509",roomType:"Garden Twin",amount:1500}]};
  const request=vi.fn(async(url:string)=>Response.json({data:url.endsWith("/close")?{business_date:"2027-01-05",snapshot:{bookedNights:2}}:assessment}));
  vi.stubGlobal("fetch",request);render(<NightAuditPanel role="manager" />);
  fireEvent.click(await screen.findByRole("button",{name:/Room charges/}));
  expect(await screen.findByText(/Room charges for this close · 2 rooms · ₱2,732/)).toBeTruthy();
  expect(screen.getByText("Room 508")).toBeTruthy();expect(screen.getByText("Ana Reyes · Deluxe King")).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:"Done"}));
  fireEvent.click(screen.getByRole("button",{name:"Review and close"}));
  fireEvent.click(screen.getByRole("button",{name:"Next · Reconcile"}));
  expect(screen.getByText("Hotel receipts")).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:"Next · Carry forward"}));
  expect(screen.getByText(/No pending checks/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:"Next · Sign-off"}));
  fireEvent.click(screen.getByRole("checkbox",{name:/I reviewed the assessment/}));
  fireEvent.click(screen.getByRole("button",{name:"Close operating day"}));
  fireEvent.click(await screen.findByRole("button",{name:"Close Jan 5, 2027"}));
  await screen.findByText("Operating day 2027-01-05 closed. 2 room charges posted.");
 });
 it("uses the server capability to enable a designated Manager's close action",async()=>{
  const assessment={active:true,businessDate:"2026-11-03",version:3,blockers:[],warnings:[],metrics:null,recentCloses:[]};
  const request=vi.fn()
   .mockResolvedValueOnce(Response.json({data:{...assessment,canManage:false}}))
   .mockResolvedValueOnce(Response.json({data:{...assessment,canManage:true}}))
   .mockResolvedValueOnce(Response.json({data:{business_date:assessment.businessDate}}))
   .mockResolvedValueOnce(Response.json({data:{...assessment,canManage:true}}));
  vi.stubGlobal("fetch",request);
  render(<NightAuditPanel role="manager" />);
  await screen.findByText("Operating day Nov 3, 2026");
  expect(screen.queryByRole("button",{name:"Close operating day"})).toBeNull();
  expect(screen.queryByRole("button",{name:"Review and close"})).toBeNull();
  expect(screen.getByText(/Ask the Owner to assign you/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:"Refresh night audit"}));
  fireEvent.click(await screen.findByRole("button",{name:"Review and close"}));
  fireEvent.click(screen.getByRole("button",{name:"Sign-off"}));
  const close=await screen.findByRole<HTMLButtonElement>("button",{name:"Close operating day"});
  expect(close.disabled).toBe(true);
  fireEvent.click(screen.getByRole("checkbox",{name:/I reviewed the assessment/}));
  fireEvent.click(close);
  expect(request).toHaveBeenCalledTimes(2);
  fireEvent.click(await screen.findByRole("button",{name:/^Close \w{3} \d/}));
  await screen.findByText(`Operating day ${assessment.businessDate} closed.`);
  expect(request.mock.calls[2][0]).toBe("/api/staff/night-audit/close");
  expect(JSON.parse(request.mock.calls[2][1].body)).toMatchObject({businessDate:assessment.businessDate,expectedVersion:3});
 });
});
