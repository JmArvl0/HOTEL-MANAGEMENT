import { beforeEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/manager/maintenance/[id]/escalate/route";
import { withRepairArtwork } from "./repair-artwork";

const state = vi.hoisted(() => ({ rpc:vi.fn(), order:vi.fn(), role:"manager" }));
vi.mock("next-auth", () => ({ getServerSession: async () => ({ user: { id:"M-2", role:state.role } }) }));
vi.mock("@/lib/auth", () => ({ authOptions:{} }));
vi.mock("@/lib/supabase", () => ({ supabase:{
  rpc: state.rpc,
  from: () => ({select: () => ({eq: () => ({ maybeSingle:state.order })})}),
} }));

const escalate = (reason:string) => POST(new Request("http://hotel.test", {
  method:"POST", body:JSON.stringify({ priority:"urgent", reason }),
}), { params: Promise.resolve({id:"MO-1"}) });

beforeEach(() => {
  state.role="manager";
  state.order.mockReset().mockResolvedValue({data:{priority:"normal",status:"open"}});
  state.rpc.mockReset().mockResolvedValue({error:null});
});

it.each([
  ["normal", "Repeat failure before check-in", "high"],
  ["normal", "Room door will not lock", "urgent"],
  ["high", "Service delay, guest waiting", "urgent"],
])("checks the stored %s priority and the reason %s", async (priority, reason, target) => {
  state.order.mockResolvedValue({data:{priority,status:"open"}});
  expect((await escalate(reason)).status).toBe(200);
  expect(state.rpc).toHaveBeenCalledWith("manager_escalate_maintenance",{
    p_order_id:"MO-1", p_priority:target, p_reason:reason, p_manager_user_id:"M-2",
  });
});

it.each([["critical","open"],["urgent","open"],["normal","completed"],["normal","cancelled"]])("rejects %s %s",async(priority,status)=>{
  state.order.mockResolvedValue({data:{priority,status}});
  expect((await escalate("Repeat failure")).status).toBe(409);
  expect(state.rpc).not.toHaveBeenCalled();
});

it("retains the coordination gate before looking up the order", async () => {
  state.role="housekeeping";
  expect((await escalate("Sparks appearing")).status).toBe(403);
  expect(state.order).not.toHaveBeenCalled();
});

it("retains explicit custom equipment without copying guest or event notes",async()=>{
  const db = {from:(table:string)=>({select:()=>({eq:()=>({in:async()=>({data:table==="guest_requests"?
    [{id:"g",equipment:"thermostat",request:"private"}]:
    [{order_id:"a",equipment:"lock",note:"private"},{order_id:"b",equipment:"invalid"}]})})})})};
  const orders=[{id:"a"},{id:"b"},{id:"c",guest_request_id:"g"}];
  expect(await withRepairArtwork(db as never, orders)).toEqual([
    {id:"a",equipment:"lock"},{id:"b"},{id:"c",guest_request_id:"g",equipment:"thermostat"},
  ]);
  expect(await withRepairArtwork({} as never, orders)).toEqual(orders);
});
