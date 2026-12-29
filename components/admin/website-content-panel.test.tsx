// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DEFAULT_WEBSITE_CONTENT } from "@/lib/website-content";
import WebsiteContentPanel from "./website-content-panel";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("validates social profiles and previews visibility, order and removal before saving", async () => {
  const original = structuredClone(DEFAULT_WEBSITE_CONTENT);
  original.socialLinks = [];
  const data = { draft: original, published: original, version: 1, published_version: 0, images: [], published_at: null };
  const request = vi.fn(async () => Response.json({ data, location: null }));
  vi.stubGlobal("fetch", request);
  const { container } = render(<WebsiteContentPanel />);
  fireEvent.click(await screen.findByRole("button", { name: "Footer & social links" }));
  const add = screen.getByRole("button", { name: "Add social link" });
  const apply = () => within(screen.getByRole("dialog")).getByRole("button", { name: "Add social link" });
  const save = screen.getByRole("button", { name: "Save draft" }) as HTMLButtonElement;
  fireEvent.click(add);
  const facebook = screen.getByLabelText("Facebook link");
  fireEvent.change(facebook, { target: { value: "https://instagram.com/hotel" } });
  expect(save.disabled).toBe(true);
  expect((apply() as HTMLButtonElement).disabled).toBe(true);
  expect(screen.queryByText("Test link")).toBeNull();
  fireEvent.change(facebook, { target: { value: "https://facebook.com/hotel" } });
  expect(screen.getByRole("link", { name: "Test Facebook link" }).getAttribute("target")).toBe("_blank");
  fireEvent.click(apply());
  expect(save.disabled).toBe(false);
  fireEvent.click(add);
  fireEvent.change(screen.getByLabelText("Instagram link"), { target: { value: "https://instagram.com/hotel" } });
  fireEvent.click(apply());
  const labels = () => Array.from(container.querySelectorAll(".hf-social a"), a => a.getAttribute("title"));
  expect(labels()).toEqual(["Facebook", "Instagram"]);
  fireEvent.click(screen.getByRole("button", { name: "Move Instagram up" }));
  expect(labels()).toEqual(["Instagram", "Facebook"]);
  fireEvent.click(screen.getByRole("button", {name:"Edit Facebook"}));
  fireEvent.click(screen.getByRole("switch", { name: "Show Facebook in footer" }));
  fireEvent.click(screen.getByRole("button", {name:"Apply changes"}));
  expect(labels()).toEqual(["Instagram"]);
  fireEvent.click(screen.getByRole("button", {name:"Edit Instagram"}));
  fireEvent.click(screen.getByRole("button", { name: "Remove Instagram" }));
  fireEvent.click(screen.getByRole("button", {name:"Remove"}));
  expect(labels()).toEqual([]);
  expect(request).toHaveBeenCalledTimes(1);
});

