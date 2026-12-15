// Run after backend-remediation-db-test.mjs. Only the loopback clone is used.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { hotelTestDatabase } from "./hotel-db-test-helpers.mjs";

const sql = readFileSync("scripts/sql/security-check.sql", "utf8");
const suite = await hotelTestDatabase();
const { db } = suite;

async function check() {
  await db.query("begin read only");
  try {
    const results = await db.query(sql);
    assert.equal(results.length, 5);
    for (const result of results) {
      assert.equal(result.command, "SELECT");
      assert.equal(result.fields[0].name, "problem");
    }
    return results.map(result => result.rows);
  } finally {
    await db.query("rollback");
  }
}

try {
  const ledger = await db.query("select version from supabase_migrations.schema_migrations");
  const applied = new Set(ledger.rows.map(row => row.version));
  const missing = readdirSync("supabase/migrations").filter(file =>
    file.endsWith(".sql") && !applied.has(file.split("_")[0]));
  assert.deepEqual(missing, [], "Replay all migrations before checking permissions");

  const [execute, searchPath, access, rls, buckets] = await check();
  assert.deepEqual([...execute, ...searchPath, ...access], []);
  console.log("PASS no public function, search path or table permission findings");
  console.log("INFO RLS disabled", rls.map(row => row.relation));
  console.log("INFO public buckets", buckets.map(row => row.bucket_name));

  // The legacy procedure is absent from clean replays. Simulate its hosted
  // grants with an inert stand-in in this disposable clone.
  const helper = "public.haven_replace_functions(text[], text, text, integer)";
  const exists = await db.query("select to_regprocedure($1) as helper", [helper]);
  assert.equal(exists.rows[0].helper, null);
  await db.query(`
    create procedure ${helper} language plpgsql as 'begin null; end';
    grant execute on procedure ${helper} to public, anon, authenticated;
    revoke execute on procedure ${helper} from service_role;
  `);
  const [legacy] = await check();
  assert.deepEqual(legacy.map(row => row.role_name).sort(), ["anon", "authenticated", "public"]);
  await db.query(readFileSync("supabase/migrations/20261215020000_restrict_haven_replace_functions.sql", "utf8"));
  const [restricted] = await check();
  assert.deepEqual(restricted, []);
  const service = await db.query("select has_function_privilege('service_role', $1, 'execute') as allowed", [helper]);
  assert.equal(service.rows[0].allowed, true);
  console.log("PASS legacy procedure restricted to owner and service role");

  // Intentional regressions in this disposable clone prove each report can fire.
  await db.query(`
    create function public.security_check_probe() returns integer
      language sql security definer set statement_timeout = '1s' as 'select 1';
    grant execute on function public.security_check_probe() to public;
    create table public.security_check_table (id integer);
    create view public.security_check_view as select id from public.security_check_table;
    grant insert, update, delete on public.security_check_table to anon;
    grant select on public.security_check_view to authenticated;
    insert into storage.buckets(id, name, public) values ('check-id', 'check-name', true);
  `);
  const [grants, paths, tables, disabled, exposed] = await check();
  assert.deepEqual(grants.filter(row => row.routine === "public.security_check_probe()")
    .map(row => row.role_name).sort(), ["anon", "authenticated", "public"]);
  assert.ok(paths.some(row => row.routine === "public.security_check_probe()"));
  assert.deepEqual(tables.filter(row => row.relation === "security_check_table" && row.role_name === "anon")
    .map(row => row.privilege).sort(), ["DELETE", "INSERT", "UPDATE"]);
  assert.ok(tables.some(row => row.relation === "security_check_view" &&
    row.role_name === "authenticated" && row.privilege === "SELECT"));
  assert.ok(disabled.some(row => row.relation === "security_check_table"));
  assert.ok(exposed.some(row => row.bucket_name === "check-name"));
  console.log("PASS all five reports detected their isolated test fixtures");
} finally {
  await suite.close();
}
