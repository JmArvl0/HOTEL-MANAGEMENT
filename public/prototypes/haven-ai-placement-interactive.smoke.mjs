import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

const here = path.dirname(fileURLToPath(import.meta.url));
const dom = new JSDOM(fs.readFileSync(path.join(here, "haven-ai-placement-interactive.html"), "utf8"), {
  url: "http://localhost:3000/prototypes/haven-ai-placement-interactive.html",
  runScripts: "outside-only",
});
const { window } = dom;
const { document } = window;
window.fetch = () => { throw new Error("Prototype must not request a service"); };
window.eval(fs.readFileSync(path.join(here, "haven-ai-system-preview-data.js"), "utf8"));
window.eval(fs.readFileSync(path.join(here, "haven-ai-placement-interactive.js"), "utf8"));
const change = (element, value) => {
  element.value = value;
  element.dispatchEvent(new window.Event("change", { bubbles: true }));
};

assert.equal(document.querySelector("#role-select").options.length, 7);
assert.equal(document.querySelectorAll("#module-list button").length, 17);
assert.equal(document.querySelector("#recommendation-text").textContent, "Resolve the room assignment and await Accounting's deposit review before check-in.");
assert.equal(document.querySelector("#next-step span").textContent, "Open room board");
assert.deepEqual([...document.querySelectorAll("#fact-list .fact")].map((fact) => [fact.querySelector("span").textContent, fact.querySelector("strong").textContent]), [["Room", "No eligible assignment yet"], ["Deposit", "Submitted · Accounting review pending"]]);
assert.match(document.querySelector("#recommendation-reason").textContent, /arrival is due today/);
assert.equal(document.querySelector("#review-steps").children.length, 2);
assert.equal(document.querySelector("#priority-text").textContent, "Time-sensitive");
assert.equal(document.querySelector("#priority-scale").dataset.priority, "time");
assert.equal(document.querySelector("#recommendation-heading").textContent, "Recommended action");
assert.equal(document.querySelector("#situation-context").textContent, "Reservation HN-2041 · arrival today");
assert.equal(document.querySelector("#tab-evidence").textContent, "Why this?");
assert.equal(document.querySelector("#tab-recommendation").getAttribute("aria-selected"), "true");
assert.equal(document.querySelector("#panel-evidence").hidden, true, "Long reasoning starts in a separate tab");
assert.equal(document.querySelector("#panel-ask").hidden, true);
assert.deepEqual([...document.querySelectorAll("#fact-preview .preview-fact strong")].map((fact) => fact.textContent), ["No eligible assignment yet", "Submitted · Accounting review pending"]);
assert.ok(
  document.querySelector("#recommendation-card").compareDocumentPosition(document.querySelector("#fact-preview")) & window.Node.DOCUMENT_POSITION_FOLLOWING,
  "Recommendation appears before preview facts",
);
assert.ok(
  document.querySelector("#fact-list").compareDocumentPosition(document.querySelector(".disclosure")) & window.Node.DOCUMENT_POSITION_FOLLOWING,
  "Compact disclosure appears below facts",
);
assert.equal(document.querySelector("#tab-ask").textContent, "Ask AI");
assert.ok(document.querySelector(".assistant-footer .disclosure"), "Compact disclosure remains at the bottom of the panel");

document.querySelector("#tab-evidence").click();
assert.equal(document.querySelector("#tab-evidence").getAttribute("aria-selected"), "true");
assert.equal(document.querySelector("#panel-recommendation").hidden, true);
assert.equal(document.querySelector("#panel-evidence").hidden, false);
assert.equal(document.querySelector("#recommendation-detail").hidden, false);
assert.equal(document.querySelector("#why-heading").textContent, "Why this recommendation?");
document.querySelector("#tab-evidence").dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
assert.equal(document.querySelector("#tab-ask").getAttribute("aria-selected"), "true");
document.querySelector("#tab-ask").dispatchEvent(new window.KeyboardEvent("keydown", { key: "Home", bubbles: true }));
assert.equal(document.querySelector("#tab-recommendation").getAttribute("aria-selected"), "true");

