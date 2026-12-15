import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { expect, it } from "vitest";

// Use the YAML parser installed with ESLint to check the actual workflow steps.
const yaml = createRequire(import.meta.url)("js-yaml");
type Step = { run?: string; "continue-on-error"?: boolean };

it("reports high production dependency findings once without blocking the build", () => {
  const workflow = yaml.load(readFileSync(".github/workflows/ci.yml", "utf8"));
  const steps: Step[] = workflow.jobs.verify.steps;
  const audits = steps.filter(step => step.run?.startsWith("npm audit"));
  expect(audits).toEqual([expect.objectContaining({
    run: "npm audit --omit=dev --audit-level=high",
    "continue-on-error": true,
  })]);
  const commands = steps.map(step => step.run);
  const audit = steps.indexOf(audits[0]);
  expect(commands.indexOf("npm ci")).toBeGreaterThanOrEqual(0);
  expect(audit).toBeGreaterThan(commands.indexOf("npm ci"));
  expect(audit).toBeLessThan(commands.indexOf("npm run build"));
});
