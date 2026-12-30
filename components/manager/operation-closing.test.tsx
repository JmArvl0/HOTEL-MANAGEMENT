// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { guestMergeCommitSchema, guestMergeFields } from "@/lib/guest-merge";
import { duplicateReviewSchema, feeChargeSchema } from "@/lib/hotel-operations";
import GuestDuplicatesPanel from "./guest-duplicates-panel";
import HotelFeePicker, { HotelFeeCatalog } from "./hotel-fee-picker";
import NightAuditPanel from "./night-audit-panel";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const reply = (data: unknown) => Response.json({data});
const failure = () => Response.json({error:"Unable to save. Please try again."}, {status:503});
const button = (name:string | RegExp) => screen.getByRole<HTMLButtonElement>("button",{name});
const click = (name:string | RegExp) => fireEvent.click(button(name));
const fee = {code:"BED", name:"Extra bed", version:3, unit_amount:1200, active:true};
const saved = {business_date:"2026-12-27", closed_at:"2026-12-27T22:10:00Z", snapshot:{
  roomAccrual:5500, received:7900, refunds:450, netReceipts:7450, outstanding:100,
}};
const audit = {
  active:true, businessDate:"2026-12-28", calendarDate:"2026-12-28", version:4, blockers:[], warnings:[],
  canManage:true, metrics:saved.snapshot, recentCloses:[saved],
  roomCharges:[{reservationId:"ABC", room:"303", guest:"Sample room guest", roomType:"Deluxe", amount:5500}],
};
const guests = [{id:"GST-100",name:"Sara S."},{id:"GST-300",name:"Sara R."}];
const match = {pairKey:"GST-100:GST-300", reason:"Exact normalized email", evidence:"s***@example.test", guests, decision:null};
const preview = {
  source:guests[1], survivor:guests[0], activeFlags:{source:1,survivor:0}, referenceCounts:{stays:{source:2,survivor:3}},
  fields:Object.fromEntries(guestMergeFields.map(key => [key, {source:"Source value", survivor:"Default value"}])),
  canMerge:true, blockingReasons:[], fingerprint:"b".repeat(64),
};

it("retains financial details for supervisors and limits exports to the Owner workspace", async () => {
  vi.stubGlobal("fetch",vi.fn(async()=>reply(audit)));
  for (const role of ["manager","owner"] as const) {
    const view=render(<NightAuditPanel role={role}/>);
    fireEvent.click(await screen.findByRole("button",{name:"Closed days"}));
    fireEvent.click(within(screen.getByRole("dialog",{name:"Closed days"})).getByRole("button",{name:/Dec 27, 2026/}));
    const card=within(screen.getByRole("dialog",{name:"Saved close"}));
    expect(card.getByText("Refunds")).toBeTruthy();
    const control=card.queryByLabelText("Download closed day 2026-12-27");
    if(role==="owner") {
      expect(control).toBeTruthy();
      fireEvent.click(control!);
      const formats = await screen.findAllByRole("option");
      expect(formats.map(row=>row.textContent)).toEqual(["Finance handoff (JSON)","CSV file","Excel workbook","PDF summary"]);
    } else expect(control).toBeNull();
    view.unmount();
  }
});

it("excludes amounts and guest charge details from the Front Desk print preview even with a financial response",async()=>{
  vi.stubGlobal("fetch",vi.fn(async()=>reply(audit)));
  render(<NightAuditPanel role="front_desk"/>);
  fireEvent.click(await screen.findByRole("button",{name:"Report"}));
  const report=within(screen.getByRole("dialog",{name:"Operating-day report"}));
  expect(report.getByText("Required before close")).toBeTruthy();
  expect(report.queryByText(/Room charges|Sample room guest|Net receipts|₱/)).toBeNull();
  expect(screen.queryByText("Closed days")).toBeNull();
});

it("keeps tracking activation behind the server capability and a separate confirmation", async()=>{
  const request=vi.fn(async(url:string, init?:RequestInit)=>url.endsWith("operational-date")&&init?.method==="POST" ? reply({ok:true}) : reply({...audit,active:false}));
  vi.stubGlobal("fetch",request);
  render(<NightAuditPanel role="owner"/>);
  fireEvent.click(await screen.findByRole("button",{name:"Start operating-day tracking"}));
  expect(request).toHaveBeenCalledTimes(1);
  click("Confirm tracking activation");
  await waitFor(()=>expect(request).toHaveBeenCalledTimes(3));
  expect(request.mock.calls[1][0]).toBe("/api/staff/operational-date");
});

it("filters the fee directory and routes editing to the Owner rules editor",async()=>{
  const edit=vi.fn();
  vi.stubGlobal("fetch",vi.fn(async()=>reply([fee,{...fee,name:"Airport transfer",code:"RIDE",active:false}])));
  render(<HotelFeeCatalog onEdit={edit}/>);
  await screen.findByRole("button",{name:/Extra bed/i});
  click("Inactive");
  expect(screen.queryByText("Extra bed")).toBeNull();
  click(/Airport transfer/);
  expect(screen.getByRole("dialog",{name:"Airport transfer"})).toBeTruthy();
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", {name:"Edit in Haven Money"}));
  expect(edit).toHaveBeenCalledTimes(1);
  expect(edit).toHaveBeenCalledWith(expect.objectContaining({code:"RIDE"}));
});

