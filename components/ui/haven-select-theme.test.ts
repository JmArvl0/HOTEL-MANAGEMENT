import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const css = readFileSync(new URL("./haven-select.css", import.meta.url), "utf8");
const selectorsOf = (background: string) => [...css.matchAll(/([^{}]+)\{[^}]*--select-bg: (#\w+)/g)]
  .filter(match => match[2] === background).flatMap(match => match[1].replace(/\/\*[\s\S]*?\*\//g, "").split(",").map(part => part.trim()));

it("gives guest pages the dark dropdown whenever the light theme is off", () => {
  expect(selectorsOf("#161d27")).toContain("html:not(.theme-light) .customer-shell");
  expect(selectorsOf("#ffffff").filter(selector => selector.includes("customer-shell"))).toEqual([".theme-light .customer-shell"]);
});
