// Behaviour checks for 20261212010000_retire_accounting_role.sql.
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
const refused = async (promise, code) => {
  await assert.rejects(promise, error => { assert.match(error.message, new RegExp(code)); return true; });
};

try {
  const f = await hotelFixture(db, 2);
  const { manager, owner, accounting, front_desk: desk } = f.users;
  const backup = randomUUID();
  const undesignated = randomUUID();
  const admin = randomUUID();
  for (const [id, label, role] of [[backup, "backup", "manager"], [undesignated, "plain", "manager"], [admin, "system", "admin"]]) {
    await db.query("insert into user_accounts(id,email,name,role,password_hash,active,account_status) values($1,$2,$3,$4,'offline-test-placeholder',true,'active')",
      [id, `${f.tag}-${label}-${role}@example.invalid`, `Test ${label} ${role}`, role]);
  }
  await db.query("update hotel_operational_policies set day_close_primary_id=$1,day_close_backup_id=$2 where key='default'", [manager, backup]);

  const stay = async (total = 20000) => {
    const id = (await db.query(`insert into reservations(guest_id,guest_name,room_type,room_id,room_number,status,check_in,check_out,total)
      values($1,'Correction guest',$2,$3,$4,'checked_in',hotel_today()-1,hotel_today()+1,$5) returning id`,
      [f.guest, f.type, f.rooms[0].id, f.rooms[0].number, total])).rows[0].id;
    const invoice = (await db.query("insert into invoices(reservation_id,guest_name,amount,paid,balance,status) values($1,'Correction guest',$2,0,$2,'unpaid') returning id", [id, total])).rows[0].id;
    return { id, invoice };
  };
  const adjust = (reservation, amount, actor) => rpc(db, "accounting_record_adjustment", {
    p_reservation_id: reservation, p_transaction_type: "credit", p_direction: "credit", p_amount: amount,
    p_reason: "Service recovery", p_idempotency_key: randomUUID(), p_staff_user_id: actor });

  await test("the policy carries a PHP 5,000 Manager correction limit by default", async () => {
    const { rows: [p] } = await db.query("select manager_correction_limit::text l, manager_correction_limit_version v from hotel_operational_policies where key='default'");
    assert.deepEqual(p, { l: "5000.00", v: 1 });
  });

  await test("a designated Manager's correction under the limit succeeds", async () => {
    const s = await stay();
    const result = (await adjust(s.id, 4999.99, manager))[0].accounting_record_adjustment;
    assert.equal(Number(result.amount), 4999.99);
    await adjust(s.id, 5000, backup);
  });

  await test("a Manager's correction over the limit is refused and names the limit", async () => {
    const s = await stay();
    await refused(adjust(s.id, 5000.01, manager), "MANAGER_CORRECTION_LIMIT_EXCEEDED limit=5000\\.00");
    const { rows: [i] } = await db.query("select amount::text a from invoices where id=$1", [s.invoice]);
    assert.equal(i.a, "20000.00", "a refused correction leaves the folio untouched");
  });

  await test("the Owner's correction over the limit succeeds", async () => {
    const s = await stay();
    const result = (await adjust(s.id, 15000, owner))[0].accounting_record_adjustment;
    assert.equal(Number(result.folioAmount), 5000);
  });

  await test("charge reversals apply the same limit to Managers but not to the Owner", async () => {
    const s = await stay();
    const charge = async () => (await db.query(`insert into folio_charges(invoice_id,reservation_id,description,category,amount,status,posted_by)
      values($1,$2,'Minibar','minibar',8000,'posted',$3) returning id`, [s.invoice, s.id, desk])).rows[0].id;
    const reverse = (id, amount, actor) => rpc(db, "accounting_reverse_charge", { p_charge_id: id, p_amount: amount, p_reason: "Posted in error", p_idempotency_key: randomUUID(), p_staff_user_id: actor });
    const first = await charge();
    await refused(reverse(first, 8000, manager), "MANAGER_CORRECTION_LIMIT_EXCEEDED");
    await reverse(first, 3000, manager);
    await reverse(first, 5000, owner);
    const { rows: [c] } = await db.query("select status from folio_charges where id=$1", [first]);
    assert.equal(c.status, "reversed");
  });

  await test("a Manager who is not a designated day-close Manager is refused", async () => {
    const s = await stay();
    await refused(adjust(s.id, 100, undesignated), "FINANCIAL_MANAGER_NOT_DESIGNATED");
  });

  await test("Accounting is no longer authorized for corrections, drawers, fees, payments or the operating day", async () => {
    const s = await stay();
    await refused(adjust(s.id, 100, accounting), "ADJUSTMENT_FORBIDDEN");
    await refused(rpc(db, "accounting_open_cash_shift", { p_staff_user_id: accounting, p_location: null, p_opening_amount: 0 }), "CASH_SHIFT_FORBIDDEN");
    await refused(rpc(db, "record_staff_payment", { p_reservation_id: s.id, p_amount: 100, p_method: "gcash", p_reference: "GC-1",
      p_idempotency_key: randomUUID(), p_staff_user_id: accounting, p_allow_overpayment: false, p_allow_unattributed_cash: false }), "PAYMENT_COLLECTION_FORBIDDEN");
    await refused(rpc(db, "hotel_fee_save", { p_code: "ACC", p_name: "Accounting fee", p_amount: 10, p_active: true, p_version: null, p_actor: accounting }), "HOTEL_FORBIDDEN");
    await refused(rpc(db, "hotel_operating_day_activate", { p_actor: accounting }), "OPERATING_DAY_FORBIDDEN");
    await refused(rpc(db, "hotel_night_audit_preview", { p_actor: accounting }), "HOTEL_FORBIDDEN");
    await refused(rpc(db, "process_refund", { p_refund_id: randomUUID(), p_staff_user_id: accounting, p_reference: "X" }), "REFUND_PROCESSING_FORBIDDEN");
    await refused(rpc(db, "review_cash_exception", { p_actor: accounting, p_payment: randomUUID(), p_note: "Checked", p_version: 0 }), "RECONCILIATION_FORBIDDEN");
    assert.equal((await db.query("select hotel_can_manage_operating_day($1) ok", [accounting])).rows[0].ok, false);
    assert.equal((await db.query("select hotel_can_manage_operating_day($1) ok", [manager])).rows[0].ok, true);
  });

  await test("System Admin has no hotel financial authority", async () => {
    const s = await stay();
    await refused(adjust(s.id, 100, admin), "ADJUSTMENT_FORBIDDEN");
    const charge = (await db.query(`insert into folio_charges(invoice_id,reservation_id,description,category,amount,status,posted_by)
      values($1,$2,'Minibar','minibar',100,'posted',$3) returning id`, [s.invoice, s.id, desk])).rows[0].id;
    await refused(rpc(db, "accounting_reverse_charge", { p_charge_id: charge, p_amount: 100, p_reason: "Posted in error", p_idempotency_key: randomUUID(), p_staff_user_id: admin }), "CHARGE_REVERSAL_FORBIDDEN");
    await refused(rpc(db, "post_folio_charge", { p_reservation_id: s.id, p_description: "Minibar", p_category: "minibar", p_amount: 100, p_idempotency_key: randomUUID(), p_staff_user_id: admin }), "CHARGE_POSTING_FORBIDDEN");
    await refused(rpc(db, "record_staff_payment", { p_reservation_id: s.id, p_amount: 100, p_method: "gcash", p_reference: "GC-ADM",
      p_idempotency_key: randomUUID(), p_staff_user_id: admin, p_allow_overpayment: true, p_allow_unattributed_cash: false }), "OVERPAYMENT_FORBIDDEN|PAYMENT_COLLECTION_FORBIDDEN");
    await refused(rpc(db, "accounting_execute_manager_financial_approval", { p_approval_id: randomUUID(), p_staff_user_id: admin }), "ACCOUNTING_EXECUTION_FORBIDDEN");
    await refused(rpc(db, "process_refund", { p_refund_id: randomUUID(), p_staff_user_id: admin, p_reference: "X" }), "REFUND_PROCESSING_FORBIDDEN");
    await refused(rpc(db, "accounting_fail_refund", { p_refund_id: randomUUID(), p_staff_user_id: admin, p_reason: "Bank rejected" }), "REFUND_PROCESSING_FORBIDDEN");
    await refused(rpc(db, "accounting_reconcile_payments", { p_period_start: "2026-12-01", p_period_end: "2026-12-01", p_method: "cash", p_settled_amount: 0,
      p_notes: "Check", p_idempotency_key: randomUUID(), p_staff_user_id: admin }), "RECONCILIATION_FORBIDDEN");
    const shift = (await one("accounting_open_cash_shift", { p_staff_user_id: desk, p_location: null, p_opening_amount: 0 })).shiftId;
    await refused(rpc(db, "accounting_close_cash_shift", { p_shift_id: shift, p_actual_cash: 0, p_notes: "Close", p_idempotency_key: randomUUID(), p_staff_user_id: admin }), "CASH_SHIFT_FORBIDDEN");
    await refused(rpc(db, "accounting_reconcile_cash_shift", { p_shift_id: shift, p_staff_user_id: admin, p_notes: "Ok" }), "RECONCILIATION_FORBIDDEN");
    await one("accounting_close_cash_shift", { p_shift_id: shift, p_actual_cash: 0, p_notes: "Close", p_idempotency_key: randomUUID(), p_staff_user_id: desk });
    await refused(rpc(db, "hotel_fee_save", { p_code: "ADM", p_name: "Admin fee", p_amount: 10, p_active: true, p_version: null, p_actor: admin }), "HOTEL_FORBIDDEN");
    await refused(rpc(db, "resolve_xendit_payment_review", { p_payment: randomUUID(), p_actor: admin, p_evidence: "Settlement report checked" }), "ACCOUNTING_AUTHORITY_REQUIRED");
    await refused(rpc(db, "hotel_operating_day_activate", { p_actor: admin }), "OPERATING_DAY_FORBIDDEN");
    assert.equal((await db.query("select hotel_can_manage_operating_day($1) ok", [admin])).rows[0].ok, false);
    const { rows: [i] } = await db.query("select amount::text a, paid::text p from invoices where id=$1", [s.invoice]);
    assert.deepEqual(i, { a: "20000.00", p: "0.00" }, "every refused Admin action leaves the folio untouched");
  });

  await test("Accounting can no longer be assigned to an account", async () => {
    const { rows: [t] } = await db.query("select auth_version v from user_accounts where id=$1", [desk]);
    await refused(rpc(db, "admin_change_user_role", { p_target_user_id: desk, p_role: "accounting", p_reason: "Retired role",
      p_expected_version: t.v, p_actor_user_id: owner }), "PROTECTED_ROLE_FORBIDDEN");
  });

  await test("Front Desk cannot accept an overpayment; a designated Manager can and gets the receipt", async () => {
    const s = await stay(1000);
    const collect = (actor, overpay) => rpc(db, "hms_collect_payment", { p_reservation_id: s.id, p_amount: 1500, p_method: "gcash",
      p_reference: `GC-${randomUUID().slice(0, 6)}`, p_idempotency_key: randomUUID(), p_staff_user_id: actor, p_allow_overpayment: overpay });
    await refused(collect(desk, true), "OVERPAYMENT_FORBIDDEN");
    await refused(collect(desk, false), "PAYMENT_EXCEEDS_BALANCE");
    await refused(collect(undesignated, true), "FINANCIAL_MANAGER_NOT_DESIGNATED");
    const result = (await collect(manager, true))[0].hms_collect_payment;
    assert.equal(Number(result.folio_credit), 500);
    assert.ok(result.receipt, "the Manager receives the receipt for the payment they recorded");
    await refused(rpc(db, "record_staff_payment", { p_reservation_id: s.id, p_amount: 1, p_method: "gcash", p_reference: "GC-2",
      p_idempotency_key: randomUUID(), p_staff_user_id: manager, p_allow_overpayment: false, p_allow_unattributed_cash: false }), "PAYMENT_COLLECTION_FORBIDDEN");
  });

  await test("a designated Manager closes an abandoned drawer and reconciles its variance", async () => {
    const shift = (await one("accounting_open_cash_shift", { p_staff_user_id: desk, p_location: null, p_opening_amount: 1000 })).shiftId;
    await refused(rpc(db, "accounting_close_cash_shift", { p_shift_id: shift, p_actual_cash: 990, p_notes: "Short", p_idempotency_key: randomUUID(), p_staff_user_id: accounting }), "CASH_SHIFT_FORBIDDEN");
    const closed = await one("accounting_close_cash_shift", { p_shift_id: shift, p_actual_cash: 990, p_notes: "Short", p_idempotency_key: randomUUID(), p_staff_user_id: manager });
    assert.equal(Number(closed.variance), -10);
    await refused(rpc(db, "accounting_reconcile_cash_shift", { p_shift_id: shift, p_staff_user_id: accounting, p_notes: "Ok" }), "RECONCILIATION_FORBIDDEN");
    await refused(rpc(db, "accounting_reconcile_cash_shift", { p_shift_id: shift, p_staff_user_id: manager, p_notes: null }), "VARIANCE_EXPLANATION_REQUIRED");
    const done = await one("accounting_reconcile_cash_shift", { p_shift_id: shift, p_staff_user_id: manager, p_notes: "Counted twice; PHP 10 short" });
    assert.equal(done.status, "reconciled");
  });

  await test("only the Owner changes the limit, with a reason and the current version", async () => {
    await refused(rpc(db, "hotel_set_manager_correction_limit", { p_actor: manager, p_limit: 9000, p_version: 1, p_reason: "Raise" }), "HOTEL_FORBIDDEN");
    await refused(rpc(db, "hotel_set_manager_correction_limit", { p_actor: owner, p_limit: 9000, p_version: 1, p_reason: "" }), "POLICY_REASON_REQUIRED");
    await refused(rpc(db, "hotel_set_manager_correction_limit", { p_actor: owner, p_limit: -1, p_version: 1, p_reason: "Lower" }), "INVALID_CORRECTION_LIMIT");
    const saved = await one("hotel_set_manager_correction_limit", { p_actor: owner, p_limit: 9000, p_version: 1, p_reason: "Busy season" });
    assert.deepEqual({ limit: Number(saved.limit), version: saved.version }, { limit: 9000, version: 2 });
    await refused(rpc(db, "hotel_set_manager_correction_limit", { p_actor: owner, p_limit: 8000, p_version: 1, p_reason: "Stale" }), "STALE_VERSION");
    const s = await stay();
    await adjust(s.id, 8500, manager);
    const { rows: [audit] } = await db.query("select after_data->>'reason' r from audit_logs where action='manager_correction_limit_update' order by created_at desc limit 1");
    assert.equal(audit.r, "Busy season");
    assert.equal((await db.query("select has_function_privilege('authenticated','public.hotel_set_manager_correction_limit(uuid,numeric,integer,text)','EXECUTE') ok")).rows[0].ok, false);
  });

  await test("only the Owner sets hotel fees and resolves gateway exceptions", async () => {
    await refused(rpc(db, "hotel_fee_save", { p_code: "MGR", p_name: "Manager fee", p_amount: 10, p_active: true, p_version: null, p_actor: manager }), "HOTEL_FORBIDDEN");
    await refused(rpc(db, "resolve_xendit_payment_review", { p_payment: randomUUID(), p_actor: accounting, p_evidence: "Settlement report checked" }), "ACCOUNTING_AUTHORITY_REQUIRED");
    await refused(rpc(db, "resolve_xendit_payment_review", { p_payment: randomUUID(), p_actor: owner, p_evidence: "Settlement report checked" }), "PAYMENT_REVIEW_NOT_OPEN");
  });
} finally {
  await suite.close();
}
console.log(`${passed} passed, ${failed} failed`);
if (failed) process.exitCode = 1;