it("requires a new quote after changing quantity and reuses the original key when retrying a charge",async()=>{
  const posted=vi.fn();
  let attempts=0;
  const request=vi.fn(async(url:string,init?:RequestInit)=>{
    if(url.endsWith("/quote")) {
      const {quantity}=feeChargeSchema.parse(JSON.parse(String(init?.body)));
      return reply({code:fee.code,version:fee.version,quantity,amount:fee.unit_amount*quantity});
    }
    if(url.endsWith("/charge")) return ++attempts===1 ? failure() : reply({chargeId:"posted-fee",amount:2400});
    return reply([fee]);
  });
  vi.stubGlobal("fetch",request);
  render(<HotelFeePicker reservationId="stay/1" onPosted={posted}/>);
  fireEvent.click(await screen.findByRole("button",{name:/Extra bed/i}));
  click("Review fee");
  await screen.findByRole("button",{name:"Post quoted fee"});
  const count=screen.getByLabelText("Quantity");
  fireEvent.change(count,{target:{value:"1.5"}});
  expect(button("Review fee").disabled).toBe(true);
  expect(screen.queryByText("Post quoted fee")).toBeNull();
  fireEvent.change(count,{target:{value:"2"}});
  click("Review fee");
  await screen.findByRole("button",{name:"Post quoted fee"});
  click("Post quoted fee");
  await screen.findByRole("alert");
  expect(posted).not.toHaveBeenCalled();
  click("Post quoted fee");
  await screen.findByText("Fee posted to the folio.");
  expect(posted).toHaveBeenCalledTimes(1);
  const charges=request.mock.calls.filter(([url])=>url.endsWith("stay%2F1/charge")).map(([,init])=>feeChargeSchema.parse(JSON.parse(String(init?.body))));
  expect(charges).toHaveLength(2);
  expect(charges[0]).toEqual(charges[1]);
  expect(charges[0]).toMatchObject({feeCode:"BED",quantity:2,catalogVersion:3});
});

it("opens a specific identity review from Brief and records a decision without merging",async()=>{
  const request=vi.fn(async(_url:string,init?:RequestInit)=>reply(init?.method==="POST"?{ok:true}:[match]));
  vi.stubGlobal("fetch",request);
  render(<GuestDuplicatesPanel focusId={match.pairKey}/>);
  await screen.findByRole("dialog",{name:"Review pair"});
  expect(button("Record review").disabled).toBe(true);
  click("Keep separate");
  fireEvent.change(screen.getByLabelText("Evidence and reason"),{target:{value:" Shared family email "}});
  click("Record review");
  await screen.findByText("Identity review recorded.");
  const writes=request.mock.calls.filter(([,init])=>init?.method==="POST");
  expect(writes).toHaveLength(1);
  expect(writes[0][0]).toBe("/api/staff/guests/duplicates");
  expect(duplicateReviewSchema.parse(JSON.parse(String(writes[0][1]?.body)))).toEqual({
    pairKey:match.pairKey,decision:"do_not_merge",reason:"Shared family email",
  });
});

it("blocks a protected match and only submits a verified, confirmed merge using the preview evidence",async()=>{
  let blocked=true;
  const request=vi.fn(async(url:string,init?:RequestInit)=>{
    if(url.endsWith("/preview")) return reply(blocked?{...preview,canMerge:false,blockingReasons:["Linked login"]}:preview);
    return reply(init?.method==="POST"?{ok:true}:[match]);
  });
  vi.stubGlobal("fetch",request);
  render(<GuestDuplicatesPanel/>);
  fireEvent.click(await screen.findByRole("button",{name:"Preview merge"}));
  click("Load merge preview");
  await screen.findByText("Linked login");
  expect(screen.queryByText("Review result")).toBeNull();
  blocked=false;
  click("Refresh merge preview");
  const reason=await screen.findByLabelText("Merge reason and identity evidence");
  fireEvent.change(reason,{target:{value:"Identity verified by Front Desk"}});
  fireEvent.click(screen.getByRole("checkbox"));
  click(/Joining record · Display name/);
  expect(button("Review result").disabled).toBe(true);
  fireEvent.click(screen.getByRole("checkbox"));
  click("Review result");
  expect(request.mock.calls.some(([url])=>url.endsWith("/merge"))).toBe(false);
  click("Merge records");
  await screen.findByText(/GST-300 was merged into GST-100/);
  const writes=request.mock.calls.filter(([url])=>url.endsWith("/merge"));
  expect(writes).toHaveLength(1);
  expect(guestMergeCommitSchema.parse(JSON.parse(String(writes[0][1]?.body)))).toMatchObject({
    sourceId:"GST-300",survivorId:"GST-100",fingerprint:preview.fingerprint,
    fieldChoices:{name:"source",phone:"survivor"},
  });
});
