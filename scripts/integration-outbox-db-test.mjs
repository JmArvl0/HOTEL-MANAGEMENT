// Shared integration outbox and its review actions (plan Tasks 31 and 34) on a disposable loopback clone, after backend-remediation-db-test.mjs.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { hotelFixture, hotelTestDatabase, rpc } from "./hotel-db-test-helpers.mjs";

const suite = await hotelTestDatabase();
const { db } = suite;
const row = async (sql, args = [], client = db) => (await client.query(sql, args)).rows[0];
const call = async (name, args, client = db) => (await rpc(client, name, args))[0][name];
const review = (id, actor, action, extra = {}, client = db) => call("integration_outbox_review", {
  p_key: randomUUID(), p_id: id, p_actor: actor, p_action: action, p_expected_attempts: 1, p_reason: "Checked with the partner", ...extra,
}, client);

let failed = false;
const test = async (name, check) => {
  try {
    await check();
    console.log(`PASS ${name}`);
  } catch (error) {
    failed = true;
    const detail = `${name}: ${error.message}`.replaceAll("%", "%25").replaceAll("\r", "").replaceAll("\n", "%0A");
    console.log(`::error title=Integration outbox database test::${detail}`);
    console.log(error.stack);
  }
};

// Tests enqueue 'mock' rows for partners with no producer, so the Finance trigger's real rows never interfere.
const enqueue = (extra = {}, client = db) => call("integration_outbox_enqueue", {
  p_partner: "workforce", p_event_type: "test.event", p_schema_version: 1,
  p_source_table: "test_sources", p_source_id: randomUUID(), p_source_version: 1,
  p_occurred_at: "2026-12-21T01:00:00+08:00", p_payload: { amountMinor: 100 },
  p_ordering_key: null, p_event_id: null, p_delivery_mode: "mock", ...extra,
}, client);
const claim = (partner, lease = randomUUID(), client = db, mode = "mock") =>
  call("integration_outbox_claim", { p_partner: partner, p_mode: mode, p_lease: lease, p_lease_seconds: 60 }, client);
const finish = (id, lease, outcome, extra = {}, client = db) => call("integration_outbox_finish", {
  p_id: id, p_lease: lease, p_transport: "mock-test", p_outcome: outcome,
  p_error_code: outcome === "delivered" ? null : "PARTNER_UNAVAILABLE", p_partner_reference: null,
  p_retry_after_seconds: 30, p_detail: {}, p_duration_ms: 5, ...extra,
}, client);
const message = id => row("select * from integration_outbox where id=$1", [id]);
const due = id => db.query("update integration_outbox set next_attempt_at=now() - interval '1 second' where id=$1", [id]);
const expire = id => db.query("update integration_outbox set lease_until=now() - interval '1 second' where id=$1", [id]);
const drain = async (partner, mode = "mock") => {
  for (let m = await claim(partner, randomUUID(), db, mode); m; m = await claim(partner, randomUUID(), db, mode)) {
    await finish(m.id, (await message(m.id)).lease_id, "delivered", mode === "live" ? { p_transport: "live-test" } : {});
  }
};
const attemptsOf = async id => (await db.query("select attempt,outcome,resulting_status,error_code from integration_delivery_attempts where outbox_id=$1 order by attempt", [id])).rows;
const audited = async (action, id) => (await row("select count(*)::int n from audit_logs where action=$1 and entity_id=$2", [action, id])).n;

