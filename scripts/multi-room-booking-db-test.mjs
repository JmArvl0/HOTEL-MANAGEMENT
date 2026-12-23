// Real PostgreSQL transactions; loopback-only clone, never loads credentials.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { hotelFixture, hotelTestDatabase, rpc } from "./hotel-db-test-helpers.mjs";

const suite = await hotelTestDatabase();
const { db } = suite;
let passed = 0, failed = 0;
const row = async (sql, args = []) => (await db.query(sql, args)).rows[0];
const rows = async (sql, args = []) => (await db.query(sql, args)).rows;
const call = async (name, args, client = db) => (await rpc(client, name, args))[0][name];
const today = (await row("select hotel_today()::text d")).d;
const day = async n => new Date(Date.parse(today) + n * 86_400_000).toISOString().slice(0, 10);
const test = async (name, work) => {
  try { await work(); passed++; console.log(`PASS ${name}`); }
  catch (error) {
    failed++; process.exitCode = 1;
    console.log(`::error title=Multi-room booking database test::${`${name}: ${error.message}`.replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A")}`);
    console.log(error.stack);
  }
};
const money = value => Math.round(Number(value) * 100);

/** Two room types. The odd rates make every deposit end in an uneven centavo. */
const hotel = async (first = 2, second = 2) => {
  const f = await hotelFixture(db, first), g = await hotelFixture(db, second);
  await db.query("update room_types set base_rate=333.33 where name=$1", [f.type]);
  await db.query("update room_types set base_rate=777.77 where name=$1", [g.type]);
  return { ...f, other: g };
};
const pick = (f, index = 0, extra = {}) => ({ roomType: f.type, roomId: f.rooms[index].id, guests: 2, ...extra });
const place = async (f, rooms, { extra = {}, user = f.users.guest, client = db, attempt = randomUUID(), breakfast = false, from = 30, to = 32 } = {}) =>
  (await call("create_group_booking_hold_attempt", {
    p_user: user, p_attempt: attempt, p_breakfast_enabled: breakfast,
    p_details: { checkIn: await day(from), checkOut: await day(to), rooms, firstName: "Family", lastName: "Guest",
      email: `${f.tag}@example.invalid`, mobile: "+639170000000", ...extra },
  }, client)).token;
const single = async (f, index = 0, user = f.users.guest, client = db) => (await call("create_booking_hold_attempt", {
  p_user: user, p_attempt: randomUUID(), p_breakfast_enabled: false,
  p_details: { roomType: f.type, roomId: f.rooms[index].id, guests: 2, checkIn: await day(30), checkOut: await day(32), firstName: "One",
    lastName: "Guest", email: `${user}@example.invalid`, mobile: "+639170000000" },
}, client)).token;
const holds = token => rows(`select h.* from booking_holds h where h.booking_group_id=(select booking_group_id from booking_holds where token=$1) order by group_position`, [token]);
const bookings = token => rows(`select r.*,i.id invoice_id,i.amount invoice_amount,i.paid,i.balance from reservations r join invoices i on i.reservation_id=r.id
  where r.booking_group_id=(select booking_group_id from booking_holds where token=$1) order by group_position`, [token]);
const begin = (f, token, choice = "deposit", client = db) => call("hotel_begin_xendit_checkout", {
  p_token: token, p_user_id: f.users.guest, p_channel: "GCASH", p_payment_choice: choice }, client);
const attach = async a => {
  const id = `ps-${randomUUID()}`;
  await call("hotel_attach_xendit_session", { p_reference: a.reference, p_session: id, p_url: `https://dev.xen.to/${randomUUID()}`, p_expires: a.expiresAt, p_amount: a.amount });
  return id;
};
const event = (a, id, type = "payment_session.completed", extra = {}, client = db) => call("hotel_process_xendit_event", { p_event: type,
  p_reference: a.reference, p_session: id, p_amount: a.amount, p_currency: "PHP", p_transaction: type.endsWith("completed") ? `py-${a.paymentId}` : null, p_channel: "GCASH", ...extra }, client);
const paidGroup = async (f, rooms, choice, options) => {
  const token = await place(f, rooms, options), a = await begin(f, token, choice), session = await attach(a);
  assert.equal((await event(a, session)).outcome, "confirmed");
  return { token, a, session, stays: await bookings(token) };
};
const promo = async (extra = {}) => {
  const input = { p_code: `T${randomUUID().slice(0, 8).toUpperCase()}`, p_discount_type: "percent", p_discount_value: 20,
    p_book_from: await day(0), p_book_to: await day(60), p_stay_from: await day(0), p_stay_to: await day(200), p_room_type_ids: null,
    p_min_nights: null, p_min_room_amount: null, p_max_uses: null, p_max_uses_per_guest: null, p_reason: "Test offer", p_actor_user_id: people.users.manager, ...extra };
  const id = await call("manager_propose_promo_code", input);
  await call("admin_review_promo_code", { p_promo_id: id, p_decision: "approve", p_reason: "Reviewed", p_actor_user_id: people.users.owner });
  return { id, code: input.p_code };
};
const people = await hotelFixture(db, 0);
const desk = async (f, rooms, { key = randomUUID(), client = db, extra = {} } = {}) => call("hotel_staff_booking_group_create", {
  p_actor: f.users.front_desk, p_key: key, p_guest_id: null, p_guest_name: "Desk Guest", p_email: `desk-${f.tag}@example.invalid`, p_phone: "+639170000001",
  p_stay_phone: null, p_check_in: await day(30), p_check_out: await day(32), p_source: "Phone", p_requests: "Near the lift", p_arrival: "15:00",
  p_rooms: rooms, ...extra }, client);

