import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(
  join(process.cwd(), "components/customer/notification-history.css"),
  "utf8",
);

describe("shared notification layout contract", () => {
  it("keeps the bell preview wide enough to scan while remaining viewport safe", () => {
    expect(css).toContain("width: clamp(380px, 29vw, 420px)");
    expect(css).toContain("max-width: calc(100vw - 24px)");
  });

  it("lets long notification content wrap without crushing the row", () => {
    expect(css).toMatch(/\.cnr-copy\s*\{[\s\S]*?min-width:\s*0/);
    expect(css).toContain("overflow-wrap: anywhere");
    expect(css).toContain("-webkit-line-clamp: 2");
  });

  it("keeps the inbox beside details only where it fits", () => {
    expect(css).toContain("container: notifications / inline-size");
    expect(css).toMatch(/\.nh-inbox-list\s*\{[\s\S]*?overflow-y:\s*auto/);
    expect(css).toMatch(/@container notifications \(max-width: 720px\)[\s\S]*?\.nh-inbox-list\s*\{ display: none/);
  });

  it("uses a shared labeled severity palette in light and dark themes", () => {
    for (const sev of ["critical", "attention", "success", "info"]) {
      expect(css).toContain(`.cnr-severity.sev-${sev}`);
      expect(css.match(new RegExp(`--nh-${sev}:`, "g"))).toHaveLength(2);
    }
    expect(css).toMatch(/\.cnr-severity\s*\{[\s\S]*?font-size:\s*15px/);
  });

  it("locks the root notification bell button and icon to absolute center alignment", () => {
    expect(css).toContain(".haven-notification-bell");
    expect(css).toMatch(/\.haven-notification-bell\s*\{[\s\S]*?width:\s*38px\s*!important/);
    expect(css).toMatch(/\.haven-notification-bell\s*\{[\s\S]*?height:\s*38px\s*!important/);
    expect(css).toMatch(/\.haven-notification-bell\s*\{[\s\S]*?overflow:\s*visible\s*!important/);
    expect(css).toMatch(/\.haven-notification-bell\s+\.haven-bell-icon[\s\S]*?position:\s*absolute\s*!important/);
    expect(css).toMatch(/\.haven-notification-bell\s+\.haven-bell-icon[\s\S]*?top:\s*50%\s*!important/);
    expect(css).toMatch(/\.haven-notification-bell\s+\.haven-bell-icon[\s\S]*?left:\s*50%\s*!important/);
    expect(css).toMatch(/\.haven-notification-bell\s+\.haven-bell-icon[\s\S]*?transform:\s*translate\(-50%,\s*-50%\)\s*!important/);
  });

  it("anchors the notification badge to the top-right corner with tabular numbers", () => {
    expect(css).toMatch(/\.haven-notification-badge[\s\S]*?position:\s*absolute\s*!important/);
    expect(css).toMatch(/\.haven-notification-badge[\s\S]*?top:\s*-4px\s*!important/);
    expect(css).toMatch(/\.haven-notification-badge[\s\S]*?right:\s*-4px\s*!important/);
    expect(css).toMatch(/\.haven-notification-badge[\s\S]*?font-variant-numeric:\s*tabular-nums\s*!important/);
  });
});
