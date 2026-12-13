// Behaviour checks for 20261213010000_booking_email_verification.sql 20261213020000_guest_email_verified.sql and 20261213030000_guest_login_code.sql.
// Loopback-only: uses hotel-db-test-helpers (127.0.0.1:55432), never .env or a remote project.
// First run scripts/backend-remediation-db-test.mjs so the template holds every migration.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { hotelFixture, hotelTestDatabase, rpc } from "./hotel-db-test-helpers.mjs";

const suite = await hotelTestDatabase();
const { db } = suite;
let passed = 0, failed = 0;
const test = async (name, run) => {
  try { await run(); passed++; console.log(`PASS ${name}`); }
  catch (error) { failed++; console.error(`FAIL ${name}: ${error.message}`); }
};
const row = async (sql, args) => (await db.query(sql, args)).rows[0];
const call = async (name, args, client = db) => (await rpc(client, name, args))[0][name];
const newEmail = () => `visitor-${randomUUID().slice(0, 8)}@example.invalid`;
const issue = async (email, id = randomUUID(), purpose = "booking") => {
  await call("guest_email_code_issue", { p_purpose: purpose, p_email: email, p_challenge_id: id, p_code_verifier: "right", p_ttl_seconds: 300, p_cooldown_seconds: 30 });
  return id;
};
const verify = (id, code = "right", extra = {}, client = db) => call("booking_email_code_verify", {
  p_challenge_id: id, p_code_verifier: code, p_max_attempts: 3,
  p_first_name: "Ava", p_last_name: "Visitor", p_phone: "+639171234567", ...extra }, client);
const issueLogin = email => issue(email, randomUUID(), "guest_login");
const login = (id, code = "right") => call("guest_login_code_verify", { p_challenge_id: id, p_code_verifier: code, p_max_attempts: 3 });
const accounts = async email => Number((await row("select count(*) n from user_accounts where lower(email)=lower($1)", [email])).n);
const cooled = id => db.query("update auth_otp_challenges set resend_available_at=now()-interval '1 second' where id=$1", [id]);

