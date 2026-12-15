// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { DEFAULT_WEBSITE_CONTENT, websiteContentSchema } from "@/lib/website-content";
import { testHotel } from "@/tests/fixtures/location-content";
import { WebsiteFooter } from "./website-footer";

afterEach(cleanup);

it("shows labelled platform homepages in the demo without advertising fake hotel contacts", () => {
  render(<WebsiteFooter content={DEFAULT_WEBSITE_CONTENT} hotel={testHotel} />);
  const links = screen.getByRole("group", { name: "Social media" }).querySelectorAll("a");
  expect(Array.from(links, a => a.href)).toEqual([
    "https://www.facebook.com/", "https://www.instagram.com/", "https://www.tiktok.com/", "https://www.youtube.com/",
  ]);
  for (const link of links) {
    expect(link.title).toContain("homepage (demo)");
    expect(link.target).toBe("_blank");
    expect(link.rel).toContain("noopener");
  }
  expect(screen.queryByText(DEFAULT_WEBSITE_CONTENT.contact.email)).toBeNull();
  expect(screen.queryByText("Get directions")).toBeNull();
  expect(screen.getByRole("link", { name: "My reservations" }).getAttribute("href")).toBe("/my-reservations");
  const group = screen.getByRole("button", { name: "Explore" });
  expect(group.getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(group);
  expect(group.getAttribute("aria-expanded")).toBe("true");
});

it("shows only enabled social destinations in saved order and honors section visibility", () => {
  const content = websiteContentSchema.parse({
    ...DEFAULT_WEBSITE_CONTENT,
    isDemo: false,
    pageVisibility: { ...DEFAULT_WEBSITE_CONTENT.pageVisibility, gallery: false },
    socialLinks: [
      { platform: "YouTube", enabled: true, url: "https://youtube.com/@ourhotel" },
      { platform: "WhatsApp", enabled: false, url: "https://wa.me/639171234567" },
      { platform: "TikTok", enabled: true, url: "https://www.tiktok.com/@ourhotel" },
      { platform: "Messenger", enabled: true, url: "https://m.me/ourhotel" },
      { platform: "Tripadvisor", enabled: true, url: "https://www.tripadvisor.com/Hotel_Review-g1-d1-Reviews-Our_Hotel.html" },
    ],
  });
  const { container } = render(<WebsiteFooter content={content} hotel={{ ...testHotel, is_demo: false }} />);
  const links = Array.from(container.querySelectorAll<HTMLAnchorElement>(".hf-social a"));
  expect(links.map(link => link.title)).toEqual(["YouTube", "TikTok", "Messenger", "Tripadvisor"]);
  for (const link of links) {
    expect(link.target).toBe("_blank");
    expect(link.rel).toBe("noopener noreferrer");
    expect(link.href).toBe(content.socialLinks.find(item => item.platform === link.title)?.url);
  }
  expect(screen.queryByText("Photo gallery")).toBeNull();
  expect(screen.getByText(content.contact.email).getAttribute("href")).toBe("mailto:" + content.contact.email);
  expect(screen.getByText(content.contact.phone).getAttribute("href")).toBe("tel:+63280000000");
  expect(screen.getByText("Get directions").getAttribute("href")).toContain("https://www.google.com/maps/dir/");
});
