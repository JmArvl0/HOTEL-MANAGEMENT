import { describe, expect, it } from "vitest";
import { DEFAULT_WEBSITE_CONTENT, websiteContentSchema, websiteText, websitePhotoKeys, websiteContentChanges } from "./website-content";

describe("website content contract", () => {
  it("seeds only unconfigured demos, never restores deleted links or carries placeholders into client content", () => {
    const legacy = { ...DEFAULT_WEBSITE_CONTENT, socialLinks: undefined };
    const demo = websiteContentSchema.parse(legacy);
    expect(demo.socialLinks.map(link => link.platform)).toEqual(["Facebook", "Instagram", "TikTok", "YouTube"]);
    expect(websiteContentSchema.parse({ ...demo, socialLinks: [] }).socialLinks).toEqual([]);
    expect(websiteContentSchema.parse({ ...legacy, isDemo: false }).socialLinks).toEqual([]);
    demo.socialLinks[0].url = "https://facebook.com/ourhotel";
    expect(websiteContentSchema.parse({ ...demo, isDemo: false }).socialLinks).toEqual([demo.socialLinks[0]]);
  });
  it("preserves ordered visible and hidden accounts", () => {
    const socialLinks = [
      { platform: "Instagram", url: "https://www.instagram.com/our.hotel/", enabled: false },
      { platform: "Facebook", url: "https://facebook.com/profile.php?id=1234", enabled: true },
    ];
    const next = websiteContentSchema.parse({ ...DEFAULT_WEBSITE_CONTENT, socialLinks });
    expect(next.socialLinks).toEqual(socialLinks);
    expect(websiteContentChanges(DEFAULT_WEBSITE_CONTENT, next).some(change => change.after === socialLinks[0].url)).toBe(true);
    expect(websiteContentSchema.safeParse({ ...next, socialLinks: [...socialLinks, socialLinks[0]] }).success).toBe(false);
  });
  it.each(["", "http://facebook.com/hotel", "https://facebook.com", "https://facebook.com.example.com/hotel",
    "https://instagram.com/hotel", "https://facebook.com/l.php?u=example", "javascript:alert(1)"])(
    "rejects an invalid Facebook destination %s", url => {
      expect(websiteContentSchema.safeParse({ ...DEFAULT_WEBSITE_CONTENT, socialLinks: [{ platform: "Facebook", url, enabled: true }] }).success).toBe(false);
    });
  it("shows actual before/after values for publication without including stable identifiers", () => {
    const next = structuredClone(DEFAULT_WEBSITE_CONTENT); next.contact.phone = "+63 2 8123 4567";
    expect(websiteContentChanges(DEFAULT_WEBSITE_CONTENT, next)).toEqual([{ field: "contact / phone", before: DEFAULT_WEBSITE_CONTENT.contact.phone, after: "+63 2 8123 4567" }]);
    expect(websiteContentChanges(next, next)).toEqual([]);
  });
  it("keeps the default property explicitly fictional with credited place-photo choices", () => {
    expect(DEFAULT_WEBSITE_CONTENT.isDemo).toBe(true);
    expect(DEFAULT_WEBSITE_CONTENT.clientInformationReviewed).toBe(false);
    expect(websiteText(DEFAULT_WEBSITE_CONTENT.identity.headline, DEFAULT_WEBSITE_CONTENT)).toBe("Your Haven in Manila.");
    expect(websitePhotoKeys(DEFAULT_WEBSITE_CONTENT)).toContain("rizal");
  });
  it("rejects arbitrary image URLs and invalid contact information", () => {
    const copy = structuredClone(DEFAULT_WEBSITE_CONTENT);
    copy.media.heroImageKey = "https://unmanaged.example/image.jpg";
    expect(websiteContentSchema.safeParse(copy).success).toBe(false);
    copy.media.heroImageKey = "room"; copy.contact.email = "not an email";
    expect(websiteContentSchema.safeParse(copy).success).toBe(false);
  });
  it("does not accept duplicated financial rules or operational inventory", () => {
    const parsed = websiteContentSchema.parse({ ...DEFAULT_WEBSITE_CONTENT, policies: { depositPercent: 99 }, rooms: [{ number: "101" }] });
    expect(parsed).not.toHaveProperty("policies"); expect(parsed).not.toHaveProperty("rooms");
  });
  it("supports additions/removals and section visibility while retaining identity validation", () => {
    const content = structuredClone(DEFAULT_WEBSITE_CONTENT);
    content.amenities = []; content.media.gallery = []; content.customFaq = []; content.pageVisibility.gallery = false;
    expect(websiteContentSchema.safeParse(content).success).toBe(true);
    content.identity.shortName = "An impractically long wordmark";
    expect(websiteContentSchema.safeParse(content).success).toBe(false);
  });
});
