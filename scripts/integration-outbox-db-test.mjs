// Shared integration outbox (plan Task 31) on a disposable loopback clone, after backend-remediation-db-test.mjs.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { hotelFixture, hotelTestDatabase, rpc } from "./hotel-db-test-helpers.mjs";

const suite = await hotelTestDatabase();
const { db } = suite;
const row = async (sql, args = [], client = db) => (await client.query(sql, args)).rows[0];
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

  await test("enqueue is idempotent per source event and conflicts on changed content or mode", async () => {
    const source = randomUUID();
    const first = await enqueue({ p_source_id: source });
    const again = await enqueue({ p_source_id: source });
    assert.equal(first.replayed, false);
    assert.deepEqual({ ...again, replayed: false }, first);
    await assert.rejects(enqueue({ p_source_id: source, p_payload: { amountMinor: 1 } }), /INTEGRATION_OUTBOX_CONFLICT/);
    await assert.rejects(enqueue({ p_source_id: source, p_delivery_mode: "live" }), /INTEGRATION_OUTBOX_CONFLICT/);
    await assert.rejects(enqueue({ p_event_id: first.eventId }), /INTEGRATION_OUTBOX_CONFLICT/);
    assert.notEqual((await enqueue({ p_source_id: source, p_source_version: 2 })).id, first.id, "a new source version is a new message");
    await assert.rejects(enqueue({ p_partner: "bank" }), /check constraint/);
    await drain("workforce");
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

  await test("M3/M2: final expiry parks with an audit; requeue needs Admin/Owner, a reason and headroom", async () => {
    const { id } = await enqueue({ p_partner: "inventory" });
    await db.query("update integration_outbox set max_attempts=1 where id=$1", [id]);
    await claim("inventory");
    await expire(id);
    assert.equal(await claim("inventory"), null);
    assert.equal((await message(id)).status, "dead");
    assert.equal(await audited("integration_message_parked", id), 1);
    const requeue = (actor, reason = "Mapping fixed") => call("integration_outbox_requeue", { p_id: id, p_actor: actor, p_reason: reason, p_extra_attempts: 2 });
    await assert.rejects(requeue(people.users.manager), /HOTEL_FORBIDDEN/);
    await assert.rejects(requeue(people.users.owner, " "), /INTEGRATION_REQUEUE_REASON_REQUIRED/);
    assert.deepEqual(await requeue(people.users.owner), { id, status: "pending", maxAttempts: 3 });
    await assert.rejects(requeue(people.users.owner), /INTEGRATION_OUTBOX_NOT_PARKED/);
    assert.equal((await claim("inventory")).attempt, 2);
    assert.equal(await audited("integration_message_requeued", id), 1);

    const capped = await enqueue({ p_partner: "inventory" });
    await db.query("update integration_outbox set status='dead', attempts=100, max_attempts=100 where id=$1", [capped.id]);
    await assert.rejects(call("integration_outbox_requeue", { p_id: capped.id, p_actor: people.users.owner, p_reason: "Again", p_extra_attempts: 3 }), /INTEGRATION_OUTBOX_ATTEMPT_LIMIT/);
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
      act: day => db.query("insert into hotel_night_audits(business_date,snapshot,closed_by,idempotency_key) values($1,'{\"netReceipts\":1}',$2,gen_random_uuid())", [day, people.users.manager]),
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

  await test("roles: browsers get nothing; service_role reads tables and calls the functions only", async () => {
    for (const role of ["anon", "authenticated"]) {
      for (const table of ["integration_outbox", "integration_delivery_attempts"]) {
        assert.equal((await row("select has_table_privilege($1,$2,'select') allowed", [role, `public.${table}`])).allowed, false);
      }
    }
    for (const privilege of ["insert", "update", "delete"]) {
      assert.equal((await row("select has_table_privilege('service_role','public.integration_outbox',$1) allowed", [privilege])).allowed, false);
    }
    assert.equal((await row("select has_table_privilege('service_role','public.integration_outbox','select') allowed")).allowed, true);
    const open = await db.query(`select p.proname from pg_proc p where p.pronamespace='public'::regnamespace and p.proname like 'integration_%'
      and (has_function_privilege('anon',p.oid,'execute') or has_function_privilege('authenticated',p.oid,'execute')
        or not has_function_privilege('service_role',p.oid,'execute'))`);
    assert.deepEqual(open.rows, []);
    const definers = await db.query(`select p.proname from pg_proc p where p.pronamespace='public'::regnamespace and p.proname like 'integration_%'
      and not coalesce(p.proconfig::text,'') like '%search_path=public%'`);
    assert.deepEqual(definers.rows, []);
    const client = await suite.connect();
    try {
      await client.query("set role service_role");
      assert.equal((await enqueue({ p_partner: "workforce" }, client)).status, "pending");
      await assert.rejects(client.query("insert into integration_outbox(partner,event_type,source_table,source_id,occurred_at,payload) values('workforce','test.event','x','y',now(),'{}')"), /permission denied/);
      await client.query("reset role; set role authenticated");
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
