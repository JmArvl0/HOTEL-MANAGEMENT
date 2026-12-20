// Stay rules (plan Task 25) on a disposable loopback clone, after backend-remediation-db-test.mjs.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { hotelFixture, hotelTestDatabase, rpc } from "./hotel-db-test-helpers.mjs";

const suite = await hotelTestDatabase();
const { db } = suite;
const row = async (sql, args = []) => (await db.query(sql, args)).rows[0];
const call = async (name, args) => (await rpc(db, name, args))[0][name];
const day = async offset => (await row("select (hotel_today()+$1::int)::text as d", [offset])).d;

let failed = false;
const test = async (name, check) => {
  try {
    await check();
    console.log(`PASS ${name}`);
  } catch (error) {
    failed = true;
    const detail = `${name}: ${error.message}`.replaceAll("%", "%25").replaceAll("\r", "").replaceAll("\n", "%0A");
    console.log(`::error title=Stay rules database test::${detail}`);
    console.log(error.stack);
  }
};

const people = await hotelFixture(db, 0);
const typeId = async f => (await row("select id from room_types where name=$1", [f.type])).id;
const terms = async (extra = {}) => ({
  p_kind: "min_stay", p_start_date: await day(30), p_end_date: await day(40), p_days_of_week: 127,
  p_room_type_ids: null, p_min_nights: 2, p_reason: "Holiday demand", p_actor_user_id: people.users.manager, ...extra,
});
const closed = { p_kind: "closed_to_arrival", p_min_nights: null };
const review = (id, decision = "approve", actor = people.users.owner) =>
  call("admin_review_stay_rule", { p_rule_id: id, p_decision: decision, p_reason: "Reviewed", p_actor_user_id: actor });
const retire = (id, actor = people.users.manager) =>
  call("manager_retire_stay_rule", { p_rule_id: id, p_reason: "No longer needed", p_actor_user_id: actor });
/** An active rule for one room type, so tests do not touch each other. */
const rule = async (f, extra = {}) => {
  const id = await call("manager_propose_stay_rule", await terms({ p_room_type_ids: `{${await typeId(f)}}`, ...extra }));
  await review(id);
  return id;
};
const check = async (f, from, to) => call("stay_rule_check", { p_room_type: f.type, p_check_in: await day(from), p_check_out: await day(to) });
const place = async (f, from, to, extra = {}, attempt = randomUUID()) => (await call("create_booking_hold_attempt", {
  p_user: f.users.guest, p_attempt: attempt, p_breakfast_enabled: false,
  p_details: { roomType: f.type, checkIn: await day(from), checkOut: await day(to), guests: 2, firstName: "Stay", lastName: "Guest",
    email: `${f.tag}@example.invalid`, mobile: "+639170000000", ...extra },
})).token;
const holds = async f => (await row("select count(*)::int n from booking_holds where user_id=$1", [f.users.guest])).n;
const settle = async attempt => {
  const session = `ps-${randomUUID()}`;
  await call("hotel_attach_xendit_session", { p_reference: attempt.reference, p_session: session,
    p_url: `https://dev.xen.to/${randomUUID()}`, p_expires: attempt.expiresAt, p_amount: attempt.amount });
  const result = await call("hotel_process_xendit_event", { p_event: "payment_session.completed", p_reference: attempt.reference,
    p_session: session, p_amount: attempt.amount, p_currency: "PHP", p_transaction: `py-${attempt.paymentId}`, p_channel: "GCASH" });
  assert.equal(result.outcome, "confirmed");
};
const pay = async (f, token) => {
  const attempt = await call("hotel_begin_xendit_checkout", { p_token: token, p_user_id: f.users.guest, p_channel: "GCASH", p_payment_choice: "deposit" });
  await settle(attempt);
  return attempt.reservationId;
};
const booked = async (f, from, to) => pay(f, await place(f, from, to, { roomId: f.rooms[0].id }));
const stay = id => row("select check_in::text,check_out::text,room_type,status from reservations where id=$1", [id]);
const amend = async (f, id, from, to, type = null) => call("customer_request_reservation_change", {
  p_user_id: f.users.guest, p_reservation_id: id, p_check_in: from === null ? null : await day(from), p_check_out: to === null ? null : await day(to),
  p_room_type: type, p_guests: null, p_special_requests: null, p_reason: "Plans changed", p_idempotency_key: randomUUID(),
});

