import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("components/customer/guest-requests.css", "utf8");
describe("guest request readability", () => {
  it("keeps supporting metadata legible and avoids shrinking primary text", () => {
    expect(css).toMatch(/:is\(small,time\)\s*\{[^}]*13px/);
    expect(css).not.toMatch(/font-size:\s*(?:[0-9]|10|11)px/);
  });
  it("keeps focus visible, changes columns on phones and respects motion preferences", () => {
    expect(css).toContain(":focus-visible");
    expect(css).toMatch(/\.gr-service-layout\s*\{\s*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
    expect(css).toContain("prefers-reduced-motion:no-preference");
  });
});
