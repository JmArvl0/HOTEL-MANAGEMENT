import {beforeEach,describe,expect,it,vi} from "vitest";
const boundary=vi.hoisted(()=>({rpc:vi.fn(),from:vi.fn()}));
vi.mock("@/lib/supabase",()=>({supabase:boundary}));
vi.mock("@/lib/auth",()=>({authOptions:{}}));
vi.mock("next-auth",()=>({getServerSession:vi.fn()}));
const{getServerSession}=await import("next-auth");
const party=await import("@/app/api/front-desk/reservations/[id]/guests/route");
const staffClose=await import("@/app/api/staff/night-audit/close/route");
const coverage=await import("@/app/api/owner/operating-day-coverage/route");
const day=await import("@/app/api/staff/operational-date/route");
const handover=await import("@/app/api/staff/handover/route");
const issues=await import("@/app/api/staff/room-discrepancies/route");
const quote=await import("@/app/api/front-desk/fees/quote/route");
const {hotelRpc}=await import("@/lib/hotel-operations-route");
const request=(body:unknown)=>new Request("http://haven.test/api/hotel",{method:"POST",body:JSON.stringify(body),headers:{"Content-Type":"application/json"}});
beforeEach(()=>{vi.resetAllMocks();boundary.rpc.mockResolvedValue({data:{},error:null});});
describe("hotel operation routes keep their server actor and role boundaries",()=>{
 const queue = "http://haven.test/api/staff/room-discrepancies";
 it.each(["housekeeping","maintenance","admin","guest"])("does not expose the issue directory to %s",async role=>{
  vi.mocked(getServerSession).mockResolvedValue({user:{id:"actor",role}} as never);
  expect((await issues.GET(new Request(queue+"?scope=rooms"))).status).toBe(403);
  expect(boundary.from).not.toHaveBeenCalled();
  expect(boundary.rpc).not.toHaveBeenCalled();
 });
 it.each(["manager","front_desk","owner"])("loads room locations only on request for %s",async role=>{
  vi.mocked(getServerSession).mockResolvedValue({user:{id:"actor",role}} as never);
  expect((await issues.GET(new Request(queue))).status).toBe(200);
  expect(boundary.rpc).toHaveBeenCalledWith("hotel_room_discrepancy_list",{p_actor:"actor"});
  expect(boundary.from).not.toHaveBeenCalled();
  const room={id:"r1",number:"Villa A",floor:2,type:"Suite",status:"occupied",administratively_active:true};
  const query={
   select:vi.fn().mockReturnThis(),order:vi.fn().mockReturnThis(),
   range:vi.fn().mockResolvedValueOnce({data:[room]}).mockResolvedValueOnce({data:[]}),
  };
  boundary.from.mockReturnValue(query);
  const directory=await issues.GET(new Request(queue+"?scope=rooms"));
  expect(await directory.json()).toEqual({data:{rooms:[room]}});
  expect(boundary.from).toHaveBeenCalledWith("rooms");
  expect(query.select).toHaveBeenCalledWith("id,number,floor,type,status,administratively_active");
  expect(boundary.rpc).toHaveBeenCalledTimes(1);
  query.range.mockResolvedValueOnce({error:{message:"Private database error"}});
  const failed=await issues.GET(new Request(queue+"?scope=rooms"));
  expect(failed.status).toBe(503);
  expect(await failed.text()).not.toContain("Private database");
 });
 it("uses a read-only compatibility result only when the requested RPC is missing",async()=>{
  const fallback=vi.fn(async()=>({rows:[{id:"reservation"}],total:1}));
  boundary.rpc.mockResolvedValueOnce({error:{code:"PGRST202",message:"Private schema detail"}});
  const context={client:{rpc:boundary.rpc},actor:"staff"} as never;
  const response=await hotelRpc(context,"hotel_front_office_booking_page",{p_scope:"history"},fallback);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({data:{rows:[{id:"reservation"}],total:1}});
  expect(fallback).toHaveBeenCalledOnce();
  expect(boundary.rpc).toHaveBeenCalledWith("hotel_front_office_booking_page",{p_scope:"history",p_actor:"staff"});
  boundary.rpc.mockResolvedValueOnce({error:{code:"42P01",message:"Missing table"}});
  const log=vi.spyOn(console,"error").mockImplementation(()=>{});
  try{expect((await hotelRpc(context,"hotel_front_office_booking_page",{},fallback)).status).toBe(503);}finally{log.mockRestore();}
  expect(fallback).toHaveBeenCalledOnce();
 });
 it("identifies missing backend functions without exposing database diagnostics",async()=>{
  vi.mocked(getServerSession).mockResolvedValue({user:{id:"actor",role:"manager"}} as never);
  boundary.rpc.mockResolvedValue({error:{code:"PGRST202",message:"Private schema detail"}});
  const log=vi.spyOn(console,"error").mockImplementation(()=>{});
  try{const response=await day.GET();expect(response.status).toBe(503);const body=await response.json();expect(body.code).toBe("HOTEL_OPERATIONS_UNAVAILABLE");expect(body.error).not.toContain("Private schema detail");expect(log).toHaveBeenCalledWith("Hotel operation unavailable",{operation:"hotel_operating_day",code:"PGRST202"});}finally{log.mockRestore();}
 });
	it("rejects client actor fields and binds party writes to the session actor",async()=>{
		vi.mocked(getServerSession).mockResolvedValue({user:{id:"server-actor",role:"front_desk"}} as never);
		const params={params:Promise.resolve({id:"reservation"})};
		const forged=await party.POST(request({members:[{guestId:"guest",role:"primary"}],completeRegister:false,expectedVersion:0,idempotencyKey:crypto.randomUUID(),p_actor:"forged"}),params);
		expect(forged.status).toBe(400);expect(boundary.rpc).not.toHaveBeenCalled();
		const valid=await party.POST(request({members:[{guestId:"guest",role:"primary"}],completeRegister:false,expectedVersion:0,idempotencyKey:crypto.randomUUID()}),params);
		expect(valid.status).toBe(200);expect(boundary.rpc).toHaveBeenCalledWith("hotel_party_update",expect.objectContaining({p_actor:"server-actor"}));
	});
 it.each(["front_desk","housekeeping","maintenance","admin","guest"])("does not let %s close or start the operating day",async role=>{
  vi.mocked(getServerSession).mockResolvedValue({user:{id:"actor",role}} as never);
  expect((await staffClose.POST(request({businessDate:"2026-11-03",expectedVersion:1,idempotencyKey:crypto.randomUUID()}))).status).toBe(403);
  expect((await day.POST()).status).toBe(403);expect(boundary.rpc).not.toHaveBeenCalled();
 });
 it("lets the Owner close and start the operating day without Accounting",async()=>{
  vi.mocked(getServerSession).mockResolvedValue({user:{id:"owner",role:"owner"}} as never);
  const fields={businessDate:"2026-11-03",expectedVersion:1,idempotencyKey:crypto.randomUUID()};
  expect((await staffClose.POST(request(fields))).status).toBe(200);
  expect(boundary.rpc).toHaveBeenCalledWith("hotel_night_audit_close",{p_actor:"owner",p_date:fields.businessDate,p_version:1,p_key:fields.idempotencyKey});
  expect((await day.POST()).status).toBe(200);
  expect(boundary.rpc).toHaveBeenCalledWith("hotel_operating_day_activate",{p_actor:"owner"});
 });
 it("fails disabled sessions before every new mutation",async()=>{
  vi.mocked(getServerSession).mockResolvedValue({user:{id:"actor",role:"accounting",disabled:true}} as never);
  for(const action of [()=>day.POST(),()=>handover.POST(request({})),()=>quote.POST(request({})),()=>staffClose.POST(request({}))])expect((await action()).status).toBe(401);
  expect(boundary.rpc).not.toHaveBeenCalled();
 });
 it("binds staff close to the session actor and reports a revoked assignment",async()=>{
  const fields={businessDate:"2026-11-03",expectedVersion:1,idempotencyKey:crypto.randomUUID()};
  vi.mocked(getServerSession).mockResolvedValue({user:{id:"desk",role:"front_desk"}} as never);
  expect((await staffClose.POST(request(fields))).status).toBe(403);
  expect(boundary.rpc).not.toHaveBeenCalled();
  vi.mocked(getServerSession).mockResolvedValue({user:{id:"manager",role:"manager"}} as never);
  expect((await coverage.PUT(request({}))).status).toBe(403);
  expect(boundary.rpc).not.toHaveBeenCalled();
  boundary.rpc.mockResolvedValueOnce({error:{message:"OPERATING_DAY_FORBIDDEN"}});
  expect((await staffClose.POST(request(fields))).status).toBe(403);
  expect(boundary.rpc).toHaveBeenCalledWith("hotel_night_audit_close",{p_actor:"manager",p_date:fields.businessDate,p_version:1,p_key:fields.idempotencyKey});
  expect((await staffClose.POST(request(fields))).status).toBe(200);
 });
 it.each(["STALE_OPERATING_DAY","OPERATIONS_CHANGED_RETRY"])("returns a refreshable conflict for %s without leaking database messages",async code=>{
  vi.mocked(getServerSession).mockResolvedValue({user:{id:"actor",role:"owner"}} as never);
  boundary.rpc.mockResolvedValue({error:{message:`${code} internal context`}});
  const response=await staffClose.POST(request({businessDate:"2026-11-03",expectedVersion:1,idempotencyKey:crypto.randomUUID()}));
  expect(response.status).toBe(409);expect((await response.json()).error).not.toContain("internal context");
 });
});
