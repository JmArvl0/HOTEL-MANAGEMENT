import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";

const root = new URL("./", import.meta.url);
const html = readFileSync(new URL("haven-modal-system.html", root), "utf8");
const script = readFileSync(new URL("haven-modal-system.js", root), "utf8");
const dom = new JSDOM(html, { url: "http://localhost/prototypes/haven-modal-system.html", runScripts: "outside-only" });
const { window } = dom;
const { document } = window;
window.eval(script);

const click = element => {
  assert.ok(element, "Expected a clickable preview control");
  element.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
};
const select = selector => document.querySelector(selector);
const roleButtons = [...document.querySelectorAll("#role-filters button")];
assert.equal(roleButtons.length, 9, "All account areas have a filter");
assert.equal(document.querySelectorAll("#pattern-list .pattern").length, 22, "Every representative modal preview appears in All accounts");
assert.equal(document.querySelectorAll(".coverage-role").length, 8, "Every live account area has a coverage map");

for (const roleButton of roleButtons) {
  click(roleButton);
  assert.ok(document.querySelectorAll("#pattern-list .pattern").length > 0, `${roleButton.textContent} has previews`);
  click(select("#open-selected"));
  assert.ok(select('.preview-modal[role="dialog"]'), `${roleButton.textContent} opens a dialog`);
  assert.ok(select(".preview-modal .modal-footer"), "Actions stay in the footer");
  document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  assert.equal(select(".preview-modal"), null, "Escape closes the preview");
}

click(select('[data-role="All accounts"]'));
for (const id of [...document.querySelectorAll("#pattern-list .pattern")].map(pattern => pattern.dataset.select)) {
  click(select(`#pattern-list [data-select="${id}"]`));
  click(select("#open-selected"));
  assert.equal(select("#modal-title")?.textContent, select(`#pattern-list [data-select="${id}"] strong`)?.textContent, "Selected title matches the opened preview");
  assert.ok(select(".preview-modal .modal-body")?.children.length, "Preview has content");
  assert.ok(select(".preview-modal .modal-footer")?.children.length, "Preview has a footer action");
  click(select('.preview-modal [aria-label="Close dialog"]'));
}

for (const flow of [...document.querySelectorAll("#coverage-map [data-preview]")]) {
  click(flow);
  assert.ok(select(".preview-modal"), `${flow.textContent} opens a mapped preview`);
  click(select('.preview-modal [aria-label="Close dialog"]'));
}

click(select('[data-role="Guest"]'));
assert.equal(document.body.dataset.context, "guest", "Guest view uses its light portal context");
assert.equal(document.body.dataset.theme, "light", "Guest portal uses the public light palette");
click(select('[data-select="account"]'));
click(select("#open-selected"));
assert.ok(select(".profile-hero")?.textContent.includes("Guest account"), "Shared account preview follows the selected role");
click(select('.preview-modal [aria-label="Close dialog"]'));
click(select('[data-select="transport"]'));
click(select("#open-selected"));
click(select('[data-action="submit-sample"]'));
assert.ok(select('.preview-modal [role="alert"]'), "Required guest fields show validation");
click(select('.preview-modal [aria-label="Close dialog"]'));

click(select('[data-role="Front Desk"]'));
assert.equal(document.body.dataset.theme, "dark", "Staff preview restores its shell theme");
click(select('[data-select="wizard"]'));
click(select("#open-selected"));
click(select('[data-action="next"]'));
assert.ok(select('.preview-modal [role="alert"]'), "Check-in requires its identity checks");
click(select("#id-verified"));
click(select("#guest-present"));
click(select('[data-action="next"]'));
assert.ok(select(".step.done"), "Check-in advances after both checks");
click(select('.preview-modal [aria-label="Close dialog"]'));

click(select('[data-role="Housekeeping"]'));
click(select('[data-select="housekeeping"]'));
click(select("#open-selected"));
click(select('[data-action="submit-checklist"]'));
assert.ok(select('.preview-modal [role="alert"]'), "Checklist requires all room checks");
click(select('.preview-modal [aria-label="Close dialog"]'));

console.log("All-account modal prototype smoke passed: 9 filters, 22 previews, 8 role maps, mapped flows, Escape, wizard, checklist, and form validation.");
