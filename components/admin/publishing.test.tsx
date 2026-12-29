// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { DEFAULT_WEBSITE_CONTENT } from "@/lib/website-content";
import { testHotel, testPlace } from "@/tests/fixtures/location-content";
import WebsiteContentPanel from "./website-content-panel";
import LocationContentPanel from "./location-content-panel";

const draft = structuredClone(DEFAULT_WEBSITE_CONTENT);
const website = {draft,published:draft,version:2,published_version:1,images:[]};
const location = {hotel:testHotel,places:[testPlace],routes:[],categories:[],images:[]};
const button = (name:string) => screen.getByRole("button",{name});
afterEach(()=>{ cleanup(); vi.unstubAllGlobals(); });

it("shows the impact of a Place ID-only revision and cancels without writing",async()=>{
  const fetch=vi.fn(async()=>Response.json({data:location}));
  vi.stubGlobal("fetch",fetch);
  render(<LocationContentPanel/>);
  fireEvent.click(await screen.findByRole("button",{name:"Edit"}));
  fireEvent.change(screen.getByLabelText(/Google place ID/),{target:{value:"new_id"}});
  expect(screen.getByText("Changing the hotel pin")).toBeTruthy();
  fireEvent.click(button("Save and publish"));
  const dialog=await screen.findByRole("dialog",{name:"Change the hotel location?"});
  expect(dialog.textContent).toContain("nearby places (1)");
  expect(dialog.textContent).toContain("route guides (0)");
  fireEvent.click(within(dialog).getByRole("button",{name:"Cancel"}));
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("keeps a website draft intact while editing separate location records",async()=>{
  vi.stubGlobal("fetch",vi.fn(async(url:string)=>Response.json({data:url.endsWith("/location")?location:website})));
  render(<WebsiteContentPanel/>);
  fireEvent.change(await screen.findByLabelText("Hero headline"),{target:{value:"Saved locally"}});
  fireEvent.click(button("Location & places"));
  expect(await screen.findByText("Demo location")).toBeTruthy();
  expect(screen.queryByRole("button",{name:"Review & publish"})).toBeNull();
  fireEvent.click(button("Identity & hero"));
  expect((screen.getByLabelText("Hero headline") as HTMLInputElement).value).toBe("Saved locally");
});

it("supports draft preview, keyboard-friendly gallery ordering and hero selection without publishing",async()=>{
  const fetch=vi.fn(async()=>Response.json({data:website}));
  vi.stubGlobal("fetch",fetch);
  render(<WebsiteContentPanel/>);
  fireEvent.click(await screen.findByRole("button",{name:"Mobile preview"}));
  expect(button("Mobile preview").getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(button("Photos & gallery"));
  const [first,second] = draft.media.gallery;
  fireEvent.click(button("Move " + first.label + " down"));
  expect(button("Edit photo 2 · " + first.label)).toBeTruthy();
  expect(button("Edit photo 1 · " + second.label)).toBeTruthy();
  const row=button("Edit photo 1 · " + second.label).parentElement!;
  const hero=within(row).queryByRole("button",{name:"Use as hero"});
  if (hero) fireEvent.click(hero);
  expect(within(row).getByRole("button",{name:"Current hero"})).toBeTruthy();
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("retains the recovery screen when published copy is unreadable",async()=>{
  vi.stubGlobal("fetch",vi.fn(async()=>Response.json({error:"Content needs recovery.",restoreVersion:null},{status:409})));
  render(<WebsiteContentPanel/>);
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(screen.queryByRole("button",{name:"Save draft"})).toBeNull();
  expect(screen.queryByRole("button",{name:"Restore published version"})).toBeNull();
});
