// Shared integration outbox (plan Task 31) on a disposable loopback clone, after backend-remediation-db-test.mjs.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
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
    console.log(`::error title=Integration outbox database test::${detail}`);
    console.log(error.stack);
  }
};

// Each test uses its own partner/source so queued rows from other tests never interfere.
const enqueue = (extra = {}, client = db) => call("integration_outbox_enqueue", {
  p_partner: "workforce", p_event_type: "test.event", p_schema_version: 1,
  p_source_table: "test_sources", p_source_id: randomUUID(), p_source_version: 1,
  p_occurred_at: "2026-12-21T01:00:00+08:00", p_payload: { amountMinor: 100 },
  p_ordering_key: null, p_event_id: null, ...extra,
}, client);
const claim = (partner, lease = randomUUID(), client = db, limit = 10) =>
  call("integration_outbox_claim", { p_partner: partner, p_lease: lease, p_limit: limit, p_lease_seconds: 60 }, client);
const finish = (id, lease, outcome, extra = {}) => call("integration_outbox_finish", {
  p_id: id, p_lease: lease, p_transport: "mock-test", p_outcome: outcome,
  p_error_code: outcome === "delivered" ? null : "PARTNER_UNAVAILABLE", p_partner_reference: null,
  p_retry_after_seconds: 30, p_detail: {}, p_duration_ms: 5, ...extra,
});
const message = id => row("select * from integration_outbox where id=$1", [id]);
const due = id => db.query("update integration_outbox set next_attempt_at=now() - interval '1 second' where id=$1", [id]);
const drain = async partner => { for (const m of await claim(partner)) { const l = (await message(m.id)).lease_id; await finish(m.id, l, "delivered"); } };

