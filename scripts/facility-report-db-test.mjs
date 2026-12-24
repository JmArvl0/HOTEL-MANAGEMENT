// Behaviour checks for 20261223060000_report_problem_without_room.sql and
// 20261224010000_housekeeping_reports_any_place.sql.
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
  const tech = randomUUID();
  await db.query("insert into user_accounts(id,email,name,role,password_hash,active,account_status) values($1,$2,'Technician','maintenance','offline-test-placeholder',true,'active')", [tech, `${f.tag}-tech@example.invalid`]);
  const report = async (over = {}) => (await rpc(db, "maintenance_create_work_order", { p_room_id: null, p_target_type: "facility", p_target_label: "Lobby", p_category: "Electrical",
    p_description: "Lobby light is out", p_priority: "normal", p_reservation_id: null, p_guest_request_id: null, p_source_type: "manual", p_source_id: null,
    p_idempotency_key: randomUUID(), p_staff_user_id: f.users.front_desk, ...over }))[0].maintenance_create_work_order;
  const order = id => row("select * from maintenance_orders where id=$1", [id]);
  const act = (name, id, args = {}) => rpc(db, `maintenance_${name}`, { p_order_id: id, p_staff_user_id: tech, ...args });

  await test("a facility or equipment problem can be reported without a room, at any priority", async () => {
    for (const p_target_type of ["facility", "equipment"]) for (const p_priority of ["low", "normal", "high", "urgent", "critical"]) {
      const saved = await order(await report({ p_target_type, p_priority }));
      assert.deepEqual([saved.room_id, saved.room_number, saved.target_label, saved.status, saved.priority], [null, null, "Lobby", "open", p_priority]);
    }
    assert.equal((await row("select status from rooms where id=$1", [f.rooms[0].id])).status, "available");
  });

  await test("sending the same report twice opens one work order", async () => {
    const p_idempotency_key = randomUUID();
    assert.equal(await report({ p_idempotency_key }), await report({ p_idempotency_key }));
  });

  await test("it can be claimed, escalated, fixed and closed", async () => {
    const id = await report();
    await act("assign_work_order", id, { p_assigned_user_id: tech });
    await act("start_work_order", id);
    await rpc(db, "manager_escalate_maintenance", { p_order_id: id, p_priority: "urgent", p_reason: "Guest safety", p_manager_user_id: f.users.manager });
    await act("record_diagnosis", id, { p_diagnosis: "Loose wire", p_severity: "normal", p_serviceability_impact: "serviceable", p_serviceability_reason: null,
      p_parts_required: false, p_parts_status: "none", p_external_service_required: false, p_estimated_completion: null });
    await act("resolve_work_order", id, { p_resolution: "Rewired", p_cleanup_required: false });
    assert.equal((await order(id)).status, "resolved");
    await act("close_work_order", id);
    assert.equal((await order(id)).status, "completed");
  });

  await test("a room report still needs a room", async () => {
    await assert.rejects(report({ p_target_type: "room", p_target_label: null }), /maintenance_orders_room_number_required/);
    await assert.rejects(report({ p_target_type: "room", p_room_id: "no-such-room" }), /ROOM_NOT_FOUND/);
    assert.equal((await order(await report({ p_target_type: "room", p_room_id: f.rooms[0].id }))).room_number, f.rooms[0].number);
  });

  await test("Housekeeping can report a place, and a serious place never blocks a room", async () => {
    const p_staff_user_id = f.users.housekeeping, before = await db.query("select id,status from rooms order by id");
    for (const p_priority of ["high", "urgent", "critical"]) {
      const saved = await order(await report({ p_staff_user_id, p_priority }));
      assert.deepEqual([saved.room_id, saved.target_label, saved.serviceability_impact, saved.reported_by], [null, "Lobby", "serviceable", p_staff_user_id]);
    }
    assert.deepEqual((await db.query("select id,status from rooms order by id")).rows, before.rows);
  });

  await test("a serious room report from Housekeeping still blocks the room at once", async () => {
    const saved = await order(await report({ p_staff_user_id: f.users.housekeeping, p_target_type: "room", p_room_id: f.rooms[0].number, p_target_label: null, p_priority: "high" }));
    assert.deepEqual([saved.room_id, saved.serviceability_impact], [f.rooms[0].id, "blocked"]);
    assert.equal((await row("select status from rooms where id=$1", [f.rooms[0].id])).status, "maintenance");
  });

  await test("other roles still cannot report, and only the server can call it", async () => {
    const others = (await db.query("select id,role from user_accounts where role not in ('front_desk','housekeeping','maintenance') and active")).rows;
    assert.ok(others.some(user => user.role === "manager"));
    for (const user of others) await assert.rejects(report({ p_staff_user_id: user.id }), /MAINTENANCE_REPORT_FORBIDDEN/);
    assert.deepEqual(await row("select has_function_privilege('anon',oid,'execute') a, has_function_privilege('authenticated',oid,'execute') b, has_function_privilege('service_role',oid,'execute') c from pg_proc where proname='maintenance_create_work_order'"), { a: false, b: false, c: true });
  });
} finally { await suite.close(); }
console.log(`${passed} passed, ${failed} failed`);
if (failed) process.exitCode = 1;