try {
  await db.query("set statement_timeout='15s'");
  await db.query("update hotel_operational_policies set deposit_method='xendit' where key='default'");
  await db.query("update reservation_deposit_policies set enabled=true,calculation_type='percentage',percentage_basis_points=3000 where key='online_reservation'");

  await test("a group of mixed room types gets one hold per room, with requests and the ride on the first room only", async () => {
    const f = await hotel();
    const ride = { serviceType: "PICKUP", passengerCount: 4, pickupTime: "10:30", pickupDate: await day(30), pickupLocation: "Airport Terminal 3" };
    const token = await place(f, [pick(f), pick(f, 1, { guests: 1 }), pick(f.other)], { extra: { specialRequests: "Quiet rooms", requestOptions: ["extra_pillow"], transportationPreferences: ride, expectedArrival: "15:00" } });
    const list = await holds(token);
    assert.equal(list[0].token, token);
    assert.deepEqual(list.map(h => [h.group_position, h.guest_count, h.selected_room_id, h.expected_arrival, h.special_requests, h.request_options.length, Boolean(h.transportation_preferences)]), [
      [1, 2, f.rooms[0].id, "15:00", "Quiet rooms", 1, true], [2, 1, f.rooms[1].id, "15:00", null, 0, false], [3, 2, f.other.rooms[0].id, "15:00", null, 0, false]]);
    assert.equal(new Set(list.map(h => h.expires_at.getTime())).size, 1);
    assert.match((await row("select reference from booking_groups where id=$1", [list[0].booking_group_id])).reference, /^HVG-\d{6}-[0-9A-F]{6}$/);
  });

  await test("a group counts its own rooms and holds all rooms or none", async () => {
    const f = await hotel(2, 2), rival = await hotelFixture(db, 0);
    await single(f, 0, rival.users.guest);
    await assert.rejects(place(f, [pick(f.other), pick(f.other, 1), pick(f, 1), pick(f, 0)]), /EXACT_ROOM_UNAVAILABLE/);
    await assert.rejects(place(f, [pick(f, 1), pick(f, 1)]), /EXACT_ROOM_UNAVAILABLE/, "the same room twice");
    // One sellable unit left but two rooms look free by number: the count must stop the second.
    await db.query("insert into reservations(guest_id,guest_name,guest_email,room_type,check_in,check_out,guests,status,source,total) values($1,'Other','o@example.invalid',$2,hotel_today()+30,hotel_today()+32,1,'confirmed','Phone',1)", [f.guest, f.other.type]);
    await assert.rejects(place(f, [pick(f, 1), pick(f.other), pick(f.other, 1)]), /ROOM_TYPE_UNAVAILABLE/);
    assert.equal((await row("select count(*)::int n from booking_holds where user_id=$1", [f.users.guest])).n, 0);
    assert.equal((await row("select count(*)::int n from booking_groups where user_id=$1", [f.users.guest])).n, 0);
  });

  await test("only two to four complete rooms are accepted, and a room keeps its own guest limit", async () => {
    const f = await hotel(5, 1);
    for (const bad of [[pick(f)], [0, 1, 2, 3, 4].map(i => pick(f, i)), [pick(f), { roomType: f.type, guests: 1 }], "rooms"])
      await assert.rejects(place(f, bad), /INVALID_GROUP_ROOMS/);
    await assert.rejects(place(f, [pick(f), pick(f, 1, { guests: 3 })]), /ROOM_TYPE_UNAVAILABLE/);
    assert.equal((await holds(await place(f, [0, 1, 2, 3].map(i => pick(f, i))))).length, 4);
  });

  await test("guests racing for the last rooms in opposite order never oversell or deadlock", async () => {
    for (let round = 0; round < 6; round++) {
      const f = await hotel(2, 2), rivals = await Promise.all([0, 1, 2].map(() => hotelFixture(db, 0)));
      const clients = await Promise.all([0, 1, 2, 3].map(() => suite.connect()));
      try {
        const forward = [pick(f), pick(f.other), pick(f, 1)], backward = [pick(f.other, 1), pick(f, 1), pick(f.other)];
        const results = await Promise.allSettled([
          place(f, forward, { client: clients[0] }), place(f, backward, { client: clients[1], user: rivals[0].users.guest }),
          place(f, forward, { client: clients[2], user: rivals[1].users.guest }), single(f, 1, rivals[2].users.guest, clients[3])]);
        for (const result of results) if (result.status === "rejected") assert.match(result.reason.message, /ROOM_UNAVAILABLE|ROOM_TYPE_UNAVAILABLE/);
        const active = await rows("select selected_room_id,booking_group_id from booking_holds where status='active' and room_type=any($1)", [[f.type, f.other.type]]);
        assert.ok(active.length > 0);
        assert.equal(new Set(active.map(h => h.selected_room_id)).size, active.length);
        for (const id of new Set(active.map(h => h.booking_group_id).filter(Boolean))) assert.equal(active.filter(h => h.booking_group_id === id).length, 3);
      } finally { await Promise.all(clients.map(client => client.end())); }
    }
  });

  await test("a repeated attempt returns the same booking and a changed one is refused", async () => {
    const f = await hotel(), attempt = randomUUID(), clients = [await suite.connect(), await suite.connect()];
    try {
      const both = await Promise.all(clients.map(client => place(f, [pick(f), pick(f, 1)], { attempt, client })));
      assert.equal(both[0], both[1]);
      assert.equal((await holds(both[0])).length, 2);
      await assert.rejects(place(f, [pick(f), pick(f.other)], { attempt }), /RETRY_PAYLOAD_CONFLICT/);
    } finally { await Promise.all(clients.map(client => client.end())); }
  });

  await test("a family gets four rooms, but a group is no way around the hold limit", async () => {
    const f = await hotel(4, 4);
    const token = await place(f, [0, 1, 2, 3].map(i => pick(f, i)));
    await assert.rejects(single(f.other, 0, f.users.guest), /HOLD_LIMIT_REACHED/);
    await assert.rejects(place(f, [pick(f.other), pick(f.other, 1)]), /HOLD_LIMIT_REACHED/);
    await begin(f, token);
    await assert.rejects(place(f, [pick(f.other), pick(f.other, 1)]), /HOLD_LIMIT_REACHED/, "an unpaid checkout still counts");
    const g = await hotel(4, 4);
    await single(g, 0); await single(g, 1);
    await assert.rejects(place(g, [pick(g.other), pick(g.other, 1), pick(g.other, 2)]), /HOLD_LIMIT_REACHED/);
    await place(g, [pick(g.other), pick(g.other, 1)]);
    const h = await hotel(4, 1);
    for (const i of [0, 1, 2]) await single(h, i);
    await assert.rejects(single(h, 3), /HOLD_LIMIT_REACHED/, "single rooms still stop at three");
  });

  await test("stay rules apply to every room of a group", async () => {
    const f = await hotel();
    const type = (await row("select id from room_types where name=$1", [f.other.type])).id;
    const rule = async (extra) => {
      const id = await call("manager_propose_stay_rule", { p_kind: "min_stay", p_start_date: await day(30), p_end_date: await day(40), p_days_of_week: 127,
        p_room_type_ids: `{${type}}`, p_min_nights: 3, p_reason: "Holiday", p_actor_user_id: people.users.manager, ...extra });
      await call("admin_review_stay_rule", { p_rule_id: id, p_decision: "approve", p_reason: "Reviewed", p_actor_user_id: people.users.owner });
      return id;
    };
    const held = await place(f, [pick(f), pick(f.other)]);
    await rule();
    await assert.rejects(place(f, [pick(f, 1), pick(f.other, 1)]), /STAY_/);
    const kept = await place(f, [pick(f), pick(f.other)], { extra: { holdToken: held } });
    assert.equal((await holds(kept)).length, 2, "rooms already held keep the rules they were held under");
    await rule({ p_kind: "closed_to_arrival", p_min_nights: null });
    await assert.rejects(place(f, [pick(f, 1), pick(f.other, 1)], { to: 34 }), /STAY_|CLOSED/);
  });

  await test("changing details or rooms replaces the whole group, and releasing one hold releases all", async () => {
    const f = await hotel(3, 1), rival = await hotelFixture(db, 0);
    const old = await place(f, [pick(f), pick(f, 1)]);
    const next = await place(f, [pick(f, 1), pick(f, 2), pick(f.other)], { extra: { holdToken: old } });
    assert.deepEqual((await holds(old)).map(h => h.status), ["expired", "expired"]);
    assert.deepEqual((await holds(next)).map(h => h.status), ["active", "active", "active"]);
    await assert.rejects(place(f, [pick(f), pick(f, 1)], { extra: { holdToken: old } }), /HOLD_NOT_FOUND/);
    await assert.rejects(place(f, [pick(f), pick(f, 1)], { user: rival.users.guest, extra: { holdToken: next } }), /HOLD_NOT_FOUND/);
    assert.deepEqual((await holds(next)).map(h => h.status), ["active", "active", "active"], "a failed change keeps the rooms");
    await db.query("update booking_holds set status='expired' where token=$1", [(await holds(next))[1].token]);
    assert.deepEqual((await holds(next)).map(h => h.status), ["expired", "expired", "expired"]);
    await assert.rejects(begin(f, next), /HOLD_EXPIRED/);
    assert.equal((await bookings(next)).length, 0);
  });

  await test("breakfast is priced per room and its agreed price survives a change of details", async () => {
    const f = await hotel(2, 1);
    const type = (await row("select id from room_types where name=$1", [f.type])).id;
    const offer = await call("hotel_propose_breakfast", { p_actor: people.users.manager, p_room_type: type,
      p_offer: { mode: "optional", priceMinor: 25050, firstDay: await day(31), lastDay: await day(32), start: "06:30", end: "10:00", venue: "Test Dining" } });
    await call("hotel_decide_breakfast", { p_actor: people.users.owner, p_offer: offer, p_publish: true });
    const rooms = [pick(f, 0, { breakfastOfferId: offer }), pick(f, 1)];
    const token = await place(f, rooms, { breakfast: true });
    const priced = (await holds(token)).map(h => [money(h.total), money(h.deposit_required)]);
    assert.deepEqual(priced, [[66666 + 100200, 50060], [66666, 20000]]);
    const changed = await place(f, rooms, { breakfast: true, extra: { holdToken: token, firstName: "New" } });
    assert.deepEqual((await holds(changed)).map(h => [money(h.total), money(h.deposit_required)]), priced);
  });

  await test("a promo code discounts one room, the best one, and counts as one use", async () => {
    const f = await hotel(3, 1), { id, code } = await promo({ p_max_uses_per_guest: 1 });
    const types = [f.type, f.other.type, f.type];
    const preview = async (c = code, hold = null) => call("preview_group_promo_code", { p_code: c, p_user: f.users.guest, p_room_types: `{${types.join(",")}}`,
      p_check_in: await day(30), p_check_out: await day(32), p_hold: hold });
    const offer = await preview();
    assert.deepEqual([offer.position, money(offer.discount)], [2, 31111]);
    const rooms = [pick(f), pick(f.other), pick(f, 1)];
    const token = await place(f, rooms, { extra: { promoCode: code } });
    assert.deepEqual((await holds(token)).map(h => money(h.discount_amount)), [0, 31111, 0]);
    assert.equal(Number(await call("promo_code_uses", { p_promo_id: id })), 1);
    assert.equal((await preview()).reason, "PROMO_ALREADY_USED");
    assert.equal((await preview(code, token)).position, 2, "the guest's own held use is free to move");
    const again = await place(f, rooms, { extra: { promoCode: code, holdToken: token } });
    assert.equal(Number(await call("promo_code_uses", { p_promo_id: id })), 1);
    const { stays } = await (async () => { const a = await begin(f, again), s = await attach(a); await event(a, s); return { stays: await bookings(again) }; })();
    assert.deepEqual(stays.map(r => money(r.discount_amount)), [0, 31111, 0]);
    assert.equal((await preview()).reason, "PROMO_ALREADY_USED");
  });

  await test("minimum amount, room types and use limits cannot be met by adding rooms together", async () => {
    const f = await hotel(3, 1);
    const minimum = await promo({ p_min_room_amount: 1000 });
    await assert.rejects(place(f, [pick(f), pick(f, 1)], { extra: { promoCode: minimum.code } }), /PROMO_MIN_AMOUNT/);
    assert.equal((await row("select count(*)::int n from booking_holds where user_id=$1", [f.users.guest])).n, 0, "a refused code holds nothing");
    const token = await place(f, [pick(f), pick(f.other)], { extra: { promoCode: minimum.code } });
    assert.deepEqual((await holds(token)).map(h => Number(h.discount_amount) > 0), [false, true]);
    const limited = await promo({ p_max_uses: 1 }), a = await hotel(), b = await hotel(), clients = [await suite.connect(), await suite.connect()];
    try {
      const results = await Promise.allSettled([a, b].map((x, i) => place(x, [pick(x), pick(x, 1)], { client: clients[i], extra: { promoCode: limited.code } })));
      assert.deepEqual(results.map(r => r.status).sort(), ["fulfilled", "rejected"]);
      assert.match(results.find(r => r.status === "rejected").reason.message, /PROMO_USED_UP/);
      assert.equal(Number(await call("promo_code_uses", { p_promo_id: limited.id })), 1);
    } finally { await Promise.all(clients.map(client => client.end())); }
  });

  for (const choice of ["deposit", "full"]) await test(`one ${choice} payment settles every room to the centavo and replays safely`, async () => {
    const f = await hotel(2, 1), { code } = await promo({ p_discount_value: 7 });
    const token = await place(f, [pick(f), pick(f, 1), pick(f.other)], { extra: { promoCode: code, specialRequests: "Quiet rooms" } });
    const list = await holds(token), a = await begin(f, list[1].token, choice);
    const field = choice === "full" ? "total" : "deposit_required";
    assert.equal(money(a.amount), list.reduce((sum, h) => sum + money(h[field]), 0));
    assert.equal(a.create, true);
    const again = await begin(f, token, choice);
    assert.deepEqual([again.create, again.reference, again.amount], [false, a.reference, a.amount]);
    await assert.rejects(begin(f, token, choice === "full" ? "deposit" : "full"), /XENDIT_AMOUNT_ALREADY_SELECTED/);
    const session = await attach(a);
    await assert.rejects(event(a, session, undefined, { p_amount: Number(a.amount) - 0.01 }), /XENDIT_SESSION_MISMATCH/);
    const clients = [await suite.connect(), await suite.connect()];
    try {
      const outcomes = await Promise.all(clients.map(client => event(a, session, undefined, {}, client)));
      assert.deepEqual(outcomes.map(o => o.outcome).sort(), ["already_paid", "confirmed"]);
    } finally { await Promise.all(clients.map(client => client.end())); }
    await call("hotel_attach_xendit_session", { p_reference: a.reference, p_session: session, p_url: "https://dev.xen.to/replay", p_expires: a.expiresAt, p_amount: a.amount });
    assert.equal((await event(a, session)).outcome, "already_paid");
    assert.deepEqual([(await begin(f, token, choice)).create, (await begin(f, token, choice)).status], [false, "paid"]);
    const stays = await bookings(token);
    assert.deepEqual(stays.map(r => [r.status, r.room_id, money(r.paid), money(r.balance), r.payment_status]), list.map(h => ["confirmed", h.selected_room_id, money(h[field]),
      money(h.total) - money(h[field]), choice === "full" ? "paid" : "partial"]));
    assert.deepEqual(stays.map(r => money(r.deposit)), list.map(h => money(h.deposit_required)), "refund rules keep each room's own deposit");
    const paid = await rows("select reservation_id,amount,reference,status,purpose,gateway_checkout_amount from payments where reservation_id=any($1)", [stays.map(r => r.id)]);
    assert.equal(paid.length, choice === "full" ? 6 : 3);
    assert.equal(paid.reduce((sum, p) => sum + money(p.amount), 0), money(a.amount));
    assert.equal(new Set(paid.map(p => p.reference)).size, paid.length);
    assert.ok(paid.every(p => p.status === "paid"));
    assert.equal((await row("select count(*)::int n from guest_requests where reservation_id=any($1)", [stays.map(r => r.id)])).n, 1, "the request is filed once");
  });

  await test("one failing room leaves every room unpaid", async () => {
    const f = await hotel(2, 1);
    const token = await place(f, [pick(f), pick(f.other), pick(f, 1)]), a = await begin(f, token), session = await attach(a);
    const last = (await bookings(token))[2];
    await db.query("update invoices set amount=amount+1 where id=$1", [last.invoice_id]);
    await assert.rejects(event(a, session), /PAYMENT_AMOUNT_MISMATCH/);
    const stays = await bookings(token);
    assert.ok(stays.every(r => r.status === "pending" && Number(r.paid) === 0));
    assert.equal((await row("select count(*)::int n from payments where status='paid' and reservation_id=any($1)", [stays.map(r => r.id)])).n, 0);
    await db.query("update invoices set amount=amount-1 where id=$1", [last.invoice_id]);
    assert.equal((await event(a, session)).outcome, "confirmed", "the provider's retry settles it");
  });

  await test("a rate change before checkout starts no payment for any room", async () => {
    const f = await hotel(2, 1), token = await place(f, [pick(f), pick(f.other)]);
    await db.query("update room_types set base_rate=800 where name=$1", [f.other.type]);
    await assert.rejects(begin(f, token), /RATE_CHANGED/);
    assert.equal((await bookings(token)).length, 0);
    assert.ok((await holds(token)).every(h => h.status === "active" && h.reservation_id === null));
  });

  await test("an expired checkout releases every room and late money goes to review", async () => {
    const f = await hotel(2, 1);
    const token = await place(f, [pick(f), pick(f.other)]), a = await begin(f, token), session = await attach(a);
    assert.equal((await event(a, session, "payment_session.expired")).outcome, "expired");
    assert.ok((await bookings(token)).every(r => r.status === "cancelled"));
    assert.equal((await event(a, session)).outcome, "review_required");
    assert.equal((await event(a, session)).outcome, "review_required");
    const stays = await bookings(token);
    assert.ok(stays.every(r => r.status === "cancelled" && Number(r.paid) === 0));
    for (const stay of stays) assert.equal(await call("guest_xendit_review_status", { p_reservation: stay.id, p_guest: f.users.guest }), true);
    assert.equal((await row("select count(*)::int n from xendit_payment_reviews where payment_id=$1 and state='open'", [a.paymentId])).n, 1);
    // The timer path must also close the whole group at once.
    const timed = await place(f, [pick(f), pick(f.other)]), b = await begin(f, timed);
    await call("hotel_attach_xendit_session", { p_reference: b.reference, p_session: `ps-${randomUUID()}`, p_url: "https://dev.xen.to/x",
      p_expires: (await row("select now()+interval '1 second' t")).t.toISOString(), p_amount: b.amount });
    assert.equal(Number((await row("select count(distinct gateway_expires_at) n from payments where reservation_id=any($1)", [(await bookings(timed)).map(r => r.id)])).n), 1);
    await new Promise(resolve => setTimeout(resolve, 1300));
    await call("expire_booking_holds", {});
    assert.ok((await bookings(timed)).every(r => r.status === "cancelled"));
    await place(f, [pick(f), pick(f.other)]);
  });

  await test("one room can be cancelled with its own refund while the others stay booked", async () => {
    const f = await hotel(2, 1), { stays } = await paidGroup(f, [pick(f), pick(f, 1), pick(f.other)], "full");
    const [result] = await rpc(db, "cancel_reservation", { p_reservation_id: stays[2].id, p_actor_user_id: f.users.guest, p_reason: "One guest cannot come" });
    assert.equal(result.reservation_status, "cancelled");
    assert.equal(money(result.eligible_refund), money(stays[2].total), "the balance is always returned and 30 days ahead is a full refund");
    assert.deepEqual((await rows("select status from reservations where booking_group_id=$1 order by group_position", [stays[0].booking_group_id])).map(r => r.status), ["confirmed", "confirmed", "cancelled"]);
    const rest = await call("cancel_booking_group", { p_group: stays[0].booking_group_id, p_actor: f.users.guest, p_reason: "Trip cancelled" });
    assert.deepEqual(rest.map(r => r.reservationId).sort(), [stays[0].id, stays[1].id].sort());
    assert.equal((await row("select count(*)::int n,sum(eligible_amount) total from refund_requests where reservation_id=any($1)", [stays.map(r => r.id)])).n, 3);
    assert.equal(money((await row("select sum(eligible_amount) total from refund_requests where reservation_id=any($1)", [stays.map(r => r.id)])).total), stays.reduce((sum, r) => sum + money(r.total), 0));
    await assert.rejects(call("cancel_booking_group", { p_group: stays[0].booking_group_id, p_actor: f.users.guest, p_reason: "Again" }), /RESERVATION_NOT_CANCELLABLE/);
  });

  await test("the guest's requests follow the booking when their room is cancelled", async () => {
    const f = await hotel(2, 1), { stays } = await paidGroup(f, [pick(f), pick(f, 1), pick(f.other)], "deposit",
      { extra: { specialRequests: "Quiet rooms", requestOptions: ["extra_pillow", "late_arrival"] } });
    const [one, two, three] = stays.map(r => r.id), group = stays[0].booking_group_id;
    const requests = () => rows("select id,reservation_id at,request_type type,approval_status review,status from guest_requests where reservation_id=any($1) order by request_type", [[one, two, three]]);
    const cancel = (...ids) => call("cancel_booking_group", { p_group: group, p_actor: f.users.guest, p_reason: "Fewer guests", p_rooms: `{${ids}}` });
    const filed = await requests();
    assert.deepEqual(filed.map(r => [r.at, r.type, r.review]), [[one, "extra_pillow", "pending"], [one, "general", "pending"], [one, "late_arrival", "pending"]]);
    // One request is already answered, and one was made later for the first room itself.
    await db.query("update guest_requests set approval_status='approved' where id=$1", [filed[0].id]);
    await db.query("insert into guest_requests(reservation_id,guest_id,request,request_type,department,priority,status) values($1,$2,'Check the lamp','lamp','maintenance','normal','open')", [one, f.guest]);

    await cancel(one);
    assert.deepEqual((await requests()).map(r => [r.at, r.type, r.review, r.status]), [[one, "extra_pillow", "approved", "open"], [two, "general", "pending", "open"], [one, "lamp", "withdrawn", "cancelled"], [two, "late_arrival", "pending", "open"]]);
    const note = async id => row("select special_requests note,request_options options from reservations where id=$1", [id]);
    assert.deepEqual(await note(two), { note: "Quiet rooms", options: ["extra_pillow", "late_arrival"] });
    assert.equal((await note(three)).note, null, "only one room carries the requests");
    assert.equal(await call("file_booking_guest_requests", { p_reservation_id: two }), 1, "only the answered pillow request is missing here");
    await db.query("delete from guest_requests where reservation_id=$1 and request_type='extra_pillow'", [two]);

    await rpc(db, "cancel_reservation", { p_reservation_id: two, p_actor_user_id: f.users.guest, p_reason: "Fewer guests" });
    assert.deepEqual((await requests()).filter(r => r.review === "pending").map(r => [r.at, r.type]), [[three, "general"], [three, "late_arrival"]], "they move again");
    await cancel(three);
    assert.deepEqual((await requests()).filter(r => r.at === three).map(r => [r.review, r.status]), Array(2).fill(["withdrawn", "cancelled"]), "no room is left");
  });

  await test("a room that carries no requests is cancelled without touching them", async () => {
    const f = await hotel(1, 1), { stays } = await paidGroup(f, [pick(f), pick(f.other)], "deposit", { extra: { specialRequests: "Quiet rooms" } });
    await rpc(db, "cancel_reservation", { p_reservation_id: stays[1].id, p_actor_user_id: f.users.guest, p_reason: "Fewer guests" });
    assert.deepEqual(await row("select reservation_id at,approval_status review from guest_requests where reservation_id=any($1)", [stays.map(r => r.id)]), { at: stays[0].id, review: "pending" });
  });

  await test("chosen rooms are cancelled together or not at all", async () => {
    const f = await hotel(2, 1), { stays } = await paidGroup(f, [pick(f), pick(f, 1), pick(f.other)], "full");
    const cancel = (...ids) => call("cancel_booking_group", { p_group: stays[0].booking_group_id, p_actor: f.users.guest, p_reason: "Fewer guests", p_rooms: `{${ids}}` });
    const statuses = async () => (await rows("select status from reservations where booking_group_id=$1 order by group_position", [stays[0].booking_group_id])).map(r => r.status);
    await assert.rejects(cancel(stays[0].id, "RSV-NOT-HERE"), /RESERVATION_NOT_CANCELLABLE/);
    await assert.rejects(cancel(), /RESERVATION_NOT_CANCELLABLE/);
    assert.deepEqual(await statuses(), ["confirmed", "confirmed", "confirmed"]);
    const done = await cancel(stays[0].id, stays[2].id);
    assert.deepEqual(done.map(r => r.reservationId).sort(), [stays[0].id, stays[2].id].sort());
    assert.equal(done.reduce((sum, r) => sum + money(r.eligible_refund), 0), money(stays[0].total) + money(stays[2].total));
    assert.deepEqual(await statuses(), ["cancelled", "confirmed", "cancelled"]);
    await assert.rejects(cancel(stays[0].id, stays[1].id), /RESERVATION_NOT_CANCELLABLE/);
    assert.deepEqual(await statuses(), ["cancelled", "confirmed", "cancelled"]);
  });

  await test("while a group waits for payment it can only be cancelled as a whole, by its owner", async () => {
    const f = await hotel(2, 1), rival = await hotelFixture(db, 0);
    const token = await place(f, [pick(f), pick(f.other)]), a = await begin(f, token), session = await attach(a), stays = await bookings(token);
    await assert.rejects(rpc(db, "cancel_reservation", { p_reservation_id: stays[0].id, p_actor_user_id: f.users.guest, p_reason: "Changed" }), /GROUP_PAYMENT_PENDING/);
    await assert.rejects(call("cancel_booking_group", { p_group: stays[0].booking_group_id, p_actor: f.users.guest, p_reason: "Changed", p_rooms: `{${stays[0].id}}` }), /GROUP_PAYMENT_PENDING/);
    await assert.rejects(call("cancel_booking_group", { p_group: stays[0].booking_group_id, p_actor: rival.users.guest, p_reason: "Not mine" }), /RESERVATION_OWNERSHIP_REQUIRED/);
    assert.equal((await call("cancel_booking_group", { p_group: stays[0].booking_group_id, p_actor: f.users.guest, p_reason: "Changed" })).length, 2);
    assert.equal((await event(a, session)).outcome, "review_required");
  });

  await test("Front Desk books several rooms at once with one guest profile, all or none", async () => {
    const f = await hotel(2, 1);
    const rooms = [{ roomType: f.other.type, guests: 2, quotedTotal: 1555.54 }, { roomType: f.type, guests: 1, quotedTotal: 666.66 }, { roomType: f.type, guests: 2, quotedTotal: 666.66 }];
    await assert.rejects(desk(f, [...rooms, rooms[0]]), /ROOM_TYPE_UNAVAILABLE/);
    await assert.rejects(desk(f, [rooms[0], { ...rooms[1], quotedTotal: 600 }]), /BOOKING_QUOTE_CHANGED/);
    await assert.rejects(desk(f, [rooms[0]]), /INVALID_GROUP_ROOMS/);
    assert.equal((await row("select count(*)::int n from reservations where room_type=any($1)", [[f.type, f.other.type]])).n, 0);
    assert.equal((await row("select count(*)::int n from guests where email=$1", [`desk-${f.tag}@example.invalid`])).n, 0);
    const key = randomUUID(), clients = [await suite.connect(), await suite.connect()];
    let made;
    try {
      const both = await Promise.all(clients.map(client => desk(f, rooms, { key, client })));
      assert.deepEqual(both[0], both[1]);
      made = both[0];
    } finally { await Promise.all(clients.map(client => client.end())); }
    assert.equal(money(made.total), 288886);
    assert.equal(made.rooms.length, 3);
    assert.deepEqual(await call("hotel_staff_booking_group_result", { p_actor: f.users.front_desk, p_key: key }), made);
    const stays = await rows("select * from reservations where booking_group_id=$1 order by group_position", [made.group_id]);
    assert.deepEqual(stays.map(r => [r.status, r.guests, r.special_requests, r.expected_arrival]), [["confirmed", 2, "Near the lift", "15:00"], ["confirmed", 1, null, "15:00"], ["confirmed", 2, null, "15:00"]]);
    assert.equal(new Set(stays.map(r => r.guest_id)).size, 1);
    await assert.rejects(call("hotel_staff_booking_group_result", { p_actor: f.users.guest, p_key: key }), /HOTEL_FORBIDDEN/);
    const page = await call("hotel_front_office_booking_page", { p_actor: f.users.front_desk, p_scope: "history", p_from: null, p_through: null, p_queue: "all", p_closed: "all", p_search: stays[1].confirmation_number, p_page: 1 });
    assert.deepEqual(page.rows[0].booking_group, { id: made.group_id, reference: made.group_reference, position: 2, size: 3 });
  });

  await test("a payment at the desk is shared between the rooms and adds up exactly", async () => {
    const f = await hotel(2, 1);
    const made = await desk(f, [{ roomType: f.type, guests: 1, quotedTotal: 666.66 }, { roomType: f.type, guests: 1, quotedTotal: 666.66 }, { roomType: f.other.type, guests: 1, quotedTotal: 1555.54 }]);
    const pay = (amount, method, reference, key = randomUUID()) => call("hms_collect_group_payment", { p_group: made.group_id, p_amount: amount, p_method: method, p_reference: reference, p_key: key, p_staff: f.users.front_desk });
    const key = randomUUID(), reference = `CARD-${f.tag}`;
    const first = await pay(1000.01, "card", reference, key);
    assert.equal(first.payments.reduce((sum, p) => sum + money(p.amount), 0), 100001);
    assert.deepEqual(await pay(1000.01, "card", reference, key), first);
    await assert.rejects(pay(5, "card", reference), /duplicate key/);
    await assert.rejects(pay(1888.86, "card", `X-${f.tag}`), /PAYMENT_EXCEEDS_BALANCE/);
    await assert.rejects(pay(0.001, "card", `Y-${f.tag}`), /INVALID_PAYMENT_AMOUNT/);
    await assert.rejects(pay(10, "cash", null), /CASH_SHIFT_REQUIRED/);
    assert.equal(money((await row("select sum(paid) n from invoices i join reservations r on r.id=i.reservation_id where r.booking_group_id=$1", [made.group_id])).n), 100001, "a refused payment records nothing");
    await call("accounting_open_cash_shift", { p_staff_user_id: f.users.front_desk, p_location: "Offline test", p_opening_amount: 100 });
    const tiny = await pay(0.01, "cash", null);
    assert.equal(tiny.payments.length, 1);
    const rest = await pay(1888.84, "cash", null);
    assert.equal(money(rest.balance), 0);
    assert.ok((await rows("select i.balance,i.status from invoices i join reservations r on r.id=i.reservation_id where r.booking_group_id=$1", [made.group_id])).every(i => Number(i.balance) === 0 && i.status === "paid"));
    assert.equal((await row("select count(*)::int n from payments p join reservations r on r.id=p.reservation_id where r.booking_group_id=$1 and p.method='cash' and p.cash_shift_id is not null", [made.group_id])).n, 4);
  });

  await test("Front Desk cancels all rooms with a reason code", async () => {
    const f = await hotel(2, 1);
    const made = await desk(f, [{ roomType: f.type, guests: 1, quotedTotal: 666.66 }, { roomType: f.other.type, guests: 1, quotedTotal: 1555.54 }]);
    assert.equal((await call("cancel_booking_group", { p_group: made.group_id, p_actor: f.users.front_desk, p_reason: "Guest called", p_reason_code: "change_of_plans" })).length, 2);
    assert.deepEqual((await rows("select status,cancellation_reason_code code from reservations where booking_group_id=$1", [made.group_id])).map(r => [r.status, r.code]), Array(2).fill(["cancelled", "change_of_plans"]));
  });

  await test("only the server role reaches the group records and functions", async () => {
    for (const role of ["anon", "authenticated"]) assert.equal((await row("select has_table_privilege($1,'booking_groups','select') ok", [role])).ok, false);
    assert.equal((await row("select relrowsecurity ok from pg_class where oid='booking_groups'::regclass")).ok, true);
    const open = await rows(`select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public'
      and (p.proname like '%group%' or p.proname in ('guest_xendit_review_status')) and p.proname ~ 'booking_group|group_booking|group_xendit|group_payment|group_promo|xendit_review_status'
      and (has_function_privilege('anon',p.oid,'execute') or has_function_privilege('authenticated',p.oid,'execute'))`);
    assert.deepEqual(open, []);
    assert.equal((await row("select has_function_privilege('service_role','create_group_booking_hold_attempt(uuid,uuid,jsonb,boolean)','execute') ok")).ok, true);
  });
} finally { await suite.close(); }
console.log(`Multi-room booking: ${passed} passed, ${failed} failed`);
