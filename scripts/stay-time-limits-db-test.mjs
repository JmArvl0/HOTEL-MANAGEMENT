// Early check-in and late checkout limits (plan Task 26) on a disposable loopback clone, after backend-remediation-db-test.mjs.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import ts from "typescript";
import { hotelFixture, hotelTestDatabase, rpc } from "./hotel-db-test-helpers.mjs";

const suite = await hotelTestDatabase();
const { db } = suite;
const row = async (sql, args = []) => (await db.query(sql, args)).rows[0];
const call = async (name, args, client = db) => (await rpc(client, name, args))[0][name];

let failed = false;
const test = async (name, check) => {
  try {
    await check();
    console.log(`PASS ${name}`);
  } catch (error) {
    failed = true;
    const detail = `${name}: ${error.message}`.replaceAll("%", "%25").replaceAll("\r", "").replaceAll("\n", "%0A");
    console.log(`::error title=Stay time limits database test::${detail}`);
    console.log(error.stack);
  }
};

// The hotel clock always reads 10-something here, so 15:00 and 12:00 are still ahead whenever this runs.
const utcHour = Number((await row("select extract(hour from now() at time zone 'UTC')::int h")).h);
const shift = ((10 - utcHour + 36) % 24) - 12; // -12..11 hours from UTC
const zone = `Etc/GMT${shift > 0 ? "-" : "+"}${Math.abs(shift)}`;

const people = await hotelFixture(db, 0);
const { owner, manager, front_desk: desk } = people.users;
let feeCode;
const settings = async () => (await call("stay_time_settings", { p_actor: owner })).rules;
const setRule = async (kind, extra = {}, actor = owner) => call("owner_set_stay_time_rule", { p_kind: kind, p_free_minutes: null, p_fee_mode: null, p_fee_code: null,
  p_post_to_bill: false, p_turnover_minutes: null, p_approval_always_required: false, p_version: (await settings())[kind].ruleVersion, p_reason: "Test rule", p_actor: actor, ...extra });
const setLimits = async (kind, extra = {}, actor = owner) => call("owner_set_stay_time_limits", { p_kind: kind, p_front_desk_minutes: null, p_manager_minutes: null,
  p_manager_waiver: null, p_version: (await settings())[kind].limitVersion, p_reason: "Test limits", p_actor: actor, ...extra });
const reset = async () => { for (const kind of ["early_check_in", "late_checkout"]) { await setRule(kind); await setLimits(kind); } };

const book = async (f, status, from, to, room = f.rooms[0], extra = {}) => {
  const id = (await row(`insert into reservations(guest_id,guest_name,room_type,room_id,room_number,status,check_in,check_out,total,identity_status,expected_arrival)
    values($1,'Time guest',$2,$3,$4,$5,hotel_today()+$6::int,hotel_today()+$7::int,200,'verified',$8) returning id`,
    [f.guest, f.type, room?.id ?? null, room?.number ?? null, "confirmed", from, to, extra.arrival ?? null])).id;
  await db.query("insert into invoices(reservation_id,guest_name,amount,paid,balance,status) values($1,'Time guest',0,0,0,'paid')", [id]);
  if (room) await db.query("insert into reservation_room_assignments(reservation_id,room_id,check_in,check_out,assigned_by) select id,room_id,check_in,check_out,$2 from reservations where id=$1", [id, desk]);
  if (status === "checked_in") {
    await db.query("update reservations set status='checked_in' where id=$1", [id]);
    await db.query("update rooms set status='occupied' where id=$1", [room.id]);
  }
  return id;
};
const inHouse = f => book(f, "checked_in", -1, 0);
const arriving = (f, extra) => book(f, "confirmed", 0, 1, f.rooms[0], extra);
const quote = (id, kind, time, actor = desk) => call("front_desk_stay_time_quote", { p_reservation_id: id, p_kind: kind, p_time: time, p_actor: actor });
const ask = async (id, kind, time, extra = {}, client = db) => call("front_desk_stay_time_request", { p_reservation_id: id, p_kind: kind, p_time: time,
  p_guest_answer: "none", p_quoted_fee: 0, p_reason: "Guest asked", p_waiver_reason: null, p_key: randomUUID(), p_actor: desk, ...extra }, client);
const agreed = fee => ({ p_guest_answer: "agreed", p_quoted_fee: fee });
const waiver = fee => ({ p_guest_answer: "waiver", p_quoted_fee: fee, p_waiver_reason: "Delayed by the hotel", p_waive_percent: 100 });
const review = async (id, actor = manager, decision = "approve") => {
  const { version } = await row("select version from manager_approval_requests where id=$1", [id]);
  const args = { p_approval_id: id, p_decision: decision, p_reason: "Reviewed", p_expected_version: version };
  return actor === owner ? call("review_owner_exception", { ...args, p_owner_user_id: actor }) : call("review_manager_approval", { ...args, p_manager_user_id: actor });
};
const execute = id => call("front_desk_execute_manager_approval", { p_approval_id: id, p_room_id: null, p_staff_user_id: desk });
const checkIn = (id, room) => rpc(db, "front_desk_check_in", { p_reservation_id: id, p_room_id: room.id, p_staff_user_id: desk });
const decision = id => row("select * from stay_time_decisions where id=$1", [id]);
const approval = id => row("select * from manager_approval_requests where id=$1", [id]);
const stay = id => row("select *,to_char(early_check_in_from at time zone $2,'HH24:MI') early,to_char(late_checkout_until at time zone $2,'HH24:MI') late from reservations where id=$1", [id, zone]);
const charges = async id => (await db.query("select amount::float,status from folio_charges where reservation_id=$1", [id])).rows;

