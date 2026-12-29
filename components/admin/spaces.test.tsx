// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import RoomRosterPanel from "@/components/manager/room-roster-panel";
import RoomCatalogPanel from "@/components/catalog/room-catalog-panel";

const type = { id:"type1", name:"Deluxe King", active:true, version:1, beds:"King", description:"Garden view",
  amenities:["Desk"], base_rate:5000, max_guests:2, photo_urls:[], badge_color_key:null };
const room = { id:"r1", number:"105", type:type.name, administratively_active:true, floor:1,
  configuration_version:7, status:"available", housekeeping:"clean", amenity_additions:[], amenity_exclusions:[] };
const button = (name:string) => screen.getByRole("button", { name }) as HTMLButtonElement;
const change = (label:RegExp, value:string) => fireEvent.change(screen.getByLabelText(label), {target:{value}});
beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("matchMedia", () => ({ matches:false, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

async function edit(commitments:number) {
  const request = vi.fn(async (_url:string, options?: RequestInit) => options?.method === "PATCH"
    ? Response.json({error:"Reload this room."},{status:409})
    : Response.json({ data:[{...room, commitments}], roomTypes:[type] }));
  vi.stubGlobal("fetch",request);
  render(<RoomRosterPanel onOpenTypes={() => {}}/>);
  fireEvent.click(await screen.findByRole("button", {name:"Configure room 105"}));
  return request;
}

it("protects a committed room, requires acknowledgement and invalidates it after more changes", async () => {
  const request = await edit(1);
  expect((screen.getByLabelText(/^Room type/) as HTMLSelectElement).disabled).toBe(true);
  expect((screen.getByLabelText("Part of sellable inventory") as HTMLInputElement).disabled).toBe(true);
  change(/Reason for change/,"Room upgrades");
  change(/Additional amenities/,"Coffee maker");
  expect(button("Review changes").disabled).toBe(true);
  fireEvent.click(screen.getByLabelText(/I reviewed the effects/));
  expect(button("Review changes").disabled).toBe(false);
  change(/Additional amenities/,"Coffee maker, Fan");
  expect(button("Review changes").disabled).toBe(true);
  expect(request).toHaveBeenCalledTimes(1);
});

it("validates floors, previews before writing, and blocks stale retries without losing the version guard", async () => {
  const request = await edit(0);
  change(/Reason for change/,"Floor correction");
  const floor = screen.getByRole("spinbutton", { name:/^Floor/ });
  fireEvent.change(floor, { target:{ value:"2.5" } });
  expect(button("Review changes").disabled).toBe(true);
  fireEvent.change(floor, { target:{ value:"2" } });
  fireEvent.click(button("Review changes"));
  expect(screen.getByText("Before · 1")).toBeTruthy();
  expect(screen.getByText("After · 2")).toBeTruthy();
  expect(request).toHaveBeenCalledTimes(1);
  fireEvent.click(button("Save changes"));
  await screen.findByRole("button",{name:"Reload roster"});
  expect(screen.queryByRole("button",{name:"Save changes"})).toBeNull();
  const [url,init] = request.mock.calls[1];
  expect(url).toBe("/api/catalog/rooms/r1");
  expect(init?.method).toBe("PATCH");
  const body = JSON.parse(String(init?.body));
  expect(body).toMatchObject({ floor:2, version:7, reason:"Floor correction" });
  for (const key of ["status","housekeeping","number","base_rate"]) expect(body).not.toHaveProperty(key);
});

it("refreshes the catalog from its route and filters the new publication state", async () => {
  const request = vi.fn().mockResolvedValueOnce(Response.json({data:[type]}))
    .mockResolvedValueOnce(Response.json({data:[{...type, active:false}]}));
  vi.stubGlobal("fetch",request);
  render(<RoomCatalogPanel role="admin"/>);
  fireEvent.click(await screen.findByRole("button",{name:/Published/}));
  fireEvent.click(button("Refresh"));
  await screen.findByText("No room types match");
  expect(request).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByRole("button",{name:/Unpublished/}));
  await waitFor(() => expect(screen.getByRole("heading",{name:/Deluxe King/})).toBeTruthy());
});

it("lets staff promote a photo without scrambling the rest or submitting the draft", async () => {
  const photos = ["one","two","three"].map(key => "/room-samples/" + key + ".webp");
  const request = vi.fn().mockResolvedValueOnce(Response.json({data:[{...type,photo_urls:photos}]}));
  vi.stubGlobal("fetch",request);
  render(<RoomCatalogPanel role="admin"/>);
  fireEvent.click(await screen.findByRole("button",{name:"Manage photos for Deluxe King"}));
  fireEvent.click(screen.getAllByRole("button",{name:"Set as cover"})[1]);
  const images = screen.getAllByRole("img",{name:/Room photo/});
  expect(images.map(img => photos.find(url => decodeURIComponent(img.getAttribute("src") ?? "").includes(url))))
    .toEqual([photos[2], photos[0], photos[1]]);
  expect(screen.getByText("Photo 3 is now the cover.")).toBeTruthy();
  expect(request).toHaveBeenCalledTimes(1);
});

it.each(["manager","owner","admin"] as const)("shows the real Studio rate and limits %s decisions to the right role", async role => {
  const request = vi.fn().mockResolvedValueOnce(Response.json({ data: [{
    ...type, base_rate:4050.75, activeRooms:2, physicalRooms:3, room_rate_proposals:[
      {id:"p", status:"pending", proposed_rate:4200, reason:"New amenities", created_at:"2026-12-26"},
      {id:"old", status:"rejected", proposed_rate:4600, reason:"Seasonal adjustment", decision_reason:"Too high", created_at:"2026-12-19"},
    ],
  }] }));
  vi.stubGlobal("fetch", request);
  render(<RoomCatalogPanel role={role}/>);
  const heading = await screen.findByRole("heading",{ name:type.name });
  expect(screen.getByText("₱4,050.75")).toBeTruthy();
  expect(within(heading.closest("article")!).getByText("Published")).toBeTruthy();
  expect(screen.getByText("Rate pending")).toBeTruthy();
  expect(screen.queryByText("New amenities")).toBeNull();
  fireEvent.click(within(heading).getByRole("button"));
  const detail = within(await screen.findByRole("dialog"));
  expect(detail.getByText("2 of 3 active")).toBeTruthy();
  expect(detail.getByText("New amenities")).toBeTruthy();
  expect(!!detail.queryByRole("button",{name:"Approve rate"})).toBe(role !== "manager");
  expect(!!detail.queryByRole("button",{name:"Reject"})).toBe(role !== "manager");
  expect(!!detail.queryByRole("button",{name:"Archive room type"})).toBe(role !== "manager");
  expect(detail.queryByRole("button",{name:"Propose new rate"})).toBeNull();
  fireEvent.click(detail.getByText("Rate history"));
  expect(detail.getByText(/Too high/)).toBeTruthy();
  if (role !== "manager") {
    fireEvent.click(detail.getByRole("button",{name:"Archive room type"}));
    expect(detail.getByText(/the 2 active rooms/)).toBeTruthy();
    expect(detail.getByText(/Review the pending base rate/)).toBeTruthy();
  }
  expect(request).toHaveBeenCalledTimes(1);
});

it("opens plan details on demand, shows read failures and never writes during recovery", async () => {
  const request = vi.fn()
    .mockResolvedValueOnce(Response.json({data:[{...type,room_rate_plans:[{status:"pending"}]}]}))
    .mockResolvedValueOnce(Response.json({error:"Service unavailable."},{status:503}))
    .mockResolvedValueOnce(Response.json({data:[]}));
  vi.stubGlobal("fetch",request);
  render(<RoomCatalogPanel role="manager"/>);
  fireEvent.click(await screen.findByRole("button",{name:"Pending"}));
  fireEvent.click(await screen.findByRole("button",{name:"Plan pending"}));
  fireEvent.click(await screen.findByRole("button",{name:"Retry"}));
  await screen.findByRole("button",{name:"Propose rate plan"});
  expect(request.mock.calls.map(([url])=>url)).toEqual(["/api/catalog/room-types", ...Array(2).fill("/api/catalog/room-types/type1/rate-plans")]);
  expect(request.mock.calls.every(([,options])=>!options?.method || options.method==="GET")).toBe(true);
});

it("keeps archived listings out of the working grid and opens them for preview only", async () => {
  vi.stubGlobal("fetch",vi.fn().mockResolvedValueOnce(Response.json({data:[{...type,active:false,archived_at:"2026-12-20",archive_reason:"Retired wing"}]})));
  render(<RoomCatalogPanel role="owner"/>);
  await screen.findByText("No room types match");
  fireEvent.click(button("Archived"));
  fireEvent.click(button(type.name));
  const detail=within(await screen.findByRole("dialog"));
  expect(detail.getByText(/Retired wing/)).toBeTruthy();
  expect(detail.getByRole("button",{name:"Guest preview"})).toBeTruthy();
  expect(detail.queryByRole("button",{name:/Archive room type|Edit room type|Rate plans/})).toBeNull();
});
