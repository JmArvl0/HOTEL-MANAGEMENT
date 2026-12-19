// Booking-flow accessibility audit (Task 17). Run against a dev server:
//   BASE_URL=http://localhost:3000 node scripts/booking-a11y-qa.mjs
// Reports axe WCAG 2.2 AA violations, tap targets under 44px, focus stops with
// no visible ring, and animations still running under reduced motion.
// PW_CHANNEL=msedge uses installed Edge when Playwright's Chromium is missing.
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
const axeSource = readFileSync("node_modules/axe-core/axe.min.js", "utf8");
const base = process.env.BASE_URL ?? "http://localhost:3000";
const pages = [
  "/booking/search",
  "/booking/search?checkIn=2027-01-08&checkOut=2027-01-10&guests=2",
  "/booking/rooms/Deluxe%20King?checkIn=2027-01-08&checkOut=2027-01-10&guests=2",
  "/booking/details?checkIn=2027-01-08&checkOut=2027-01-10&guests=2&roomType=Deluxe%20King",
  "/booking-policy",
];
let problems = 0;
(async () => {
  const browser = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {});
  for (const [w, h] of [[375, 812], [1280, 800]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, reducedMotion: "reduce" });
    const page = await ctx.newPage();
    for (const path of pages) {
      try { await page.goto(base + path, { waitUntil: "networkidle", timeout: 90000 }); } catch (e) { console.log("LOAD FAIL", path, e.message.slice(0, 80)); continue; }
      await page.addScriptTag({ content: axeSource });
      const res = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"] })).violations.map(v => ({ id: v.id, impact: v.impact, n: v.nodes.length, t: v.nodes.slice(0, 4).map(n => n.target.join(" ") + " :: " + (n.failureSummary || "").split("\n")[1]?.slice(0, 120)) })));
      const small = await page.evaluate(() => [...document.querySelectorAll("a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button]")].filter(el => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); if (!r.width || cs.visibility === "hidden" || el.closest("[hidden],[inert]")) return false; if (el.tagName === "A" && cs.display === "inline" && el.closest("p,li")) return false; if (el.type === "radio" || el.type === "checkbox") return false; return r.height < 44 || r.width < 24; }).slice(0, 25).map(el => `${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0]} "${(el.innerText || el.getAttribute("aria-label") || "").trim().slice(0, 30)}" ${Math.round(el.getBoundingClientRect().width)}x${Math.round(el.getBoundingClientRect().height)}`));
      const anims = await page.evaluate(() => document.getAnimations().filter(a => a.playState === "running").map(a => (a.animationName || a.transitionProperty || "js") + "@" + (a.effect?.target?.className || "").toString().slice(0, 40)).slice(0, 10));
      // focus visibility: tab through first 25 stops
      const noFocus = [];
      await page.evaluate(() => document.activeElement?.blur());
      for (let i = 0; i < 90; i++) {
        await page.keyboard.press("Tab");
        const info = await page.evaluate(() => { const el = document.activeElement; if (!el || el === document.body || el.tagName === "NEXTJS-PORTAL" || el.closest(".mobile-number-control")) return null; const cs = getComputedStyle(el); const visible = (cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0) || cs.boxShadow !== "none"; return visible ? null : `${el.tagName.toLowerCase()}#${el.id}[name=${el.name}][type=${el.type}].${String(el.className).split(" ")[0]} "${(el.innerText || el.getAttribute("aria-label") || "").trim().slice(0, 30)}" outline=${cs.outlineStyle}`; });
        if (info && !noFocus.includes(info)) noFocus.push(info);
      }
      console.log(`\n=== ${w} ${path}`);
      problems += res.length + small.length + anims.length;
      for (const v of res) console.log(` AXE ${v.id} (${v.impact}) x${v.n}\n   ` + v.t.join("\n   "));
      if (small.length) console.log(" SMALL:", small.join(" | "));
      if (anims.length) console.log(" ANIM (reduced):", anims.join(" | "));
      if (noFocus.length) console.log(" NOFOCUS:", noFocus.join(" | "));
    }
    await ctx.close();
  }
  await browser.close();
  console.log(problems ? `\n${problems} problem groups found.` : "\nNo problems found.");
  process.exitCode = problems ? 1 : 0;
})();
