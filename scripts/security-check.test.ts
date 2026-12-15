import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("keeps the operator report to five SELECTs with a problem column", () => {
  const statements = readFileSync("scripts/sql/security-check.sql", "utf8")
    .replace(/--.*$/gm, "").split(";").map(sql => sql.trim()).filter(Boolean);
  expect(statements).toHaveLength(5);
  for (const sql of statements) {
    expect(sql).toMatch(/^select\s+'[a-z_]+'\s+as\s+problem\b/i);
    expect(sql).not.toMatch(/\b(?:alter|create|drop|grant|revoke|truncate|call|do|into)\b/i);
  }
});

it("runs the permission assertions after the full database replay in CI", () => {
  const workflow = readFileSync(".github/workflows/ci.yml", "utf8").replace(/\r\n/g, "\n");
  const replay = workflow.indexOf("node scripts/backend-remediation-db-test.mjs\n");
  expect(replay).toBeGreaterThan(0);
  expect(workflow.indexOf("node scripts/security-check-db-test.mjs")).toBeGreaterThan(replay);
});

it("restricts the exact legacy procedure without installing or invoking it", () => {
  const sql = readFileSync("supabase/migrations/20261215020000_restrict_haven_replace_functions.sql", "utf8")
    .replace(/--.*$/gm, "").replace(/\s+/g, " ").toLowerCase();
  const helper = "public.haven_replace_functions(text[], text, text, integer)";
  expect(sql).toContain("if to_regprocedure(");
  expect(sql).toContain(`revoke all on procedure ${helper} from public, anon, authenticated;`);
  expect(sql).toContain(`grant execute on procedure ${helper} to service_role;`);
  expect(sql).not.toMatch(/\b(create|drop|alter|call)\b/);
});
