// Promo codes (plan Task 24) on a disposable loopback clone, after backend-remediation-db-test.mjs.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { hotelFixture, hotelTestDatabase, rpc } from "./hotel-db-test-helpers.mjs";

const suite = await hotelTestDatabase();
const { db } = suite;
const row = async (sql, args = []) => (await db.query(sql, args)).rows[0];
const call = async (name, args, client = db) => (await rpc(client, name, args))[0][name];
const day = async offset => (await row("select (hotel_today()+$1::int)::text as d", [offset])).d;
const cents = value => Math.round(Number(value) * 100);
const money = (actual, expected, label) => assert.equal(cents(actual), cents(expected), label);

let failed = false;
const test = async (name, check) => {
  try {
    await check();
    console.log(`PASS ${name}`);
  } catch (error) {
    failed = true;
    const detail = `${name}: ${error.message}`.replaceAll("%", "%25").replaceAll("\r", "").replaceAll("\n", "%0A");
    console.log(`::error title=Promo codes database test::${detail}`);
    console.log(error.stack);
  }
};

const people = await hotelFixture(db, 0);
const codeFor = () => `T${randomUUID().slice(0, 8).toUpperCase()}`;
const terms = async (extra = {}) => ({
  p_code: codeFor(), p_discount_type: "percent", p_discount_value: 20,
  p_book_from: await day(0), p_book_to: await day(60), p_stay_from: await day(0), p_stay_to: await day(200),
  p_room_type_ids: null, p_min_nights: null, p_min_room_amount: null, p_max_uses: null, p_max_uses_per_guest: null,
  p_reason: "Test offer", p_actor_user_id: people.users.manager, ...extra,
});
const review = (id, decision = "approve", actor = people.users.owner) =>
  call("admin_review_promo_code", { p_promo_id: id, p_decision: decision, p_reason: "Reviewed", p_actor_user_id: actor });
const retire = (id, actor = people.users.manager) =>
  call("manager_retire_promo_code", { p_promo_id: id, p_reason: "Offer closed", p_actor_user_id: actor });
const promo = async (extra = {}) => {
  const input = await terms(extra);
  const id = await call("manager_propose_promo_code", input);
  await review(id);
  return { id, code: input.p_code };
};
const details = async (f, code, extra = {}) => ({
  roomType: f.type, checkIn: await day(30), checkOut: await day(32), guests: 2, firstName: "Promo", lastName: "Guest",
  email: `${f.tag}@example.invalid`, mobile: "+639170000000", ...(code ? { promoCode: code } : {}), ...extra,
});
const place = async (f, code, { extra, user = f.users.guest, client = db, attempt = randomUUID(), breakfast = false } = {}) =>
  (await call("create_booking_hold_attempt", {
    p_user: user, p_attempt: attempt, p_details: await details(f, code, extra), p_breakfast_enabled: breakfast,
  }, client)).token;
const held = token => row("select * from booking_holds where token=$1", [token]);
const uses = async id => (await call("promo_code_uses", { p_promo_id: id }));
const preview = async (f, code, extra = {}) => call("preview_promo_code", {
  p_code: code, p_user: f.users.guest, p_room_type: f.type, p_check_in: await day(30), p_check_out: await day(32), p_hold: null, ...extra,
});
const begin = (f, token) => call("hotel_begin_xendit_checkout", {
  p_token: token, p_user_id: f.users.guest, p_channel: "GCASH", p_payment_choice: "deposit",
});
const settle = async attempt => {
  const session = `ps-${randomUUID()}`;
  await call("hotel_attach_xendit_session", { p_reference: attempt.reference, p_session: session,
    p_url: `https://dev.xen.to/${randomUUID()}`, p_expires: attempt.expiresAt, p_amount: attempt.amount });
  const result = await call("hotel_process_xendit_event", { p_event: "payment_session.completed", p_reference: attempt.reference,
    p_session: session, p_amount: attempt.amount, p_currency: "PHP", p_transaction: `py-${attempt.paymentId}`, p_channel: "GCASH" });
  assert.equal(result.outcome, "confirmed");
};
const confirmed = async (code, { rate = 1000, extra } = {}) => {
  const f = await hotelFixture(db);
  await db.query("update room_types set base_rate=$2 where name=$1", [f.type, rate]);
  const token = await place(f, code, { extra: { roomId: f.rooms[0].id, ...extra } });
  const attempt = await begin(f, token);
  await settle(attempt);
  return { ...f, token, id: attempt.reservationId };
};
const stay = id => row("select *,check_in::text,check_out::text from reservations where id=$1", [id]);
const folio = id => row("select * from invoices where reservation_id=$1", [id]);
const amend = (f, fields) => call("customer_request_reservation_change", {
  p_user_id: f.users.guest, p_reservation_id: f.id, p_check_in: null, p_check_out: null, p_room_type: null, p_guests: null,
  p_special_requests: null, p_reason: "Plans changed", p_idempotency_key: randomUUID(), ...fields,
});

