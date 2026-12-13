// Run after backend-remediation-db-test.mjs on the isolated loopback Postgres cluster.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { hotelTestDatabase } from "./hotel-db-test-helpers.mjs";

const suite = await hotelTestDatabase();
const { db } = suite;
const random = () => randomBytes(32).toString("hex");
const first = async (sql, args) => (await db.query(sql, args)).rows[0];
const hash = await bcrypt.hash(random(), 4);
async function issue(role = "guest", purpose = "password_reset") {
  const uid = randomUUID(), challenge = randomUUID(), verifier = random(), proof = random();
  const email = uid + "@example.invalid";
  const user = await first(`insert into user_accounts(id,email,name,role,password_hash,active,account_status)
    values($1,$2,'Test account',$3,$4,true,'active') returning auth_version`, [uid,email,role,random()]);
  await db.query("select auth_otp_issue_for_purpose($1,$2,$3,$4,300,30)",[purpose,uid,challenge,verifier]);
  const { verdict } = await first("select auth_otp_verify_for_purpose($1,$2,$3,5) verdict",[purpose,challenge,verifier]);
  assert.equal(verdict.userId,uid);
  const { id } = await first(`insert into account_recovery_tokens(user_id,token_hash,guest_reset_version,expires_at)
    values($1,$2,$3,now()+interval '10 minutes') returning id`,[uid,proof,user.auth_version]);
  await db.query(`insert into password_reset_logs(user_id,token_id,challenge_id,email,otp_verified,status)
    values($1,$2,$3,$4,true,'otp_verified')`,[uid,id,challenge,email]);
  return {uid,challenge,proof,email,id,version:user.auth_version};
}

const finish = ({proof, challenge}, client=db) =>
  client.query("select complete_guest_password_reset($1,$2,$3) email",[proof,challenge,hash]);
const reject = async (grant) => {
  await assert.rejects(finish(grant), /GUEST_RESET_INVALID/);
  const result = await first("select auth_version, password_hash=$2 changed from user_accounts where id=$1",[grant.uid,hash]);
  assert.equal(result.changed,false);
};
try {
  const guest=await issue();
  await reject({...guest,challenge:randomUUID()});
  await db.query("select auth_otp_issue_for_purpose('login',$1,$2,$3,300,30)",[guest.uid,randomUUID(),random()]);
  const second=await suite.connect();
  try {
    const attempts = await Promise.allSettled([finish(guest),finish(guest,second)]);
    assert.equal(attempts.filter(a=>a.status==="fulfilled").length,1);
    assert.equal(attempts.find(a=>a.status==="fulfilled").value.rows[0].email,guest.email);
    assert.match(attempts.find(a=>a.status==="rejected").reason.message,/GUEST_RESET_INVALID/);
  } finally { await second.end(); }
  const state=await first(`select u.password_hash=$2 changed, u.auth_version, u.email_verified_at is not null verified,
    l.status,l.selfie_url,t.used_at is not null used,
    exists(select from audit_logs where user_id=u.id and action='account_recovery_completed') audited,
    exists(select from auth_otp_challenges where user_id=u.id and purpose='login' and invalidated_at is null) pending
    from user_accounts u join password_reset_logs l on l.user_id=u.id
    join account_recovery_tokens t on t.id=l.token_id where u.id=$1`,[guest.uid,hash]);
  assert.deepEqual(state,{changed:true,auth_version:guest.version+1,verified:true,status:"completed",
    selfie_url:null,used:true,audited:true,pending:false});
  console.log("PASS guest completion, concurrent single use, session rotation and audit");
  for (const role of ["front_desk","manager","owner","admin"]) await reject(await issue(role));
  await reject(await issue("guest","login"));
  console.log("PASS non-guest accounts and sign-in codes refused");
  for (const sql of [
    "update user_accounts set account_status='suspended',active=false where id=$1",
    "update user_accounts set recovery_required=true where id=$1",
    "update user_accounts set auth_version=auth_version+1 where id=$1",
    "update user_accounts set email='changed@example.invalid' where id=$1",
    "update account_recovery_tokens set guest_reset_version=null where user_id=$1",
    "update account_recovery_tokens set created_by=$1 where user_id=$1",
    "update account_recovery_tokens set created_at=now()-interval '1 hour',expires_at=now()-interval '1 minute' where user_id=$1",
    "update password_reset_logs set otp_verified=false where user_id=$1",
  ]) {
    const grant=await issue();
    await db.query(sql,[grant.uid]);
    await reject(grant);
  }
  console.log("PASS account status, identity, version, token purpose, expiry and verification checks");
  const roles=await first(`select has_function_privilege('anon',f,'execute') anon,
    has_function_privilege('authenticated',f,'execute') signed_in,has_function_privilege('service_role',f,'execute') service
    from (select 'public.complete_guest_password_reset(text,uuid,text)'::regprocedure f) fn`);
  assert.deepEqual(roles,{anon:false,signed_in:false,service:true});
  console.log("PASS service-only execution");
} finally { await suite.close(); }
