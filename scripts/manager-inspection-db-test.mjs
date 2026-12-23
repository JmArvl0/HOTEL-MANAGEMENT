// Behaviour checks for 20261223050000_manager_inspects_after_repair.sql.
// Loopback-only: uses hotel-db-test-helpers (127.0.0.1:55432), never .env or a remote project.
// First run scripts/backend-remediation-db-test.mjs so the template holds every migration.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { hotelFixture, hotelTestDatabase, rpc } from "./hotel-db-test-helpers.mjs";

const suite = await hotelTestDatabase();
const { db } = suite;
const done = { bed_and_linen: true, bathroom: true, trash: true, amenities: true, damage_found: false };
let passed = 0, failed = 0;
const test = async (name, run) => {
  try { await run(); passed++; console.log(`PASS ${name}`); }
  catch (error) { failed++; console.error(`FAIL ${name}: ${error.stack}`); }
};
const row = async (sql, args) => (await db.query(sql, args)).rows[0];
const one = async (name, args) => (await rpc(db, name, args))[0][name];

try {
  await db.query("update hotel_operational_policies set housekeeping_inspection_required=true where key='default'");
  const setup = async () => {
    const f = await hotelFixture(db, 1), room = f.rooms[0];
    f.room = room;
    f.tech = randomUUID();
    await db.query("insert into user_accounts(id,email,name,role,password_hash,active,account_status) values($1,$2,'Technician','maintenance','offline-test-placeholder',true,'active')", [f.tech, `${f.tag}-tech@example.invalid`]);
    f.state = async () => { const r = await row("select status,housekeeping,manager_inspection_required m from rooms where id=$1", [room.id]); return [r.status, r.housekeeping, r.m]; };
    f.dirty = () => db.query("update rooms set status='dirty',housekeeping='dirty' where id=$1", [room.id]);
    f.task = async (type = "checkout_cleaning") => (await row("insert into housekeeping_tasks(room_id,room_number,task,task_type,status) values($1,$2,'Clean',$3,'pending') returning id", [room.id, room.number, type])).id;
    f.start = id => rpc(db, "housekeeping_start_task", { p_task_id: id, p_staff_user_id: f.users.housekeeping });
    f.finish = (id, checklist = done) => one("housekeeping_complete_task", { p_task_id: id, p_checklist: checklist, p_notes: null, p_staff_user_id: f.users.housekeeping });
    f.clean = async (id, checklist) => { await f.start(id); return f.finish(id, checklist); };
    f.inspect = (id, result = "passed", by = f.users.manager) => one("housekeeping_inspect_task", { p_task_id: id, p_result: result, p_reason: result === "failed" ? "Dust" : null, p_idempotency_key: randomUUID(), p_staff_user_id: by });
    f.report = (priority = "high") => one("maintenance_create_work_order", { p_room_id: room.id, p_target_type: "room", p_target_label: null, p_category: "Plumbing", p_description: "Water on the floor", p_priority: priority,
      p_reservation_id: null, p_guest_request_id: null, p_source_type: "manual", p_source_id: null, p_idempotency_key: randomUUID(), p_staff_user_id: f.users.front_desk });
    f.act = (name, id, args = {}) => one(`maintenance_${name}`, { p_order_id: id, p_staff_user_id: f.tech, ...args });
    f.diagnose = (id, impact) => f.act("record_diagnosis", id, { p_diagnosis: "Checked the drain", p_severity: "normal", p_serviceability_impact: impact, p_serviceability_reason: impact === "serviceable" ? null : "Leak",
      p_parts_required: false, p_parts_status: "none", p_external_service_required: false, p_estimated_completion: null });
    f.claim = async id => { await f.act("assign_work_order", id, { p_assigned_user_id: f.tech }); await f.act("start_work_order", id); };
    f.resolve = (id, cleanup) => f.act("resolve_work_order", id, { p_resolution: "Fixed the drain", p_cleanup_required: cleanup });
    f.repair = async (priority, cleanup) => { const id = await f.report(priority); await f.claim(id); await f.diagnose(id, "blocked"); return f.resolve(id, cleanup); };
    f.waiting = async () => (await db.query("select id,task_type from housekeeping_tasks where room_id=$1 and inspection_status='pending' and status<>'cancelled'", [room.id])).rows;
    f.back = (over = {}) => one("manager_send_room_back", { p_room_id: room.id, p_reason: "Hair in the shower", p_idempotency_key: randomUUID(), p_manager_user_id: f.users.manager, ...over });
    return f;
  };
  const task = id => row("select * from housekeeping_tasks where id=$1", [id]);

  await test("a cleaning needs the whole checklist, then the room is Ready with who and when", async () => {
    const f = await setup(); await f.dirty();
    const id = await f.task(); await f.start(id);
    for (const missing of [null, {}, { ...done, trash: false }, { ...done, damage_found: undefined }, { ...done, damage_found: "no" }]) await assert.rejects(f.finish(id, missing), /CHECKLIST_INCOMPLETE/);
    assert.equal((await task(id)).status, "in_progress");
    assert.equal((await f.finish(id)).roomState, "clean");
    assert.deepEqual(await f.state(), ["available", "clean", false]);
    const saved = await task(id);
    assert.equal(saved.completed_by, f.users.housekeeping);
    assert.ok(saved.completed_at);
    assert.equal(saved.inspection_status, "not_required");
    assert.equal((await row("select user_id from audit_logs where action='housekeeping_room_ready' and entity_id=$1", [f.room.id])).user_id, f.users.housekeeping);
  });

  await test("damage needs a problem report first; a serious one keeps the room blocked", async () => {
    for (const [priority, status] of [["normal", "available"], ["urgent", "maintenance"]]) {
      const f = await setup(); await f.dirty();
      const id = await f.task(); await f.start(id);
      await assert.rejects(f.finish(id, { ...done, damage_found: true }), /DAMAGE_REPORT_REQUIRED/);
      await one("housekeeping_report_maintenance", { p_task_id: id, p_category: "General", p_description: "Broken lamp", p_priority: priority, p_idempotency_key: randomUUID(), p_staff_user_id: f.users.housekeeping });
      await f.finish(id, { ...done, damage_found: true });
      assert.deepEqual(await f.state(), [status, "clean", false]);
    }
  });

  await test("a serious repair with cleaning ends in one Manager inspection", async () => {
    const f = await setup();
    const { cleanupTaskId } = await f.repair("high", true);
    assert.deepEqual([await f.state(), await f.waiting()], [["dirty", "dirty", true], []]);
    assert.equal((await f.clean(cleanupTaskId)).roomState, "inspection");
    for (const role of ["housekeeping", "owner", "admin", "front_desk"]) if (f.users[role]) await assert.rejects(f.inspect(cleanupTaskId, "passed", f.users[role]), /HOUSEKEEPING_INSPECTION_FORBIDDEN/);
    await f.inspect(cleanupTaskId);
    assert.deepEqual(await f.state(), ["available", "clean", false]);
    await f.dirty();
    assert.equal((await f.clean(await f.task())).roomState, "clean");
  });

  await test("a serious repair without cleaning waits for the Manager, and a failed one waits again", async () => {
    const f = await setup();
    await f.repair("urgent", false);
    assert.deepEqual(await f.state(), ["dirty", "inspection", true]);
    const [first, ...rest] = await f.waiting();
    assert.deepEqual([first.task_type, rest], ["inspection", []]);
    const { recleanTaskId } = await f.inspect(first.id, "failed");
    assert.equal((await f.clean(recleanTaskId)).roomState, "inspection");
    await f.inspect(recleanTaskId);
    assert.deepEqual(await f.state(), ["available", "clean", false]);
  });

  await test("normal repairs and false alarms need no inspection", async () => {
    const f = await setup();
    await f.repair("normal", false);
    assert.deepEqual(await f.state(), ["available", "clean", false]);
    const id = await f.report("high"); await f.claim(id); await f.diagnose(id, "serviceable");
    assert.deepEqual(await f.state(), ["available", "clean", false]);
  });

  await test("a confirmed block that is later called usable still needs the Manager", async () => {
    const f = await setup(), id = await f.report("high");
    await f.claim(id); await f.diagnose(id, "blocked"); await f.diagnose(id, "serviceable");
    assert.deepEqual(await f.state(), ["dirty", "inspection", true]);
    // More cleaning replaces that inspection, so a dirty room cannot pass on the old one.
    const [old] = await f.waiting();
    const { cleanupTaskId } = await f.resolve(id, true);
    await assert.rejects(f.inspect(old.id), /INSPECTION_STALE/);
    await f.clean(cleanupTaskId);
    assert.deepEqual((await f.waiting()).map(item => item.id), [cleanupTaskId]);
    assert.equal((await task(old.id)).status, "cancelled");
  });

  await test("with two serious problems the room waits until both are cleared", async () => {
    const f = await setup(), other = await f.report("high");
    await f.repair("urgent", false);
    const [waiting] = await f.waiting();
    await assert.rejects(f.inspect(waiting.id), /ROOM_UNDER_MAINTENANCE/);
    await f.claim(other); await f.diagnose(other, "blocked"); await f.resolve(other, false);
    assert.equal((await f.waiting()).length, 1);
    await f.inspect(waiting.id);
    assert.deepEqual(await f.state(), ["available", "clean", false]);
  });

  await test("a repair during a stay leaves the guest alone; the cleaning after checkout is inspected", async () => {
    const f = await setup();
    await db.query("update rooms set status='occupied' where id=$1", [f.room.id]);
    const { cleanupTaskId } = await f.repair("high", true);
    await f.clean(cleanupTaskId);
    assert.deepEqual([await f.state(), await f.waiting()], [["occupied", "clean", true], []]);
    await f.dirty();
    assert.equal((await f.clean(await f.task())).roomState, "inspection");
  });

  await test("the policy switch turns the repair inspection off", async () => {
    await db.query("update hotel_operational_policies set housekeeping_inspection_required=false where key='default'");
    try { const f = await setup(); await f.repair("high", false); assert.deepEqual(await f.state(), ["available", "clean", false]); }
    finally { await db.query("update hotel_operational_policies set housekeeping_inspection_required=true where key='default'"); }
  });

  await test("a Manager can send a Ready room back once, with a reason", async () => {
    const f = await setup(), key = randomUUID();
    await assert.rejects(f.back({ p_reason: "  " }), /REASON_REQUIRED/);
    for (const role of ["housekeeping", "front_desk", "owner"]) if (f.users[role]) await assert.rejects(f.back({ p_manager_user_id: f.users[role] }), /HOTEL_FORBIDDEN/);
    const sent = await f.back({ p_idempotency_key: key });
    assert.deepEqual(await f.back({ p_idempotency_key: key }), sent);
    assert.deepEqual(await f.state(), ["dirty", "reclean_required", false]);
    assert.equal((await task(sent.taskId)).notes, "Manager check: Hair in the shower");
    const audit = await row("select user_id,created_at,after_data from audit_logs where action='manager_send_room_back' and entity_id=$1", [f.room.id]);
    assert.deepEqual([audit.user_id, audit.after_data.reason], [f.users.manager, "Hair in the shower"]);
    await assert.rejects(f.back(), /ROOM_NOT_READY_TO_CHECK/);
    await f.clean(sent.taskId);
    assert.deepEqual(await f.state(), ["available", "clean", false]);
  });

  await test("occupied and blocked rooms cannot be sent back", async () => {
    const f = await setup();
    await db.query("update rooms set status='occupied' where id=$1", [f.room.id]);
    await assert.rejects(f.back(), /ROOM_NOT_READY_TO_CHECK/);
    const g = await setup(); await g.report("high");
    await assert.rejects(g.back(), /ROOM_NOT_READY_TO_CHECK/);
  });

  await test("an inspection that was waiting before this change is the Manager's to pass", async () => {
    const f = await setup();
    const id = (await row("insert into housekeeping_tasks(room_id,room_number,task,task_type,status,inspection_status,completed_at) values($1,$2,'Clean','checkout_cleaning','completed','pending',now()) returning id", [f.room.id, f.room.number])).id;
    await db.query("update rooms set status='dirty',housekeeping='inspection',readiness_task_id=$2 where id=$1", [f.room.id, id]);
    await assert.rejects(f.inspect(id, "passed", f.users.housekeeping), /HOUSEKEEPING_INSPECTION_FORBIDDEN/);
    await f.inspect(id);
    assert.deepEqual(await f.state(), ["available", "clean", false]);
  });

  console.log(`${passed} passed, ${failed} failed`);
  if (failed) process.exitCode = 1;
} finally { await suite.close(); }
