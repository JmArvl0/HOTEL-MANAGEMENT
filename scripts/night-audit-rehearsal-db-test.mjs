// Night audit go-live rehearsal (Task 2). Walks the real day-close path end to end:
//   1. the Owner assigns a main and a backup day-close Manager,
//   2. the Manager turns on operating-day tracking,
//   3. a guest who was due to leave is still checked in, so the close is blocked
//      (UNRESOLVED_DEPARTURE),
//   4. Front Desk checks the guest out the normal way,
//   5. the Manager closes the day, the date moves forward, and one
//      finance_handoffs row (kind 'operating_day') is written for Finance.
// Loopback-only: uses hotel-db-test-helpers (127.0.0.1:55432), never .env or a remote
// project. Run scripts/backend-remediation-db-test.mjs first so the
// backend_remediation_test template holds every repository migration. Each run works
// in a throwaway copy that is dropped afterwards.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { hotelFixture, hotelTestDatabase, rpc } from "./hotel-db-test-helpers.mjs";

const suite = await hotelTestDatabase();
const { db } = suite;
let passed = 0, failed = 0;
const step = async (name, run) => {
  try { await run(); passed++; console.log(`PASS ${name}`); }
  catch (error) { failed++; console.error(`FAIL ${name}: ${error.message}`); throw error; }
};
const call = async (name, args) => (await rpc(db, name, args))[0][name];
const codes = assessment => assessment.blockers.map(blocker => blocker.code);

try {
  const f = await hotelFixture(db, 1);
  const { owner, manager, front_desk: desk } = f.users;
  const backup = randomUUID();
  await db.query(`insert into user_accounts(id,email,name,role,password_hash,active,account_status)
    values($1,$2,'Backup day-close Manager','manager','offline-test-placeholder',true,'active')`, [backup, `${f.tag}-backup@example.invalid`]);

  // A quiet hotel apart from the rehearsal stay: the template's seed data is not part
  // of this story.
  await db.query("update reservations set status='cancelled' where status in ('pending','confirmed','checked_in')");
  await db.query("update cash_shifts set status='closed',closed_at=coalesce(closed_at,now()),reconciled_at=now()");
  await db.query("select sync_invoice_financials(id) from invoices");
  await db.query("update hotel_operational_policies set operating_date=null where key='default'");

  await step("the Owner assigns a main and a backup day-close Manager", async () => {
    const before = await call("hotel_operating_day_coverage", { p_actor: owner });
    const saved = await call("hotel_set_operating_day_coverage", {
      p_actor: owner, p_primary: manager, p_backup: backup, p_version: before.version ?? 0, p_reason: "Night audit go-live rehearsal",
    });
    assert.deepEqual([saved.primaryId, saved.backupId], [manager, backup]);
  });

  await step("before tracking starts, the assessment says the operating day is not active", async () => {
    assert.deepEqual(codes(await call("hotel_night_audit_preview", { p_actor: manager })), ["OPERATING_DAY_NOT_ACTIVE"]);
  });

  let businessDate;
  await step("the main Manager turns on operating-day tracking", async () => {
    const activation = await call("hotel_operating_day_activate", { p_actor: manager });
    assert.equal(activation.active, true);
    // Rehearse closing yesterday, whose calendar day and no-show cutoff have passed.
    await db.query("update hotel_operational_policies set operating_date=hotel_today()-1 where key='default'");
    businessDate = (await db.query("select operating_date::text d from hotel_operational_policies where key='default'")).rows[0].d;
  });

  let stay;
  await step("a guest due to leave on the business date is still checked in", async () => {
    const room = f.rooms[0];
    stay = (await db.query(`insert into reservations(guest_id,guest_name,room_type,room_id,room_number,status,check_in,check_out,total)
      values($1,'Rehearsal guest',$2,$3,$4,'confirmed',$5::date-1,$5::date,0) returning id`,
      [f.guest, f.type, room.id, room.number, businessDate])).rows[0].id;
    await db.query("insert into invoices(reservation_id,guest_name,amount,paid,balance,status) values($1,'Rehearsal guest',0,0,0,'paid')", [stay]);
    await db.query(`insert into reservation_room_assignments(reservation_id,room_id,check_in,check_out,status)
      values($1,$2,$3::date-1,$3::date,'active')`, [stay, room.id, businessDate]);
    // Checked in yesterday; the room assignment is recorded first because a checked-in
    // stay's new assignment always starts today.
    await db.query("update reservations set status='checked_in' where id=$1", [stay]);
    await db.query("update rooms set status='occupied' where id=$1", [room.id]);
  });

  await step("the close is blocked by UNRESOLVED_DEPARTURE for that stay, and nothing is written", async () => {
    const assessment = await call("hotel_night_audit_preview", { p_actor: manager });
    assert.equal(assessment.businessDate, businessDate);
    assert.deepEqual(assessment.blockers, [{ code: "UNRESOLVED_DEPARTURE", reservationId: stay }]);
    await assert.rejects(call("hotel_night_audit_close", {
      p_date: businessDate, p_version: assessment.version, p_key: randomUUID(), p_actor: manager,
    }), /NIGHT_AUDIT_BLOCKERS/);
    const { rows } = await db.query("select count(*)::int n from finance_handoffs where kind='operating_day' and source_id=$1", [businessDate]);
    assert.equal(rows[0].n, 0);
  });

  await step("Front Desk can see the blocker but cannot close the day", async () => {
    const assessment = await call("hotel_night_audit_preview", { p_actor: desk });
    assert.equal(assessment.canManage, false);
    assert.deepEqual(codes(assessment), ["UNRESOLVED_DEPARTURE"]);
    await assert.rejects(call("hotel_night_audit_close", {
      p_date: businessDate, p_version: assessment.version, p_key: randomUUID(), p_actor: desk,
    }), /OPERATING_DAY_FORBIDDEN/);
  });

  await step("Front Desk checks the guest out the normal way", async () => {
    const result = await call("front_desk_checkout_result", { p_reservation_id: stay, p_staff_user_id: desk, p_key: randomUUID() });
    assert.ok(result, "checkout returns a result");
    const { rows: [r] } = await db.query("select status from reservations where id=$1", [stay]);
    assert.equal(r.status, "checked_out");
  });

  let closed;
  await step("the assessment is clear and the main Manager closes the day", async () => {
    const assessment = await call("hotel_night_audit_preview", { p_actor: manager });
    assert.deepEqual(assessment.blockers, []);
    closed = await call("hotel_night_audit_close", {
      p_date: businessDate, p_version: assessment.version, p_key: randomUUID(), p_actor: manager,
    });
    assert.equal(closed.business_date, businessDate);
    assert.equal(closed.closed_by, manager);
    const { rows: [p] } = await db.query("select (operating_date - $1::date) moved from hotel_operational_policies where key='default'", [businessDate]);
    assert.equal(p.moved, 1, "the operating date moves to the next day");
  });

  await step("one Finance summary row is written for the closed day", async () => {
    const { rows } = await db.query("select kind,status,business_date::text d from finance_handoffs where kind='operating_day' and source_id=$1", [businessDate]);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].d, businessDate);
    const { rows: audit } = await db.query("select user_id from audit_logs where action='night_audit_close' and entity_id=$1", [businessDate]);
    assert.deepEqual(audit, [{ user_id: manager }]);
  });
} catch {
  // The failing step has already been reported.
} finally {
  await suite.close();
}
console.log(`${passed} passed, ${failed} failed`);
if (failed) process.exitCode = 1;
