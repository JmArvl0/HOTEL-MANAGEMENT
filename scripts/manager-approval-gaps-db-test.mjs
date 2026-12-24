// Behaviour checks for 20261224060000_manager_approval_gaps.sql.
// Loopback-only: uses hotel-db-test-helpers (127.0.0.1:55432), never .env or a remote project.
// First run scripts/backend-remediation-db-test.mjs so the template holds every migration.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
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
  const f = await hotelFixture(db, 12);
  const { manager, owner, front_desk: desk } = f.users;
  await db.query("update hotel_operational_policies set day_close_primary_id=$1, day_close_backup_id=$2, manager_correction_limit=500 where key='default'", [manager, owner]);
  let next = 0;
  const stay = async (status = "checked_in", paid = 0) => {
    const room = status === "checked_in" ? f.rooms[next++] : null;
    const id = (await row("insert into reservations(guest_id,user_id,guest_name,room_type,room_id,room_number,status,check_in,check_out,total,identity_status) values($1,$2,'Test',$3,$4,$5,$6,hotel_today(),hotel_today()+2,3000,'verified') returning id", [f.guest, f.users.guest, f.type, room?.id, room?.number, status])).id;
    const invoice = (await row("insert into invoices(reservation_id,guest_name,amount,paid,balance,status) values($1,'Test',3000,0,3000,'unpaid') returning id", [id])).id;
    if (paid) await db.query("insert into payments(invoice_id,reservation_id,amount,method,purpose,status) values($1,$2,$3,'manual_gcash','reservation_deposit','paid')", [invoice, id, paid]);
    return id;
  };
  const ask = async (type, reservation, action = {}, severity = "normal", request = null) => (await rpc(db, "request_manager_approval", { p_request_type: type, p_related_entity_type: "reservation", p_related_entity_id: reservation, p_reservation_id: reservation, p_guest_request_id: request, p_department: "front_desk", p_severity: severity, p_reason: "Test reason", p_requested_action: action, p_staff_user_id: desk }))[0].request_manager_approval;
  const approval = id => row("select * from manager_approval_requests where id=$1", [id]);
  const review = async (id, decision = "approve", client = db) => rpc(client, "review_manager_approval", { p_approval_id: id, p_decision: decision, p_reason: "Talked to the guest", p_expected_version: (await approval(id)).version, p_manager_user_id: manager });
  const toOwner = async id => rpc(db, "escalate_manager_approval_to_owner", { p_approval_id: id, p_reason: "Above my limit", p_expected_version: (await approval(id)).version, p_manager_user_id: manager });
  const ownerReview = async (id, decision = "approve") => rpc(db, "review_owner_exception", { p_approval_id: id, p_decision: decision, p_reason: "Agreed", p_expected_version: (await approval(id)).version, p_owner_user_id: owner });
  const apply = (id, who) => rpc(db, "accounting_execute_manager_financial_approval", { p_approval_id: id, p_staff_user_id: who });
  const bill = async reservation => Number((await row("select amount from invoices where reservation_id=$1", [reservation])).amount);
  const guestRequest = async reservation => (await row("insert into guest_requests(reservation_id,guest_id,request_type,request,department,status,approval_status) values($1,$2,'Other','Noise','front_desk','open','approved') returning id", [reservation, f.guest])).id;
  const request = id => row("select escalation_status,manager_resolution from guest_requests where id=$1", [id]);

  await test("a Manager approves and applies compensation up to the limit", async () => {
    const id = await stay(), ask1 = await ask("guest_compensation", id, { amount: 500 });
    await review(ask1); await apply(ask1, manager);
    assert.equal(await bill(id), 2500);
  });

  await test("compensation above the limit goes to the Owner, who applies it once", async () => {
    const id = await stay(), item = await ask("guest_compensation", id, { amount: 500.01 });
    await assert.rejects(review(item), /MANAGER_CORRECTION_LIMIT_EXCEEDED limit=500\.00/);
    assert.equal((await approval(item)).status, "pending");
    await toOwner(item);
    await assert.rejects(review(item), /OWNER_REVIEW_REQUIRED|MANAGER_CORRECTION_LIMIT_EXCEEDED/);
    await ownerReview(item);
    await assert.rejects(apply(item, manager), /MANAGER_CORRECTION_LIMIT_EXCEEDED/);
    await apply(item, owner);
    assert.equal(await bill(id), 2499.99);
    await assert.rejects(apply(item, owner), /APPROVAL_NOT_EXECUTABLE/);
  });

  await test("a Manager can still reject compensation above the limit", async () => {
    const item = await ask("guest_compensation", await stay(), { amount: 2000 });
    await review(item, "reject");
    assert.equal((await approval(item)).status, "rejected");
  });

  await test("a normal request within the limit still stays with the Manager", async () => {
    const reservation = await stay(), item = await ask("guest_compensation", reservation, { amount: 500 });
    await assert.rejects(toOwner(item), /OWNER_ESCALATION_REQUIRES_HIGH_RISK/);
    const other = await ask("checkout_exception", reservation, { arrangement: "Company pays" });
    await assert.rejects(toOwner(other), /OWNER_ESCALATION_REQUIRES_HIGH_RISK/);
  });

  await test("a rejected escalation closes, keeps the reason, and can be sent again", async () => {
    const reservation = await stay(), id = await guestRequest(reservation);
    const first = await ask("guest_escalation", reservation, {}, "high", id);
    await review(first, "reject");
    assert.deepEqual(await request(id), { escalation_status: "resolved", manager_resolution: "Talked to the guest" });
    const second = await ask("guest_escalation", reservation, {}, "high", id);
    assert.equal((await request(id)).escalation_status, "escalated");
    await review(second);
    assert.equal((await request(id)).escalation_status, "coordinated");
  });

  await test("the Owner's rejection also closes the escalation", async () => {
    const reservation = await stay(), id = await guestRequest(reservation);
    const item = await ask("guest_escalation", reservation, {}, "high", id);
    await toOwner(item); await ownerReview(item, "reject");
    assert.deepEqual(await request(id), { escalation_status: "resolved", manager_resolution: "Agreed" });
  });

  await test("one deposit cannot be promised twice", async () => {
    const id = await stay("cancelled", 1000);
    const first = await ask("refund_exception", id, { amount: 600 });
    await review(first);
    const second = await ask("refund_exception", id, { amount: 600 });
    await assert.rejects(review(second), /REFUND_ALREADY_APPROVED/);
    assert.equal((await row("select count(*)::int n from refund_requests where reservation_id=$1", [id])).n, 1);
    await review(second, "reject");
    await review(await ask("refund_exception", id, { amount: 400 })); // Exactly what is left.
  });

  await test("a refund exception still replaces the policy refund that waits", async () => {
    const id = await stay("cancelled", 1000);
    await db.query("insert into refund_requests(reservation_id,invoice_id,reason,paid_deposit,refund_basis_points,eligible_amount,status) select $1,id,'Policy',1000,5000,500,'pending' from invoices where reservation_id=$1", [id]);
    await review(await ask("refund_exception", id, { amount: 1000 }));
  });

  await test("the migration closes escalations that were already stuck, and only those", async () => {
    const make = async () => { const reservation = await stay(), id = await guestRequest(reservation); return { id, item: await ask("guest_escalation", reservation, {}, "high", id) }; };
    const stuck = await make(), waiting = await make();
    await review(stuck.item, "reject");
    await db.query("update guest_requests set escalation_status='escalated', manager_resolution=null where id=$1", [stuck.id]);
    await db.query(await readFile(new URL("../supabase/migrations/20261224060000_manager_approval_gaps.sql", import.meta.url), "utf8"));
    assert.deepEqual(await request(stuck.id), { escalation_status: "resolved", manager_resolution: "Talked to the guest" });
    assert.equal((await request(waiting.id)).escalation_status, "escalated");
  });
} finally { await suite.close(); }
console.log(`${passed} passed, ${failed} failed`);
if (failed) process.exitCode = 1;