try {
  const people = await hotelFixture(db, 0);
  people.users.admin = randomUUID();
  await db.query("insert into user_accounts(id,email,name,role,password_hash,active,account_status) values($1,$2,'Test admin','admin','offline-test-placeholder',true,'active')",
    [people.users.admin, `${people.tag}-admin@example.invalid`]);

  await test("enqueue is idempotent per source event and conflicts on changed content; each mode has its own row", async () => {
    const source = randomUUID();
    const first = await enqueue({ p_source_id: source });
    const again = await enqueue({ p_source_id: source });
    assert.equal(first.replayed, false);
    assert.deepEqual({ ...again, replayed: false }, first);
    await assert.rejects(enqueue({ p_source_id: source, p_payload: { amountMinor: 1 } }), /INTEGRATION_OUTBOX_CONFLICT/);
    const live = await enqueue({ p_source_id: source, p_delivery_mode: "live", p_event_id: first.eventId });
    assert.notEqual(live.id, first.id);
    assert.equal((await enqueue({ p_source_id: source, p_delivery_mode: "live", p_event_id: first.eventId })).id, live.id);
    await drain("workforce", "live");
    await assert.rejects(enqueue({ p_event_id: first.eventId }), /INTEGRATION_OUTBOX_CONFLICT/);
    assert.notEqual((await enqueue({ p_source_id: source, p_source_version: 2 })).id, first.id, "a new source version is a new message");
    await assert.rejects(enqueue({ p_partner: "bank" }), /check constraint/);
    await drain("workforce");
  });
  await test("mock and live ordering stays isolated", async () => {
    for (const [partner, other, current] of [["facilities", "mock", "live"], ["restaurant", "live", "mock"]]) {
      await drain(partner, "mock");
      await drain(partner, "live");
      const key = `isolation:${randomUUID()}`;
      await enqueue({ p_partner: partner, p_delivery_mode: other, p_ordering_key: key, p_source_version: 1 });
      const high = await enqueue({ p_partner: partner, p_delivery_mode: current, p_ordering_key: key, p_source_version: 2 });
      const late = await enqueue({ p_partner: partner, p_delivery_mode: other, p_ordering_key: key, p_source_version: 1 });
      assert.equal(late.status, "pending");
      const lease = randomUUID();
      assert.equal((await claim(partner, lease, db, current)).id, high.id);
      await finish(high.id, lease, "delivered", current === "live" ? { p_transport: "live-test" } : {});
      await drain(partner, "mock");
      await drain(partner, "live");
    }
  });

  await test("an expired lease is only cleaned up by a worker of the same mode", async () => {
    for (const [mode, other] of [["live", "mock"], ["mock", "live"]]) {
      await drain("facilities", "mock");
      await drain("facilities", "live");
      const { id } = await enqueue({ p_partner: "facilities", p_delivery_mode: mode });
      const lease = randomUUID();
      assert.equal((await claim("facilities", lease, db, mode)).id, id);
      await db.query("update integration_outbox set max_attempts=attempts where id=$1", [id]);
      await expire(id);
      const before = await message(id);
      assert.equal(await claim("facilities", randomUUID(), db, other), null);
      assert.deepEqual(await message(id), before, `a ${other} worker leaves a ${mode} message untouched`);
      assert.deepEqual(await attemptsOf(id), []);
      assert.equal(await audited("integration_message_parked", id), 0);
      assert.equal(await claim("facilities", randomUUID(), db, mode), null);
      assert.equal((await message(id)).status, "dead");
      assert.equal(await audited("integration_message_parked", id), 1);
    }
  });

  await test("the ordering lock is taken per mode", async () => {
    const key = `lock:${randomUUID()}`;
    const a = await suite.connect();
    const b = await suite.connect();
    try {
      await b.query("set lock_timeout='500ms'");
      await a.query("begin");
      await enqueue({ p_ordering_key: key }, a);
      assert.equal((await enqueue({ p_ordering_key: key, p_delivery_mode: "live" }, b)).status, "pending");
      await assert.rejects(enqueue({ p_ordering_key: key }, b), error => error.code === "55P03");
      await a.query("commit");
      assert.equal((await enqueue({ p_ordering_key: key }, b)).status, "pending");
    } finally {
      await a.end();
      await b.end();
    }
    await drain("workforce");
    await drain("workforce", "live");
  });

  await test("M4: text and payload limits are UTF-8 bytes", async () => {
    await assert.rejects(enqueue({ p_source_id: "ñ".repeat(101) }), /check constraint/);
    await assert.rejects(enqueue({ p_ordering_key: "é".repeat(101) }), /check constraint/);
    assert.equal((await enqueue({ p_source_id: "ñ".repeat(100) })).replayed, false);
    await assert.rejects(enqueue({ p_payload: { note: "é".repeat(524_300) } }), /check constraint/, "1 MB of bytes, half that in characters");
    assert.equal((await enqueue({ p_payload: { note: "é".repeat(524_000) } })).replayed, false);
    await drain("workforce");
  });

  await test("claim one message, retry with backoff, park at the limit with an audit", async () => {
    const { id } = await enqueue();
    const other = await enqueue();
    await db.query("update integration_outbox set max_attempts=2 where id=$1", [id]);
    const lease = randomUUID();
    const claimed = await claim("workforce", lease);
    assert.equal(claimed.id, id);
    assert.equal(claimed.attempt, 1);
    assert.ok(claimed.leaseUntil);
    assert.equal((await message(other.id)).attempts, 0, "only the message being sent is claimed");
    assert.equal((await finish(id, lease, "retry")).status, "failed");
    assert.ok(new Date((await message(id)).next_attempt_at) > new Date(Date.now() + 20_000), "backoff respected");
    await drain("workforce");
    assert.equal((await claim("workforce")), null, "not due yet");
    await due(id);
    const lease2 = randomUUID();
    assert.equal((await claim("workforce", lease2)).attempt, 2);
    assert.equal((await finish(id, lease2, "uncertain", { p_error_code: "DELIVERY_TIMEOUT" })).status, "dead");
    await due(id);
    assert.equal(await claim("workforce"), null, "dead is never claimed");
    assert.deepEqual(await attemptsOf(id), [
      { attempt: 1, outcome: "retry", resulting_status: "failed", error_code: "PARTNER_UNAVAILABLE" },
      { attempt: 2, outcome: "uncertain", resulting_status: "dead", error_code: "DELIVERY_TIMEOUT" },
    ]);
    assert.equal(await audited("integration_message_parked", id), 1);
  });

  await test("H1: a mock worker can neither claim nor finish a real message", async () => {
    await drain("restaurant", "live");
    const real = await enqueue({ p_partner: "restaurant", p_delivery_mode: "live" });
    assert.equal(await claim("restaurant", randomUUID(), db, "mock"), null);
    assert.equal((await message(real.id)).status, "pending");
    const lease = randomUUID();
    assert.equal((await claim("restaurant", lease, db, "live")).id, real.id);
    await assert.rejects(finish(real.id, lease, "delivered", { p_transport: "mock-restaurant" }), /INTEGRATION_TRANSPORT_MODE_MISMATCH/);
    assert.equal((await message(real.id)).status, "delivering");
    const mock = await enqueue({ p_partner: "restaurant" });
    const mockLease = randomUUID();
    assert.equal((await claim("restaurant", mockLease)).id, mock.id);
    await assert.rejects(finish(mock.id, mockLease, "delivered", { p_transport: "live-restaurant" }), /INTEGRATION_TRANSPORT_MODE_MISMATCH/);
    await assert.rejects(call("integration_outbox_claim", { p_partner: "restaurant", p_mode: "http", p_lease: randomUUID(), p_lease_seconds: 60 }), /INTEGRATION_OUTBOX_INVALID/);
    assert.equal((await finish(real.id, lease, "delivered", { p_transport: "live-restaurant" })).status, "delivered");
  });

  await test("H3: finishing is idempotent per lease; a lease lost to expiry cannot finish", async () => {
    const { id } = await enqueue({ p_partner: "facilities" });
    const lease = randomUUID();
    await claim("facilities", lease);
    const saved = await finish(id, lease, "delivered", { p_partner_reference: "FAC-7" });
    const replay = await finish(id, lease, "delivered", { p_partner_reference: "FAC-7" });
    assert.deepEqual([saved.saved, saved.replayed, replay.saved, replay.replayed, replay.status], [true, false, true, true, "delivered"]);
    await assert.rejects(finish(id, lease, "retry"), /INTEGRATION_OUTBOX_CONFLICT/);
    assert.equal((await attemptsOf(id)).length, 1);
    await assert.rejects(db.query("update integration_outbox set status='pending' where id=$1", [id]), /INTEGRATION_OUTBOX_DELIVERED/);
    await assert.rejects(db.query("update integration_outbox set payload='{}' where id=$1", [id]), /INTEGRATION_OUTBOX_IMMUTABLE/);
    await assert.rejects(db.query("delete from integration_delivery_attempts where outbox_id=$1", [id]), /INTEGRATION_DELIVERY_LOG_IMMUTABLE/);

    const stale = await enqueue({ p_partner: "facilities" });
    const oldLease = randomUUID();
    await claim("facilities", oldLease);
    await expire(stale.id);
    const [again] = [await claim("facilities")];
    assert.equal(again.eventId, stale.eventId, "resent with the same event ID");
    assert.equal(again.attempt, 2);
    assert.deepEqual(await finish(stale.id, oldLease, "delivered"), { id: stale.id, saved: false });
    assert.deepEqual((await attemptsOf(stale.id)).map(a => [a.attempt, a.outcome, a.error_code]), [[1, "unconfirmed", "DELIVERY_UNCONFIRMED"]]);
    await drain("facilities");
  });

  await test("H3/concurrency: two workers reclaiming one expired lease log it once and send it once", async () => {
    const { id } = await enqueue({ p_partner: "inventory" });
    await claim("inventory");
    await expire(id);
    const a = await suite.connect();
    const b = await suite.connect();
    try {
      await a.query("begin");
      await b.query("begin");
      const first = await claim("inventory", randomUUID(), a);
      const second = await claim("inventory", randomUUID(), b);
      await a.query("commit");
      await b.query("commit");
      assert.deepEqual([first?.id ?? null, second?.id ?? null].filter(Boolean), [id]);
      assert.deepEqual((await attemptsOf(id)).map(x => x.outcome), ["unconfirmed"]);
    } finally {
      await a.end();
      await b.end();
    }
    await drain("inventory");
  });

  await test("concurrent workers never claim the same message", async () => {
    const ids = [];
    for (let i = 0; i < 4; i++) ids.push((await enqueue({ p_partner: "inventory" })).id);
    const a = await suite.connect();
    const b = await suite.connect();
    try {
      await a.query("begin");
      await b.query("begin");
      const got = [];
      for (let i = 0; i < 2; i++) got.push((await claim("inventory", randomUUID(), a)).id, (await claim("inventory", randomUUID(), b)).id);
      await a.query("commit");
      await b.query("commit");
      assert.deepEqual([...got].sort(), [...ids].sort());
    } finally {
      await a.end();
      await b.end();
    }
    await drain("inventory");
  });

  await test("M3/M2: final expiry parks with an audit; retry needs Admin/Owner, a reason and headroom", async () => {
    const { id } = await enqueue({ p_partner: "inventory" });
    await db.query("update integration_outbox set max_attempts=1 where id=$1", [id]);
    await claim("inventory");
    await expire(id);
    assert.equal(await claim("inventory"), null);
    assert.equal((await message(id)).status, "dead");
    assert.equal(await audited("integration_message_parked", id), 1);
    const retry = (actor, reason = "Mapping fixed") => review(id, actor, "retry", { p_expected_attempts: 1, p_reason: reason });
    await assert.rejects(retry(people.users.manager), /HOTEL_FORBIDDEN/);
    await assert.rejects(retry(people.users.owner, " "), /INTEGRATION_REVIEW_REASON_REQUIRED/);
    const before = await message(id);
    const saved = await retry(people.users.owner);
    assert.deepEqual([saved.id, saved.eventId, saved.status, saved.attempts, saved.maxAttempts], [id, before.event_id, "pending", 1, 4]);
    assert.equal((await attemptsOf(id)).length, 1, "retry sends nothing");
    await assert.rejects(retry(people.users.owner), /INTEGRATION_OUTBOX_NOT_PARKED/);
    const again = await claim("inventory");
    assert.deepEqual([again.attempt, again.eventId], [2, before.event_id]);
    assert.equal(await audited("integration_message_requeued", id), 1);

    const capped = await enqueue({ p_partner: "inventory" });
    await db.query("update integration_outbox set status='dead', attempts=100, max_attempts=100 where id=$1", [capped.id]);
    await assert.rejects(review(capped.id, people.users.owner, "retry", { p_expected_attempts: 100 }), /INTEGRATION_OUTBOX_ATTEMPT_LIMIT/);
    await assert.rejects(db.query("update integration_outbox set status='pending' where id=$1", [capped.id]), /integration_outbox_waiting_claimable/);
    assert.equal((await message(capped.id)).status, "dead");
  });

  await test("M1: an ordering key is serialized and a late older version is superseded", async () => {
    await drain("fleet");
    const source = randomUUID();
    const key = `trip:${source}`;
    const v1 = await enqueue({ p_partner: "fleet", p_source_id: source, p_source_version: 1, p_ordering_key: key });
    const v2 = await enqueue({ p_partner: "fleet", p_source_id: source, p_source_version: 2, p_ordering_key: key });
    const lease = randomUUID();
    assert.equal((await claim("fleet", lease)).id, v1.id);
    assert.equal(await claim("fleet"), null, "version 2 waits while version 1 is delivering");
    await finish(v1.id, lease, "retry");
    await due(v1.id);
    const lease2 = randomUUID();
    assert.equal((await claim("fleet", lease2)).id, v1.id, "a failed version 1 still goes first");
    await finish(v1.id, lease2, "delivered");
    assert.equal((await claim("fleet")).id, v2.id);
    const late = await enqueue({ p_partner: "fleet", p_event_type: "test.corrected", p_source_id: source, p_source_version: 1, p_ordering_key: key });
    assert.equal(late.status, "superseded");
    assert.equal((await message(late.id)).last_error, "STALE_VERSION");
    await assert.rejects(db.query("update integration_outbox set status='pending' where id=$1", [late.id]), /INTEGRATION_OUTBOX_DELIVERED/);

    // A concurrent enqueue of an older version waits for the newer one and is then superseded.
    const other = randomUUID();
    const a = await suite.connect();
    const b = await suite.connect();
    try {
      await a.query("begin");
      await enqueue({ p_partner: "fleet", p_source_id: other, p_source_version: 5, p_ordering_key: `trip:${other}` }, a);
      let settled = false;
      const waiting = enqueue({ p_partner: "fleet", p_source_id: other, p_source_version: 4, p_ordering_key: `trip:${other}` }, b)
        .finally(() => { settled = true; });
      await new Promise(resolve => setTimeout(resolve, 300));
      assert.equal(settled, false, "the older version waits on the key lock");
      await a.query("commit");
      assert.equal((await waiting).status, "superseded");
    } finally {
      await a.end();
      await b.end();
    }
  });

  await test("messages of one key with the same version go out one at a time, in the order they were queued", async () => {
    // Several in one transaction share a timestamp; only the queue number tells them apart.
    for (let round = 0; round < 6; round++) {
      await drain("workforce");
      const key = `same:${randomUUID()}`;
      const ids = [];
      await db.query("begin");
      for (let i = 0; i < 4; i++) ids.push((await enqueue({ p_ordering_key: key })).id);
      await db.query("commit");
      for (const id of ids) {
        const lease = randomUUID();
        assert.equal((await claim("workforce", lease)).id, id);
        assert.equal(await claim("workforce"), null, "the next one waits");
        await finish(id, lease, "delivered");
      }
    }
    // A transaction that started earlier but queues later still waits behind a message being sent.
    const key = `same:${randomUUID()}`;
    const a = await suite.connect();
    try {
      await a.query("begin");
      await a.query("select now()");
      const first = await enqueue({ p_ordering_key: key });
      const lease = randomUUID();
      assert.equal((await claim("workforce", lease)).id, first.id);
      const second = await enqueue({ p_ordering_key: key }, a);
      await a.query("commit");
      assert.equal(await claim("workforce"), null);
      await finish(first.id, lease, "delivered");
      assert.equal((await claim("workforce")).id, second.id);
      await finish(second.id, (await message(second.id)).lease_id, "delivered");
    } finally {
      await a.end();
    }
  });

  await test("two finishes at once with one lease save one result and both report it", async () => {
    const { id } = await enqueue();
    const lease = randomUUID();
    await claim("workforce", lease);
    const a = await suite.connect();
    const b = await suite.connect();
    try {
      await a.query("begin");
      const first = await finish(id, lease, "delivered", {}, a);
      const waiting = finish(id, lease, "delivered", {}, b);
      await new Promise(resolve => setTimeout(resolve, 200));
      await a.query("commit");
      const second = await waiting;
      assert.deepEqual([first.saved, first.replayed, second.saved, second.replayed, second.status], [true, false, true, true, "delivered"]);
      assert.equal((await attemptsOf(id)).length, 1);
    } finally {
      await a.end();
      await b.end();
    }
  });

  await test("a finish racing the cleanup of its expired lease leaves one attempt", async () => {
    const { id } = await enqueue();
    const lease = randomUUID();
    await claim("workforce", lease);
    await expire(id);
    const a = await suite.connect();
    const b = await suite.connect();
    try {
      await a.query("begin");
      await claim("workforce", randomUUID(), a);
      const late = finish(id, lease, "delivered", {}, b);
      await new Promise(resolve => setTimeout(resolve, 200));
      await a.query("commit");
      assert.equal((await late).saved, false);
      assert.deepEqual((await attemptsOf(id)).map(x => x.outcome), ["unconfirmed"]);
    } finally {
      await a.end();
      await b.end();
    }
    await expire(id);
    await drain("workforce");
  });

  await test("a parked message's audit row says if it is real or a test", async () => {
    for (const mode of ["live", "mock"]) {
      for (const how of ["refused", "expired"]) {
        await drain("facilities", mode);
        const { id } = await enqueue({ p_partner: "facilities", p_delivery_mode: mode });
        const lease = randomUUID();
        await claim("facilities", lease, db, mode);
        if (how === "refused") await finish(id, lease, "rejected", { p_transport: mode === "live" ? "live-test" : "mock-test" });
        else {
          await db.query("update integration_outbox set max_attempts=attempts where id=$1", [id]);
          await expire(id);
          await claim("facilities", randomUUID(), db, mode);
        }
        const audit = await row("select before_data->>'mode' mode from audit_logs where action='integration_message_parked' and entity_id=$1", [id]);
        assert.equal(audit?.mode, mode, how);
      }
    }
  });

  await test("M5: the log refuses free text, unknown codes and unsafe references", async () => {
    const { id } = await enqueue({ p_partner: "workforce" });
    const lease = randomUUID();
    await claim("workforce", lease);
    await assert.rejects(finish(id, lease, "retry", { p_error_code: "Juan not found" }), /check constraint/);
    await assert.rejects(finish(id, lease, "retry", { p_detail: { message: "Juan Dela Cruz" } }), /check constraint/);
    await assert.rejects(finish(id, lease, "retry", { p_detail: { httpStatus: "juan@example.com" } }), /check constraint/);
    const saved = await finish(id, lease, "delivered", { p_partner_reference: "Juan +639170000000", p_detail: { httpStatus: 200 } });
    assert.equal(saved.status, "delivered");
    const logged = await row("select error_code,partner_reference,detail from integration_delivery_attempts where outbox_id=$1", [id]);
    assert.deepEqual(logged, { error_code: "REFERENCE_NOT_SAFE", partner_reference: null, detail: { httpStatus: 200 } });
    assert.equal((await message(id)).partner_reference, null);
  });

  // Parks a new message after one refused attempt. Later messages of the same key then wait behind it.
  const park = async (extra = {}) => {
    const mode = extra.p_delivery_mode ?? "mock";
    const partner = extra.p_partner ?? "workforce";
    await drain(partner, mode);
    const { id } = await enqueue({ ...extra, p_partner: partner });
    const lease = randomUUID();
    assert.equal((await claim(partner, lease, db, mode)).id, id);
    assert.equal((await finish(id, lease, "rejected", { p_error_code: "SCHEMA_REJECTED", p_transport: mode === "live" ? "live-test" : "mock-test" })).status, "dead");
    return id;
  };

  await test("T34: skip is Owner only, retry is Admin or Owner, and nobody else can do either", async () => {
    const id = await park();
    const before = await message(id);
    for (const role of ["manager", "front_desk", "housekeeping", "accounting", "guest"]) {
      for (const action of ["retry", "skip"]) await assert.rejects(review(id, people.users[role], action), /HOTEL_FORBIDDEN/, `${role} ${action}`);
    }
    await assert.rejects(review(id, people.users.admin, "skip"), /HOTEL_FORBIDDEN/);
    await assert.rejects(review(id, null, "skip"), /HOTEL_FORBIDDEN/);
    const former = (await hotelFixture(db, 0)).users.owner;
    await db.query("update user_accounts set active=false, account_status='inactive' where id=$1", [former]);
    for (const action of ["retry", "skip"]) await assert.rejects(review(id, former, action), /HOTEL_FORBIDDEN/, `inactive owner ${action}`);
    const recovering = (await hotelFixture(db, 0)).users.owner;
    const used = await park();
    const key = { p_key: randomUUID() };
    await review(used, recovering, "skip", key);
    await db.query("update user_accounts set recovery_required=true where id=$1", [recovering]);
    for (const action of ["retry", "skip"]) await assert.rejects(review(id, recovering, action), /HOTEL_FORBIDDEN/, `recovering owner ${action}`);
    await assert.rejects(review(used, recovering, "skip", key), /HOTEL_FORBIDDEN/, "a removed user cannot replay an old request");
    await assert.rejects(review(id, people.users.owner, "delete"), /INTEGRATION_OUTBOX_INVALID/);
    await assert.rejects(review(randomUUID(), people.users.owner, "skip"), /INTEGRATION_OUTBOX_NOT_FOUND/);
    assert.deepEqual(await message(id), before);
    assert.equal((await review(id, people.users.admin, "retry")).status, "pending");
  });

  await test("T34: a skipped message is kept, audited, never delivered and never changed again", async () => {
    const id = await park();
    const saved = await review(id, people.users.owner, "skip");
    assert.deepEqual([saved.status, saved.attempts, saved.heldBack], ["skipped", 1, 0]);
    const after = await message(id);
    assert.deepEqual([after.status, after.delivered_at, after.last_error], ["skipped", null, "SCHEMA_REJECTED"]);
    const audit = await row("select user_id,before_data,after_data from audit_logs where action='integration_message_skipped' and entity_id=$1", [id]);
    assert.deepEqual(audit, { user_id: people.users.owner,
      before_data: { status: "dead", partner: "workforce", mode: "mock", eventType: "test.event", attempts: 1, lastError: "SCHEMA_REJECTED" },
      after_data: { status: "skipped", attempts: 1, maxAttempts: 8, heldBack: 0, reason: "Checked with the partner" } });
    for (const action of ["retry", "skip"]) await assert.rejects(review(id, people.users.owner, action), /INTEGRATION_OUTBOX_NOT_PARKED/);
    await assert.rejects(db.query("update integration_outbox set status='pending' where id=$1", [id]), /INTEGRATION_OUTBOX_SKIPPED/);
    await assert.rejects(db.query("update integration_outbox set last_error=null where id=$1", [id]), /INTEGRATION_OUTBOX_SKIPPED/);
    await assert.rejects(db.query("delete from integration_outbox where id=$1", [id]), /INTEGRATION_OUTBOX_IMMUTABLE/);
    const waiting = await enqueue();
    await assert.rejects(db.query("update integration_outbox set status='skipped' where id=$1", [waiting.id]), /INTEGRATION_OUTBOX_NOT_PARKED/);
    assert.equal((await claim("workforce")).id, waiting.id, "the skipped one is never claimed");
    await finish(waiting.id, (await message(waiting.id)).lease_id, "delivered");
  });

  await test("T34: Finance messages cannot be skipped in either mode, but can be retried", async () => {
    for (const mode of ["live", "mock"]) {
      const id = await park({ p_partner: "finance", p_delivery_mode: mode });
      await assert.rejects(review(id, people.users.owner, "skip"), /INTEGRATION_OUTBOX_FINANCE_SKIP_BLOCKED/);
      await assert.rejects(db.query("update integration_outbox set status='skipped' where id=$1", [id]), /integration_outbox_finance_not_skipped/);
      assert.equal((await review(id, people.users.owner, "retry")).status, "pending");
      await drain("finance", mode);
    }
  });

  await test("T34: a repeated request replays its result; changed content or an old screen is refused", async () => {
    const id = await park();
    const key = { p_key: randomUUID() };
    await assert.rejects(review(id, people.users.owner, "retry", { p_expected_attempts: 0 }), /INTEGRATION_OUTBOX_STALE/);
    await assert.rejects(review(id, people.users.owner, "retry", { p_key: null }), /IDEMPOTENCY_REQUIRED/);
    const first = await review(id, people.users.owner, "retry", key);
    assert.deepEqual(await review(id, people.users.owner, "retry", key), first);
    for (const [actor, action, extra] of [["owner", "retry", { p_reason: "Another reason" }], ["owner", "retry", { p_expected_attempts: 2 }], ["owner", "skip", {}], ["admin", "retry", {}]]) {
      await assert.rejects(review(id, people.users[actor], action, { ...key, ...extra }), /IDEMPOTENCY_CONFLICT/);
    }
    assert.equal(await audited("integration_message_requeued", id), 1);
    // The message fails and parks again: the first screen no longer matches.
    const lease = randomUUID();
    await claim("workforce", lease);
    await finish(id, lease, "rejected", { p_error_code: "SCHEMA_REJECTED" });
    await assert.rejects(review(id, people.users.owner, "skip"), /INTEGRATION_OUTBOX_STALE/);
    assert.equal((await message(id)).status, "dead");
    assert.deepEqual(await review(id, people.users.owner, "retry", key), first, "an old replay changes nothing");
    assert.equal((await message(id)).status, "dead");

    // A double click: both requests run at once and make one change.
    const both = { p_key: randomUUID(), p_expected_attempts: 2 };
    const a = await suite.connect();
    const b = await suite.connect();
    try {
      const [one, two] = await Promise.all([review(id, people.users.owner, "skip", both, a), review(id, people.users.owner, "skip", both, b)]);
      assert.deepEqual(one, two);
      assert.equal(await audited("integration_message_skipped", id), 1);
    } finally {
      await a.end();
      await b.end();
    }
  });

  await test("T34: concurrent retry and skip have exactly one winner", async () => {
    for (const [first, second] of [["retry", "skip"], ["skip", "retry"]]) {
      const id = await park();
      const a = await suite.connect();
      const b = await suite.connect();
      try {
        await a.query("begin");
        const won = await review(id, people.users.owner, first, {}, a);
        let settled = false;
        const lost = review(id, people.users.owner, second, {}, b).then(() => "won", error => error.message).finally(() => { settled = true; });
        await new Promise(resolve => setTimeout(resolve, 300));
        assert.equal(settled, false, "the second action waits for the row");
        await a.query("commit");
        assert.match(await lost, /INTEGRATION_OUTBOX_NOT_PARKED/);
        assert.equal((await message(id)).status, won.status);
        assert.equal(await audited("integration_message_requeued", id) + await audited("integration_message_skipped", id), 1);
      } finally {
        await a.end();
        await b.end();
      }
    }
  });

  await test("T34: without an audit row nothing changes", async () => {
    const id = await park();
    const before = await message(id);
    await db.query("alter table audit_logs add constraint t34_block_audit check (action not in ('integration_message_requeued','integration_message_skipped')) not valid");
    try {
      for (const action of ["retry", "skip"]) {
        const key = randomUUID();
        await assert.rejects(review(id, people.users.owner, action, { p_key: key }), /t34_block_audit/);
        assert.deepEqual(await message(id), before);
        assert.equal(await row("select 1 x from hotel_operation_requests where id=$1", [key]), undefined);
      }
    } finally {
      await db.query("alter table audit_logs drop constraint t34_block_audit");
    }
    assert.equal((await review(id, people.users.owner, "skip")).status, "skipped");
  });

  await test("T34: a skip releases only the next message of its key; a late older version is still superseded", async () => {
    const key = `skip:${randomUUID()}`;
    const add = (version, extra = {}) => enqueue({ p_ordering_key: key, p_source_version: version, ...extra });
    const id = await park({ p_ordering_key: key, p_source_version: 3 });
    const v4 = await add(4);
    const v5 = await add(5);
    await add(6, { p_delivery_mode: "live" });
    await add(6, { p_partner: "facilities" });
    assert.equal(await claim("workforce"), null, "both wait behind the parked message");
    assert.equal((await review(id, people.users.owner, "skip")).heldBack, 2, "same partner and mode only");
    const lease = randomUUID();
    assert.equal((await claim("workforce", lease)).id, v4.id);
    assert.equal(await claim("workforce"), null, "version 5 waits for version 4");
    await finish(v4.id, lease, "delivered");
    assert.equal((await claim("workforce")).id, v5.id);

    const lone = `skip:${randomUUID()}`;
    const last = await park({ p_partner: "restaurant", p_ordering_key: lone, p_source_version: 3 });
    await review(last, people.users.owner, "skip");
    assert.equal((await enqueue({ p_partner: "restaurant", p_ordering_key: lone, p_source_version: 2 })).status, "superseded");
    assert.equal((await enqueue({ p_partner: "restaurant", p_ordering_key: lone, p_source_version: 4 })).status, "pending");
    await drain("facilities");
    await drain("restaurant");
    await drain("workforce", "live");
  });

  await test("T34: a retry puts the parked message ahead of the later ones", async () => {
    const key = `retry:${randomUUID()}`;
    const id = await park({ p_partner: "facilities", p_ordering_key: key, p_source_version: 1 });
    const v2 = await enqueue({ p_partner: "facilities", p_ordering_key: key, p_source_version: 2 });
    assert.equal((await review(id, people.users.admin, "retry")).heldBack, 1);
    const lease = randomUUID();
    assert.equal((await claim("facilities", lease)).id, id);
    assert.equal(await claim("facilities"), null);
    await finish(id, lease, "delivered");
    assert.equal((await claim("facilities")).id, v2.id);
  });

  await test("T34: a retry near the ceiling stops at 100 tries", async () => {
    for (const [attempts, max] of [[96, 99], [98, 100], [99, 100]]) {
      const id = await park();
      await db.query("update integration_outbox set attempts=$2, max_attempts=100 where id=$1", [id, attempts]);
      assert.equal((await review(id, people.users.owner, "retry", { p_expected_attempts: attempts })).maxAttempts, max);
    }
    const id = await park();
    await db.query("update integration_outbox set attempts=100, max_attempts=100 where id=$1", [id]);
    await assert.rejects(review(id, people.users.owner, "retry", { p_expected_attempts: 100 }), /INTEGRATION_OUTBOX_ATTEMPT_LIMIT/);
  });

  await test("T34: a late older version is superseded while the newer one is parked", async () => {
    const key = `parked:${randomUUID()}`;
    await park({ p_ordering_key: key, p_source_version: 5 });
    assert.equal((await enqueue({ p_ordering_key: key, p_source_version: 4 })).status, "superseded");
  });

  await test("T34: the history is the saved attempts only, newest first, up to 20", async () => {
    const id = await park();
    for (let attempt = 2; attempt <= 22; attempt++) {
      await review(id, people.users.owner, "retry", { p_expected_attempts: attempt - 1 });
      const lease = randomUUID();
      assert.equal((await claim("workforce", lease)).id, id);
      await finish(id, lease, "rejected", { p_error_code: "SCHEMA_REJECTED" });
    }
    const parked = (await call("integration_outbox_overview", { p_mode: "mock" })).parked.find(item => item.id === id);
    assert.equal(parked.attempts, 22);
    assert.deepEqual(parked.history.map(entry => entry.attempt), Array.from({ length: 20 }, (_, i) => 22 - i));
  });

  await test("T34: the overview keeps real and test messages apart and returns no payload", async () => {
    const overview = mode => call("integration_outbox_overview", { p_mode: mode });
    const partnerIn = (view, partner) => view.partners.find(item => item.partner === partner)?.counts ?? {};
    await enqueue({ p_partner: "inventory", p_delivery_mode: "live", p_event_type: "test.real" });
    const liveBefore = await overview("live");
    const mockBefore = await overview("mock");
    const key = `overview:${randomUUID()}`;
    const source = randomUUID();
    const id = await park({ p_partner: "inventory", p_ordering_key: key, p_source_id: source, p_payload: { secretNote: "do-not-show" } });
    await enqueue({ p_partner: "inventory", p_ordering_key: key, p_source_version: 2 });
    const mock = await overview("mock");
    assert.deepEqual(await overview("live"), liveBefore, "test messages never show with the real ones");
    assert.equal(liveBefore.partners.find(item => item.partner === "inventory").last.eventType, "test.real");
    assert.equal(partnerIn(mock, "inventory").dead, (partnerIn(mockBefore, "inventory").dead ?? 0) + 1);
    assert.equal(mock.partners.find(item => item.partner === "inventory").last.status, "pending");
    const parked = mock.parked.find(item => item.id === id);
    const { finishedAt } = parked.history[0];
    assert.ok(finishedAt && parked.parkedAt);
    assert.deepEqual(parked, { id, eventId: (await message(id)).event_id, partner: "inventory", eventType: "test.event",
      source: { table: "test_sources", id: source, version: 1 }, attempts: 1, maxAttempts: 8, lastError: "SCHEMA_REJECTED",
      parkedAt: parked.parkedAt, heldBack: 1, history: [{ attempt: 1, outcome: "rejected", errorCode: "SCHEMA_REJECTED", finishedAt }] });
    assert.doesNotMatch(JSON.stringify(mock), /payload|do-not-show/);
    await assert.rejects(overview("all"), /INTEGRATION_OUTBOX_INVALID/);
    await review(id, people.users.owner, "skip");
    assert.equal(partnerIn(await overview("mock"), "inventory").skipped, (partnerIn(mockBefore, "inventory").skipped ?? 0) + 1);
    await drain("inventory");
    await drain("inventory", "live");
  });

  // A refund request, drawer close and day close each fire one finance_handoffs producer trigger.
  const f = await hotelFixture(db, 0);
  const refundSetup = async () => {
    const reservation = (await db.query(`insert into reservations(guest_id,user_id,guest_name,room_type,check_in,check_out,status,total,identity_status)
      values($1,$2,'Refund guest',$3,hotel_today()+20,hotel_today()+22,'confirmed',10000,'verified') returning id`, [f.guest, f.users.guest, f.type])).rows[0].id;
    const invoice = (await db.query("insert into invoices(reservation_id,guest_name,amount,paid,balance,status) values($1,'Refund guest',10000,0,10000,'unpaid') returning id", [reservation])).rows[0].id;
    await db.query("insert into payments(invoice_id,reservation_id,amount,method,purpose,status) values($1,$2,5000,'manual_gcash','reservation_deposit','paid')", [invoice, reservation]);
    await db.query("select sync_invoice_financials($1)", [invoice]);
    return reservation;
  };
  const producers = {
    refund_request: {
      setup: refundSetup,
      act: reservation => rpc(db, "cancel_reservation", { p_reservation_id: reservation, p_actor_user_id: f.users.guest, p_reason: "Guest cancelled" }),
      unchanged: async reservation => (await row("select status from reservations where id=$1", [reservation])).status === "confirmed"
        && !(await row("select 1 x from refund_requests where reservation_id=$1", [reservation])),
    },
    cash_shift: {
      // The hotel allows one open drawer: close any left from an earlier run first.
      setup: async () => {
        await db.query("update cash_shifts set status='closed',closed_at=now(),expected_cash=0,actual_cash=0,variance=0 where status='open'");
        const cashier = (await hotelFixture(db, 0)).users.front_desk;
        return (await row("insert into cash_shifts(staff_user_id,opening_amount,status,opened_at) values($1,0,'open',now()) returning id", [cashier])).id;
      },
      act: shift => db.query("update cash_shifts set status='closed',closed_at=now(),expected_cash=0,actual_cash=0,variance=0 where id=$1", [shift]),
      unchanged: async shift => (await row("select status from cash_shifts where id=$1", [shift])).status === "open",
    },
    operating_day: {
      setup: async () => (await row("select (hotel_today()+400+(random()*300)::int)::text d")).d,
      act: day => db.query("insert into hotel_night_audits(business_date,snapshot,closed_by,idempotency_key) values($1,'{\"netReceipts\":1,\"roomAccrual\":0}',$2,gen_random_uuid())", [day, people.users.manager]),
      unchanged: async day => !(await row("select 1 x from hotel_night_audits where business_date=$1", [day])),
    },
  };

  await test("every Finance producer rolls back when its outbox message cannot be saved", async () => {
    for (const [kind, producer] of Object.entries(producers)) {
      const subject = await producer.setup();
      await db.query("begin");
      try {
        await db.query("alter table integration_outbox add constraint t31_block_finance check (source_table <> 'finance_handoffs') not valid");
        await db.query("savepoint attempt");
        await assert.rejects(producer.act(subject), /t31_block_finance/, kind);
        await db.query("rollback to savepoint attempt");
        assert.ok(await producer.unchanged(subject), `${kind} left no partial effect`);
      } finally {
        await db.query("rollback");
      }
      assert.ok(await producer.unchanged(subject), `${kind} still untouched after rollback`);
    }
  });

  await test("every Finance producer queues exactly one real Finance message", async () => {
    for (const [kind, producer] of Object.entries(producers)) {
      const subject = await producer.setup();
      await producer.act(subject);
      const sourceId = kind === "refund_request"
        ? (await row("select id::text from refund_requests where reservation_id=$1", [subject])).id
        : String(subject);
      const handoff = await row("select * from finance_handoffs where kind=$1 and source_id=$2", [kind, sourceId]);
      assert.ok(handoff, `${kind} handoff`);
      const queued = (await db.query("select * from integration_outbox where source_table='finance_handoffs' and source_id=$1", [handoff.id])).rows;
      assert.equal(queued.length, 1, kind);
      assert.deepEqual([queued[0].partner, queued[0].delivery_mode, queued[0].event_type, queued[0].status],
        ["finance", "live", `finance_handoff.${kind}`, "pending"]);
      assert.equal(queued[0].payload.amountMinor, Number(handoff.amount_centavos));
    }
    assert.equal(await claim("finance", randomUUID(), db, "mock"), null, "a mock worker never takes a real Finance message");
  });

  // A real refund handoff with its waiting Finance message.
  const refundMessage = async () => {
    await drain("finance", "live");
    const reservation = await refundSetup();
    await producers.refund_request.act(reservation);
    const refund = await row("select id::text,status,reference from refund_requests where reservation_id=$1", [reservation]);
    const handoff = await row("select id from finance_handoffs where kind='refund_request' and source_id=$1", [refund.id]);
    const { id } = await row("select id from integration_outbox where source_table='finance_handoffs' and source_id=$1", [handoff.id]);
    return { id, handoff: handoff.id, refund: refund.id };
  };
  const answer = (handoff, status, client = db) => call("finance_record_handoff_outcome", {
    p_handoff_id: handoff, p_status: status, p_reference: "PAYOUT-1", p_note: "Checked by the Owner", p_idempotency_key: randomUUID(),
    p_actor: people.users.owner, p_channel: "owner",
  }, client);
  const claimLive = (lease = randomUUID(), client = db) => claim("finance", lease, client, "live");
  const live = { p_transport: "live-test" };
  const refundStatus = async refund => (await row("select status from refund_requests where id=$1", [refund])).status;

  await test("a refund paid while its message waits, is retrying or is parked is never sent", async () => {
    for (const state of ["pending", "failed", "dead"]) {
      const m = await refundMessage();
      if (state !== "pending") {
        const lease = randomUUID();
        assert.equal((await claimLive(lease)).id, m.id);
        await finish(m.id, lease, state === "dead" ? "rejected" : "uncertain", live);
        await due(m.id);
      }
      assert.equal((await message(m.id)).status, state);
      await answer(m.handoff, "paid");
      assert.equal(await refundStatus(m.refund), "processed");
      assert.equal((await message(m.id)).status, "withdrawn", state);
      assert.equal(await claimLive(), null, "nothing is left to send");
      assert.equal(await audited("integration_message_withdrawn", m.id), 1);
      const log = await row("select user_id,before_data,after_data from audit_logs where action='integration_message_withdrawn' and entity_id=$1", [m.id]);
      assert.deepEqual([log.user_id, log.before_data.status, log.before_data.attempts, log.after_data.handoffStatus],
        [people.users.owner, state, state === "pending" ? 0 : 1, "paid"]);
      await assert.rejects(review(m.id, people.users.owner, "retry"), /INTEGRATION_OUTBOX_NOT_PARKED/);
      await assert.rejects(db.query("update integration_outbox set status='pending' where id=$1", [m.id]), /INTEGRATION_OUTBOX_WITHDRAWN/);
    }
  });

  await test("a refund the hotel paid directly, and an accepted or rejected record, are never sent", async () => {
    const paid = await refundMessage();
    await db.query("select * from process_refund($1,$2,'PAYOUT-2','noncash',null)", [paid.refund, people.users.owner]);
    assert.equal((await row("select decided_via from finance_handoffs where id=$1", [paid.handoff])).decided_via, "hotel_refund");
    assert.equal((await message(paid.id)).status, "withdrawn");
    for (const status of ["accepted", "rejected"]) {
      const m = await refundMessage();
      await answer(m.handoff, status);
      assert.equal((await message(m.id)).status, "withdrawn", status);
      assert.equal(await claimLive(), null);
    }
  });

  await test("a refund cannot be paid while its message is being sent; afterwards it is not sent again", async () => {
    const sent = await refundMessage();
    const lease = randomUUID();
    assert.equal((await claimLive(lease)).id, sent.id);
    await assert.rejects(answer(sent.handoff, "paid"), /FINANCE_HANDOFF_SENDING/);
    assert.equal(await refundStatus(sent.refund), "pending");
    await finish(sent.id, lease, "delivered", live);
    await answer(sent.handoff, "paid");
    assert.equal((await message(sent.id)).status, "delivered");

    // The worker died: once its lease ends the payout goes through and the claim withdraws the message.
    const lost = await refundMessage();
    assert.equal((await claimLive()).id, lost.id);
    await expire(lost.id);
    await answer(lost.handoff, "paid");
    assert.equal(await claimLive(), null);
    assert.equal((await message(lost.id)).status, "withdrawn");
    assert.deepEqual((await attemptsOf(lost.id)).map(a => a.outcome), ["unconfirmed"]);

    // Finance answers before the send is confirmed, and the send is then reported as failed.
    const early = await refundMessage();
    const earlyLease = randomUUID();
    assert.equal((await claimLive(earlyLease)).id, early.id);
    await answer(early.handoff, "accepted");
    assert.equal((await message(early.id)).status, "delivering");
    await finish(early.id, earlyLease, "uncertain", live);
    await due(early.id);
    assert.equal(await claimLive(), null);
    assert.equal((await message(early.id)).status, "withdrawn");
  });

  await test("a payout and a claim at the same moment have one winner", async () => {
    const other = await suite.connect();
    try {
      const paidFirst = await refundMessage();
      await other.query("begin");
      await answer(paidFirst.handoff, "paid", other);
      assert.equal(await claimLive(), null, "an unfinished payout already holds the message");
      await other.query("commit");
      assert.equal(await claimLive(), null);
      assert.equal((await message(paidFirst.id)).status, "withdrawn");

      const claimedFirst = await refundMessage();
      const lease = randomUUID();
      await other.query("begin");
      assert.equal((await claimLive(lease, other)).id, claimedFirst.id);
      const payout = answer(claimedFirst.handoff, "paid").then(() => "paid", error => error.message);
      for (let i = 0; ; i++) {
        const waiting = (await other.query("select count(*)::int n from pg_locks where not granted")).rows[0].n;
        if (waiting) break;
        assert.ok(i < 200, "the payout waits for the claim");
        await new Promise(resolve => setTimeout(resolve, 25));
      }
      await other.query("commit");
      assert.match(await payout, /FINANCE_HANDOFF_SENDING/);
      assert.equal(await refundStatus(claimedFirst.refund), "pending");
      await finish(claimedFirst.id, lease, "delivered", live);
    } finally {
      await other.end();
    }
  });

  await test("roles: browsers get nothing; service_role reads tables and calls the functions only", async () => {
    for (const role of ["anon", "authenticated"]) {
      for (const table of ["integration_outbox", "integration_delivery_attempts"]) {
        assert.equal((await row("select has_table_privilege($1,$2,'select') allowed", [role, `public.${table}`])).allowed, false);
      }
    }
    for (const table of ["integration_outbox", "integration_delivery_attempts"]) {
      for (const privilege of ["insert", "update", "delete", "truncate"]) {
        assert.equal((await row("select has_table_privilege('service_role',$1,$2) allowed", [`public.${table}`, privilege])).allowed, false);
      }
    }
    assert.equal((await row("select has_table_privilege('service_role','public.integration_outbox','select') allowed")).allowed, true);
    const open = await db.query(`select p.proname from pg_proc p where p.pronamespace='public'::regnamespace and p.proname like 'integration_%'
      and (has_function_privilege('anon',p.oid,'execute') or has_function_privilege('authenticated',p.oid,'execute')
        or not has_function_privilege('service_role',p.oid,'execute'))`);
    assert.deepEqual(open.rows, []);
    assert.equal((await row("select count(*)::int n from pg_proc where proname='integration_outbox_requeue'")).n, 0, "no retry without a request key");
    assert.deepEqual((await db.query("select relname from pg_class where relname in ('integration_outbox','integration_delivery_attempts') and not relrowsecurity")).rows, []);
    const definers = await db.query(`select p.proname from pg_proc p where p.pronamespace='public'::regnamespace and p.proname like 'integration_%'
      and not coalesce(p.proconfig::text,'') like '%search_path=public%'`);
    assert.deepEqual(definers.rows, []);
    const client = await suite.connect();
    try {
      await client.query("set role service_role");
      assert.equal((await enqueue({ p_partner: "workforce" }, client)).status, "pending");
      await assert.rejects(client.query("insert into integration_outbox(partner,event_type,source_table,source_id,occurred_at,payload) values('workforce','test.event','x','y',now(),'{}')"), /permission denied/);
      await assert.rejects(client.query("update integration_outbox set status='skipped'"), /permission denied/);
      assert.ok((await call("integration_outbox_overview", { p_mode: "live" }, client)).partners);
      await assert.rejects(review(randomUUID(), people.users.owner, "skip", {}, client), /INTEGRATION_OUTBOX_NOT_FOUND/);
      await client.query("reset role; set role authenticated");
      await assert.rejects(review(randomUUID(), people.users.owner, "skip", {}, client), /permission denied/);
      await assert.rejects(call("integration_outbox_overview", { p_mode: "live" }, client), /permission denied/);
      await assert.rejects(enqueue({ p_partner: "workforce" }, client), /permission denied/);
    } finally {
      await client.end();
    }
  });
} catch (error) {
  failed = true;
  console.log(`::error title=Integration outbox database test::setup failed: ${error.message.replaceAll("\n", " ")}`);
} finally {
  await suite.close();
}
if (failed) process.exit(1);
