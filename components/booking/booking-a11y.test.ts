import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Task 17: the booking flow keeps a reduced-motion guard and 44px header targets.
describe("booking flow accessibility floor", () => {
  const css = readFileSync("components/booking/booking-a11y.css", "utf8");

  it("stops motion across the flow when the guest asks for reduced motion", () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)/);
    for (const scope of [".booking-page", ".guest-entry", ".customer-booking-flow", ".stay-calendar-panel", ".room-lightbox"]) expect(css).toContain(scope);
    expect(css).toMatch(/transition-duration: \.01ms !important/);
  });

  it("is loaded by every booking page", () => {
    for (const file of ["components/booking/booking-page-frame.tsx", "app/(booking)/booking/search/page.tsx", "app/(booking)/booking/rooms/[type]/page.tsx"]) {
      expect(readFileSync(file, "utf8")).toContain("booking-a11y.css");
    }
  });

  it("keeps header account links at 44px", () => {
    expect(readFileSync("app/(booking)/booking/search/search.css", "utf8")).toMatch(/\.booking-page \.sign-in-link\{[^}]*min-height:44px/);
    expect(readFileSync("app/(landing-page)/landing.css", "utf8")).toMatch(/\.coastal-landing \.sign-in-link\{[^}]*min-height:44px/);
  });
});