try {
  const people = await hotelFixture(db, 0);

  await test("enqueue is idempotent per source event and conflicts on changed content", async () => {
    const source = randomUUID();
    const first = await enqueue({ p_source_id: source });
    const again = await enqueue({ p_source_id: source });
    assert.equal(first.replayed, false);
    assert.deepEqual({ ...again, replayed: false }, first);
    await assert.rejects(enqueue({ p_source_id: source, p_payload: { amountMinor: 1 } }), /INTEGRATION_OUTBOX_CONFLICT/);
    await assert.rejects(enqueue({ p_event_id: first.eventId }), /INTEGRATION_OUTBOX_CONFLICT/);
    const v2 = await enqueue({ p_source_id: source, p_source_version: 2 });
    assert.notEqual(v2.id, first.id, "a new source version is a new message");
    await assert.rejects(enqueue({ p_partner: "bank" }), /check constraint/);
  });

  await test("claim, retry with backoff, park at the attempt limit and log each attempt", async () => {
    await drain("workforce");
    const { id } = await enqueue();
    await db.query("update integration_outbox set max_attempts=2 where id=$1", [id]);
    const lease = randomUUID();
    const [claimed] = await claim("workforce", lease);
    assert.equal(claimed.id, id);
    assert.equal(claimed.attempt, 1);
    assert.equal((await message(id)).status, "delivering");
    assert.equal((await finish(id, lease, "retry")).status, "failed");
    const waiting = await message(id);
    assert.ok(new Date(waiting.next_attempt_at) > new Date(Date.now() + 20_000), "backoff respected");
    assert.deepEqual(await claim("workforce"), [], "not due yet");
    await due(id);
    const lease2 = randomUUID();
    assert.equal((await claim("workforce", lease2))[0].attempt, 2);
    assert.equal((await finish(id, lease2, "retry")).status, "dead");
    await due(id);
    assert.deepEqual(await claim("workforce"), [], "dead is never claimed");
    const log = (await db.query("select attempt,outcome,resulting_status,error_code from integration_delivery_attempts where outbox_id=$1 order by attempt", [id])).rows;
    assert.deepEqual(log, [
      { attempt: 1, outcome: "retry", resulting_status: "failed", error_code: "PARTNER_UNAVAILABLE" },
      { attempt: 2, outcome: "retry", resulting_status: "dead", error_code: "PARTNER_UNAVAILABLE" },
    ]);
    assert.ok(await row("select 1 from audit_logs where action='integration_message_parked' and entity_id=$1", [id]));
  });

  await test("a permanent refusal parks at once; a stale lease cannot finish; delivered is final", async () => {
    await drain("workforce");
    const refused = await enqueue();
    const lease = randomUUID();
    await claim("workforce", lease);
    assert.deepEqual((await finish(refused.id, randomUUID(), "delivered")).saved, false, "wrong lease");
    assert.equal((await finish(refused.id, lease, "rejected", { p_error_code: "SCHEMA_REJECTED" })).status, "dead");
    const ok = await enqueue();
    const lease2 = randomUUID();
    await claim("workforce", lease2);
    assert.equal((await finish(ok.id, lease2, "delivered", { p_partner_reference: "WF-1" })).status, "delivered");
    assert.equal((await finish(ok.id, lease2, "delivered")).saved, false, "finishing twice is ignored");
    await assert.rejects(db.query("update integration_outbox set status='pending' where id=$1", [ok.id]), /INTEGRATION_OUTBOX_DELIVERED/);
    await assert.rejects(db.query("update integration_outbox set payload='{}' where id=$1", [ok.id]), /INTEGRATION_OUTBOX_IMMUTABLE/);
    await assert.rejects(db.query("delete from integration_delivery_attempts where outbox_id=$1", [ok.id]), /INTEGRATION_DELIVERY_LOG_IMMUTABLE/);
  });

  await test("an abandoned lease is logged as unconfirmed and claimed again with the same event ID", async () => {
    await drain("restaurant");
    const { id, eventId } = await enqueue({ p_partner: "restaurant" });
    await claim("restaurant");
    await db.query("update integration_outbox set lease_until=now() - interval '1 second' where id=$1", [id]);
    const [again] = await claim("restaurant");
    assert.equal(again.eventId, eventId);
    assert.equal(again.attempt, 2);
    const log = await row("select outcome,error_code,attempt from integration_delivery_attempts where outbox_id=$1", [id]);
    assert.deepEqual(log, { outcome: "unconfirmed", error_code: "DELIVERY_UNCONFIRMED", attempt: 1 });
  });

  await test("messages sharing an ordering key are released one at a time in version order", async () => {
    await drain("fleet");
    const source = randomUUID();
    const key = `trip:${source}`;
    const second = await enqueue({ p_partner: "fleet", p_source_id: source, p_source_version: 2, p_ordering_key: key });
    const first = await enqueue({ p_partner: "fleet", p_source_id: source, p_source_version: 1, p_ordering_key: key });
    const lease = randomUUID();
    assert.deepEqual((await claim("fleet", lease)).map(m => m.id), [first.id]);
    assert.deepEqual(await claim("fleet"), [], "the later version waits while the first is delivering");
    await finish(first.id, lease, "delivered");
    assert.deepEqual((await claim("fleet")).map(m => m.id), [second.id]);
  });

  await test("two concurrent workers never claim the same message", async () => {
    await drain("facilities");
    const ids = [];
    for (let i = 0; i < 6; i++) ids.push((await enqueue({ p_partner: "facilities" })).id);
    const a = await suite.connect();
    const b = await suite.connect();
    try {
      await a.query("begin");
      await b.query("begin");
      const first = await claim("facilities", randomUUID(), a, 3);
      const second = await claim("facilities", randomUUID(), b, 6);
      await a.query("commit");
      await b.query("commit");
      const all = [...first, ...second].map(m => m.id);
      assert.equal(first.length, 3);
      assert.equal(new Set(all).size, all.length, "no message claimed twice");
      assert.deepEqual([...all].sort(), [...ids].sort());
    } finally {
      await a.end();
      await b.end();
    }
  });

  await test("only an active Admin or Owner can requeue a parked message, with a reason", async () => {
    await drain("inventory");
    const { id } = await enqueue({ p_partner: "inventory" });
    const lease = randomUUID();
    await claim("inventory", lease);
    await finish(id, lease, "rejected", { p_error_code: "MAPPING_MISSING" });
    const requeue = (actor, reason = "Mapping fixed") => call("integration_outbox_requeue", { p_id: id, p_actor: actor, p_reason: reason, p_extra_attempts: 2 });
    await assert.rejects(requeue(people.users.manager), /HOTEL_FORBIDDEN/);
    await assert.rejects(requeue(people.users.owner, " "), /INTEGRATION_REQUEUE_REASON_REQUIRED/);
    const result = await requeue(people.users.owner);
    assert.equal(result.status, "pending");
    assert.equal(result.maxAttempts, 3);
    await assert.rejects(requeue(people.users.owner), /INTEGRATION_OUTBOX_NOT_PARKED/);
    assert.equal((await claim("inventory"))[0].attempt, 2);
    assert.ok(await row("select 1 from audit_logs where action='integration_message_requeued' and entity_id=$1 and user_id=$2", [id, people.users.owner]));
  });

  await test("each new Finance handoff also queues one Finance message", async () => {
    const source = randomUUID();
    const handoff = await row(`insert into finance_handoffs(kind,source_id,business_date,amount_centavos,payload)
      values('cash_shift',$1,hotel_today(),12345,'{"location":"front_desk"}') returning *`, [source]);
    const queued = (await db.query("select * from integration_outbox where source_table='finance_handoffs' and source_id=$1", [handoff.id])).rows;
    assert.equal(queued.length, 1);
    assert.equal(queued[0].partner, "finance");
    assert.equal(queued[0].event_type, "finance_handoff.cash_shift");
    assert.equal(queued[0].status, "pending");
    assert.deepEqual(queued[0].payload, { handoffId: handoff.id, kind: "cash_shift", sourceId: source,
      businessDate: queued[0].payload.businessDate, amountMinor: 12345, currency: "PHP", details: { location: "front_desk" } });
    await db.query(`insert into finance_handoffs(kind,source_id,business_date,amount_centavos)
      values('cash_shift',$1,hotel_today(),1) on conflict (kind,source_id) do nothing`, [source]);
    assert.equal((await row("select count(*)::int n from integration_outbox where source_table='finance_handoffs' and source_id=$1", [handoff.id])).n, 1);
  });

  await test("outbox tables and functions are closed to browser roles", async () => {
    for (const role of ["anon", "authenticated"]) {
      for (const table of ["integration_outbox", "integration_delivery_attempts"]) {
        assert.equal((await row("select has_table_privilege($1,$2,'select') allowed", [role, `public.${table}`])).allowed, false);
      }
    }
    assert.equal((await row("select has_table_privilege('service_role','public.integration_outbox','insert') allowed")).allowed, false);
    const open = await db.query(`select p.proname from pg_proc p where p.pronamespace='public'::regnamespace and p.proname like 'integration_%'
      and (has_function_privilege('anon',p.oid,'execute') or has_function_privilege('authenticated',p.oid,'execute')
        or not has_function_privilege('service_role',p.oid,'execute'))`);
    assert.deepEqual(open.rows, []);
    const definers = await db.query(`select p.proname from pg_proc p where p.pronamespace='public'::regnamespace and p.proname like 'integration_%'
      and p.prosecdef and not coalesce(p.proconfig::text,'') like '%search_path=public%'`);
    assert.deepEqual(definers.rows, []);
  });
} catch (error) {
  failed = true;
  console.log(`::error title=Integration outbox database test::setup failed: ${error.message.replaceAll("\n", " ")}`);
} finally {
  await suite.close();
}
if (failed) process.exit(1);
