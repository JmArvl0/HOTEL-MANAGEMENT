import { beforeEach, expect, it, vi } from "vitest";
import { GET as overview } from "@/app/api/admin/data/route";
import { GET as roster } from "@/app/api/catalog/rooms/route";
import { GET as catalog } from "@/app/api/catalog/room-types/route";

const sample = vi.hoisted(() => ({
  denied:false, broken:"", reads:[] as string[], tables:{} as Record<string, unknown[]>,
}));
vi.mock("@/lib/admin-route", () => {
  const guard = async () => sample.denied ? new Response(null,{ status:403 }) : {client:{
    from(table:string) {
      sample.reads.push(table);
      const rows = sample.tables[table] ?? [];
      return {
        select(){return this;}, order(){return this;}, in(){return this;}, not(){return this;},
        eq(){return this;}, is(){return this;}, gt(){return this;}, gte(){return this;}, lte(){return this;},
        or(){return this;}, limit(){return this;},
        range(start:number, end:number) {
          // readAllRows asks PostgREST for an exact count with the first page.
          const page = { data: rows.slice(start, end + 1), count: null as number | null };
          return Object.assign(Promise.resolve(table === sample.broken ? {error:"unavailable"} : page), {
            setHeader(name: string, value: string) {
              if (name === "Prefer" && value === "count=exact") page.count = rows.length;
            },
          });
        },
        then(resolve:(result:unknown)=>void) { resolve({ count:rows.length, data:[] }); },
      };
    },
  }};
  return {guardAdmin:guard,guardCatalog:guard,adminGuardFailed:(value:unknown)=>value instanceof Response};
});
vi.mock("@/lib/supabase", () => ({supabase:null}));
vi.mock("@/lib/email", () => ({emailConfigured: () => false}));
vi.mock("@/lib/xendit", () => ({xenditConfigured: () => false}));
vi.mock("@/lib/security-delivery", () => ({recentMailChecks: async () => []}));
const dashboard = () => overview(new Request("http://localhost/api/admin/data?section=overview"));
beforeEach(() => {
  sample.denied = false;
  sample.broken = "";
  sample.reads = [];
  sample.tables = {
    rooms:Array.from({length:501}, (_,i) => ({id:String(i), type:"Suite", administratively_active:i<500})),
    room_types:[{name:"Suite", active:true, amenities:[]}],
    user_accounts:Array.from({length:501},(_,i) => ({active:true, role:"guest", recovery_required:i===500})),
    booking_holds:[{selected_room_id:"500"}],
  };
});

it("stops denied dashboard and catalog requests before any reads", async () => {
  sample.denied = true;
  for (const read of [dashboard, roster, catalog]) expect((await read()).status).toBe(403);
  expect(sample.reads).toEqual([]);
});

it("keeps account, catalog and commitment evidence beyond the first page", async () => {
  const {data} = await (await dashboard()).json();
  expect(data.metrics).toMatchObject({activeUsers:501, recoveryRequiredUsers:1, attention:1, inactiveRooms:1});
  expect(data.asOf).toBeTruthy();
  expect((await (await catalog()).json()).data[0]).toMatchObject({physicalRooms:501, activeRooms:500});
  const rooms = (await (await roster()).json()).data;
  expect(rooms).toHaveLength(501);
  expect(rooms[500].commitments).toBeGreaterThan(0);
  expect(rooms[0].commitments).toBe(0);
});

it("never presents unavailable commitment data as an unrestricted room", async () => {
  sample.broken = "booking_holds";
  const response = await roster();
  expect(response.status).toBe(500);
  expect((await response.json()).data).toBeUndefined();
});

it("shares one type cover with the roster without sending the whole gallery", async () => {
  sample.tables.room_types = [{name:"Suite", beds:"King", photo_urls:["","/cover.webp","/second.webp"]}];
  const {roomTypes} = await (await roster()).json();
  expect(roomTypes).toEqual([{name:"Suite", beds:"King", cover:"/cover.webp"}]);
  expect(sample.reads.filter(name => name === "room_types")).toHaveLength(1);
});
