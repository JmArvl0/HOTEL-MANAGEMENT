// Uses a disposable loopback clone after backend-remediation-db-test.mjs.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { hotelFixture, hotelTestDatabase, rpc } from "./hotel-db-test-helpers.mjs";

const suite = await hotelTestDatabase();
const { db } = suite;
const one = async (sql, args = []) => (await db.query(sql, args)).rows[0];
try {
  await db.query("update reservation_deposit_policies set enabled=true where key='online_reservation'");
  const guest = await hotelFixture(db, 6);
  const other = await hotelFixture(db, 3);
  const dates = await one('select (hotel_today()+30)::text as "checkIn",(hotel_today()+32)::text as "checkOut"');
  const details = { ...dates, roomType: guest.type, guests: 2, firstName: "Ava", lastName: "Guest",
    email: guest.tag + "@example.invalid", mobile: "+639171234567" };
  const hold = async (extra = {}, attempt = randomUUID(), breakfast = false, client = db, user = guest.users.guest) =>
    (await rpc(client, "create_booking_hold_attempt", {
      p_user: user, p_attempt: attempt, p_details: { ...details, ...extra }, p_breakfast_enabled: breakfast,
    }))[0].create_booking_hold_attempt;

  const key = randomUUID();
  const first = await hold({}, key);
  const exact = { roomId: guest.rooms[0].id };
  const second = await hold(exact);
  const rival = await suite.connect();
  try {
    // Different room types have independent inventory locks.
    const race = await Promise.allSettled([
      hold({}, randomUUID(), true),
      hold({ roomType: other.type }, randomUUID(), false, rival),
    ]);
    assert.equal(race.filter(result => result.status === "fulfilled").length, 1);
    assert.match(race.find(result => result.status === "rejected").reason.message, /HOLD_LIMIT_REACHED/);
  } finally { await rival.end(); }
  assert.equal((await hold({}, key)).token, first.token);
  await assert.rejects(hold(), /HOLD_LIMIT_REACHED/);
  await assert.rejects(hold({ roomId: guest.rooms[1].id }, randomUUID(), true), /HOLD_LIMIT_REACHED/);
  const replacement = await hold({ ...exact, holdToken: second.token }, randomUUID(), true);
  assert.notEqual(replacement.token, second.token);
  await hold({ roomType: other.type }, randomUUID(), false, db, other.users.guest);
  await db.query("update booking_holds set expires_at=now()-interval '1 minute' where token=$1", [first.token]);
  await hold();
  console.log("PASS guest cap, cross-type concurrency, replay, exact replacement, expiry and guest isolation");

  const stay = await one(`insert into reservations(guest_id, guest_name, room_type, check_in, check_out, status, checked_out_at)
    values ($1,'Test guest',$2,current_date-35,current_date-32,'checked_out',now()-interval '31 days') returning id`,
    [guest.guest, guest.type]);
  await db.query("update booking_holds set status='payment_submitted', reservation_id=$1 where token=$2", [stay.id, replacement.token]);
  await hold();
  await assert.rejects(hold(), /HOLD_LIMIT_REACHED/);
  console.log("PASS converted holds no longer consume a slot");

  const oldToken = await one(`insert into account_recovery_tokens(user_id,token_hash,created_at,expires_at)
    values($1,gen_random_uuid()::text,now()-interval '32 days',now()-interval '31 days') returning id`, [guest.users.owner]);
  await db.query(`insert into password_reset_logs(email,status,selfie_url,completed_at,token_id) values
    ('old@example.invalid','completed','recovery-selfies/old.jpg',now()-interval '31 days',null),
    ('expired@example.invalid','requested','recovery-selfies/expired.jpg',null,$1),
    ('recent@example.invalid','completed','recovery-selfies/recent.jpg',now()-interval '29 days',null),
    ('unknown@example.invalid','requested','recovery-selfies/unknown.jpg',null,null)`, [oldToken.id]);
  await db.query("insert into legacy_guest_id_media(reservation_id,storage_path) values ($1,'linked/id.png')", [stay.id]);
  const purge = dry => rpc(db, "purge_expired_identity_media", { p_dry_run: dry });
  const paths = rows => rows.map(item => item.path).sort();
  const eligible = ["linked/id.png", "recovery-selfies/expired.jpg", "recovery-selfies/old.jpg"];
  const auditCount = async () => (await one("select count(*)::int n from audit_logs where action='identity_media_purge_queued'")).n;
  assert.deepEqual(paths(await purge(true)), eligible);
  assert.deepEqual(paths(await purge(null)), eligible);
  assert.equal(await auditCount(), 0);
  assert.equal((await one("select count(*)::int n from identity_media_deletions")).n, 0);
  await db.query("update reservations set checked_out_at=now()-interval '29 days' where id=$1", [stay.id]);
  assert.deepEqual(paths(await purge(true)), eligible.slice(1));
  await db.query("update reservations set checked_out_at=now()-interval '31 days' where id=$1", [stay.id]);
  assert.deepEqual(paths(await purge(false)), eligible);
  assert.equal((await one("select storage_path from legacy_guest_id_media where reservation_id=$1", [stay.id])).storage_path, null);
  assert.equal((await one("select count(*)::int n from password_reset_logs where selfie_url in ('recovery-selfies/old.jpg','recovery-selfies/expired.jpg')")).n, 0);
  assert.equal((await one("select count(*)::int n from password_reset_logs where selfie_url in ('recovery-selfies/recent.jpg','recovery-selfies/unknown.jpg')")).n, 2);
  assert.deepEqual(paths(await purge(false)), eligible);
  assert.equal(await auditCount(), 3);
  await db.query("delete from identity_media_deletions");
  assert.deepEqual(await purge(false), []);
  for (const role of ["anon", "authenticated", "service_role"]) {
    const access = await one("select has_function_privilege($1,'public.purge_expired_identity_media(boolean)','execute') allowed", [role]);
    assert.equal(access.allowed, role === "service_role");
  }
  console.log("PASS dry runs, retention timestamps, audit, storage retry queue and service-only access");
} finally {
  await suite.close();
}
