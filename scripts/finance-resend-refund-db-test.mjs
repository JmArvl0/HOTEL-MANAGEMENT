// Behaviour checks for 20261225010000_finance_resend_refund.sql.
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

try {
  const f = await hotelFixture(db, 1);
  const { manager, owner, guest, front_desk: desk } = f.users;
  const cancelled = async () => {
    const id = (await row("insert into reservations(guest_id,user_id,guest_name,room_type,status,check_in,check_out,total,identity_status) values($1,$2,'Test',$3,'confirmed',hotel_today()+30,hotel_today()+32,3000,'verified') returning id", [f.guest, guest, f.type])).id;
    const invoice = (await row("insert into invoices(reservation_id,guest_name,amount,paid,balance,status) values($1,'Test',3000,1000,2000,'partial') returning id", [id])).id;
    await db.query("insert into payments(invoice_id,reservation_id,amount,method,purpose,status) values($1,$2,1000,'manual_gcash','reservation_deposit','paid')", [invoice, id]);
    const refund = (await rpc(db, "cancel_reservation", { p_reservation_id: id, p_actor_user_id: guest, p_reason: "Plans changed" }))[0].refund_request_id;
    return { id, refund, handoff: await handoffOf(refund) };
  };
  const handoffOf = async refund => (await row("select id from finance_handoffs where kind='refund_request' and source_id=$1", [String(refund)])).id;
  const handoff = id => row("select * from finance_handoffs where id=$1", [id]);
  const answer = (id, status, client = db) => rpc(client, "finance_record_handoff_outcome", { p_handoff_id: id, p_status: status, p_reference: status === "paid" ? "FIN-1" : null, p_note: status === "rejected" ? "Wrong account name" : null, p_idempotency_key: randomUUID(), p_actor: owner });
  const resend = (id, { note = "Account name fixed", key = randomUUID(), actor = owner, client = db } = {}) => rpc(client, "finance_resend_refund", { p_handoff_id: id, p_note: note, p_idempotency_key: key, p_actor: actor });
  const exception = async reservation => {
    const id = (await rpc(db, "request_manager_approval", { p_request_type: "refund_exception", p_related_entity_type: "reservation", p_related_entity_id: reservation, p_reservation_id: reservation, p_guest_request_id: null, p_department: "front_desk", p_severity: "normal", p_reason: "Refund", p_requested_action: { amount: 1000 }, p_staff_user_id: desk }))[0].request_manager_approval;
    await rpc(db, "review_manager_approval", { p_approval_id: id, p_decision: "approve", p_reason: "Agreed", p_expected_version: 1, p_manager_user_id: manager });
    return (await row("select id from refund_requests where exception_approval_id=$1", [id])).id;
  };
  const messages = async id => (await db.query("select source_version::int v,status,payload from integration_outbox where source_table='finance_handoffs' and source_id=$1 order by source_version", [id])).rows;
  const refunds = async reservation => (await row("select count(*)::int n, coalesce(sum(amount),0)::int total from payments where reservation_id=$1 and purpose='refund'", [reservation]));

  await test("a returned refund goes back to Finance and is paid once", async () => {
    const stay = await cancelled();
    await answer(stay.handoff, "rejected");
    await resend(stay.handoff);
    const open = await handoff(stay.handoff);
    assert.deepEqual([open.status, open.resent_count, open.resent_note, open.decision_note, open.decided_by], ["ready_for_finance", 1, "Account name fixed", null, null]);
    const [first, second] = await messages(stay.handoff);
    assert.deepEqual([first.v, first.status, second.v, second.status], [1, "withdrawn", 2, "pending"]);
    assert.deepEqual(second.payload, first.payload);
    assert.ok(!JSON.stringify(second.payload).includes("Account name fixed"));
    await answer(stay.handoff, "paid");
    await assert.rejects(answer(stay.handoff, "paid"), /FINANCE_HANDOFF_CLOSED/);
    await assert.rejects(resend(stay.handoff), /FINANCE_RESEND_NOT_RETURNED/);
    assert.deepEqual(await refunds(stay.id), { n: 1, total: 1000 });
  });

  await test("a returned special refund is no longer stuck, and can be returned and sent more than once", async () => {
    const stay = await cancelled(), special = await handoffOf(await exception(stay.id));
    await answer(stay.handoff, "rejected");
    for (const count of [1, 2]) { await answer(special, "rejected"); await resend(special); assert.equal((await handoff(special)).resent_count, count); }
    await answer(special, "accepted"); await answer(special, "paid");
    assert.deepEqual(await refunds(stay.id), { n: 1, total: 1000 });
    await assert.rejects(resend(stay.handoff), /FINANCE_RESEND_ALREADY_COVERED/);
  });

  await test("the same money cannot be with Finance twice", async () => {
    const stay = await cancelled();
    await answer(stay.handoff, "rejected");
    await exception(stay.id);
    await assert.rejects(resend(stay.handoff), /FINANCE_RESEND_ALREADY_COVERED/);
  });

  await test("a retry with the same key sends once, and two sends at once keep one", async () => {
    const stay = await cancelled(), key = randomUUID();
    await answer(stay.handoff, "rejected");
    await resend(stay.handoff, { key }); await resend(stay.handoff, { key });
    assert.equal((await handoff(stay.handoff)).resent_count, 1);
    await answer(stay.handoff, "rejected");
    const other = await suite.connect();
    const both = await Promise.allSettled([resend(stay.handoff), resend(stay.handoff, { client: other })]);
    await other.end();
    assert.equal(both.filter(result => result.status === "fulfilled").length, 1);
    assert.equal((await handoff(stay.handoff)).resent_count, 2);
  });

  await test("only the Owner, only a returned refund, and only with a note", async () => {
    const stay = await cancelled();
    await assert.rejects(resend(stay.handoff), /FINANCE_RESEND_NOT_RETURNED/);
    await answer(stay.handoff, "rejected");
    await assert.rejects(resend(stay.handoff, { actor: manager }), /HOTEL_FORBIDDEN/);
    await assert.rejects(resend(stay.handoff, { note: " a " }), /FINANCE_RESEND_NOTE_REQUIRED/);
    await assert.rejects(resend(randomUUID()), /FINANCE_HANDOFF_NOT_FOUND/);
    await assert.rejects(db.query("update finance_handoffs set status='ready_for_finance' where id=$1", [stay.handoff]), /FINANCE_HANDOFF_CLOSED/);
    const day = (await row("insert into finance_handoffs(kind,source_id,business_date,amount_centavos) values('operating_day',$1,hotel_today(),100) returning id", [randomUUID()])).id;
    await answer(day, "rejected");
    await assert.rejects(resend(day), /FINANCE_RESEND_REFUND_ONLY/);
  });

  await test("Finance's earlier reason stays in the audit log", async () => {
    const stay = await cancelled();
    await answer(stay.handoff, "rejected"); await resend(stay.handoff);
    const log = await row("select * from audit_logs where action='finance_handoff_resent' and entity_id=$1", [stay.handoff]);
    assert.equal(log.user_id, owner); assert.equal(log.before_data.note, "Wrong account name"); assert.equal(log.after_data.reason, "Account name fixed");
  });
} finally { await suite.close(); }
console.log(`${passed} passed, ${failed} failed`);
if (failed) process.exitCode = 1;