change(document.querySelector("#result-select"), "stale");
assert.match(document.querySelector("#status-message").textContent, /source changed/);
assert.equal(document.querySelector("#next-step").hidden, true);
assert.equal(document.querySelector("#recommendation-detail").hidden, true);
assert.equal(document.querySelector("#priority-band").hidden, true, "Old guidance has no current priority");
assert.equal(document.querySelector("#priority-scale").hidden, true, "Old guidance has no attention scale");
assert.equal(document.querySelector("#recommendation-heading").textContent, "Older recommendation");
assert.equal(document.querySelector("#show-basis").hidden, false, "Stale facts remain available");
assert.equal(document.querySelector("#why-heading").textContent, "Why this needs review");
change(document.querySelector("#result-select"), "absent");
assert.match(document.querySelector("#recommendation-text").textContent, /No stored recommendation/);
assert.equal(document.querySelector("#recommendation-heading").textContent, "AI status");
document.querySelector("#event-button").click();
assert.equal(document.querySelector("#result-badge").textContent, "Current");
assert.match(document.querySelector("#analysis-time").textContent, /refreshed/);
assert.match(document.querySelector("#fact-list").textContent, /Relevant source revision 2/);
assert.equal(document.querySelector("#panel-evidence").hidden, true);

document.querySelector("#show-basis").click();
assert.equal(document.querySelector("#panel-evidence").hidden, false);
assert.equal(document.querySelector("#recommendation-detail").hidden, false);
assert.ok(document.querySelector("#recommendation-detail").compareDocumentPosition(document.querySelector("#basis-details")) & window.Node.DOCUMENT_POSITION_FOLLOWING);
assert.match(document.querySelector("#show-basis").textContent, /See why/);
document.querySelector("#tab-ask").click();
assert.equal(document.querySelector("#panel-ask").hidden, false);
assert.match(document.querySelector("#ask-context-guidance").textContent, /Resolve the room assignment/);
document.querySelector("#ask-question").value = "What should I check next?";
document.querySelector("#ask-form").dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
assert.match(document.querySelector("#ask-answer").textContent, /Sample next steps/);
document.querySelector("#theme-toggle").click();
assert.equal(document.body.classList.contains("dark"), true);

const map = window.HAVEN_AI_PREVIEW_MODULES;
assert.equal(Object.values(map).flat().length, 94);
for (const [role, modules] of Object.entries(map)) {
  change(document.querySelector("#role-select"), role);
  for (const moduleEntry of modules) {
    const button = [...document.querySelectorAll("#module-list button")].find((item) => item.textContent === moduleEntry.name);
    assert.ok(button, role + "/" + moduleEntry.name + " is navigable");
    button.click();
    assert.equal(document.querySelector("#module-title").textContent, moduleEntry.name);
    if (role === "manager" && moduleEntry.name === "HAVEN AI") {
      assert.equal(document.querySelector("#ai-panel").hidden, true);
    } else {
      assert.equal(document.querySelector("#ai-panel").hidden, false);
      assert.ok(document.querySelector("#recommendation-text").textContent.trim(), role + "/" + moduleEntry.name + " has guidance");
      assert.ok(document.querySelector("#recommendation-reason").textContent.trim(), role + "/" + moduleEntry.name + " explains the sample");
      assert.equal(document.querySelector("#review-steps").children.length, 2, role + "/" + moduleEntry.name + " has review steps");
      assert.match(document.querySelector("#priority-text").textContent, /Time-sensitive|Review needed|For awareness/);
      assert.equal(document.querySelector("#panel-evidence").hidden, true);
      assert.equal(document.querySelector("#fact-list").children.length, 2);
      assert.equal(document.querySelector("#fact-preview").children.length, 2);
    }
  }
}
change(document.querySelector("#role-select"), "accounting");
[...document.querySelectorAll("#module-list button")].find((item) => item.textContent === "Bookings").click();
assert.match(document.querySelector("#recommendation-text").textContent, /payment and refund status/);
assert.match(document.querySelector("#recommendation-reason").textContent, /Accounting review/);
change(document.querySelector("#case-select"), "overview");
assert.match(document.querySelector("#recommendation-text").textContent, /payment and refund status attached to a booking/);
assert.match(document.querySelector("#recommendation-reason").textContent, /module-level focus/);
assert.equal(document.querySelector("#priority-text").textContent, "For awareness");
document.querySelector("#module-search").value = "deposit";
document.querySelector("#module-search").dispatchEvent(new window.Event("input", { bubbles: true }));
assert.deepEqual([...document.querySelectorAll("#module-list button")].map((item) => item.textContent), ["Deposit Verification"]);

console.log("HAVEN AI interactive prototype smoke passed: 94 role/module views, recommendation/Why this?/Ask tabs, status visualization, keyboard tabs, result states, theme, search, and role scope.");
window.close();
