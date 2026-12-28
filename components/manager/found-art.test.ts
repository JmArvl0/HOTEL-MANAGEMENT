import { describe, expect, it } from "vitest";
import { foundCategory, foundChoices } from "./found-art";

describe("Lost & Found illustrations", () => {
  it("respects the explicit item type in a staff description after reload", () => {
    for (const [category, label] of Object.entries(foundChoices)) {
      expect(foundCategory(label + " · Blue wallet and keys inside")).toBe(category);
    }
  });

  it.each([
    ["Wireless headphones", "headphones"], ["Silver wristwatch", "watch"],
    ["Payong na pula", "umbrella"], ["Mga susi sa lobby", "keys"],
    ["Leather card holder", "wallet"], ["Stainless tumbler", "bottle"],
    ["Monkey plush", "generic"], ["Microphone stand", "generic"],
    ["Unknown object", "generic"], ["", "generic"],
  ])("matches whole item words in %s", (description, category) => {
    expect(foundCategory(description)).toBe(category);
  });
});
