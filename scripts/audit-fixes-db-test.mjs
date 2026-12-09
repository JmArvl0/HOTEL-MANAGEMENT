// Behaviour checks for the 2026-12-09 audit-fix migrations (20261209010000-20261209060000).
// Loopback-only: uses hotel-db-test-helpers (127.0.0.1:55432), never .env or a remote project.
// First run scripts/backend-remediation-db-test.mjs so the backend_remediation_test template
// holds every repository migration. Each run works in a throwaway copy that is dropped after.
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
const one = async (name, args) => Object.values((await rpc(db, name, args))[0])[0];
const today = async () => (await db.query("select hotel_today()::text d")).rows[0].d;

try {
  const f = await hotelFixture(db, 2);

  await test("migrations create the handoff objects and drop the pre-arrival ID review", async () => {
    const { rows: [o] } = await db.query(`select
      to_regclass('public.finance_handoffs') is not null handoffs,
      to_regclass('public.finance_handoff_decisions') is not null decisions,
      to_regprocedure('public.finance_record_handoff_outcome(uuid,text,text,text,uuid,uuid,text)') is not null outcome,
      to_regprocedure('public.hotel_folio_total_review(date)') is not null folio_review,
      to_regprocedure('public.hotel_check_in_window_open(date,timestamp,date,jsonb)') is not null window_fn,
      to_regclass('public.guest_id_documents') is null id_table_gone,
      to_regprocedure('public.hms_verify_uploaded_id(uuid,text,uuid)') is null verify_gone,
      has_function_privilege('authenticated','public.finance_record_handoff_outcome(uuid,text,text,text,uuid,uuid,text)','EXECUTE') auth_can_call,
      has_table_privilege('authenticated','public.finance_handoffs','SELECT') auth_can_read`);
    assert.deepEqual(o, { handoffs: true, decisions: true, outcome: true, folio_review: true, window_fn: true,
      id_table_gone: true, verify_gone: true, auth_can_call: false, auth_can_read: false });
  });

  await test("a dirty but active room is sellable today; maintenance is not", async () => {
    await db.query("update rooms set status='available',housekeeping='dirty' where id=$1", [f.rooms[0].id]);
    const sellable = async () => (await db.query("select room_is_sellable($1,hotel_today()) s", [f.rooms[0].id])).rows[0].s;
    assert.equal(await sellable(), true);
    await db.query("update rooms set status='maintenance' where id=$1", [f.rooms[0].id]);
    assert.equal(await sellable(), false);
    await db.query("update rooms set status='available',housekeeping='clean' where id=$1", [f.rooms[0].id]);
  });

  await test("check-in window stays open after midnight until the operating day moves", async () => {
    const open = async (localNow, operatingDate) => (await db.query(
      "select hotel_check_in_window_open('2026-12-10'::date,$1::timestamp,$2::date,'{}'::jsonb) o", [localNow, operatingDate])).rows[0].o;
    assert.equal(await open("2026-12-10 01:30", "2026-12-09"), true, "night audit not closed yet");
    assert.equal(await open("2026-12-10 01:30", "2026-12-10"), false, "day already rolled");
    assert.equal(await open("2026-12-10 11:00", null), true, "no operating day: before check-out time");
    assert.equal(await open("2026-12-10 13:00", null), false, "no operating day: after check-out time");
    assert.equal(await open("2026-12-09 20:00", null), true);
  });

  await test("stay extension is refused when the room type is sold out for the new night", async () => {
    const stay = (await db.query(`insert into reservations(guest_id,guest_name,room_type,room_id,room_number,status,check_in,check_out,total)
      values($1,'Extension guest',$2,$3,$4,'checked_in',hotel_today()-1,hotel_today()+1,200) returning id`,
      [f.guest, f.type, f.rooms[0].id, f.rooms[0].number])).rows[0].id;
    await db.query("insert into invoices(reservation_id,guest_name,amount,paid,balance,status) values($1,'Extension guest',200,0,200,'unpaid')", [stay]);
    await db.query("insert into reservation_room_assignments(reservation_id,room_id,check_in,check_out,assigned_by) select id,room_id,check_in,check_out,$2 from reservations where id=$1", [stay, f.users.front_desk]);
    const blockers = [];
    for (let i = 0; i < 2; i++) blockers.push((await db.query(`insert into reservations(guest_id,guest_name,room_type,status,check_in,check_out,total)
      values($1,'Arriving guest',$2,'confirmed',hotel_today()+1,hotel_today()+3,200) returning id`, [f.guest, f.type])).rows[0].id);
    const newOut = (await db.query("select (hotel_today()+2)::text d")).rows[0].d;
    const args = { p_reservation_id: stay, p_new_check_out: newOut, p_reason: "Guest staying one more night", p_idempotency_key: randomUUID(), p_staff_user_id: f.users.front_desk };
    await assert.rejects(rpc(db, "front_desk_extend_stay_preview", { p_reservation_id: stay, p_new_check_out: newOut, p_staff_user_id: f.users.front_desk }), /EXTENSION_INVENTORY_UNAVAILABLE/);
    await assert.rejects(rpc(db, "front_desk_extend_stay", args), /EXTENSION_INVENTORY_UNAVAILABLE/);
    assert.equal((await db.query("select check_out=hotel_today()+1 same from reservations where id=$1", [stay])).rows[0].same, true);
    await db.query("update reservations set status='cancelled' where id=$1", [blockers[0]]);
    const result = (await rpc(db, "front_desk_extend_stay", { ...args, p_idempotency_key: randomUUID() }))[0];
    assert.ok(result, "extension succeeds once a unit is free");
    assert.equal((await db.query("select check_out::text d from reservations where id=$1", [stay])).rows[0].d, newOut);
    await db.query("update reservations set status='cancelled' where id=any($1)", [[blockers[1], stay]]);
  });

  await test("a Manager-approved stay extension executes, and is refused when the type is sold out", async () => {
    const g = await hotelFixture(db, 1);
    const stay = (await db.query(`insert into reservations(guest_id,guest_name,room_type,room_id,room_number,status,check_in,check_out,total)
      values($1,'Approval guest',$2,$3,$4,'checked_in',hotel_today()-1,hotel_today()+1,200) returning id`, [g.guest, g.type, g.rooms[0].id, g.rooms[0].number])).rows[0].id;
    await db.query("insert into invoices(reservation_id,guest_name,amount,paid,balance,status) values($1,'Approval guest',200,0,200,'unpaid')", [stay]);
    await db.query("insert into reservation_room_assignments(reservation_id,room_id,check_in,check_out,assigned_by) select id,room_id,check_in,check_out,$2 from reservations where id=$1", [stay, g.users.front_desk]);
    const newOut = (await db.query("select (hotel_today()+2)::text d")).rows[0].d;
    const approve = async () => (await db.query(`insert into manager_approval_requests(
      request_type,related_entity_type,related_entity_id,reservation_id,department,severity,reason,requested_action,
      status,execution_status,requested_by,reviewed_by,reviewed_at)
      values('stay_extension','reservation',$1,$1,'front_desk','normal','Guest asked for one more night',$2,'approved','awaiting_execution',$3,$4,now()) returning id`,
      [stay, JSON.stringify({ stayExtension: { requestedCheckOut: newOut } }), g.users.front_desk, g.users.manager])).rows[0].id;
    const arriving = (await db.query(`insert into reservations(guest_id,guest_name,room_type,status,check_in,check_out,total)
      values($1,'Arriving guest',$2,'confirmed',hotel_today()+1,hotel_today()+3,200) returning id`, [g.guest, g.type])).rows[0].id;
    const blocked = await approve();
    await assert.rejects(rpc(db, "front_desk_execute_manager_approval", { p_approval_id: blocked, p_room_id: null, p_staff_user_id: g.users.front_desk }), /EXTENSION_INVENTORY_UNAVAILABLE/);
    assert.equal((await db.query("select execution_status from manager_approval_requests where id=$1", [blocked])).rows[0].execution_status, "awaiting_execution");
    await db.query("update reservations set status='cancelled' where id=$1", [arriving]);
    const result = await one("front_desk_execute_manager_approval", { p_approval_id: blocked, p_room_id: null, p_staff_user_id: g.users.front_desk });
    assert.equal(result.status, "executed");
    assert.equal((await db.query("select check_out::text d from reservations where id=$1", [stay])).rows[0].d, newOut);
    await db.query("update reservations set status='cancelled' where id=$1", [stay]);
  });

  const owner = f.users.owner;
  const refundFixture = async () => {
    const reservation = (await db.query(`insert into reservations(guest_id,user_id,guest_name,room_type,check_in,check_out,status,total,identity_status)
      values($1,$2,'Refund guest',$3,hotel_today()+20,hotel_today()+22,'confirmed',10000,'verified') returning id`, [f.guest, f.users.guest, f.type])).rows[0].id;
    const invoice = (await db.query("insert into invoices(reservation_id,guest_name,amount,paid,balance,status) values($1,'Refund guest',10000,0,10000,'unpaid') returning id", [reservation])).rows[0].id;
    await db.query("insert into payments(invoice_id,reservation_id,amount,method,purpose,status) values($1,$2,5000,'manual_gcash','reservation_deposit','paid')", [invoice, reservation]);
    await db.query("select sync_invoice_financials($1)", [invoice]);
    await rpc(db, "cancel_reservation", { p_reservation_id: reservation, p_actor_user_id: f.users.guest, p_reason: "Guest cancelled" });
    const refund = (await db.query("select id,eligible_amount from refund_requests where reservation_id=$1", [reservation])).rows[0];
    const handoff = (await db.query("select * from finance_handoffs where kind='refund_request' and source_id=$1", [refund.id])).rows[0];
    return { reservation, invoice, refund, handoff };
  };

  await test("cancelling a paid booking creates a Finance refund handoff in the same transaction", async () => {
    const r = await refundFixture();
    assert.ok(r.handoff, "handoff row exists");
    assert.equal(r.handoff.status, "ready_for_finance");
    assert.equal(Number(r.handoff.amount_centavos), Math.round(Number(r.refund.eligible_amount) * 100));
    assert.equal(r.handoff.currency, "PHP");
    await assert.rejects(db.query("update finance_handoffs set amount_centavos=1 where id=$1", [r.handoff.id]), /FINANCE_HANDOFF_IMMUTABLE/);
    await assert.rejects(db.query("delete from finance_handoffs where id=$1", [r.handoff.id]), /FINANCE_HANDOFF_IMMUTABLE/);
  });

  await test("Owner records Accepted then Paid; Paid runs the refund and closes the handoff", async () => {
    const r = await refundFixture();
    const record = (status, extra = {}) => one("finance_record_handoff_outcome", {
      p_handoff_id: r.handoff.id, p_status: status, p_reference: null, p_note: null,
      p_idempotency_key: randomUUID(), p_actor: owner, p_channel: "owner", ...extra });
    await assert.rejects(record("accepted", { p_actor: f.users.front_desk }), /FORBIDDEN/);
    await assert.rejects(record("paid", { p_actor: null, p_channel: "finance", p_reference: "FIN-1" }), /FINANCE_PAYOUT_REQUIRES_OWNER/);
    await assert.rejects(record("paid"), /FINANCE_REFERENCE_REQUIRED/);
    await assert.rejects(record("rejected"), /FINANCE_NOTE_REQUIRED/);
    const key = randomUUID();
    const accepted = await record("accepted", { p_idempotency_key: key });
    assert.deepEqual(await record("accepted", { p_idempotency_key: key }), accepted, "replay returns the stored result");
    await assert.rejects(record("rejected", { p_idempotency_key: key, p_note: "Different" }), /IDEMPOTENCY_CONFLICT/);
    assert.equal((await db.query("select status from finance_handoffs where id=$1", [r.handoff.id])).rows[0].status, "accepted");
    await record("paid", { p_reference: "FIN-PAY-001" });
    const { rows: [after] } = await db.query(`select h.status,h.finance_reference,h.decided_via,rr.status refund_status,i.credit_balance
      from finance_handoffs h join refund_requests rr on rr.id::text=h.source_id join invoices i on i.id=rr.invoice_id where h.id=$1`, [r.handoff.id]);
    assert.deepEqual({ ...after, credit_balance: Number(after.credit_balance) },
      { status: "paid", finance_reference: "FIN-PAY-001", decided_via: "owner", refund_status: "processed", credit_balance: 0 });
    await assert.rejects(record("rejected", { p_note: "Too late" }), /FINANCE_HANDOFF_CLOSED/);
    assert.ok((await db.query("select 1 from audit_logs where action='finance_handoff_outcome' and entity_id=$1", [r.handoff.id])).rowCount >= 2);
  });

  await test("Finance channel can accept or reject but a hotel refund marks the handoff paid", async () => {
    const r = await refundFixture();
    await one("finance_record_handoff_outcome", { p_handoff_id: r.handoff.id, p_status: "accepted", p_reference: "FIN-ACK", p_note: null,
      p_idempotency_key: randomUUID(), p_actor: null, p_channel: "finance" });
    await rpc(db, "process_refund", { p_refund_id: r.refund.id, p_staff_user_id: f.users.accounting, p_reference: "Counter refund" });
    const { rows: [h] } = await db.query("select status,decided_via,finance_reference,decided_by from finance_handoffs where id=$1", [r.handoff.id]);
    assert.deepEqual(h, { status: "paid", decided_via: "hotel_refund", finance_reference: "Counter refund", decided_by: f.users.accounting });
  });

  await test("Owner can preview and manage the day; unreconciled drawers warn instead of blocking", async () => {
    await db.query("update hotel_operational_policies set operating_date=hotel_today()-1 where key='default'");
    await db.query(`insert into cash_shifts(staff_user_id,opening_amount,status,opened_at,closed_at,expected_cash,actual_cash,variance)
      values($1,0,'closed',now()-interval '30 hours',now()-interval '26 hours',0,0,0)`, [f.users.front_desk]);
    const preview = await one("hotel_night_audit_preview", { p_actor: owner });
    assert.equal(preview.canManage, true);
    const codes = list => (list ?? []).map(item => item.code);
    assert.ok(codes(preview.warnings).includes("UNRECONCILED_CASH_SHIFT"), JSON.stringify(preview.warnings));
    assert.ok(!codes(preview.blockers).includes("UNRECONCILED_CASH_SHIFT"));
    assert.ok(!codes(preview.blockers).includes("OPEN_CASH_SHIFT"));
    await db.query(`insert into cash_shifts(staff_user_id,opening_amount,status,opened_at) values($1,0,'open',now())`, [f.users.housekeeping]);
    const later = await one("hotel_night_audit_preview", { p_actor: owner });
    assert.ok(!codes(later.blockers).includes("OPEN_CASH_SHIFT"), "a drawer opened on the next calendar day must not block the earlier day");
    assert.equal((await db.query("select hotel_can_manage_operating_day($1) ok", [f.users.front_desk])).rows[0].ok, false);
  });

  await test("folio total review flags an invoice whose amount drifted from the stay total", async () => {
    const day = await today();
    const stay = (await db.query(`insert into reservations(guest_id,guest_name,room_type,status,check_in,check_out,total)
      values($1,'Folio guest',$2,'checked_in',hotel_today()-1,hotel_today()+1,200) returning id`, [f.guest, f.type])).rows[0].id;
    const inv = (await db.query("insert into invoices(reservation_id,guest_name,amount,paid,balance,status) values($1,'Folio guest',150,0,150,'unpaid') returning id", [stay])).rows[0].id;
    const flagged = (await db.query("select hotel_folio_total_review($1::date) r", [day])).rows[0].r;
    assert.ok(JSON.stringify(flagged).includes(inv), JSON.stringify(flagged));
    await db.query("update invoices set amount=200,balance=200 where id=$1", [inv]);
    assert.ok(!JSON.stringify((await db.query("select hotel_folio_total_review($1::date) r", [day])).rows[0].r).includes(inv));
    assert.equal((await db.query("select has_function_privilege('service_role','public.hotel_folio_total_review(date)','EXECUTE') ok")).rows[0].ok, false);
  });
} finally {
  await suite.close();
}
console.log(`${passed} passed, ${failed} failed`);
if (failed) process.exitCode = 1;
