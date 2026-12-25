// Behaviour checks for 20261225020000_removed_access_cancels_links.sql.
// Loopback-only: uses hotel-db-test-helpers (127.0.0.1:55432), never .env or a remote project.
// First run scripts/backend-remediation-db-test.mjs so the template holds every migration.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { hotelFixture, hotelTestDatabase, rpc } from "./hotel-db-test-helpers.mjs";

const suite = await hotelTestDatabase();
const { db } = suite;
let passed = 0, failed = 0;
const test = async (name, run) => {
  try { await run(); passed++; console.log(`PASS ${name}`); }
  catch (error) { failed++; console.error(`FAIL ${name}: ${error.message}`); }
};
const row = async (sql, args) => (await db.query(sql, args)).rows[0];

try {
  const { users } = await hotelFixture(db, 1), actor = users.owner, person = users.front_desk;
  const account = () => row("select active,account_status,recovery_required,auth_version from user_accounts where id=$1", [person]);
  const status = async value => rpc(db, "admin_change_account_status", { p_target_user_id: person, p_status: value,
    p_reason: "Left the hotel", p_expected_version: (await account()).auth_version, p_actor_user_id: actor });
  const link = async () => {
    const hash = randomUUID() + randomUUID();
    await rpc(db, "admin_initiate_account_recovery", { p_target_user_id: person, p_token_hash: hash,
      p_expires_at: new Date(Date.now() + 3600000).toISOString(), p_reason: "Reset", p_actor_user_id: actor });
    return hash;
  };
  const finish = hash => rpc(db, "complete_account_recovery", { p_token_hash: hash, p_password_hash: "x".repeat(60), p_ip_address: null, p_user_agent: null });

  await test("an unused link cannot bring back a removed account", async () => {
    const old = await link();
    await status("suspended");
    await status("inactive");
    await assert.rejects(finish(old), /RECOVERY_TOKEN_INVALID/);
    assert.equal((await account()).active, false);
  });
  await test("a new link still works after the account was removed", async () => {
    await finish(await link());
    const now = await account();
    assert.deepEqual([now.active, now.account_status, now.recovery_required], [true, "active", false]);
  });
  await test("activating an account leaves links alone", async () => {
    await status("inactive");
    await db.query("insert into account_recovery_tokens(user_id,token_hash,expires_at) values($1,$2,now()+interval '1 hour')", [person, randomUUID() + randomUUID()]);
    await status("active");
    assert.equal((await row("select count(*)::int n from account_recovery_tokens where user_id=$1 and used_at is null", [person])).n, 1);
  });
  await test("running the update again changes nothing", async () => {
    const body = () => row("select pg_get_functiondef('admin_change_account_status(uuid,text,text,integer,uuid)'::regprocedure) f");
    const before = await body();
    await db.query(await readFile(new URL("../supabase/migrations/20261225020000_removed_access_cancels_links.sql", import.meta.url), "utf8"));
    assert.deepEqual(await body(), before);
  });
  await test("the public still cannot call it", async () => {
    const { ok } = await row("select has_function_privilege('anon','admin_change_account_status(uuid,text,text,integer,uuid)','execute') ok");
    assert.equal(ok, false);
  });
} finally { await suite.close(); }
console.log(`${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
