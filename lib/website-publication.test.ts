import { beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/admin/website/route";
import { DEFAULT_WEBSITE_CONTENT as content } from "./website-content";
import { changesHotelPin, publicationChecks } from "./website-publication";
import { testHotel } from "@/tests/fixtures/location-content";

const mock = vi.hoisted(() => ({rpc:vi.fn(), denied:false, refresh:vi.fn()}));
vi.mock("@/lib/admin-route", () => ({
  guardAdmin: async () => mock.denied ? new Response(null,{status:403}) : { actorId:"editor", client:{rpc:mock.rpc} },
  adminGuardFailed:(value:unknown) => value instanceof Response,
}));
vi.mock("@/lib/location-content-server",()=>({getPublishedLocation:async()=>({content:{hotel:null},unavailable:true})}));
vi.mock("@/lib/public-booking-information-server",()=>({getPublicBookingInformation:async()=>null}));
vi.mock("next/cache",()=>({revalidatePath:mock.refresh}));

const record = {draft:content,published:content,version:4,published_version:2,images:[]};
const submit = (action:string) => POST(new Request("https://hotel.invalid/api/admin/website",{
  method:"POST",body:JSON.stringify({action,version:4,reason:"Review complete",content}),
}));
beforeEach(()=>{
  mock.denied=false;
  mock.rpc.mockReset().mockResolvedValue({data:record});
  mock.refresh.mockReset();
});

it("keeps the admin guard ahead of the editor read and write",async()=>{
  mock.denied=true;
  expect((await GET()).status).toBe(403);
  expect((await submit("publish")).status).toBe(403);
  expect(mock.rpc).not.toHaveBeenCalled();
});

it("reports failed location checks without treating them as a missing property",async()=>{
  const result=await (await GET()).json();
  expect(result.locationUnavailable).toBe(true);
  expect(result.location).toBeNull();
});

it("never substitutes demo data or overwrites an invalid record",async()=>{
  mock.rpc.mockResolvedValue({data:{...record,draft:{}}});
  const response=await GET();
  expect(response.status).toBe(409);
  expect(await response.json()).toMatchObject({restoreVersion:4});
  for(const action of ["save","publish"]) expect((await submit(action)).status).toBe(409);
  mock.rpc.mockResolvedValue({data:{...record,published:{}}});
  expect((await submit("discard")).status).toBe(409);
  expect(mock.rpc.mock.calls.every(([name])=>name==="website_landing_admin")).toBe(true);
});

it("only offers version-checked restoration from a valid published document",async()=>{
  mock.rpc.mockResolvedValueOnce({data:{...record,draft:null}});
  expect((await submit("discard")).status).toBe(200);
  expect(mock.rpc).toHaveBeenLastCalledWith("website_landing_write",expect.objectContaining({p_version:4,p_action:"discard",p_actor:"editor"}));
  mock.rpc.mockResolvedValueOnce({data:{...record,version:5}});
  expect((await submit("publish")).status).toBe(409);
});

it("preserves committed publication if one cache refresh fails",async()=>{
  mock.refresh.mockImplementationOnce(()=>{throw Error("Cache unavailable");});
  const response=await submit("publish");
  expect(response.ok).toBe(true);
  expect((await response.json()).refreshPending).toBe(true);
  expect(mock.refresh).toHaveBeenCalledWith("/gallery");
  expect(mock.rpc.mock.calls.filter(([name])=>name==="website_landing_write")).toHaveLength(1);
});

it("matches hotel revision fields and requires real property photos for client mode",()=>{
  expect(changesHotelPin(testHotel,{...testHotel,google_place_id:"new_pin"})).toBe(true);
  expect(changesHotelPin(testHotel,{...testHotel,entrance_notes:"Side entrance"})).toBe(false);
  expect(publicationChecks(content,[],null,true)).toEqual([]);
  const client = {...content,isDemo:false,clientInformationReviewed:true};
  const checks = publicationChecks(client,[],{...testHotel,is_demo:false},false);
  expect(checks.filter(item=>!item.ready).map(item=>item.area)).toEqual([0,2]);
  expect(publicationChecks(client,[],testHotel,true).find(check=>check.area===4)?.ready).toBe(false);
});
