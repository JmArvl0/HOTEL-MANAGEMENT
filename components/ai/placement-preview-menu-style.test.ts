import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("components/ai/placement-preview-drawer.css", "utf8");

describe("assistant card styles", () => {
  it("takes its text and background from tokens that change together in dark mode", () => {
    expect(css).toContain("--preview-paper: var(--surface-overlay,");
    expect(css).toContain("--preview-ink: var(--color-fg,");
    expect(css).toContain("--preview-muted: var(--color-fg-muted,");
  });

  it("hides the assistant while the sliding menu is open, so it cannot cover menu items", () => {
    expect(css).toMatch(/@media \(max-width: 1000px\) \{\s*\.app-shell:has\(> \.sidebar\.open\) \.haven-ai-placement-preview \{ display: none; \}/);
  });
});
