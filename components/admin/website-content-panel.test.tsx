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
  const add = screen.getByRole("button", { name: "Add account" });
  const save = screen.getByRole("button", { name: "Save draft" }) as HTMLButtonElement;
  fireEvent.click(add);
  const facebook = screen.getByLabelText("Facebook link");
  fireEvent.change(facebook, { target: { value: "https://instagram.com/hotel" } });
  expect(save.disabled).toBe(true);
  expect(screen.queryByText("Test link")).toBeNull();
  fireEvent.change(facebook, { target: { value: "https://facebook.com/hotel" } });
  expect(save.disabled).toBe(false);
  expect(screen.getByRole("link", { name: "Test Facebook link" }).getAttribute("target")).toBe("_blank");
  fireEvent.click(add);
  fireEvent.change(screen.getByLabelText("Instagram link"), { target: { value: "https://instagram.com/hotel" } });
  const labels = () => Array.from(container.querySelectorAll(".hf-social a"), a => a.getAttribute("title"));
  expect(labels()).toEqual(["Facebook", "Instagram"]);
  fireEvent.click(screen.getByRole("button", { name: "Move Instagram up" }));
  expect(labels()).toEqual(["Instagram", "Facebook"]);
  fireEvent.click(screen.getByRole("checkbox", { name: "Show Facebook in footer" }));
  expect(labels()).toEqual(["Instagram"]);
  fireEvent.click(screen.getByRole("button", { name: "Remove Instagram" }));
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
  const facebook = screen.getByRole("textbox", { name: "Facebook link" }) as HTMLInputElement;
  expect(facebook.value).toBe("https://www.facebook.com/");
  fireEvent.change(facebook, { target: { value: "https://facebook.com/ourhotel" } });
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
  await screen.findByText(/Website published/);
  expect(requests.at(-1)).toEqual({ action: "publish", version: 2, reason: "Reviewed demo headline" });
  expect(data.published.identity.headline).toBe("A quiet stay in {city}.");
  expect(data.published.socialLinks[0].url).toBe("https://facebook.com/ourhotel");
});
