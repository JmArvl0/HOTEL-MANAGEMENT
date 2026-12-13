// Run after backend-remediation-db-test.mjs on the isolated loopback Postgres cluster.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { hotelTestDatabase } from "./hotel-db-test-helpers.mjs";

const suite = await hotelTestDatabase();
const { db } = suite;
const random = () => randomBytes(32).toString("hex");
const first = async (sql, args) => (await db.query(sql, args)).rows[0];
const hash = "x".repeat(60);

async function link({ role = "front_desk", admin = false, requested = !admin, state = "active" } = {}) {
  const uid = randomUUID(), token = random(), email = uid + "@example.invalid";
  const { auth_version } = await first(`insert into user_accounts(id,email,name,role,password_hash,active,account_status,recovery_required)
    values($1,$2,'Test account',$3,$4,$5,$6,$7) returning auth_version`,
    [uid, email, role, random(), state === "active", state, admin]);
  // A trigger stores new inactive accounts as "inactive", so suspend afterwards.
  if (state === "suspended") {
    await db.query("update user_accounts set account_status='suspended' where id=$1", [uid]);
    assert.equal((await first("select account_status from user_accounts where id=$1", [uid])).account_status, "suspended");
  }
  const issuer = admin ? (await first(`insert into user_accounts(email,name,role,password_hash,active,account_status)
    values($1,'Test admin','admin',$2,true,'active') returning id`, [randomUUID() + "@example.invalid", random()])).id : null;
  const { id } = await first(`insert into account_recovery_tokens(user_id,token_hash,expires_at,created_by)
    values($1,$2,now()+interval '1 hour',$3) returning id`, [uid, token, issuer]);
  if (requested) await db.query(`insert into password_reset_logs(user_id,token_id,email,ip_address,user_agent,otp_verified,status,selfie_url)
    values($1,$2,$3,'198.51.100.1','Request device',true,'otp_verified',$4)`, [uid, id, email, `recovery-selfies/${uid}.png`]);
  return { uid, token, id, email, version: auth_version };
}
const finish = ({ token }, client = db) =>
  client.query("select complete_account_recovery($1,$2,'198.51.100.2',$3) id", [token, hash, "Reset device"]);
const result = ({ uid }) => first(`select u.password_hash=$2 changed, u.auth_version, u.active, u.recovery_required,
  (select jsonb_agg(jsonb_build_object('status',status,'ip',ip_address,'device',user_agent,'email',email,'done',completed_at is not null,'selfie',selfie_url)) from password_reset_logs where user_id=u.id) logs,
  (select jsonb_agg(after_data) from audit_logs where user_id=u.id and action='account_recovery_completed') audit
  from user_accounts u where u.id=$1`, [uid, hash]);
async function refused(grant, pattern) {
  await assert.rejects(finish(grant), pattern);
  const after = await result(grant);
  assert.equal(after.changed, false); assert.equal(after.audit, null);
}

try {
  for (const role of ["front_desk", "housekeeping", "manager", "owner", "admin"]) {
    const staff = await link({ role });
    await finish(staff);
    assert.deepEqual(await result(staff), {
      changed: true, auth_version: staff.version + 1, active: true, recovery_required: false,
      // The requester's details and an existing selfie record stay as they were.
      logs: [{ status: "completed", ip: "198.51.100.1", device: "Request device", email: staff.email, done: true, selfie: `recovery-selfies/${staff.uid}.png` }],
      audit: [{ recoveryTokenId: staff.id, method: "recovery_link", ipAddress: "198.51.100.2", userAgent: "Reset device" }],
    });
  }
  console.log("PASS staff reset without a selfie, logged and audited");

  const invited = await link({ admin: true, state: "inactive" });
  await finish(invited);
  const joined = await result(invited);
  assert.equal(joined.active, true); assert.equal(joined.recovery_required, false);
  assert.deepEqual(joined.logs, [{ status: "completed", ip: "198.51.100.2", device: "Reset device", email: invited.email, done: true, selfie: null }]);
  console.log("PASS administrator link activates the account and creates its own log row");

  const raced = await link();
  const second = await suite.connect();
  try {
    const attempts = await Promise.allSettled([finish(raced), finish(raced, second)]);
    assert.equal(attempts.filter((a) => a.status === "fulfilled").length, 1);
    assert.match(attempts.find((a) => a.status === "rejected").reason.message, /RECOVERY_TOKEN_INVALID/);
  } finally { await second.end(); }
  assert.equal((await result(raced)).audit.length, 1);
  console.log("PASS a link works once, even when used twice at the same time");

  await refused(await link({ state: "suspended" }), /RECOVERY_ACCOUNT_INACTIVE/);
  await refused(await link({ admin: true, state: "suspended" }), /RECOVERY_ACCOUNT_INACTIVE/);
  await refused(await link({ state: "inactive" }), /RECOVERY_ACCOUNT_INACTIVE/);
  const expired = await link();
  await db.query("update account_recovery_tokens set created_at=now()-interval '2 hours',expires_at=now()-interval '1 minute' where id=$1", [expired.id]);
  await refused(expired, /RECOVERY_TOKEN_INVALID/);
  const guestGrant = await link({ role: "guest" });
  await db.query("update account_recovery_tokens set guest_reset_version=$2 where id=$1", [guestGrant.id, guestGrant.version]);
  await refused(guestGrant, /RECOVERY_TOKEN_INVALID/);
  console.log("PASS suspended, inactive, expired and guest-reset grants refused");

  const names = (await db.query("select proname,pronargs from pg_proc where proname in ('complete_account_recovery','stage_recovery_selfie')")).rows;
  assert.deepEqual(names, [{ proname: "complete_account_recovery", pronargs: 4 }]);
  assert.deepEqual(await first(`select has_function_privilege('anon',f,'execute') anon,
    has_function_privilege('authenticated',f,'execute') signed_in, has_function_privilege('service_role',f,'execute') service
    from (select 'public.complete_account_recovery(text,text,text,text)'::regprocedure f) fn`), { anon: false, signed_in: false, service: true });
  console.log("PASS old selfie functions removed, service-only execution");
} finally { await suite.close(); }