it("retains stale edits and requires a successful save and reason before publishing", async () => {
  const original = structuredClone(DEFAULT_WEBSITE_CONTENT);
  let data = { draft: original, published: original, version: 1, published_version: 0, images: [], published_at: null };
  let rejectSave = true;
  const requests: Record<string, unknown>[] = [];
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
    if (!init?.method) return Response.json({ data, location: null });
    const body = JSON.parse(String(init.body));
    requests.push(body);
    if (body.action === "save" && rejectSave) return Response.json({ error: "Another editor saved a newer version. Reload the latest content before saving." }, { status: 409 });
    if (body.action === "save") data = { ...data, draft: body.content, version: data.version + 1 };
    if (body.action === "publish") data = { ...data, published: data.draft, version: data.version + 1, published_version: data.version + 1 };
    return Response.json({ data });
  }));
  render(<WebsiteContentPanel />);
  const headline = await screen.findByRole("textbox", { name: "Hero headline" });
  const save = screen.getByRole("button", { name: "Save draft" });
  const review = screen.getByRole("button", { name: "Review & publish" });
  fireEvent.change(headline, { target: { value: "A quiet stay in {city}." } });
  expect(screen.getByRole("heading", { name: "A quiet stay in Manila." })).toBeTruthy();
  expect((review as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(save);
  expect((await screen.findByRole("alert")).textContent).toContain("Another editor saved a newer version");
  expect((headline as HTMLInputElement).value).toBe("A quiet stay in {city}.");
  expect(data.published.identity.headline).toBe(original.identity.headline);

  rejectSave = false;
  fireEvent.click(screen.getByRole("button", { name: "Footer & social links" }));
  fireEvent.click(screen.getByRole("button", {name:"Edit Facebook"}));
  const facebook = screen.getByRole("textbox", { name: "Facebook link" }) as HTMLInputElement;
  expect(facebook.value).toBe("https://www.facebook.com/");
  fireEvent.change(facebook, { target: { value: "https://facebook.com/ourhotel" } });
  fireEvent.click(screen.getByRole("button", {name:"Apply changes"}));
  fireEvent.click(save);
  await screen.findByText(/Draft saved/);
  expect(data.published.socialLinks[0].url).toBe("https://www.facebook.com/");
  expect(data.draft.socialLinks[0].url).toBe("https://facebook.com/ourhotel");
  fireEvent.click(review);
  expect(within(screen.getByRole("table")).getByText("https://facebook.com/ourhotel")).toBeTruthy();
  const row = within(screen.getByRole("table")).getByRole("row", { name: /identity \/ headline/i });
  expect(within(row).getByText(original.identity.headline)).toBeTruthy();
  expect(within(row).getByText("A quiet stay in {city}.")).toBeTruthy();
  const publish = screen.getByRole("button", { name: "Publish saved draft" });
  expect((publish as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(screen.getByRole("textbox", { name: "Publication reason" }), { target: { value: "Reviewed demo headline" } });
  fireEvent.click(publish);
  expect(requests.at(-1)?.action).toBe("save");
  fireEvent.click(screen.getByRole("button", {name:"Confirm publish"}));
  await screen.findByText(/Website published/);
  expect(requests.at(-1)).toEqual({ action: "publish", version: 2, reason: "Reviewed demo headline" });
  expect(data.published.identity.headline).toBe("A quiet stay in {city}.");
  expect(data.published.socialLinks[0].url).toBe("https://facebook.com/ourhotel");
});

const click = (name:string) => fireEvent.click(screen.getByRole("button",{name}));
const field = (name:string, value:string) => fireEvent.change(screen.getByLabelText(name),{target:{value}});

it("compares the saved and live pages and blocks publication when property checks fail", async () => {
  const draft = structuredClone(DEFAULT_WEBSITE_CONTENT);
  draft.isDemo = false;
  draft.identity.headline = "Market mornings in {city}";
  const request = vi.fn(async () => Response.json({data:{
    draft, published:DEFAULT_WEBSITE_CONTENT, version:4, published_version:2, images:[], published_at:null,
  }, location:null}));
  vi.stubGlobal("fetch", request);
  render(<WebsiteContentPanel/>);
  fireEvent.click(await screen.findByRole("button", {name:"Review & publish"}));
  click("Compare pages");
  const review = within(screen.getByRole("dialog"));
  expect(review.getByRole("heading",{name:"Market mornings in Manila"})).toBeTruthy();
  expect(review.getByRole("heading",{name:"Your Haven in Manila."})).toBeTruthy();
  field("Publication reason", "Reviewed homepage");
  expect((review.getByRole("button",{name:"Publish saved draft"}) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(review.getByRole("button",{name:"Review client information and legal copy"}));
  expect(screen.getByRole("checkbox",{name:/I reviewed/})).toBeTruthy();
  expect(request).toHaveBeenCalledTimes(1);
});

it("keeps dining edits, added FAQs and privacy copy private across section changes", async () => {
  const request = vi.fn(async () => Response.json({data:{
    draft:DEFAULT_WEBSITE_CONTENT, published:DEFAULT_WEBSITE_CONTENT, version:4, published_version:2, images:[],
  }}));
  vi.stubGlobal("fetch", request);
  render(<WebsiteContentPanel/>);
  fireEvent.click(await screen.findByRole("button", {name:"Amenities & dining"}));
  const group = within(screen.getByRole("group", {name:"Hotel facilities"}));
  fireEvent.keyDown(group.getByRole("button",{name:"Amenities"}),{key:"ArrowRight"});
  expect(group.getByRole("button",{name:"Dining"}).getAttribute("aria-pressed")).toBe("true");
  field("Breakfast starts","");
  expect(screen.getByText(/Enter both breakfast times/)).toBeTruthy();
  field("Breakfast starts","06:15");
  field("Dining venue","Garden room");
  click("Guest information");
  click("Add FAQ");
  field("Question","Is parking included?");
  field("Answer","Yes, one space per room.");
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button",{name:"Add FAQ"}));
  click("Legal pages");
  field("Privacy policy","We use booking information to arrange your stay.");
  click("Guest information");
  expect(screen.getByText("Is parking included?")).toBeTruthy();
  click("Amenities & dining");
  expect((screen.getByLabelText("Dining venue") as HTMLInputElement).value).toBe("Garden room");
  expect(request).toHaveBeenCalledTimes(1);
});

it("checks private uploads, protects selected media and permits retrying file cleanup", async () => {
  const image = {id:"00000000-0000-4000-8000-000000000011", alt:"Guest lounge", image_kind:"property", width:400, height:300};
  const retry = {...image, id:"00000000-0000-4000-8000-000000000012", alt:"Back gate", deleting:true};
  const requests:RequestInit[] = [];
  const request = vi.fn(async (_url:string, init?:RequestInit) => {
    if (!init?.method) return Response.json({data:{
      draft:DEFAULT_WEBSITE_CONTENT, published:DEFAULT_WEBSITE_CONTENT, version:4, published_version:2, images:[retry],
    }});
    requests.push(init);
    return Response.json({data:image});
  });
  vi.stubGlobal("fetch", request);
  class BrowserURL extends URL {
    static createObjectURL = () => "blob:local";
    static revokeObjectURL = () => {};
  }
  vi.stubGlobal("URL", BrowserURL);
  render(<WebsiteContentPanel/>);
  fireEvent.click(await screen.findByRole("button",{name:"Choose hero photo"}));
  click("Upload");
  const input = screen.getByLabelText("Photo file");
  fireEvent.change(input,{target:{files:[new File(["test"], "file.txt", {type:"text/plain"})]}});
  expect(screen.getByRole("alert").textContent).toContain("5 MB");
  expect(requests).toHaveLength(0);
  fireEvent.change(input,{target:{files:[new File(["test"], "file.jpg", {type:"image/jpeg"})]}});
  field("Photo description (alt text)", image.alt);
  click("Upload private photo");
  await screen.findByText(/Photo uploaded privately/);
  expect((requests[0].body as FormData).get("imageKind")).toBe("property");
  expect((requests[0].body as FormData).get("alt")).toBe(image.alt);
  click("Use photo");
  click("Choose hero photo");
  expect(screen.queryByRole("button",{name:"Delete unused photo"})).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:/Back gate/}));
  click("Retry file cleanup");
  click("Delete photo");
  await screen.findByText("Unused photo deleted.");
  expect(requests[1].method).toBe("DELETE");
  expect(JSON.parse(String(requests[1].body))).toEqual({id:retry.id});
  expect(requests).toHaveLength(2);
});