try {
  await db.query("set statement_timeout='12s'");
  await db.query("update hotel_operational_policies set deposit_method='xendit',self_service_modification_days=3 where key='default'");
  await db.query("update reservation_deposit_policies set enabled=true,calculation_type='percentage',percentage_basis_points=3000 where key='online_reservation'");

  await test("manager proposes, owner decides, and every step is audited", async () => {
    const input = await terms({ p_code: ` ${codeFor().toLowerCase()} ` });
    for (const role of ["owner", "front_desk", "guest"]) {
      await assert.rejects(call("manager_propose_promo_code", { ...input, p_actor_user_id: people.users[role] }), /MANAGER_AUTHORITY_REQUIRED/);
    }
    const id = await call("manager_propose_promo_code", input);
    const created = await row("select code,status from promo_codes where id=$1", [id]);
    assert.deepEqual(created, { code: input.p_code.trim().toUpperCase(), status: "pending" });
    await assert.rejects(call("manager_propose_promo_code", input), /PROMO_CODE_IN_USE/);
    await assert.rejects(review(id, "approve", people.users.manager), /ADMIN_AUTHORITY_REQUIRED/);
    assert.equal((await preview(people, created.code)).reason, "PROMO_UNKNOWN");
    await review(id);
    await assert.rejects(review(id), /PROMO_CODE_ALREADY_REVIEWED/);
    await assert.rejects(retire(id, people.users.front_desk), /PROMO_CODE_AUTHORITY_REQUIRED/);
    await retire(id);
    await assert.rejects(retire(id), /PROMO_CODE_NOT_RETIRABLE/);
    const audit = await db.query("select action from audit_logs where entity_type='promo_code' and entity_id=$1 order by created_at,id", [id]);
    assert.deepEqual(audit.rows.map(entry => entry.action).sort(), ["propose_promo_code", "retire_promo_code", "review_promo_code"]);
    const rejected = await call("manager_propose_promo_code", input);
    await review(rejected, "reject");
    assert.equal((await row("select status from promo_codes where id=$1", [rejected])).status, "rejected");
  });

  await test("invalid terms are refused", async () => {
    for (const bad of [{ p_discount_value: 100 }, { p_discount_value: 0 }, { p_discount_type: "fixed", p_discount_value: 0 }, { p_code: "A" },
      { p_code: "BAD CODE" }, { p_book_to: await day(-1) }, { p_stay_to: null }, { p_max_uses: 0 }, { p_min_nights: 0 },
      { p_room_type_ids: `{${randomUUID()}}` }, { p_reason: " " }]) {
      await assert.rejects(call("manager_propose_promo_code", await terms(bad)), /INVALID_PROMO_CODE/, JSON.stringify(bad));
    }
  });

  await test("each unusable code gives its own reason", async () => {
    const f = await hotelFixture(db), other = await hotelFixture(db);
    const otherType = (await row("select id from room_types where name=$1", [other.type])).id;
    const reason = async (extra, overrides) => (await preview(f, (await promo(extra)).code, overrides)).reason;
    assert.equal((await preview(f, "NO-SUCH-CODE")).reason, "PROMO_UNKNOWN");
    const ended = await promo();
    await db.query("update promo_codes set book_from=hotel_today()-5,book_to=hotel_today()-1 where id=$1", [ended.id]);
    assert.equal((await preview(f, ended.code)).reason, "PROMO_ENDED");
    const stopped = await promo();
    await retire(stopped.id);
    assert.equal((await preview(f, stopped.code)).reason, "PROMO_ENDED");
    assert.equal(await reason({ p_book_from: await day(2) }), "PROMO_NOT_STARTED");
    assert.equal(await reason({ p_room_type_ids: `{${otherType}}` }), "PROMO_ROOM_TYPE");
    assert.equal(await reason({ p_stay_to: await day(30) }), "PROMO_STAY_DATES");
    assert.equal(await reason({ p_stay_to: await day(31) }), undefined, "the last night may be the last stay day");
    assert.equal(await reason({ p_stay_from: await day(31) }), "PROMO_STAY_DATES");
    assert.equal(await reason({ p_min_nights: 3 }), "PROMO_MIN_NIGHTS");
    assert.equal(await reason({ p_min_room_amount: 200.01 }), "PROMO_MIN_AMOUNT");
    assert.equal(await reason({ p_min_room_amount: 200 }), undefined);
    assert.equal(await reason({ p_discount_type: "fixed", p_discount_value: 200 }), "PROMO_TOO_LARGE");
    await assert.rejects(place(f, "NO-SUCH-CODE"), /PROMO_UNKNOWN/);
    assert.equal((await row("select count(*)::int n from booking_holds where user_id=$1", [f.users.guest])).n, 0, "a refused code leaves no hold");
  });

  await test("a percent code freezes to the centavo and reaches the reservation and folio", async () => {
    const f = await hotelFixture(db);
    await db.query("update room_types set base_rate=333.35 where name=$1", [f.type]);
    const { id, code } = await promo({ p_discount_value: 15 });
    const shown = await preview(f, code.toLowerCase(), { p_check_out: await day(33) });
    money(shown.discount, 150.01);
    money(shown.roomCharge, 1000.05);
    const attempt = randomUUID(), extra = { checkOut: await day(33), roomId: f.rooms[0].id };
    const token = await place(f, code, { attempt, extra });
    assert.equal(await place(f, code, { attempt, extra }), token, "a retry returns the same hold");
    assert.equal(await uses(id), 1);
    const hold = await held(token);
    money(hold.subtotal, 1000.05, "subtotal stays gross");
    money(hold.discount_amount, 150.01);
    money(hold.total, 850.04);
    money(hold.deposit_required, 255.01);
    await retire(id);
    const checkout = await begin(f, token);
    money(checkout.amount, 255.01);
    await settle(checkout);
    const booked = await stay(checkout.reservationId), invoice = await folio(checkout.reservationId);
    money(booked.total, 850.04);
    money(booked.discount_amount, 150.01);
    assert.equal(booked.promo_code_id, id);
    assert.equal(booked.promo_snapshot.code, code);
    money(booked.nightly_rates.reduce((sum, night) => sum + Number(night.rate), 0), 1000.05, "nightly rates stay gross");
    money(invoice.amount, 850.04);
    money(Number(invoice.paid) + Number(invoice.balance), 850.04, "folio adds up");
    const usage = (await rpc(db, "promo_code_usage", {})).find(entry => entry.promo_code_id === id);
    assert.equal(usage.uses, 1);
    money(usage.discount_given, 150.01);
  });

  await test("a rate change before payment is still caught with a code", async () => {
    const f = await hotelFixture(db), { code } = await promo();
    const token = await place(f, code);
    await db.query("update room_types set base_rate=150 where name=$1", [f.type]);
    await assert.rejects(begin(f, token), /RATE_CHANGED/);
  });

  await test("breakfast is never discounted", async () => {
    const f = await hotelFixture(db), { code } = await promo({ p_discount_value: 50 });
    const roomType = await row("select id from room_types where name=$1", [f.type]);
    const offer = await call("hotel_propose_breakfast", { p_actor: f.users.manager, p_room_type: roomType.id, p_offer: {
      mode: "optional", priceMinor: 45000, firstDay: await day(30), lastDay: await day(32), start: "06:30", end: "10:00", venue: "Test Dining" } });
    await call("hotel_decide_breakfast", { p_actor: f.users.owner, p_offer: offer, p_publish: true });
    const hold = await held(await place(f, code, { breakfast: true, extra: { roomId: f.rooms[0].id, breakfastOfferId: offer } }));
    money(hold.discount_amount, 100);
    money(hold.total, 200 - 100 + 450 * 2 * 2);
    money(hold.deposit_required, 570);
  });

  await test("a booking without a code is unchanged", async () => {
    const f = await hotelFixture(db);
    const hold = await held(await place(f, null));
    money(hold.total, 200);
    money(hold.deposit_required, 60);
    assert.deepEqual([hold.promo_code_id, hold.promo_snapshot, Number(hold.discount_amount)], [null, null, 0]);
  });

  await test("replaced holds count once, expired holds give the use back", async () => {
    const f = await hotelFixture(db), rival = await hotelFixture(db);
    const { id, code } = await promo({ p_max_uses: 1, p_max_uses_per_guest: 1 });
    const first = await place(f, code, { extra: { roomId: f.rooms[0].id } });
    await assert.rejects(place(f, code, { extra: { roomId: f.rooms[1].id } }), /PROMO_ALREADY_USED/);
    assert.equal((await preview(f, code)).reason, "PROMO_ALREADY_USED");
    assert.equal((await preview(f, code, { p_hold: first })).reason, undefined, "the guest's own hold does not block an edit");
    assert.equal((await preview(rival, code, { p_hold: first })).reason, "PROMO_USED_UP", "another guest's hold still counts");
    const second = await place(f, code, { extra: { roomId: f.rooms[0].id, holdToken: first } });
    assert.equal((await held(first)).status, "expired");
    assert.equal(await uses(id), 1);
    await assert.rejects(place(rival, code), /PROMO_USED_UP/);
    await db.query("update booking_holds set expires_at=now()-interval '1 minute' where token=$1", [second]);
    assert.equal(await uses(id), 0);
    const byType = await place(rival, code);
    const replaced = await place(rival, code, { extra: { holdToken: byType } });
    assert.equal((await held(byType)).status, "expired", "a room-type hold with the code is replaced too");
    assert.equal(await uses(id), 1);
    await db.query("update booking_holds set status='expired' where token=$1", [replaced]);
    assert.equal(await uses(id), 0);
  });

  await test("two guests cannot both take the last use", async () => {
    const { id, code } = await promo({ p_max_uses: 1 });
    const pair = [await hotelFixture(db), await hotelFixture(db)];
    const rival = await suite.connect();
    try {
      // Different room types share no inventory lock. Keep the first transaction open so the second must wait.
      await db.query("begin");
      await place(pair[0], code);
      const waiting = place(pair[1], code, { client: rival }).then(() => "held", error => error.message);
      const early = await Promise.race([waiting, new Promise(resolve => setTimeout(() => resolve("waiting"), 400))]);
      assert.equal(early, "waiting");
      await db.query("commit");
      assert.match(await waiting, /PROMO_USED_UP/);
      assert.equal(await uses(id), 1);
    } finally { await rival.end(); }
  });

  await test("an unpaid booking gives the use back, a confirmed one keeps it", async () => {
    const f = await hotelFixture(db), { id, code } = await promo();
    const attempt = await begin(f, await place(f, code));
    assert.equal(await uses(id), 1);
    await db.query("update payments set gateway_expires_at=now()-interval '1 minute' where reservation_id=$1", [attempt.reservationId]);
    await db.query("select expire_booking_holds()");
    assert.equal(await uses(id), 0);
    const kept = await confirmed(code);
    await db.query("update reservations set status='cancelled' where id=$1", [kept.id]);
    assert.equal(await uses(id), 1);
    const usage = (await rpc(db, "promo_code_usage", {})).find(entry => entry.promo_code_id === id);
    money(usage.discount_given, 0, "a cancelled booking gives no discount");
  });

  await test("extra nights on a change pay full price, fewer nights shrink a percent discount", async () => {
    const { code } = await promo();
    const f = await confirmed(code);
    money((await stay(f.id)).total, 1600);
    const longer = await amend(f, { p_check_out: await day(33) });
    money(longer.paymentDifference, 1000);
    let booked = await stay(f.id);
    money(booked.total, 2600);
    money(booked.discount_amount, 400);
    money((await folio(f.id)).amount, 2600);
    await amend(f, { p_check_out: await day(31) });
    booked = await stay(f.id);
    money(booked.total, 800);
    money(booked.discount_amount, 200);
    assert.equal(booked.promo_snapshot.discountedTo, await day(31));
    money((await folio(f.id)).amount, 800);
    await amend(f, { p_check_out: await day(32) });
    money((await stay(f.id)).total, 1800, "the discount does not grow back");
  });

  await test("a fixed discount stays frozen, and a change outside the terms is refused", async () => {
    const { code } = await promo({ p_discount_type: "fixed", p_discount_value: 500, p_min_nights: 2, p_stay_from: await day(29), p_stay_to: await day(34) });
    const f = await confirmed(code);
    money((await stay(f.id)).total, 1500);
    await amend(f, { p_check_in: await day(31), p_check_out: await day(33) });
    money((await stay(f.id)).total, 1500);
    const before = await stay(f.id);
    await assert.rejects(amend(f, { p_check_out: await day(32) }), /PROMO_AMENDMENT_UNAVAILABLE/);
    await assert.rejects(amend(f, { p_check_out: await day(36) }), /PROMO_AMENDMENT_UNAVAILABLE/);
    assert.deepEqual(await stay(f.id), before);
  });

  await test("a change that needs approval applies the discount the guest was quoted", async () => {
    const { code } = await promo({ p_discount_value: 25 });
    const f = await confirmed(code, { extra: { checkIn: await day(2), checkOut: await day(5) } });
    const request = await amend(f, { p_check_out: await day(4) });
    assert.equal(request.status, "pending");
    money(request.paymentDifference, -750);
    const approval = await row("select version from manager_approval_requests where id=$1", [request.managerApprovalId]);
    await call("review_manager_approval", { p_approval_id: request.managerApprovalId, p_decision: "approve", p_reason: "Agreed",
      p_expected_version: approval.version, p_manager_user_id: f.users.manager });
    await call("front_desk_execute_manager_approval", { p_approval_id: request.managerApprovalId, p_room_id: null, p_staff_user_id: f.users.front_desk });
    const booked = await stay(f.id);
    money(booked.total, 1500);
    money(booked.discount_amount, 500);
    money((await folio(f.id)).amount, 1500);
  });

  await test("a room type change keeps the agreed discount in its quote", async () => {
    const { code } = await promo();
    const f = await confirmed(code), larger = await hotelFixture(db);
    const target = await row("update room_types set base_rate=1500 where name=$1 returning id", [larger.type]);
    const approval = await call("request_manager_approval", { p_request_type: "room_type_exception", p_related_entity_type: "reservation",
      p_related_entity_id: f.id, p_reservation_id: f.id, p_guest_request_id: null, p_department: "front_desk", p_severity: "normal",
      p_reason: "Guest wants a larger room", p_requested_action: { roomType: larger.type, requestedRoomTypeId: target.id, requestedRoomId: larger.rooms[0].id, reasonCode: "guest_premium_type" }, p_staff_user_id: f.users.front_desk });
    const { financials } = (await row("select requested_action from manager_approval_requests where id=$1", [approval])).requested_action;
    money(financials.targetTotal, 2600);
    money(financials.difference, 1000);
  });

  await test("an in-house extension is full price and revenue nights add up", async () => {
    const { code } = await promo({ p_discount_value: 15 });
    const f = await confirmed(code, { rate: 333.35, extra: { checkIn: await day(0), checkOut: await day(3) } });
    await db.query("update rooms set status='occupied' where id=$1", [f.rooms[0].id]);
    // Arrival rules have their own tests. This one needs a stay that is already in house.
    await db.query("alter table reservations disable trigger user");
    await db.query("update reservations set status='checked_in',room_id=$2,room_number=$3 where id=$1", [f.id, f.rooms[0].id, f.rooms[0].number]);
    await db.query("update reservations set status='cancelled' where id<>$1", [f.id]); // Only this stay counts below.
    await db.query("alter table reservations enable trigger user");
    const extended = (await rpc(db, "front_desk_extend_stay", { p_reservation_id: f.id, p_new_check_out: await day(4), p_reason: "One more night",
      p_idempotency_key: randomUUID(), p_staff_user_id: f.users.front_desk }))[0];
    money(extended.additional_amount, 333.35);
    const booked = await stay(f.id);
    money(booked.total, 850.04 + 333.35);
    money((await folio(f.id)).amount, booked.total);
    const nights = await db.query(`select promo_net_night(r.nightly_rates,r.check_in+n,r.discount_amount,(r.promo_snapshot->>'discountedTo')::date) amount
      from reservations r, generate_series(0,3) n where r.id=$1 order by n`, [f.id]);
    money(nights.rows.reduce((sum, night) => sum + Number(night.amount), 0), booked.total, "net nights equal the room total");
    money(nights.rows[3].amount, 333.35, "the added night has no discount");
    const metrics = await call("hotel_daily_metrics", { p_day: await day(0) });
    money(metrics.roomAccrual, nights.rows[0].amount);
    const review = await call("hotel_folio_total_review", { p_day: await day(0) });
    assert.ok(!review.includes((await folio(f.id)).id), "the night audit finds no folio mismatch");
  });

  await test("codes and their functions are closed to browser roles", async () => {
    for (const role of ["anon", "authenticated"]) {
      assert.equal((await row("select has_table_privilege($1,'public.promo_codes','select') allowed", [role])).allowed, false);
    }
    const open = await db.query(`select p.proname from pg_proc p where p.pronamespace='public'::regnamespace and p.proname like '%promo%'
      and (not p.prosecdef or has_function_privilege('anon',p.oid,'execute') or has_function_privilege('authenticated',p.oid,'execute')
        or not has_function_privilege('service_role',p.oid,'execute'))`);
    assert.deepEqual(open.rows, []);
    const subject = "a".repeat(64), allowed = [];
    for (let attempt = 0; attempt < 21; attempt++) allowed.push(await call("consume_auth_request_budget", { p_operation: "promo_code", p_subject: subject, p_network: null }));
    assert.deepEqual([allowed[19], allowed[20]], [true, false], "twenty checks an hour");
  });
} catch (error) {
  failed = true;
  console.log(`::error title=Promo codes database test::setup failed: ${error.message.replaceAll("\n", " ")}`);
} finally {
  await suite.close();
}
if (failed) process.exit(1);