try {
  const f = await hotelFixture(db, 1);
  const guestEmail = `${f.tag}-guest@example.invalid`;

  await test("no account exists until the code is confirmed, then exactly one guest account does", async () => {
    const email = newEmail(), id = await issue(email.toUpperCase());
    assert.equal(await accounts(email), 0);
    const result = await verify(id);
    assert.equal(result.created, true);
    assert.equal(result.passwordRemoved, false);
    assert.ok((await row("select email_verified_at from user_accounts where email=$1", [email])).email_verified_at);
    assert.equal((await row("select password_hash from user_accounts where email=$1", [email])).password_hash, null);
    const account = await row("select id,email,role,active,name from user_accounts where email=$1", [email]);
    assert.deepEqual(account, { id: result.userId, email, role: "guest", active: true, name: "Ava Visitor" });
    assert.equal((await row("select phone from guests where user_account_id=$1", [account.id])).phone, "+639171234567");
    assert.equal((await verify(id)).error, "OTP_ALREADY_USED");
  });

  await test("registering leaves the email unverified until its sign-in code is entered", async () => {
    const email = newEmail(), id = randomUUID();
    const user = await call("register_guest_account", { p_first_name: "Ava", p_last_name: "New", p_email: email, p_phone: "+639171234567", p_password_hash: "y".repeat(60) });
    const state = () => row("select email_verified_at,password_hash,auth_version from user_accounts where id=$1", [user]);
    assert.equal((await state()).email_verified_at, null);
    await call("auth_otp_issue", { p_user_id: user, p_challenge_id: id, p_code_verifier: "right", p_ttl_seconds: 300, p_cooldown_seconds: 30 });
    const login = code => call("auth_otp_verify_for_purpose", { p_purpose: "login", p_challenge_id: id, p_code_verifier: code, p_max_attempts: 3 });
    assert.equal((await login("wrong")).error, "OTP_INCORRECT");
    assert.equal((await state()).email_verified_at, null);
    assert.equal((await login("right")).userId, user);
    const after = await state();
    assert.ok(after.email_verified_at);
    assert.equal(after.password_hash, "y".repeat(60));
    assert.equal(after.auth_version, 1);
  });

  await test("a password reset code alone does not mark the email verified", async () => {
    const email = newEmail(), id = randomUUID();
    const user = await call("register_guest_account", { p_first_name: "Ava", p_last_name: "Reset", p_email: email, p_phone: "+639171234567", p_password_hash: "y".repeat(60) });
    await call("auth_otp_issue_for_purpose", { p_purpose: "password_reset", p_user_id: user, p_challenge_id: id, p_code_verifier: "right", p_ttl_seconds: 300, p_cooldown_seconds: 30 });
    assert.equal((await call("auth_otp_verify_for_purpose", { p_purpose: "password_reset", p_challenge_id: id, p_code_verifier: "right", p_max_attempts: 3 })).userId, user);
    assert.equal((await row("select email_verified_at from user_accounts where id=$1", [user])).email_verified_at, null);
  });

  await test("a booking code on an unverified account removes the old password and sessions once", async () => {
    const email = newEmail(), login = randomUUID();
    const user = await call("register_guest_account", { p_first_name: "Some", p_last_name: "Registrant", p_email: email, p_phone: "+639171234567", p_password_hash: "y".repeat(60) });
    await call("auth_otp_issue", { p_user_id: user, p_challenge_id: login, p_code_verifier: "right", p_ttl_seconds: 300, p_cooldown_seconds: 30 });
    const state = () => row("select email_verified_at,password_hash,auth_version from user_accounts where id=$1", [user]);
    const claims = async () => Number((await row("select count(*) n from audit_logs where action='unverified_account_claimed' and entity_id=$1", [user])).n);

    const first = await issue(email);
    assert.equal((await verify(first, "wrong")).error, "OTP_INCORRECT");
    assert.equal((await state()).password_hash, "y".repeat(60));
    const result = await verify(first);
    const claimed = await state();
    assert.deepEqual([result.userId, result.created, result.passwordRemoved, result.authVersion], [user, false, true, 2]);
    assert.ok(claimed.email_verified_at);
    assert.equal(claimed.password_hash, null);
    assert.equal(claimed.auth_version, 2);
    assert.equal(await claims(), 1);
    assert.equal((await call("auth_otp_verify_for_purpose", { p_purpose: "login", p_challenge_id: login, p_code_verifier: "right", p_max_attempts: 3 })).error, "OTP_INVALIDATED");

    const again = await verify(await issue(email));
    assert.equal(again.passwordRemoved, false);
    assert.deepEqual(await state(), claimed);
    assert.equal(await claims(), 1);
  });

  await test("a suspended unverified account is refused and left as it was", async () => {
    const email = newEmail();
    await db.query("insert into user_accounts(email,name,role,password_hash,active,account_status) values($1,'Suspended','guest','offline-test-placeholder',false,'suspended')", [email]);
    const state = () => row("select email_verified_at,password_hash,auth_version from user_accounts where email=$1", [email]);
    const before = await state();
    assert.equal((await verify(await issue(email))).error, "BOOKING_ACCOUNT_UNAVAILABLE");
    assert.deepEqual(await state(), before);
  });

  await test("a correct code for a verified account returns that account unchanged", async () => {
    await db.query("update user_accounts set email_verified_at=now() where email=$1", [guestEmail]);
    const before = await row("select id,name,password_hash,auth_version from user_accounts where email=$1", [guestEmail]);
    const result = await verify(await issue(guestEmail));
    assert.equal(result.userId, f.users.guest);
    assert.equal(result.created, false);
    assert.deepEqual(await row("select id,name,password_hash,auth_version from user_accounts where email=$1", [guestEmail]), before);
    assert.equal(await accounts(guestEmail), 1);
  });

  await test("wrong codes are counted, then the code stops working, and no account appears", async () => {
    const email = newEmail(), id = await issue(email);
    for (let i = 0; i < 3; i++) assert.equal((await verify(id, "wrong")).error, "OTP_INCORRECT");
    const result = await verify(id);
    assert.equal(result.error, "OTP_INVALIDATED");
    assert.equal(result.userId, undefined);
    assert.equal(await accounts(email), 0);
  });

  await test("an expired code and a replaced code are refused", async () => {
    const email = newEmail(), first = await issue(email);
    await assert.rejects(issue(email), /OTP_RESEND_COOLDOWN/);
    await cooled(first);
    const second = await issue(email);
    assert.equal((await verify(first)).error, "OTP_INVALIDATED");
    await db.query("update auth_otp_challenges set created_at=now()-interval '10 minutes',expires_at=now()-interval '1 second' where id=$1", [second]);
    assert.equal((await verify(second)).error, "OTP_EXPIRED");
    assert.equal(await accounts(email), 0);
  });

  await test("staff, suspended and recovery-locked accounts are refused even with a correct code", async () => {
    assert.equal((await verify(await issue(`${f.tag}-manager@example.invalid`))).error, "BOOKING_ACCOUNT_NOT_GUEST");
    for (const change of ["active=false,account_status='suspended'", "recovery_required=true"]) {
      const email = newEmail();
      await db.query("insert into user_accounts(email,name,role,password_hash,active,account_status) values($1,'Locked guest','guest','offline-test-placeholder',true,'active')", [email]);
      await db.query(`update user_accounts set ${change} where email=$1`, [email]);
      const result = await verify(await issue(email));
      assert.deepEqual(result, { error: "BOOKING_ACCOUNT_UNAVAILABLE" });
    }
  });

  await test("booking codes and sign-in codes cannot replace each other", async () => {
    const login = randomUUID();
    await call("auth_otp_issue", { p_user_id: f.users.guest, p_challenge_id: login, p_code_verifier: "right", p_ttl_seconds: 300, p_cooldown_seconds: 30 });
    assert.equal((await verify(login)).error, "OTP_NOT_FOUND");
    const booking = await issue(newEmail());
    for (const purpose of ["login", "password_reset"]) {
      assert.equal((await call("auth_otp_verify_for_purpose", { p_purpose: purpose, p_challenge_id: booking, p_code_verifier: "right", p_max_attempts: 3 })).error, "OTP_NOT_FOUND");
    }
    assert.equal((await row("select consumed_at from auth_otp_challenges where id=$1", [login])).consumed_at, null);
  });

  await test("one email can request ten codes an hour at most", async () => {
    const email = newEmail();
    for (let i = 0; i < 10; i++) await cooled(await issue(email));
    await assert.rejects(issue(email), /OTP_RATE_LIMITED/);
  });

  await test("bad guest details leave the code unused", async () => {
    const email = newEmail(), id = await issue(email);
    await assert.rejects(verify(id, "right", { p_phone: "nope" }), /INVALID_REGISTRATION/);
    assert.equal((await row("select consumed_at from auth_otp_challenges where id=$1", [id])).consumed_at, null);
    assert.equal((await verify(id)).created, true);
  });

  await test("two confirmations at once create one account and accept the code once", async () => {
    const email = newEmail(), id = await issue(email);
    const clients = await Promise.all([suite.connect(), suite.connect()]);
    try {
      const results = await Promise.all(clients.map(client => verify(id, "right", {}, client)));
      assert.equal(results.filter(result => result.userId).length, 1);
      assert.equal(results.filter(result => result.error === "OTP_ALREADY_USED").length, 1);
    } finally { await Promise.all(clients.map(client => client.end())); }
    assert.equal(await accounts(email), 1);
  });

  await test("a sign-up that finishes first is used instead of a second account", async () => {
    const email = newEmail(), id = await issue(email), other = await suite.connect();
    try {
      await other.query("begin");
      const registered = await call("register_guest_account", { p_first_name: "Ava", p_last_name: "First", p_email: email, p_phone: "+639171234567", p_password_hash: "y".repeat(60) }, other);
      const waiting = verify(id);
      await new Promise(resolve => setTimeout(resolve, 300));
      await other.query("commit");
      const result = await waiting;
      assert.equal(result.userId, registered);
      assert.equal(result.created, false);
    } finally { await other.end(); }
  });

  await test("a sign-in code opens the same account a booking made, which has no password", async () => {
    const email = newEmail(), booked = await verify(await issue(email));
    const result = await login(await issueLogin(email.toUpperCase()));
    assert.deepEqual([result.userId, result.email, result.authVersion], [booked.userId, email, 1]);
    assert.equal(await accounts(email), 1);
    assert.equal((await row("select password_hash from user_accounts where id=$1", [booked.userId])).password_hash, null);
  });

  await test("a registered guest keeps the password after signing in by code", async () => {
    const email = newEmail();
    const user = await call("register_guest_account", { p_first_name: "Ava", p_last_name: "Both", p_email: email, p_phone: "+639171234567", p_password_hash: "y".repeat(60) });
    const state = () => row("select email_verified_at,password_hash,auth_version from user_accounts where id=$1", [user]);
    const before = await state();
    assert.equal((await login(await issueLogin(email))).userId, user);
    // Still unverified: the password proves nothing about the mailbox, so it keeps asking for a code.
    assert.deepEqual(await state(), before);
  });

  await test("staff, unknown, suspended and recovery-locked emails get the dead-code answer", async () => {
    const locked = async change => {
      const email = newEmail();
      await db.query("insert into user_accounts(email,name,role,password_hash) values($1,'Locked guest','guest','offline-test-placeholder')", [email]);
      await db.query(`update user_accounts set ${change} where email=$1`, [email]);
      return email;
    };
    const staff = (await db.query("select email from user_accounts where role<>'guest' and active")).rows.map(r => r.email);
    assert.ok(staff.length > 1);
    const unknown = newEmail();
    for (const email of [...staff, unknown, await locked("active=false,account_status='suspended'"), await locked("recovery_required=true")]) {
      assert.deepEqual(await login(await issueLogin(email)), { error: "OTP_NOT_FOUND" }, email);
    }
    assert.equal(await accounts(unknown), 0);
  });

  await test("wrong sign-in codes are limited", async () => {
    const id = await issueLogin(guestEmail);
    for (let i = 0; i < 3; i++) assert.equal((await login(id, "wrong")).error, "OTP_INCORRECT");
    assert.equal((await login(id)).error, "OTP_INVALIDATED");
  });

  await test("sign-in, booking and password codes cannot replace each other", async () => {
    const email = newEmail();
    assert.equal((await login(await issue(email))).error, "OTP_NOT_FOUND");
    assert.equal((await verify(await issueLogin(email))).error, "OTP_NOT_FOUND");
    const password = randomUUID();
    await db.query("update auth_otp_challenges set invalidated_at=now() where user_id=$1", [f.users.guest]);
    await call("auth_otp_issue", { p_user_id: f.users.guest, p_challenge_id: password, p_code_verifier: "right", p_ttl_seconds: 300, p_cooldown_seconds: 30 });
    assert.equal((await login(password)).error, "OTP_NOT_FOUND");
    await assert.rejects(issue(email, randomUUID(), "login"), /INVALID_OTP_ISSUE/);
  });

  await test("only a guest can be without a password", async () => {
    await assert.rejects(db.query("update user_accounts set password_hash=null where id=$1", [f.users.manager]), /user_accounts_staff_password_check/);
    const { userId } = await verify(await issue(newEmail()));
    await assert.rejects(db.query("update user_accounts set role='manager' where id=$1", [userId]), /user_accounts_staff_password_check/);
  });

  await test("only the server can issue or check guest codes", async () => {
    for (const role of ["anon", "authenticated", "service_role"]) {
      const granted = await row(`select has_function_privilege($1,'public.guest_email_code_issue(text,text,uuid,text,integer,integer)','execute') issue,
        has_function_privilege($1,'public.booking_email_code_verify(uuid,text,integer,text,text,text)','execute') verify,
        has_function_privilege($1,'public.guest_login_code_verify(uuid,text,integer)','execute') login`, [role]);
      assert.deepEqual(granted, { issue: role === "service_role", verify: role === "service_role", login: role === "service_role" });
    }
  });
  await test("booking codes have their own request budget", async () => {
    const subject = "a".repeat(64), outcomes = [];
    for (let i = 0; i < 6; i++) outcomes.push(await call("consume_auth_request_budget", { p_operation: "booking", p_subject: subject, p_network: null }));
    assert.deepEqual(outcomes, [true, true, true, true, true, false]);
    assert.equal(await call("consume_auth_request_budget", { p_operation: "guest_login", p_subject: subject, p_network: null }), true);
    assert.equal(await call("consume_auth_request_budget", { p_operation: "password_reset", p_subject: subject, p_network: null }), true);
  });
} finally {
  console.log(`${passed} passed, ${failed} failed`);
  await suite.close();
}
if (failed) process.exitCode = 1;