try {
  await db.query("set statement_timeout='12s'");
  await db.query("update hotel_operational_policies set deposit_method='xendit',self_service_modification_days=3 where key='default'");
  await db.query("update reservation_deposit_policies set enabled=true,calculation_type='percentage',percentage_basis_points=3000 where key='online_reservation'");

  await test("manager proposes, owner or admin decides, and every step is audited", async () => {
    const f = await hotelFixture(db), input = await terms({ p_room_type_ids: `{${await typeId(f)}}` });
    for (const role of ["owner", "front_desk", "guest"]) {
      await assert.rejects(call("manager_propose_stay_rule", { ...input, p_actor_user_id: people.users[role] }), /MANAGER_AUTHORITY_REQUIRED/);
    }
    const id = await call("manager_propose_stay_rule", input);
    assert.equal((await check(f, 30, 31)).ok, true, "a waiting rule does nothing");
    for (const role of ["manager", "front_desk"]) await assert.rejects(review(id, "approve", people.users[role]), /ADMIN_AUTHORITY_REQUIRED/);
    await review(id);
    assert.deepEqual(await check(f, 30, 31), { reason: "STAY_MIN_NIGHTS", detail: 2 });
    await assert.rejects(review(id), /STAY_RULE_ALREADY_REVIEWED/);
    await assert.rejects(retire(id, people.users.front_desk), /STAY_RULE_AUTHORITY_REQUIRED/);
    await retire(id, people.users.owner);
    assert.equal((await check(f, 30, 31)).ok, true, "a stopped rule does nothing");
    await assert.rejects(retire(id), /STAY_RULE_NOT_RETIRABLE/);
    const audit = await db.query("select action from audit_logs where entity_type='stay_rule' and entity_id=$1", [id]);
    assert.deepEqual(audit.rows.map(entry => entry.action).sort(), ["propose_stay_rule", "retire_stay_rule", "review_stay_rule"]);
    const rejected = await call("manager_propose_stay_rule", input);
    await review(rejected, "reject");
    assert.equal((await check(f, 30, 31)).ok, true, "a rejected rule does nothing");
    await assert.rejects(review(randomUUID()), /STAY_RULE_NOT_FOUND/);
  });

  await test("invalid terms are refused", async () => {
    const weekday = (await row("select extract(isodow from hotel_today()+30)::int d")).d;
    for (const bad of [{ p_kind: "other" }, { p_min_nights: null }, { p_min_nights: 1 }, { p_min_nights: 31 }, { p_kind: "closed_to_arrival" },
      { p_end_date: await day(29) }, { p_start_date: await day(-9), p_end_date: await day(-1) }, { p_start_date: null }, { p_end_date: null },
      { p_end_date: await day(800) }, { p_days_of_week: 0 }, { p_days_of_week: 128 }, { p_room_type_ids: `{${randomUUID()}}` }, { p_reason: " " },
      { p_end_date: await day(30), p_days_of_week: 127 - (1 << (weekday - 1)) }]) {
      await assert.rejects(call("manager_propose_stay_rule", await terms(bad)), /INVALID_STAY_RULE/, JSON.stringify(bad));
    }
    const late = await call("manager_propose_stay_rule", await terms());
    await db.query("update stay_rules set start_date=hotel_today()-5,end_date=hotel_today()-1 where id=$1", [late]);
    await assert.rejects(review(late), /STAY_RULE_DATES_PASSED/);
  });

  await test("rules read the arrival date, weekday and room type, and the strictest wins", async () => {
    const f = await hotelFixture(db), other = await hotelFixture(db);
    await rule(f);
    assert.equal((await check(f, 29, 30)).ok, true, "arriving the day before");
    assert.equal((await check(f, 29, 31)).ok, true, "staying into the dates");
    assert.equal((await check(f, 30, 31)).reason, "STAY_MIN_NIGHTS", "first date");
    assert.equal((await check(f, 40, 41)).reason, "STAY_MIN_NIGHTS", "last date");
    assert.equal((await check(f, 41, 42)).ok, true, "the day after");
    assert.equal((await check(f, 30, 32)).ok, true, "long enough");
    assert.equal((await check(other, 30, 31)).ok, true, "another room type");
    await rule(f, { p_min_nights: 4, p_start_date: await day(35), p_end_date: await day(36) });
    assert.deepEqual(await check(f, 35, 38), { reason: "STAY_MIN_NIGHTS", detail: 4 }, "the longest minimum wins");
    await rule(f, { ...closed, p_start_date: await day(35), p_end_date: await day(35) });
    assert.deepEqual(await check(f, 35, 45), { reason: "STAY_CLOSED_TO_ARRIVAL", detail: await day(35) }, "closed beats a minimum");
    assert.equal((await check(f, 34, 36)).ok, true, "staying through a closed date");
    assert.equal((await check(f, 33, 35)).ok, true, "leaving on a closed date");
    const weekly = await hotelFixture(db), weekday = (await row("select extract(isodow from hotel_today()+32)::int d")).d;
    await rule(weekly, { ...closed, p_days_of_week: 1 << (weekday - 1) });
    assert.deepEqual(await Promise.all([31, 32, 33, 39].map(async from => (await check(weekly, from, from + 1)).reason ?? "ok")),
      ["ok", "STAY_CLOSED_TO_ARRIVAL", "ok", "STAY_CLOSED_TO_ARRIVAL"]);
    const everyRoom = await call("manager_propose_stay_rule", await terms({ ...closed, p_start_date: await day(60), p_end_date: await day(60) }));
    await review(everyRoom);
    assert.equal((await check(f, 60, 61)).reason, "STAY_CLOSED_TO_ARRIVAL");
    assert.equal((await check(other, 60, 61)).reason, "STAY_CLOSED_TO_ARRIVAL");
    await retire(everyRoom);
  });

  await test("a hold that breaks a rule is refused and leaves nothing behind", async () => {
    const f = await hotelFixture(db);
    await rule(f);
    await rule(f, { ...closed, p_start_date: await day(38), p_end_date: await day(38) });
    await assert.rejects(place(f, 30, 31), /STAY_MIN_NIGHTS:2$/);
    await assert.rejects(place(f, 30, 31, { roomId: f.rooms[0].id }), /STAY_MIN_NIGHTS:2$/, "an exact room too");
    await assert.rejects(place(f, 38, 41), new RegExp(`STAY_CLOSED_TO_ARRIVAL:${await day(38)}$`));
    assert.equal(await holds(f), 0);
    assert.ok(await place(f, 30, 32));
    assert.ok(await place(f, 37, 39, { roomId: f.rooms[0].id }), "a stay through the closed date");
  });

  await test("live holds and bookings never change when a rule is added", async () => {
    const f = await hotelFixture(db), attempt = randomUUID(), exact = { roomId: f.rooms[0].id };
    const token = await place(f, 30, 31, exact, attempt);
    await rule(f, { p_min_nights: 5 });
    assert.equal(await place(f, 30, 31, exact, attempt), token, "a retry returns its hold");
    const edited = await place(f, 30, 31, { ...exact, holdToken: token, firstName: "Edited" });
    assert.notEqual(edited, token);
    await assert.rejects(place(f, 30, 32, { ...exact, holdToken: edited }), /STAY_MIN_NIGHTS:5$/, "other dates are a new stay");
    const stranger = await hotelFixture(db);
    await assert.rejects(place({ ...stranger, type: f.type }, 30, 31, { holdToken: edited }), /STAY_MIN_NIGHTS:5$/, "another guest's hold does not help");
    const id = await pay(f, edited);
    assert.deepEqual(await stay(id), { check_in: await day(30), check_out: await day(31), room_type: f.type, status: "confirmed" });
  });

  await test("a guest date change follows the rules for what actually changes", async () => {
    const f = await hotelFixture(db), other = await hotelFixture(db);
    const id = await booked(f, 30, 33);
    await rule(f, { p_min_nights: 5 });
    await rule(f, { ...closed, p_start_date: await day(30), p_end_date: await day(30) });
    await rule(other, { p_min_nights: 6 });
    const before = await stay(id);
    await assert.rejects(amend(f, id, 31, 33), /STAY_MIN_NIGHTS:5$/, "a new arrival");
    await assert.rejects(amend(f, id, null, 32), /STAY_MIN_NIGHTS:5$/, "a shorter stay");
    await assert.rejects(amend(f, id, null, 34, other.type), /STAY_MIN_NIGHTS:6$/, "new nights in another room type");
    assert.deepEqual(await stay(id), before);
    assert.equal((await amend(f, id, null, 34)).status, "executed", "a longer stay with the agreed arrival");
    assert.equal((await amend(f, id, 31, 36)).status, "executed", "a new stay that is long enough");
    await assert.rejects(amend(f, id, 30, 36), /STAY_CLOSED_TO_ARRIVAL/, "moving back to a closed date");
    assert.ok((await amend(f, id, null, null, other.type)).id, "the same dates in another room type");
  });

  await test("staff can carry out a change that a later rule would refuse", async () => {
    const f = await hotelFixture(db);
    await rule(f, { p_min_nights: 2, p_start_date: await day(1), p_end_date: await day(9) });
    const id = await booked(f, 2, 5);
    const request = await amend(f, id, null, 4);
    assert.equal(request.status, "pending");
    await rule(f, { p_min_nights: 6, p_start_date: await day(1), p_end_date: await day(9) });
    const approval = await row("select version from manager_approval_requests where id=$1", [request.managerApprovalId]);
    await call("review_manager_approval", { p_approval_id: request.managerApprovalId, p_decision: "approve", p_reason: "Agreed",
      p_expected_version: approval.version, p_manager_user_id: f.users.manager });
    await call("front_desk_execute_manager_approval", { p_approval_id: request.managerApprovalId, p_room_id: null, p_staff_user_id: f.users.front_desk });
    assert.equal((await stay(id)).check_out, await day(4));
  });

  await test("Front Desk can still book, and an in-house guest can still extend", async () => {
    const f = await hotelFixture(db, 2);
    await rule(f, { p_min_nights: 5, p_start_date: await day(0), p_end_date: await day(9) });
    await rule(f, { ...closed, p_start_date: await day(0), p_end_date: await day(9) });
    const booking = await call("hotel_staff_booking_create", { p_actor: f.users.front_desk, p_key: randomUUID(), p_guest_id: f.guest,
      p_guest_name: null, p_email: null, p_phone: null, p_stay_phone: "+639170000000", p_room_type: f.type, p_check_in: await day(0),
      p_check_out: await day(1), p_guest_count: 1, p_source: "Walk-In", p_requests: null, p_arrival: null, p_quoted_total: 100 });
    assert.ok(booking.reservation_id, "staff booking");
    const reservationId = (await row(`insert into reservations(guest_id,guest_name,room_type,room_id,room_number,status,check_in,check_out,total)
      values($1,'Extension guest',$2,$3,$4,'checked_in',hotel_today()-1,hotel_today()+1,200) returning id`, [f.guest, f.type, f.rooms[0].id, f.rooms[0].number])).id;
    await db.query("insert into invoices(reservation_id,guest_name,amount,paid,balance,status) values($1,'Extension guest',200,0,200,'unpaid')", [reservationId]);
    await db.query("insert into reservation_room_assignments(reservation_id,room_id,check_in,check_out,assigned_by) select id,room_id,check_in,check_out,$2 from reservations where id=$1", [reservationId, f.users.front_desk]);
    await db.query("update rooms set status='occupied' where id=$1", [f.rooms[0].id]);
    await rpc(db, "front_desk_extend_stay", { p_reservation_id: reservationId, p_new_check_out: await day(2), p_reason: "One more night",
      p_idempotency_key: randomUUID(), p_staff_user_id: f.users.front_desk });
    assert.equal((await stay(reservationId)).check_out, await day(2));
  });

  await test("rules and their functions are closed to browser roles", async () => {
    for (const role of ["anon", "authenticated"]) {
      assert.equal((await row("select has_table_privilege($1,'public.stay_rules','select') allowed", [role])).allowed, false);
    }
    assert.equal((await row("select relrowsecurity r from pg_class where oid='public.stay_rules'::regclass")).r, true);
    const found = await db.query(`select p.proname, p.prosecdef and not has_function_privilege('anon',p.oid,'execute')
      and not has_function_privilege('authenticated',p.oid,'execute') and has_function_privilege('service_role',p.oid,'execute')
      and p.proconfig @> array['search_path=public'] as safe from pg_proc p where p.pronamespace='public'::regnamespace and p.proname like '%stay\\_rule%'`);
    assert.equal(found.rows.length, 8);
    assert.deepEqual(found.rows.filter(entry => !entry.safe), []);
  });
} catch (error) {
  failed = true;
  console.log(`::error title=Stay rules database test::setup failed: ${error.message.replaceAll("\n", " ")}`);
} finally {
  await suite.close();
}
if (failed) process.exit(1);