try {
  await db.query("set statement_timeout='12s'");
  await db.query("update hotel_operational_policies set hotel_timezone=$1,check_in_time='15:00',check_out_time='12:00',early_check_in_allowed=false where key='default'", [zone]);
  await db.query("insert into user_accounts(id,email,name,role,password_hash,active,account_status) values($1,$2,'Test admin','admin','offline-test-placeholder',true,'active')", [people.users.admin = randomUUID(), `${people.tag}-admin@example.invalid`]);

  await test("everything starts unset: no fee, no Front Desk authority, a Manager reviews", async () => {
    for (const rule of Object.values(await settings())) {
      assert.deepEqual([rule.freeMinutes, rule.feeMode, rule.feeCode, rule.postToBill, rule.turnoverMinutes, rule.approvalAlwaysRequired,
        rule.frontDeskMinutes, rule.managerMinutes, rule.managerWaiver, rule.feePercent, rule.escalateMinutes], [null, null, null, false, null, false, null, null, null, null, null]);
    }
    const f = await hotelFixture(db), id = await inHouse(f);
    const q = await quote(id, "late_checkout", "12:15");
    assert.deepEqual([q.feeState, q.feeAmount, q.postToBill, q.authority, q.blocker], ["not_set", 0, false, "manager", null]);
    const result = await ask(id, "late_checkout", "12:15");
    assert.equal(result.status, "escalated");
    assert.equal((await stay(id)).late_checkout_until, null, "nothing is granted yet");
    await review(result.approvalId);
    await execute(result.approvalId);
    assert.equal((await stay(id)).late, "12:15");
    assert.equal((await decision(result.id)).decided_role, "manager");
    assert.deepEqual(await charges(id), []);
  });

  feeCode = `LATE-${people.tag}`;
  await call("hotel_fee_save", { p_code: feeCode, p_name: "Test late fee", p_amount: 100, p_active: true, p_version: 0, p_actor: owner });

  await test("with nothing set: who may act, and no fee or waiver can be made up", async () => {
    const others = ["owner", "manager", "admin", "guest", "housekeeping", "accounting"];
    for (const kind of ["late_checkout", "early_check_in"]) {
      const f = await hotelFixture(db), id = kind === "late_checkout" ? await inHouse(f) : await arriving(f), time = kind === "late_checkout" ? "23:00" : "09:00";
      for (const role of others) {
        await assert.rejects(quote(id, kind, time, people.users[role]), /HOTEL_FORBIDDEN/, role);
        await assert.rejects(ask(id, kind, time, { p_actor: people.users[role] }), /HOTEL_FORBIDDEN/, role);
      }
      for (const [answer, fee] of [["agreed", 0], ["waiver", 0], ["declined", 0]]) {
        await assert.rejects(ask(id, kind, time, { p_guest_answer: answer, p_quoted_fee: fee, p_waiver_reason: "Please" }), /STAY_TIME_AGREEMENT_REQUIRED/, answer);
      }
      await assert.rejects(ask(id, kind, time, agreed(500)), /STAY_TIME_QUOTE_CHANGED/, "a fee sent by the browser is refused");
      const sent = await ask(id, kind, time);
      assert.deepEqual([sent.status, sent.authority, sent.feeOutcome, sent.feeAmount, sent.charged], ["escalated", "manager", "not_set", 0, false]);
      for (const role of ["front_desk", "guest", "housekeeping", "accounting"]) await assert.rejects(review(sent.approvalId, people.users[role]), undefined, role);
      await assert.rejects(execute(sent.approvalId), /APPROVAL_NOT_EXECUTABLE/, "not before the review");
      await review(sent.approvalId);
      await execute(sent.approvalId);
      const saved = await decision(sent.id);
      assert.deepEqual([saved.status, saved.fee_outcome, Number(saved.fee_amount), saved.waived_by, saved.charge_id], ["approved", "not_set", 0, null, null]);
      if (kind === "early_check_in") await checkIn(id, f.rooms[0]);
      assert.deepEqual(await charges(id), []);
      assert.equal(Number((await row("select balance from invoices where reservation_id=$1", [id])).balance), 0);
    }
    // A fee with no waiver limits: only the Owner may waive it.
    await setRule("late_checkout", { p_fee_mode: "flat", p_fee_code: feeCode });
    const id = await inHouse(await hotelFixture(db)), sent = await ask(id, "late_checkout", "13:00", waiver(100));
    assert.equal(sent.authority, "owner");
    await assert.rejects(review(sent.approvalId, manager), /STAY_TIME_OWNER_REQUIRED|OWNER_REVIEW_REQUIRED/);
    await review(sent.approvalId, owner);
    assert.equal((await decision(sent.id)).waived_by, owner);
    await reset();
  });

  await test("only the Owner changes settings, with a reason and the current version", async () => {
    for (const role of ["manager", "front_desk", "admin", "guest", "housekeeping"]) {
      await assert.rejects(setRule("late_checkout", {}, people.users[role]), /HOTEL_FORBIDDEN/);
      await assert.rejects(setLimits("late_checkout", {}, people.users[role]), /HOTEL_FORBIDDEN/);
    }
    await assert.rejects(call("stay_time_settings", { p_actor: desk }), /HOTEL_FORBIDDEN/);
    await assert.rejects(setLimits("late_checkout", { p_version: 0 }), /STALE_VERSION/);
    await assert.rejects(setLimits("late_checkout", { p_reason: " " }), /POLICY_REASON_REQUIRED/);
    for (const bad of [{ p_front_desk_minutes: -1 }, { p_front_desk_minutes: 1440 }, { p_front_desk_minutes: 90, p_manager_minutes: 60 }, { p_manager_waiver: 101 }, { p_manager_waiver: 1.001 }, { p_manager_waiver: -1 }]) {
      await assert.rejects(setLimits("late_checkout", bad), /INVALID_STAY_TIME_LIMITS/, JSON.stringify(bad));
    }
    for (const bad of [{ p_fee_mode: "flat" }, { p_post_to_bill: true }, { p_fee_mode: "none", p_post_to_bill: true }, { p_approval_always_required: true }, { p_free_minutes: -5 }, { p_fee_mode: "daily" },
      { p_fee_mode: "percent" }, { p_fee_mode: "percent", p_fee_percent: 101, p_fee_first_minutes: 120, p_fee_later_percent: 50 },
      { p_free_minutes: 30, p_fee_mode: "percent", p_fee_percent: 25, p_fee_first_minutes: 30, p_fee_later_percent: 50 },
      { p_escalate_minutes: 30 }, { p_escalate_minutes: 60, p_manager_action_minutes: 60 }]) {
      await assert.rejects(setRule("late_checkout", bad), /INVALID_STAY_TIME_RULE/, JSON.stringify(bad));
    }
    await assert.rejects(setRule("late_checkout", { p_fee_mode: "flat", p_fee_code: "NOPE" }), /STAY_TIME_FEE_UNAVAILABLE/);
    await setLimits("late_checkout", { p_front_desk_minutes: 60 });
    const audit = await row("select before_data,after_data from audit_logs where action='stay_time_limits_update' order by created_at desc limit 1");
    assert.deepEqual([audit.before_data.front_desk_minutes, audit.after_data.front_desk_minutes, audit.after_data.reason], [null, 60, "Test limits"]);
    await reset();
  });

  const perHour = { p_free_minutes: 30, p_fee_mode: "per_hour", p_fee_code: feeCode };

  await test("Front Desk approves up to its limit, then a Manager, then the Owner", async () => {
    await setLimits("late_checkout", { p_front_desk_minutes: 60, p_manager_minutes: 120 });
    const at = async time => (await quote(await inHouse(await hotelFixture(db)), "late_checkout", time)).authority;
    assert.deepEqual([await at("13:00"), await at("13:01"), await at("14:00"), await at("14:01")], ["front_desk", "manager", "manager", "owner"]);
    const direct = await inHouse(await hotelFixture(db));
    assert.equal((await ask(direct, "late_checkout", "13:00")).status, "approved");
    assert.equal((await stay(direct)).late, "13:00");
    const id = await inHouse(await hotelFixture(db)), big = await ask(id, "late_checkout", "15:00");
    assert.equal((await approval(big.approvalId)).authority_level, "owner");
    await assert.rejects(review(big.approvalId, manager), /STAY_TIME_OWNER_REQUIRED|OWNER_REVIEW_REQUIRED/);
    await assert.rejects(review(big.approvalId, people.users.admin), /STAY_TIME_OWNER_REQUIRED|OWNER_REVIEW_REQUIRED/);
    await assert.rejects(execute(big.approvalId), /APPROVAL_NOT_EXECUTABLE/);
    await review(big.approvalId, owner);
    await execute(big.approvalId);
    assert.equal((await decision(big.id)).decided_role, "owner");
    assert.equal((await stay(id)).late, "15:00");
  });

  await test("lowering the Manager limit moves waiting requests to the Owner", async () => {
    const id = await inHouse(await hotelFixture(db)), waiting = await ask(id, "late_checkout", "13:30");
    assert.equal((await approval(waiting.approvalId)).authority_level, "manager");
    await setLimits("late_checkout", { p_front_desk_minutes: 30, p_manager_minutes: 60 });
    assert.equal((await approval(waiting.approvalId)).authority_level, "owner");
    await review(waiting.approvalId, owner, "reject");
    assert.equal((await decision(waiting.id)).status, "rejected");
    await reset();
  });

  await test("only Front Desk can file, and the old exception form is closed for these two", async () => {
    const f = await hotelFixture(db), id = await inHouse(f);
    for (const role of ["owner", "manager", "housekeeping", "guest", "admin"]) {
      await assert.rejects(ask(id, "late_checkout", "13:00", { p_actor: people.users[role] }), /HOTEL_FORBIDDEN/);
      await assert.rejects(quote(id, "late_checkout", "13:00", people.users[role]), /HOTEL_FORBIDDEN/);
    }
    for (const type of ["early_check_in", "late_checkout"]) await assert.rejects(call("request_manager_approval", { p_request_type: type, p_related_entity_type: "reservation",
      p_related_entity_id: id, p_reservation_id: id, p_guest_request_id: null, p_department: "front_desk", p_severity: "normal", p_reason: "Bypass", p_requested_action: {}, p_staff_user_id: desk }), /STAY_TIME_FORM_REQUIRED/);
    for (const time of ["12:00", "11:00"]) await assert.rejects(ask(id, "late_checkout", time), /STAY_TIME_NOT_NEEDED/);
    for (const time of ["25:00", "1pm", null]) await assert.rejects(ask(id, "late_checkout", time), /INVALID_STAY_TIME/);
    await assert.rejects(ask(id, "early_check_in", "11:00"), /STAY_TIME_NOT_CONFIRMED/);
    await assert.rejects(ask(id, "late_checkout", "13:00", { p_reason: "" }), /STAY_TIME_REASON_REQUIRED/);
  });

  await test("the free window and the fee are separate from the limits, and the guest must answer", async () => {
    await setRule("late_checkout", perHour);
    await setLimits("late_checkout", { p_front_desk_minutes: 240 });
    const id = await inHouse(await hotelFixture(db));
    const amounts = [];
    for (const time of ["12:30", "12:31", "13:30", "13:31"]) amounts.push((await quote(id, "late_checkout", time)).feeAmount);
    assert.deepEqual(amounts, [0, 100, 100, 200]);
    await assert.rejects(ask(id, "late_checkout", "13:30"), /STAY_TIME_QUOTE_CHANGED/, "an unseen fee");
    await assert.rejects(ask(id, "late_checkout", "13:30", { p_quoted_fee: 100 }), /STAY_TIME_AGREEMENT_REQUIRED/);
    await assert.rejects(ask(id, "late_checkout", "12:30", agreed(0)), /STAY_TIME_AGREEMENT_REQUIRED/);
    const no = await ask(id, "late_checkout", "13:30", { p_guest_answer: "declined", p_quoted_fee: 100 });
    assert.equal(no.status, "declined");
    assert.equal((await stay(id)).late_checkout_until, null);
    const yes = await ask(id, "late_checkout", "13:30", agreed(100)), saved = await decision(yes.id);
    assert.deepEqual([saved.status, saved.fee_outcome, Number(saved.fee_amount), saved.requested_by, saved.fee_terms.unitAmount, saved.charge_id], ["approved", "agreed", 100, desk, 100, null]);
    assert.ok(saved.guest_answered_at);
    assert.deepEqual(await charges(id), [], "recorded, not charged");
  });

  await test("a waiver needs a reason and its own authority", async () => {
    const id = await inHouse(await hotelFixture(db));
    await assert.rejects(ask(id, "late_checkout", "13:30", { ...waiver(100), p_waiver_reason: null }), /STAY_TIME_WAIVER_REASON_REQUIRED/);
    assert.equal((await quote(id, "late_checkout", "13:30")).waiverAuthority, "owner", "nobody else can waive until the Owner says so");
    await setLimits("late_checkout", { p_front_desk_minutes: 240, p_manager_waiver: 100 });
    assert.equal((await quote(id, "late_checkout", "13:30")).waiverAuthority, "manager", "Front Desk never waives");
    const other = await inHouse(await hotelFixture(db)), up = await ask(other, "late_checkout", "14:00", waiver(200));
    assert.equal((await decision(up.id)).fee_outcome, "waiver_requested");
    await review(up.approvalId);
    await execute(up.approvalId);
    const done = await decision(up.id);
    assert.deepEqual([done.status, done.fee_outcome, done.waived_by], ["approved", "waived", manager]);
  });

  await test("a fee reaches the bill only when the Owner turns that on, and only once", async () => {
    await setRule("late_checkout", { ...perHour, p_post_to_bill: true });
    const id = await inHouse(await hotelFixture(db)), args = { ...agreed(200), p_key: randomUUID() };
    const first = await ask(id, "late_checkout", "14:00", args);
    assert.equal(first.charged, true);
    assert.deepEqual(await ask(id, "late_checkout", "14:00", args), { id: first.id, status: "approved", approvalId: null, feeAmount: 200, feeOutcome: "agreed", charged: true }, "a retry returns the first answer");
    await assert.rejects(ask(id, "late_checkout", "13:30", args), /IDEMPOTENCY_CONFLICT/);
    assert.deepEqual(await charges(id), [{ amount: 200, status: "posted" }]);
    assert.equal(Number((await row("select balance from invoices where reservation_id=$1", [id])).balance), 200);
    await assert.rejects(ask(id, "late_checkout", "15:00", agreed(300)), /STAY_TIME_ALREADY_CHARGED/);
    await call("accounting_reverse_charge", { p_charge_id: (await decision(first.id)).charge_id, p_amount: null, p_reason: "New time", p_idempotency_key: randomUUID(), p_staff_user_id: owner });
    await ask(id, "late_checkout", "15:00", agreed(300));
    assert.equal((await decision(first.id)).status, "superseded");
    assert.equal(Number((await row("select balance from invoices where reservation_id=$1", [id])).balance), 300);
    const free = await inHouse(await hotelFixture(db));
    const waived = await ask(free, "late_checkout", "13:30", waiver(100));
    await review(waived.approvalId);
    await execute(waived.approvalId);
    assert.deepEqual(await charges(free), [], "a waived fee is not charged");
    await reset();
  });

  await test("late checkout is refused when someone needs the room, unless cleaning still fits", async () => {
    await setLimits("late_checkout", { p_front_desk_minutes: 600 });
    const f = await hotelFixture(db), id = await inHouse(f);
    await book(f, "confirmed", 0, 2);
    assert.equal((await quote(id, "late_checkout", "13:00")).blocker, "LATE_CHECKOUT_CONFLICT");
    await assert.rejects(ask(id, "late_checkout", "13:00"), /LATE_CHECKOUT_CONFLICT/);
    await setRule("late_checkout", { p_turnover_minutes: 90 });
    assert.equal((await quote(id, "late_checkout", "13:30")).blocker, null);
    await assert.rejects(ask(id, "late_checkout", "13:31"), /LATE_CHECKOUT_CONFLICT/);
    await setLimits("late_checkout");
    const up = await ask(id, "late_checkout", "13:30");
    await setRule("late_checkout", { p_turnover_minutes: 120 });
    await assert.rejects(review(up.approvalId), /LATE_CHECKOUT_CONFLICT/, "checked again at approval");
    await setRule("late_checkout", { p_turnover_minutes: 90 });
    await review(up.approvalId);
    await setRule("late_checkout");
    await assert.rejects(execute(up.approvalId), /LATE_CHECKOUT_CONFLICT/, "and again when applied");
    assert.equal((await stay(id)).late_checkout_until, null);

    await setLimits("late_checkout", { p_front_desk_minutes: 600 });
    const full = await hotelFixture(db, 1), only = await inHouse(full);
    assert.equal((await quote(only, "late_checkout", "13:00")).blocker, null);
    await book(full, "confirmed", 0, 1, null);
    assert.equal((await quote(only, "late_checkout", "13:00")).blocker, "LATE_CHECKOUT_CONFLICT", "an arrival without a room needs the last one");
  });

  await test("a granted late checkout keeps the room from being sold or assigned for that night", async () => {
    const f = await hotelFixture(db), id = await inHouse(f), room = f.rooms[0].id;
    const free = async () => (await row("select guest_room_is_free($1,hotel_today(),hotel_today()+1) ok", [room])).ok;
    assert.equal(await free(), true);
    await ask(id, "late_checkout", "14:00");
    assert.equal(await free(), false);
    const next = await book(f, "confirmed", 0, 1, null);
    await assert.rejects(db.query("insert into reservation_room_assignments(reservation_id,room_id,check_in,check_out,assigned_by) values($1,$2,hotel_today(),hotel_today()+1,$3)", [next, room, desk]), /EXACT_ROOM_UNAVAILABLE/);
    assert.equal((await row("select guest_room_is_free($1,hotel_today()+1,hotel_today()+2) ok", [room])).ok, true, "the next day is untouched");
    await db.query("delete from reservations where id=$1", [next]).catch(() => db.query("update reservations set status='cancelled' where id=$1", [next]));
    await setRule("late_checkout", { p_turnover_minutes: 60 });
    assert.equal(await free(), false, "a new cleaning time applies to the next approval, not to this one");
    await ask(id, "late_checkout", "13:30");
    assert.equal(await free(), true, "cleaning fits before check-in");
    await setRule("late_checkout");
  });

  await test("two desks cannot both win: same stay, and late checkout against a new booking", async () => {
    const f = await hotelFixture(db), id = await inHouse(f);
    const [one, two] = [await suite.connect(), await suite.connect()];
    try {
      const both = await Promise.allSettled([ask(id, "late_checkout", "13:00", {}, one), ask(id, "late_checkout", "14:00", {}, two)]);
      assert.ok(both.every(result => result.status === "fulfilled"), "the later one replaces the first");
      assert.equal(Number((await row("select count(*) n from stay_time_decisions where reservation_id=$1 and status='approved'", [id])).n), 1);

      for (const bookingFirst of [true, false]) {
        const g = await hotelFixture(db, 2), late = await inHouse(g), next = await book(g, "confirmed", 0, 1, null);
        const assign = client => client.query("insert into reservation_room_assignments(reservation_id,room_id,check_in,check_out,assigned_by) values($1,$2,hotel_today(),hotel_today()+1,$3)", [next, g.rooms[0].id, desk]);
        await one.query("begin");
        if (bookingFirst) await assign(one); else await ask(late, "late_checkout", "13:00", {}, one);
        const waiting = (bookingFirst ? ask(late, "late_checkout", "13:00", {}, two) : assign(two)).then(() => "won", error => error.message);
        assert.equal(await Promise.race([waiting, new Promise(done => setTimeout(done, 250, "waiting"))]), "waiting", "the second desk waits for the first");
        await one.query("commit");
        assert.match(await waiting, bookingFirst ? /LATE_CHECKOUT_CONFLICT/ : /EXACT_ROOM_UNAVAILABLE/);
      }

      const h = await hotelFixture(db), stayId = await inHouse(h);
      await one.query("begin");
      await call("owner_set_stay_time_limits", { p_kind: "late_checkout", p_front_desk_minutes: 30, p_manager_minutes: null, p_manager_waiver: null,
        p_version: (await settings()).late_checkout.limitVersion, p_reason: "Lowered", p_actor: owner }, one);
      const racing = ask(stayId, "late_checkout", "14:00", {}, two);
      await new Promise(done => setTimeout(done, 200));
      await one.query("commit");
      assert.equal((await racing).status, "escalated", "a limit lowered meanwhile applies");
    } finally { await one.end(); await two.end(); }
    await reset();
  });

  // Bookings that name only a room type. `hold` is the public website path.
  const units = async (f, exclude = null, day = 0) => Number((await row("select hotel_available_units($1,hotel_today()+$3::int,hotel_today()+$3::int+1,null,$2) n", [f.type, exclude, day])).n);
  const hold = async (f, client = db, nights = 1) => {
    const user = randomUUID();
    await db.query("insert into user_accounts(id,email,name,role,password_hash,active,account_status) values($1,$2,'Online guest','guest','offline-test-placeholder',true,'active')", [user, `${user}@example.invalid`]);
    return (await client.query("select create_booking_hold(p_user_id=>$1,p_room_type=>$2,p_check_in=>hotel_today(),p_check_out=>hotel_today()+$3::int,p_guest_count=>1,p_first_name=>'Online',p_last_name=>'Guest',p_email=>$4,p_mobile=>'+639170000000') token",
      [user, f.type, nights, `${user}@example.invalid`])).rows[0].token;
  };

  await test("a late checkout uses the last unit for a booking that names only a room type", async () => {
    await setLimits("late_checkout", { p_front_desk_minutes: 600 });
    const f = await hotelFixture(db, 1), id = await inHouse(f);
    assert.equal(await units(f), 1);
    await ask(id, "late_checkout", "14:00");
    assert.equal(await units(f), 0, "the count every booking path uses");
    assert.equal(await units(f, id), 1, "the guest's own stay is not in its own way");
    await assert.rejects(hold(f), /ROOM_TYPE_UNAVAILABLE/);
    await assert.rejects(hold(f, db, 3), /ROOM_TYPE_UNAVAILABLE/, "a longer stay starts the same night");
    assert.equal(await units(f, null, 1), 1, "the next night is still for sale");
    await db.query("update reservations set status='checked_out' where id=$1", [id]);
    assert.equal(await units(f), 1, "back on sale once the guest leaves");

    const two = await hotelFixture(db, 2), [first, second] = [await inHouse(two), await book(two, "checked_in", -1, 0, two.rooms[1])];
    await book(two, "confirmed", 0, 1, null);
    await ask(first, "late_checkout", "14:00");
    await assert.rejects(ask(second, "late_checkout", "14:00"), /LATE_CHECKOUT_CONFLICT/, "a second late checkout would leave the arrival with no room");
  });

  await test("a room type stays on sale when cleaning still fits, and a later rule change does not undo that", async () => {
    await setRule("late_checkout", { p_turnover_minutes: 60 });
    const f = await hotelFixture(db, 1), id = await inHouse(f);
    await ask(id, "late_checkout", "13:00");
    assert.equal(await units(f), 1);
    const token = await hold(f);
    await setRule("late_checkout");
    assert.equal((await row("select hotel_available_units($1,hotel_today(),hotel_today()+1,null,null,$2) n", [f.type, token])).n, 1, "the guest who is paying keeps the room");
  });

  await test("the room itself counts: an upgraded guest, a blocked room and an extended stay", async () => {
    const leaving = f => book(f, "checked_in", -1, 1);
    const change = (id, room, actor = manager) => call("front_desk_change_room", { p_reservation_id: id, p_new_room_id: room.id, p_reason: "Room change", p_staff_user_id: actor });
    const [booked, better] = [await hotelFixture(db, 1), await hotelFixture(db, 1)], id = await leaving(booked);
    await change(id, better.rooms[0]);
    await ask(id, "late_checkout", "14:00");
    assert.deepEqual([await units(booked, null, 1), await units(better, null, 1)], [1, 0]);
    const taken = await hotelFixture(db, 1), upgraded = await leaving(await hotelFixture(db, 1));
    await change(upgraded, taken.rooms[0]);
    await book(taken, "confirmed", 1, 2, null);
    await assert.rejects(ask(upgraded, "late_checkout", "14:00"), /LATE_CHECKOUT_CONFLICT/, "the arrival needs the room type the guest is really in");

    const f = await hotelFixture(db, 2), blocked = await inHouse(f);
    await ask(blocked, "late_checkout", "14:00");
    await db.query("insert into maintenance_orders(room_id,room_number,issue,priority,status,serviceability_impact) values($1,$2,'Leak','normal','assigned','blocked')", [f.rooms[0].id, f.rooms[0].number]);
    assert.equal(await units(f), 1, "a blocked room is not taken away twice");

    const g = await hotelFixture(db, 1), longer = await inHouse(g);
    await ask(longer, "late_checkout", "14:00");
    await db.query("update reservations set check_out=check_out+1 where id=$1", [longer]);
    assert.equal(await units(g, null, 1), 1, "the old time says nothing about the new checkout day");
    assert.equal((await row("select guest_room_is_free($1,hotel_today()+1,hotel_today()+2) ok", [g.rooms[0].id])).ok, true);

    const moves = await hotelFixture(db, 3), mover = await leaving(moves);
    await ask(mover, "late_checkout", "14:00");
    await book(moves, "confirmed", 1, 2, moves.rooms[1]);
    await assert.rejects(change(mover, moves.rooms[1], desk), /LATE_CHECKOUT_CONFLICT/, "the new room is needed that day");
    await change(mover, moves.rooms[2], desk);
    assert.equal(await units(moves, null, 1), 1, "the late checkout follows the guest");
  });

  await test("a late checkout approved before this change also keeps its room", async () => {
    const f = await hotelFixture(db, 1), id = await inHouse(f);
    await db.query("update reservations set late_checkout_until=(check_out+time '14:00') at time zone (select hotel_timezone from hotel_operational_policies where key='default') where id=$1", [id]);
    assert.equal(await units(f), 0);
    await assert.rejects(hold(f), /ROOM_TYPE_UNAVAILABLE/);
  });

  await test("an online booking and a late checkout cannot both take the last room, in either order", async () => {
    const [one, two] = [await suite.connect(), await suite.connect()];
    try {
      for (const path of ["front desk", "manager"]) for (const bookingFirst of [true, false]) {
        await setLimits("late_checkout", { p_front_desk_minutes: path === "manager" ? null : 600 });
        const f = await hotelFixture(db, 1), id = await inHouse(f);
        const pending = path === "manager" ? await ask(id, "late_checkout", "14:00") : null;
        if (pending) await review(pending.approvalId);
        const grant = client => pending ? call("front_desk_execute_manager_approval", { p_approval_id: pending.approvalId, p_room_id: null, p_staff_user_id: desk }, client) : ask(id, "late_checkout", "14:00", {}, client);
        await one.query("begin");
        if (bookingFirst) await hold(f, one); else await grant(one);
        const waiting = (bookingFirst ? grant(two) : hold(f, two)).then(() => "won", error => error.message);
        assert.equal(await Promise.race([waiting, new Promise(done => setTimeout(done, 250, "waiting"))]), "waiting", `${path}: the second waits`);
        await one.query("commit");
        assert.match(await waiting, bookingFirst ? /LATE_CHECKOUT_CONFLICT/ : /ROOM_TYPE_UNAVAILABLE/, path);
      }
      await setLimits("late_checkout", { p_front_desk_minutes: 600 });
      for (let i = 0; i < 8; i++) {
        const f = await hotelFixture(db, 1), id = await inHouse(f);
        const results = await Promise.allSettled([hold(f, one), ask(id, "late_checkout", "14:00", {}, two)]);
        assert.equal(results.filter(result => result.status === "fulfilled").length, 1, "exactly one wins");
      }
    } finally { await one.end(); await two.end(); }
    await reset();
  });

  await test("staying past checkout without a request is not charged or blocked while no alert times are set", async () => {
    const f = await hotelFixture(db, 1), id = await book(f, "checked_in", -2, -1);
    assert.deepEqual(await charges(id), []);
    assert.equal(await units(f), 1, "an overstay is not counted as taking the room");
    assert.equal((await row("select guest_room_is_free($1,hotel_today(),hotel_today()+1) ok", [f.rooms[0].id])).ok, true);
    assert.equal((await row("select status from rooms where id=$1", [f.rooms[0].id])).status, "occupied", "the facts to detect it are already there");
    // The read-only check from docs/plans/overstay-detection-options.md. It changes nothing.
    const detect = `select r.id,extract(epoch from now()-due.at)/60 minutes from reservations r cross join lateral (select greatest(
      (r.check_out+coalesce((r.operational_policy_snapshot->>'checkOutTime')::time,p.check_out_time)) at time zone p.hotel_timezone,r.late_checkout_until) at
      from hotel_operational_policies p where p.key='default') due where r.status='checked_in' and due.at<now() and r.id=any($1)`;
    const g = await hotelFixture(db, 1), dueToday = await inHouse(g);
    assert.deepEqual((await db.query(detect, [[id, dueToday]])).rows.map(entry => entry.id), [id], "checkout today at 12:00 is not late at 10:00");
    await db.query("update reservations set late_checkout_until=now()+interval '1 hour' where id=$1", [id]);
    assert.deepEqual((await db.query(detect, [[id]])).rows, [], "an approved later time is respected");
    const next = await book(f, "confirmed", 0, 1, f.rooms[0], { arrival: "09:00" });
    await assert.rejects(checkIn(next, f.rooms[0]), /ROOM_NOT_READY/);
  });

  await test("early check-in needs an assigned, clean and empty room", async () => {
    await setLimits("early_check_in", { p_front_desk_minutes: 600 });
    const f = await hotelFixture(db), id = await arriving(f), blocker = async () => (await quote(id, "early_check_in", "10:00")).blocker;
    assert.equal(await blocker(), null);
    await db.query("update rooms set housekeeping='dirty' where id=$1", [f.rooms[0].id]);
    assert.equal(await blocker(), "EARLY_CHECKIN_NOT_SAFE");
    await assert.rejects(ask(id, "early_check_in", "10:00"), /EARLY_CHECKIN_NOT_SAFE/);
    await db.query("update rooms set housekeeping='clean',status='occupied' where id=$1", [f.rooms[0].id]);
    assert.equal(await blocker(), "EARLY_CHECKIN_NOT_SAFE");
    const roomless = await book(await hotelFixture(db), "confirmed", 0, 1, null);
    await assert.rejects(ask(roomless, "early_check_in", "10:00"), /EARLY_CHECKIN_ROOM_REQUIRED/);
    const g = await hotelFixture(db), later = await book(g, "confirmed", 3, 4);
    assert.equal((await quote(later, "early_check_in", "10:00")).blocker, null);
    await book(g, "confirmed", 2, 3);
    assert.equal((await quote(later, "early_check_in", "10:00")).blocker, "EARLY_CHECKIN_ROOM_OCCUPIED", "another guest has the room until that morning");
  });

  await test("check-in opens at the approved time, not before, and stays open", async () => {
    const f = await hotelFixture(db), id = await arriving(f);
    await assert.rejects(checkIn(id, f.rooms[0]), /EARLY_CHECKIN_NOT_ALLOWED/);
    await ask(id, "early_check_in", "14:00");
    await assert.rejects(checkIn(id, f.rooms[0]), /EARLY_CHECKIN_NOT_ALLOWED/, "approved from 14:00, and it is about 10:00");
    const ready = async () => (await call("hotel_reservation_readiness", { p_reservation_id: id, p_actor: desk, p_candidate_room: null })).checkIn;
    assert.ok((await ready()).includes("EARLY_APPROVAL_REQUIRED"), "the checklist agrees");
    await ask(id, "early_check_in", "09:00");
    assert.equal((await stay(id)).early, "09:00");
    assert.deepEqual(await ready(), []);
    await checkIn(id, f.rooms[0]);
    assert.equal((await stay(id)).status, "checked_in");
  });

  await test("a stated arrival time still works, unless the Owner requires approval", async () => {
    const f = await hotelFixture(db), id = await arriving(f, { arrival: "09:00" });
    await setRule("early_check_in", { p_approval_always_required: true });
    await assert.rejects(checkIn(id, f.rooms[0]), /EARLY_CHECKIN_NOT_ALLOWED/);
    await setRule("early_check_in");
    await checkIn(id, f.rooms[0]);
  });

  await test("an early check-in fee is added only when the guest really arrives early", async () => {
    await setRule("early_check_in", { p_fee_mode: "flat", p_fee_code: feeCode, p_post_to_bill: true });
    const f = await hotelFixture(db), id = await arriving(f);
    await ask(id, "early_check_in", "09:00", agreed(100));
    assert.deepEqual(await charges(id), []);
    await checkIn(id, f.rooms[0]);
    assert.deepEqual(await charges(id), [{ amount: 100, status: "posted" }]);
    const g = await hotelFixture(db), normal = await arriving(g);
    await ask(normal, "early_check_in", "09:00", agreed(100));
    await db.query("update stay_time_decisions set standard_at=now()-interval '1 minute' where reservation_id=$1", [normal]);
    await checkIn(normal, g.rooms[0]);
    assert.deepEqual(await charges(normal), [], "arrived at the normal time");
    await reset();
  });

  await test("a changed stay cannot use an old approval, and a new request replaces an unused one", async () => {
    const f = await hotelFixture(db), id = await inHouse(f), first = await ask(id, "late_checkout", "13:00");
    await assert.rejects(ask(id, "late_checkout", "14:00"), /APPROVAL_ALREADY_PENDING/);
    await review(first.approvalId);
    await db.query("update reservations set check_out=check_out+1 where id=$1", [id]);
    await assert.rejects(execute(first.approvalId), /APPROVAL_STALE/);
    await db.query("update reservations set check_out=check_out-1 where id=$1", [id]);
    const second = await ask(id, "late_checkout", "14:00");
    assert.equal((await approval(first.approvalId)).execution_status, "cancelled");
    assert.equal((await decision(first.id)).status, "superseded");
    await assert.rejects(execute(first.approvalId), /APPROVAL_NOT_EXECUTABLE/);
    await review(second.approvalId, manager, "reject");
    assert.equal((await decision(second.id)).status, "rejected");
  });

  await test("requests filed before this change still finish the old way", async () => {
    const f = await hotelFixture(db), id = await inHouse(f);
    const old = (await row(`insert into manager_approval_requests(request_type,related_entity_type,related_entity_id,reservation_id,department,reason,requested_action,requested_by)
      values('late_checkout','reservation',$1,$1,'front_desk','Old request',jsonb_build_object('requestedUntil',now()+interval '3 hours'),$2) returning id`, [id, desk])).id;
    await review(old);
    await execute(old);
    assert.ok((await stay(id)).late_checkout_until);
  });

  // The approved policy (docs/plans/stay-time-policy-implementation-plan.md). Each name starts with its scenario ids.
  const policy = async (late = {}, early = {}) => {
    const fee = { p_free_minutes: 30, p_fee_mode: "percent", p_fee_percent: 25, p_fee_first_minutes: 120, p_fee_later_percent: 50, p_post_to_bill: true };
    await setRule("late_checkout", { ...fee, p_turnover_minutes: 120, p_escalate_minutes: 30, p_manager_action_minutes: 60, ...late });
    await setRule("early_check_in", { ...fee, p_approval_always_required: true, ...early });
    for (const kind of ["late_checkout", "early_check_in"]) await setLimits(kind, { p_front_desk_minutes: 60, p_manager_minutes: 180, p_manager_waiver: 100 });
  };
  // Nightly rates by day from today, and a promotion on the nights before `to`.
  const rates = async (id, byDay, discount = 0, to = 1) => {
    await db.query(`update reservations set nightly_rates=(select jsonb_agg(jsonb_build_object('date',hotel_today()+day::int,'rate',rate::numeric)) from jsonb_each_text($2::jsonb) n(day,rate)),
      discount_amount=$3::numeric,promo_snapshot=case when $3::numeric>0 then jsonb_build_object('discountedTo',hotel_today()+$4::int) end where id=$1`, [id, JSON.stringify(byDay), discount, to]);
    return id;
  };
  const leaving = async (f, room = f.rooms[0]) => rates(await book(f, "checked_in", -1, 0, room), { "-1": 5800 });
  const coming = async (f, room = f.rooms[0]) => rates(await book(f, "confirmed", 0, 1, room), { 0: 5800 });
  const guest = async kind => kind === "late_checkout" ? leaving(await hotelFixture(db)) : coming(await hotelFixture(db));
  // `at("12:30")` is that hotel time today, for checks that take a time.
  const at = async time => (await row("select (hotel_today()+$1::time) at time zone $2 t", [time, zone])).t;
  const overstay = async (id, time) => row("select stage,minutes from stay_time_overstays($2) where reservation_id=$1", [id, await at(time)]);
  const unitsAt = async (f, time) => Number((await row("select hotel_available_units($1,hotel_today(),hotel_today()+1,null,null,null,$2) n", [f.type, await at(time)])).n);
  const alert = async (id, actor = manager) => (await call("stay_time_attention", { p_actor: actor })).overstays.find(entry => entry.reservationId === id);
  // Moves the hotel's normal times around the clock, so a guest is past checkout right now.
  const hours = (late, ahead) => db.query("update hotel_operational_policies set check_out_time=((now() at time zone hotel_timezone)-make_interval(mins=>$1))::time,check_in_time=((now() at time zone hotel_timezone)+make_interval(mins=>$2))::time where key='default'", [late, ahead]);
  const normalHours = () => db.query("update hotel_operational_policies set check_in_time='15:00',check_out_time='12:00' where key='default'");
  const waive = (id, amount, extra = {}, client = db) => call("manager_stay_time_fee", { p_decision_id: id, p_action: "waive", p_amount: amount, p_cause: "goodwill", p_reason: "Long wait", p_key: randomUUID(), p_actor: manager, ...extra }, client);
  const balance = async id => Number((await row("select balance from invoices where reservation_id=$1", [id])).balance);
  const setCleaning = async (f, minutes, extra = {}) => call("owner_set_stay_time_cleaning", { p_room_type_id: (await row("select id from room_types where name=$1", [f.type])).id, p_minutes: minutes, p_confirmed: false,
    p_version: (await call("stay_time_settings", { p_actor: owner })).roomTypes.find(entry => entry.name === f.type).version, p_reason: "Suite", p_actor: owner, ...extra });

  await test("F1 F2 F3 F4 F5 F6: the fee bands and approvers, from the normal time, for both kinds", async () => {
    await policy();
    const bands = [["12:30", "14:30", 0, "front_desk"], ["12:31", "14:29", 1450, "front_desk"], ["13:00", "14:00", 1450, "front_desk"], ["13:01", "13:59", 1450, "manager"],
      ["14:00", "13:00", 1450, "manager"], ["14:01", "12:59", 2900, "manager"], ["15:00", "12:00", 2900, "manager"], ["15:01", "11:59", 2900, "owner"]];
    for (const [kind, column] of [["late_checkout", 0], ["early_check_in", 1]]) {
      const id = await guest(kind);
      for (const band of bands) {
        const q = await quote(id, kind, band[column]);
        assert.deepEqual([q.feeAmount, q.authority, q.blocker], [band[2], band[3], null], `${kind} ${band[column]}`);
      }
    }
  });

  await test("F7 F8 F9: the first or last night's rate, after the promotion on that night", async () => {
    const f = await hotelFixture(db), two = { 1: 5800, 2: 6400 };
    const early = await rates(await book(f, "confirmed", 1, 3), two), late = await rates(await book(f, "checked_in", -1, 1, f.rooms[1]), { "-1": 5800, 0: 6400 });
    assert.equal((await quote(early, "early_check_in", "13:00")).feeAmount, 1450);
    assert.equal((await quote(late, "late_checkout", "14:00")).feeAmount, 1600);
    const promo = await rates(await leaving(await hotelFixture(db)), { "-1": 5800 }, 580, 0);
    assert.deepEqual([(await quote(promo, "late_checkout", "14:00")).feeAmount, (await quote(promo, "late_checkout", "15:00")).feeAmount], [1305, 2610]);
    // One discounted night, then an added night at its own rate.
    await rates(late, { "-1": 5800, 0: 6400 }, 580, 0);
    assert.equal((await quote(late, "late_checkout", "14:00")).feeAmount, 1600);
  });

  await test("F11: the saved fee stays, and an unsent quote must be read again", async () => {
    const id = await guest("late_checkout"), kept = await ask(id, "late_checkout", "14:00", agreed(1450));
    const other = await guest("late_checkout");
    await policy({ p_fee_percent: 30 });
    await assert.rejects(ask(other, "late_checkout", "14:00", agreed(1450)), /STAY_TIME_QUOTE_CHANGED/);
    await rates(id, { "-1": 9000 });
    await review(kept.approvalId);
    await execute(kept.approvalId);
    const saved = await decision(kept.id);
    assert.deepEqual([Number(saved.fee_amount), saved.fee_terms.percent, saved.fee_terms.nightlyRate, saved.fee_terms.taxIncluded], [1450, 25, 5800, true]);
    assert.deepEqual(await charges(id), [{ amount: 1450, status: "posted" }]);
    await policy();
  });

  await test("F12: no saved nightly rate means no charge, and a Manager sees why", async () => {
    const id = await inHouse(await hotelFixture(db)), q = await quote(id, "late_checkout", "12:45");
    assert.deepEqual([q.feeState, q.feeAmount, q.authority], ["no_rate", 0, "manager"]);
    const sent = await ask(id, "late_checkout", "12:45");
    assert.deepEqual([sent.status, sent.feeOutcome], ["escalated", "no_rate"]);
    assert.equal((await approval(sent.approvalId)).requested_action.stayTime.feeState, "no_rate");
    await review(sent.approvalId);
    await execute(sent.approvalId);
    assert.deepEqual(await charges(id), []);
    assert.equal((await quote(id, "late_checkout", "12:20")).authority, "front_desk", "free time needs no rate");
  });

  await test("F13 F14: a different fee is refused, and a repeated request charges once", async () => {
    const id = await guest("late_checkout");
    for (const fee of [0, 1, 1449.99, 2900]) await assert.rejects(ask(id, "late_checkout", "13:00", agreed(fee)), /STAY_TIME_QUOTE_CHANGED/);
    const args = { ...agreed(1450), p_key: randomUUID() }, [one, two] = [await suite.connect(), await suite.connect()];
    try {
      const both = await Promise.all([ask(id, "late_checkout", "13:00", args, one), ask(id, "late_checkout", "13:00", args, two)]);
      assert.equal(both[0].id, both[1].id);
    } finally { await one.end(); await two.end(); }
    assert.deepEqual(await charges(id), [{ amount: 1450, status: "posted" }]);
    assert.equal(await balance(id), 1450, "nothing is added on top");
  });

  await test("C1 C2: a regular room needed at 3 PM can be kept until 1 PM and no later, whoever asks", async () => {
    const f = await hotelFixture(db), id = await leaving(f);
    await book(f, "confirmed", 0, 1);
    assert.equal((await quote(id, "late_checkout", "13:00")).blocker, null);
    assert.equal((await quote(id, "late_checkout", "13:01")).blocker, "LATE_CHECKOUT_CONFLICT");
    await assert.rejects(ask(id, "late_checkout", "13:01", agreed(1450)), /LATE_CHECKOUT_CONFLICT/);
    // Asked while the rooms were free. A guest then books each room, so neither the Manager nor the Owner can approve.
    const g = await hotelFixture(db), first = await leaving(g), second = await leaving(g, g.rooms[1]);
    const forOwner = await ask(first, "late_checkout", "15:30", agreed(2900)), forManager = await ask(second, "late_checkout", "14:00", agreed(1450));
    await book(g, "confirmed", 0, 1);
    await book(g, "confirmed", 0, 1, g.rooms[1]);
    await assert.rejects(review(forManager.approvalId, manager), /LATE_CHECKOUT_CONFLICT/);
    await assert.rejects(review(forOwner.approvalId, owner), /LATE_CHECKOUT_CONFLICT/);
  });

  await test("C3 C4 C7 C9: cleaning time by the room's real type, never under the general time", async () => {
    const suites = await hotelFixture(db), id = await leaving(suites);
    const saved = settingsRow => settingsRow.roomTypes.find(entry => entry.name === suites.type);
    await assert.rejects(setCleaning(suites, 119), /INVALID_STAY_TIME_CLEANING/);
    await assert.rejects(setCleaning(suites, 180, { p_actor: manager }), /HOTEL_FORBIDDEN/);
    const provisional = saved(await setCleaning(suites, 180));
    assert.deepEqual([provisional.minutes, provisional.confirmedAt], [180, null]);
    await book(suites, "confirmed", 0, 1);
    assert.equal((await quote(id, "late_checkout", "12:15")).blocker, "LATE_CHECKOUT_CONFLICT");
    const confirmed = saved(await setCleaning(suites, 150, { p_confirmed: true }));
    assert.ok(confirmed.confirmedAt && confirmed.confirmedBy);
    assert.equal((await quote(id, "late_checkout", "12:30")).blocker, null);
    assert.equal((await quote(id, "late_checkout", "12:31")).blocker, "LATE_CHECKOUT_CONFLICT");
    await setCleaning(suites, 180);
    // Booked a regular room, sleeping in the suite.
    const upgraded = await leaving(await hotelFixture(db));
    await db.query("update reservations set room_id=$2,room_number=$3 where id=$1", [upgraded, suites.rooms[1].id, suites.rooms[1].number]);
    await book(suites, "confirmed", 0, 1, suites.rooms[1]);
    assert.equal((await quote(upgraded, "late_checkout", "12:15")).blocker, "LATE_CHECKOUT_CONFLICT");
    await setCleaning(suites, null);
    assert.equal((await quote(upgraded, "late_checkout", "13:00")).blocker, null, "back to the general time");
  });

  await test("C5: a room nobody needs may be kept until 2 PM, and is not sold for that night", async () => {
    const f = await hotelFixture(db, 1), id = await leaving(f), sent = await ask(id, "late_checkout", "14:00", agreed(1450));
    assert.equal(await units(f), 1);
    await review(sent.approvalId);
    await execute(sent.approvalId);
    assert.equal(await units(f), 0);
  });

  await test("C6: a next guest approved for 2 PM moves the limit to noon", async () => {
    const f = await hotelFixture(db), id = await leaving(f), next = await book(f, "confirmed", 0, 1);
    await db.query("update reservations set early_check_in_from=$2 where id=$1", [next, await at("14:00")]);
    assert.equal((await quote(id, "late_checkout", "12:01")).blocker, "LATE_CHECKOUT_CONFLICT");
    await db.query("update reservations set early_check_in_from=$2 where id=$1", [next, await at("14:01")]);
    assert.equal((await quote(id, "late_checkout", "12:01")).blocker, null);
  });

  await test("C8: an approval keeps the cleaning time it was given", async () => {
    const f = await hotelFixture(db, 1), id = await leaving(f), sent = await ask(id, "late_checkout", "13:00", agreed(1450));
    assert.equal(sent.status, "approved");
    await setCleaning(f, 180);
    assert.deepEqual((await decision(sent.id)).room_ready_at, await at("15:00"));
    assert.equal(await units(f), 1);
  });

  await test("P1 P2 P9: alert stages follow hotel time, from the approved time if there is one", async () => {
    const id = await guest("late_checkout"), stages = async times => { const seen = []; for (const time of times) seen.push((await overstay(id, time))?.stage ?? null); return seen; };
    assert.deepEqual(await stages(["11:59", "12:00", "12:29", "12:30", "12:59", "13:00"]), [null, "past_checkout", "past_checkout", "escalated", "escalated", "manager_needed"]);
    const sent = await ask(id, "late_checkout", "14:00", agreed(1450));
    await review(sent.approvalId);
    await execute(sent.approvalId);
    assert.deepEqual(await stages(["13:59", "14:00", "14:30", "15:00"]), [null, "past_checkout", "escalated", "manager_needed"]);
    // The database session's own time zone makes no difference.
    await db.query("set timezone='Pacific/Kiritimati'");
    assert.deepEqual(await stages(["13:59", "14:00"]), [null, "past_checkout"]);
    await db.query("reset timezone");
  });

  await test("P3 P4 P5 P8: waiting requests, checkout, yesterday's guests, and no side effects", async () => {
    await hours(40, 300);
    const f = await hotelFixture(db), id = await leaving(f);
    const count = () => row("select (select count(*) from folio_charges)::int fees,(select count(*) from housekeeping_tasks)::int tasks,(select count(*) from manager_approval_requests)::int requests,(select count(*) from audit_logs)::int log");
    const before = await count();
    let seen = await alert(id);
    assert.deepEqual([seen.stage, seen.waiting, seen.managerNeeded, seen.decision], ["escalated", false, false, null]);
    assert.deepEqual(await count(), before, "no fee, task, request or record");
    const soon = (await row("select to_char((now() at time zone $1)+interval '55 minutes','HH24:MI') t", [zone])).t;
    await ask(id, "late_checkout", soon, agreed((await quote(id, "late_checkout", soon)).feeAmount));
    seen = await alert(id, desk);
    assert.deepEqual([seen.stage, seen.waiting], ["escalated", true]);
    await db.query("update reservations set check_out=check_out+1 where id=$1", [id]);
    assert.equal(await alert(id), undefined, "extended");
    await db.query("update reservations set check_out=check_out-1 where id=$1", [id]);
    assert.ok(await alert(id));
    await db.query("update reservations set status='checked_out' where id=$1", [id]);
    assert.equal(await alert(id), undefined, "left");
    const old = await rates(await book(f, "checked_in", -2, -1, f.rooms[1]), { "-2": 5800 });
    seen = await alert(old);
    assert.deepEqual([seen.stage, seen.managerNeeded], ["manager_needed", true]);
    await normalHours();
  });

  await test("P6 P7: only a Manager records a decision, and it comes back at the chosen time", async () => {
    await hours(70, 300);
    const f = await hotelFixture(db), id = await leaving(f), { due } = await row("select due_at::text due from stay_time_overstays() where reservation_id=$1", [id]), later = new Date(Date.now() + 45 * 60000);
    const decide = (extra = {}, actor = manager) => call("manager_stay_time_overstay", { p_reservation_id: id, p_due_at: due, p_action: "check_again", p_check_again_at: later, p_note: "Guest is packing", p_key: randomUUID(), p_actor: actor, ...extra });
    for (const role of ["front_desk", "guest", "housekeeping", "accounting"]) await assert.rejects(decide({}, people.users[role]), /HOTEL_FORBIDDEN/, role);
    await assert.rejects(decide({ p_note: " " }), /STAY_TIME_REASON_REQUIRED/);
    await assert.rejects(decide({ p_check_again_at: null }), /INVALID_STAY_TIME_OVERSTAY/);
    await assert.rejects(decide({ p_check_again_at: new Date(Date.now() - 60000) }), /INVALID_STAY_TIME_OVERSTAY/);
    await assert.rejects(decide({ p_due_at: new Date() }), /STAY_TIME_OVERSTAY_CHANGED/);
    const left = { p_key: randomUUID(), p_action: "guest_left", p_check_again_at: null }, first = await decide(left);
    assert.deepEqual(await decide(left), first, "a retry is saved once");
    await decide();
    const seen = await alert(id, desk);
    assert.deepEqual([seen.stage, seen.managerNeeded, seen.decision.action, seen.decision.note], ["manager_needed", false, "check_again", "Guest is packing"]);
    await db.query("update stay_time_overstay_decisions set check_again_at=now()-interval '1 second' where reservation_id=$1 and action='check_again'", [id]);
    assert.equal((await alert(id)).managerNeeded, true);
    assert.equal(Number((await row("select count(*) n from audit_logs where action='stay_time_overstay_decision' and entity_id=$1", [id])).n), 2);
    await normalHours();
  });

  await test("R1 R2 R3 R4 R8: only the overstayed room comes off sale, only tonight, once cleaning no longer fits", async () => {
    const f = await hotelFixture(db, 1), id = await leaving(f);
    assert.deepEqual([await unitsAt(f, "12:59"), await unitsAt(f, "13:00")], [1, 0]);
    await setCleaning(f, 180);
    assert.deepEqual([await unitsAt(f, "11:59"), await unitsAt(f, "12:00")], [1, 0]);
    await setCleaning(f, null);
    const tomorrow = await row("select hotel_available_units($1,hotel_today()+1,hotel_today()+2,null,null,null,$2) n", [f.type, await at("18:00")]);
    assert.equal(Number(tomorrow.n), 1);
    await db.query("update reservations set status='checked_out' where id=$1", [id]);
    assert.equal(await unitsAt(f, "13:20"), 1);
    const two = await hotelFixture(db, 2);
    await leaving(two);
    assert.equal(await unitsAt(two, "13:00"), 1);
    const approved = await hotelFixture(db, 1), kept = await leaving(approved);
    await ask(kept, "late_checkout", "13:00", agreed(1450));
    assert.deepEqual([await unitsAt(approved, "12:59"), await unitsAt(approved, "13:00")], [1, 0], "approved until 1 PM, then off sale if the guest is still there");
  });

  await test("R5 R6: a guest who already booked keeps the room, and the Manager sees the conflict", async () => {
    for (const exact of [false, true]) {
      const f = await hotelFixture(db, 1);
      await hours(-60, 200); // Checkout is still an hour away, so the room is on sale.
      const id = await leaving(f), day = async n => (await row("select (hotel_today()+$1::int)::text d", [n])).d;
      const details = { roomType: f.type, checkIn: await day(0), checkOut: await day(1), guests: 1, firstName: "Paid", lastName: "Guest", email: `${f.tag}@example.invalid`, mobile: "+639170000000" };
      const token = exact ? await call("create_exact_booking_hold", { p_user_id: f.users.guest, p_room_id: f.rooms[0].id, p_details: details, p_replace_token: null })
        : await call("create_booking_hold", { p_user_id: f.users.guest, p_room_type: f.type, p_check_in: details.checkIn, p_check_out: details.checkOut, p_guest_count: 1, p_first_name: "Paid", p_last_name: "Guest", p_email: details.email, p_mobile: details.mobile });
      // Time passes: the first guest is now past checkout and the room cannot be cleaned in time.
      await hours(70, 90);
      await db.query("update reservations set operational_policy_snapshot=null where id=$1", [id]);
      assert.equal(await units(f), 0);
      const paid = (await rpc(db, "submit_reservation_deposit", { p_token: token, p_user_id: f.users.guest, p_payment_method: "manual_gcash", p_payment_reference: `t-${randomUUID()}`, p_proof_storage_path: `submitted/${token}/${randomUUID()}.png`, p_proof_original_name: "t.png", p_proof_mime_type: "image/png", p_proof_size_bytes: 8 }))[0];
      await rpc(db, "verify_reservation_deposit", { p_payment_id: (await row("select id from payments where reservation_id=$1", [paid.reservation_id])).id, p_staff_user_id: f.users.owner });
      assert.equal((await stay(paid.reservation_id)).status, "confirmed");
      const seen = await alert(id);
      assert.deepEqual([seen.roomNeeded, seen.nextGuest], [true, exact ? "Paid Guest" : null]);
      await normalHours();
    }
  });

  await test("R5: two bookings at the moment the room comes off sale cannot take it", async () => {
    await hours(70, 90);
    const f = await hotelFixture(db, 1);
    await leaving(f);
    const [one, two] = [await suite.connect(), await suite.connect()];
    try {
      const results = await Promise.allSettled([hold(f, one), hold(f, two)]);
      assert.ok(results.every(result => result.status === "rejected" && /ROOM_TYPE_UNAVAILABLE/.test(result.reason.message)));
    } finally { await one.end(); await two.end(); }
    await normalHours();
  });

  await test("R7: no exact booking, assignment, room change or extension into the overstayed room", async () => {
    await hours(70, 90);
    const f = await hotelFixture(db, 2), room = f.rooms[0], day = async n => (await row("select (hotel_today()+$1::int)::text d", [n])).d;
    await leaving(f);
    const free = async n => (await row("select guest_room_is_free($1,hotel_today()+$2::int,hotel_today()+$2::int+1) ok", [room.id, n])).ok;
    assert.deepEqual([await free(0), await free(1)], [false, true]);
    await assert.rejects(call("create_exact_booking_hold", { p_user_id: f.users.guest, p_room_id: room.id, p_replace_token: null, p_details: { roomType: f.type, checkIn: await day(0), checkOut: await day(1), guests: 1, firstName: "A", lastName: "B", email: "a@example.invalid", mobile: "+639170000000" } }), /EXACT_ROOM_UNAVAILABLE/);
    const next = await book(f, "confirmed", 0, 1, null);
    await assert.rejects(db.query("insert into reservation_room_assignments(reservation_id,room_id,check_in,check_out,assigned_by) values($1,$2,hotel_today(),hotel_today()+1,$3)", [next, room.id, desk]), /EXACT_ROOM_UNAVAILABLE/);
    const staying = await hotelFixture(db, 1), moving = await book(staying, "checked_in", -1, 1);
    await assert.rejects(call("front_desk_change_room", { p_reservation_id: moving, p_new_room_id: room.id, p_reason: "Room change", p_staff_user_id: manager }));
    // The other guest also leaves today, and cannot stay longer: the arrival needs that room.
    const other = await book(f, "checked_in", -1, 0, f.rooms[1]);
    await assert.rejects(call("front_desk_extend_stay", { p_reservation_id: other, p_new_check_out: await day(1), p_reason: "One more night", p_idempotency_key: randomUUID(), p_staff_user_id: desk }), /EXTENSION_INVENTORY_UNAVAILABLE/);
    await normalHours();
  });

  await test("R9: the website count equals the database count", async () => {
    registerHooks({ resolve(specifier, context, next) {
      const local = specifier.startsWith("@/") ? new URL(`../${specifier.slice(2)}`, import.meta.url).href
        : specifier.startsWith("./") && /\/lib\/[^/]+\.ts$/.test(context.parentURL ?? "") ? new URL(specifier, context.parentURL).href : null;
      return local && !/\.\w+$/.test(local) ? next(`${local}.ts`, context) : next(specifier, context);
    }, load(url, context, next) {
      if (!url.endsWith(".ts")) return next(url, context);
      return { format: "module", shortCircuit: true, source: ts.transpileModule(readFileSync(new URL(url), "utf8"), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText };
    } });
    const { countAvailableUnits } = await import("../lib/booking.ts");
    const list = async (sql, args = []) => (await db.query(sql, args)).rows;
    const compare = async f => {
      const [{ today, now }] = await list("select hotel_today()::text today,now()::text now");
      const rows = { rooms: await list("select id,type,status,housekeeping,administratively_active from rooms"),
        reservations: await list("select room_type,check_in::text,check_out::text,status,source from reservations where status in('pending','confirmed','checked_in')"),
        holds: await list("select room_type,check_in::text,check_out::text,status,'9999' expires_at,reservation_id from booking_holds where status in('active','payment_submitted') and expires_at>now()"),
        lateCheckouts: await list("select reservation_id,room_id,room_type,night::text,overstay from stay_time_room_claims()") };
      for (const nights of [1, 2]) {
        const checkOut = (await row("select (hotel_today()+$1::int)::text d", [nights])).d;
        const database = Number((await row("select hotel_available_units($1,hotel_today(),$2) n", [f.type, checkOut])).n);
        assert.equal(countAvailableUnits(f.type, { checkIn: today, checkOut, now, today }, rows), database, `${nights} nights`);
      }
      return units(f);
    };
    await hours(70, 90);
    const f = await hotelFixture(db, 3);
    await leaving(f);
    assert.equal(await compare(f), 2);
    await book(f, "confirmed", 0, 1, null);
    assert.equal(await compare(f), 1);
    await hold(f);
    assert.equal(await compare(f), 0);
    await normalHours();
  });

  const approveEarly = async (f, time, fee) => {
    const id = await coming(f), sent = await ask(id, "early_check_in", time, agreed(fee));
    if (sent.approvalId) { await review(sent.approvalId, sent.authority === "owner" ? owner : manager); await execute(sent.approvalId); }
    return { id, decision: sent.id, room: f.rooms[0] };
  };
  const earlyGuest = async () => approveEarly(await hotelFixture(db), "09:00", 2900);
  const delay = (id, actor = desk) => call("front_desk_stay_time_delay", { p_reservation_id: id, p_note: "Room was still being cleaned", p_actor: actor });

  await test("W1 W2 W3 W12: the agreed fee stays, unless the guest arrives at the normal time or never comes", async () => {
    const chosen = await earlyGuest();
    assert.deepEqual(await charges(chosen.id), [], "not before arrival");
    await checkIn(chosen.id, chosen.room); // It is after 10: later than approved, still early.
    assert.deepEqual(await charges(chosen.id), [{ amount: 2900, status: "posted" }]);
    const normal = await earlyGuest();
    await db.query("update stay_time_decisions set standard_at=now()-interval '10 minutes' where id=$1", [normal.decision]);
    await checkIn(normal.id, normal.room);
    assert.deepEqual(await charges(normal.id), []);
    const id = await guest("late_checkout"), late = await ask(id, "late_checkout", "14:00", agreed(1450));
    await review(late.approvalId);
    await execute(late.approvalId);
    await db.query("update reservations set status='checked_out' where id=$1", [id]);
    assert.deepEqual(await charges(id), [{ amount: 1450, status: "posted" }]);
    for (const status of ["cancelled", "no_show"]) {
      const gone = await earlyGuest();
      await db.query("update reservations set status=$2 where id=$1", [gone.id, status]);
      assert.deepEqual(await charges(gone.id), [], status);
    }
  });

  await test("W4: a delay the hotel caused keeps the fee off the bill until a Manager decides", async () => {
    const held = async id => (await call("stay_time_attention", { p_actor: manager })).fees.find(entry => entry.reservationId === id);
    await db.query("update hotel_operational_policies set check_in_time='12:00' where key='default'"); // 9 AM is then 3 hours early: within the Manager's limit.
    const one = await earlyGuest();
    assert.equal((await quote(one.id, "early_check_in", null)).history[0].canReportDelay, true);
    await assert.rejects(delay(one.id, manager), /HOTEL_FORBIDDEN/);
    await delay(one.id);
    await assert.rejects(delay(one.id), /STAY_TIME_DELAY_UNAVAILABLE/);
    await checkIn(one.id, one.room);
    assert.deepEqual(await charges(one.id), []);
    assert.deepEqual([Number((await held(one.id)).amount), (await held(one.id)).held, Number((await held(one.id)).waiveLimit)], [2900, true, 2900]);
    assert.deepEqual((await call("stay_time_attention", { p_actor: desk })).fees, []);
    await waive(one.decision, 2900, { p_cause: "hotel" });
    assert.deepEqual([await charges(one.id), await held(one.id)], [[], undefined]);
    const two = await earlyGuest();
    await delay(two.id);
    await checkIn(two.id, two.room);
    await waive(two.decision, null, { p_action: "charge", p_cause: null });
    assert.deepEqual(await charges(two.id), [{ amount: 2900, status: "posted" }]);
    const three = await earlyGuest();
    await delay(three.id);
    await checkIn(three.id, three.room);
    await waive(three.decision, 900, { p_cause: "hotel" });
    assert.deepEqual(await charges(three.id), [{ amount: 2000, status: "posted" }], "only the rest");
    await normalHours();
  });

  const lateFee = async () => { const id = await guest("late_checkout"), sent = await ask(id, "late_checkout", "13:00", agreed(1450)); return { id, decision: sent.id }; };

  await test("W5 W6 W10: a waiver keeps the charge visible, may be partial, and leaves a credit after payment", async () => {
    const all = await rates(await leaving(await hotelFixture(db)), { "-1": 11600 }), big = await ask(all, "late_checkout", "15:00", agreed(5800));
    await review(big.approvalId);
    await execute(big.approvalId);
    await waive(big.id, 5800);
    assert.deepEqual([await charges(all), await balance(all)], [[{ amount: 5800, status: "reversed" }], 0]);
    assert.deepEqual(await row("select transaction_type,amount::float,reason from financial_adjustments where reservation_id=$1", [all]), { transaction_type: "reversal", amount: 5800, reason: "Long wait" });
    const part = await lateFee();
    await waive(part.decision, 450);
    assert.deepEqual([await charges(part.id), await balance(part.id)], [[{ amount: 1450, status: "partially_reversed" }], 1000]);
    // Asked before approval: the guest agrees to the remaining 60% first.
    const id = await guest("late_checkout"), sent = await ask(id, "late_checkout", "13:00", { ...waiver(1450), p_waive_percent: 40 });
    assert.equal(sent.authority, "manager");
    await review(sent.approvalId);
    await execute(sent.approvalId);
    const saved = await decision(sent.id);
    assert.deepEqual([Number(saved.waived_amount), saved.fee_outcome, saved.waived_by, await charges(id)], [580, "waived", manager, [{ amount: 870, status: "posted" }]]);
    const paid = await lateFee();
    await db.query("insert into payments(invoice_id,reservation_id,amount,currency,method,purpose,status,idempotency_key) select id,reservation_id,1450,'PHP','manual_gcash','stay_payment','paid',$2 from invoices where reservation_id=$1", [paid.id, randomUUID()]);
    await db.query("select sync_invoice_financials(id) from invoices where reservation_id=$1", [paid.id]);
    await waive(paid.decision, 1450);
    assert.deepEqual(await row("select credit_balance::float credit,(select count(*)::int from refund_requests where reservation_id=$1) refunds from invoices where reservation_id=$1", [paid.id]), { credit: 1450, refunds: 0 });
  });

  await test("W7 W8 W9 W11: who may waive, once, with a reason and a cause", async () => {
    const { id, decision: fee } = await lateFee();
    await assert.rejects(waive(fee, 100, { p_reason: " " }), /STAY_TIME_WAIVER_REASON_REQUIRED/);
    for (const bad of [{ p_cause: null }, { p_cause: "other" }, { p_amount: 0 }, { p_amount: 1.001 }, { p_amount: null }]) await assert.rejects(waive(fee, 100, bad), /INVALID_STAY_TIME_WAIVER/, JSON.stringify(bad));
    await assert.rejects(waive(fee, 1450.01), /STAY_TIME_FEE_CHANGED/);
    for (const role of ["front_desk", "guest", "housekeeping", "accounting"]) await assert.rejects(waive(fee, 100, { p_actor: people.users[role] }), /HOTEL_FORBIDDEN/, role);
    assert.equal((await ask(await guest("late_checkout"), "late_checkout", "13:00", waiver(1450))).authority, "manager", "Front Desk can only ask");
    const [one, two] = [await suite.connect(), await suite.connect()];
    try {
      const both = await Promise.allSettled([waive(fee, 1450, {}, one), waive(fee, 1450, { p_actor: owner }, two)]);
      assert.deepEqual(both.map(result => result.status).sort(), ["fulfilled", "rejected"]);
      const other = await lateFee(), key = { p_key: randomUUID() };
      const same = await Promise.all([waive(other.decision, 1000, key, one), waive(other.decision, 1000, key, two)]);
      assert.deepEqual(same.map(result => Number(result.remaining)), [450, 450]);
    } finally { await one.end(); await two.end(); }
    assert.equal(await balance(id), 0);
    const over = await ask(await guest("late_checkout"), "late_checkout", "15:30", agreed(2900));
    await review(over.approvalId, owner);
    await execute(over.approvalId);
    await assert.rejects(waive(over.id, 1), /STAY_TIME_OWNER_REQUIRED/);
    const limit = async actor => (await call("stay_time_attention", { p_actor: actor })).fees.find(entry => entry.decisionId === over.id).waiveLimit;
    assert.deepEqual([Number(await limit(manager)), Number(await limit(owner))], [0, 2900]);
    await waive(over.id, 2900, { p_actor: owner });
    // Any other correction keeps its own rules.
    const bill = await guest("late_checkout"), charge = randomUUID();
    await db.query("insert into folio_charges(id,invoice_id,reservation_id,description,category,amount,posted_by,idempotency_key,source,status) select $2::uuid,id,$1,'Damage','incidental',6000,$3,$2::uuid,'front_desk','posted' from invoices where reservation_id=$1", [bill, charge, desk]);
    await db.query("update invoices set amount=6000,balance=6000,status='unpaid' where reservation_id=$1", [bill]);
    const reverse = () => call("accounting_reverse_charge", { p_charge_id: charge, p_amount: 5001, p_reason: "Correction", p_idempotency_key: randomUUID(), p_staff_user_id: manager });
    await assert.rejects(reverse(), /FINANCIAL_MANAGER_NOT_DESIGNATED/);
    await db.query("update hotel_operational_policies set day_close_primary_id=$1,day_close_backup_id=$2 where key='default'", [manager, (await hotelFixture(db, 0)).users.manager]);
    await assert.rejects(reverse(), /LIMIT/);
  });

  await test("S1 S2: an arrival time is not an approval, by staff or by QR code", async () => {
    const f = await hotelFixture(db), id = await rates(await book(f, "confirmed", 0, 1, f.rooms[0], { arrival: "09:00" }), { 0: 5800 });
    await assert.rejects(checkIn(id, f.rooms[0]), /EARLY_CHECKIN_NOT_ALLOWED/);
    await db.query("update reservations set user_id=$2 where id=$1", [id, f.users.guest]);
    const hash = randomUUID().replaceAll("-", "").repeat(2);
    await db.query("insert into qr_tokens(token_hash,resource_type,resource_id,purpose) values($1,'reservation',$2,'check_in')", [hash, id]);
    const scan = () => rpc(db, "express_qr_self_check_in", { p_qr_token_hash: hash, p_user_id: f.users.guest });
    await assert.rejects(scan(), /SELF_CHECKIN_TOO_EARLY/);
    const q = await quote(id, "early_check_in", "14:45");
    assert.deepEqual([q.feeAmount, q.authority], [0, "front_desk"]);
    assert.equal((await ask(id, "early_check_in", "14:45")).status, "approved");
    await assert.rejects(checkIn(id, f.rooms[0]), /EARLY_CHECKIN_NOT_ALLOWED/, "not before the approved time");
    await assert.rejects(scan(), /EARLY_CHECKIN_NOT_ALLOWED/, "not by QR code either");
    await reset();
  });

  await test("tables and internal functions are closed to browser roles", async () => {
    for (const role of ["anon", "authenticated"]) for (const table of ["stay_time_rules", "stay_time_decisions", "stay_time_cleaning", "stay_time_waivers", "stay_time_overstay_decisions"]) {
      assert.equal((await row("select has_table_privilege($1,$2,'select') allowed", [role, `public.${table}`])).allowed, false);
    }
    const { rows } = await db.query(`select proname,has_function_privilege('anon',oid,'execute') or has_function_privilege('authenticated',oid,'execute') open,
      has_function_privilege('service_role',oid,'execute') service from pg_proc where pronamespace='public'::regnamespace and proname like '%stay\\_time%' order by 1`);
    assert.deepEqual(rows.filter(entry => entry.open), []);
    assert.deepEqual(rows.filter(entry => entry.service).map(entry => entry.proname),
      ["front_desk_stay_time_delay", "front_desk_stay_time_quote", "front_desk_stay_time_request", "manager_stay_time_fee", "manager_stay_time_overstay", "owner_set_stay_time_cleaning", "owner_set_stay_time_limits", "owner_set_stay_time_rule",
        "stay_time_attention", "stay_time_overstays", "stay_time_room_claims", "stay_time_settings"]);
  });
} catch (error) {
  failed = true;
  console.log(`::error title=Stay time limits database test::setup failed: ${error.message.replaceAll("\n", " ")}`);
} finally {
  await suite.close();
}
if (failed) process.exit(1);
