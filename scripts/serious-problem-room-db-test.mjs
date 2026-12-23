// Behaviour checks for 20261223040000_serious_problem_blocks_room.sql.
// Loopback-only: uses hotel-db-test-helpers (127.0.0.1:55432), never .env or a remote project.
// First run scripts/backend-remediation-db-test.mjs so the template holds every migration.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { hotelFixture, hotelTestDatabase, rpc } from "./hotel-db-test-helpers.mjs";

const suite = await hotelTestDatabase();
const { db } = suite;
const checklist = { bed_and_linen: true, bathroom: true, trash: true, amenities: true, damage_found: false };
let passed = 0, failed = 0;
const test = async (name, run) => {
  try { await run(); passed++; console.log(`PASS ${name}`); }
  catch (error) { failed++; console.error(`FAIL ${name}: ${error.stack}`); }
};
const row = async (sql, args) => (await db.query(sql, args)).rows[0];
const one = async (name, args) => (await rpc(db, name, args))[0][name];

try {
  await db.query("update hotel_operational_policies set housekeeping_inspection_required=true where key='default'");
  // Every test starts from its own clean rooms and staff.
  const setup = async (count = 1) => {
    const f = await hotelFixture(db, count);
    f.tech = randomUUID();
    await db.query("insert into user_accounts(id,email,name,role,password_hash,active,account_status) values($1,$2,'Technician','maintenance','offline-test-placeholder',true,'active')", [f.tech, `${f.tag}-tech@example.invalid`]);
    f.report = (priority, room = f.rooms[0], over = {}) => one("maintenance_create_work_order", { p_room_id: room.id, p_target_type: "room", p_target_label: null, p_category: "Plumbing",
      p_description: "Water on the floor", p_priority: priority, p_reservation_id: null, p_guest_request_id: null, p_source_type: "manual", p_source_id: null, p_idempotency_key: randomUUID(), p_staff_user_id: f.users.front_desk, ...over });
    f.book = async (from = 0, status = "confirmed", room = null) => (await row(`insert into reservations(guest_id,user_id,guest_name,room_type,room_id,room_number,check_in,check_out,status,total)
      values($1,$2,'Test guest',$3,$4,$5,hotel_today()+$6::int,hotel_today()+$6::int+2,$7,0) returning id`, [f.guest, f.users.guest, f.type, room?.id ?? null, room?.number ?? null, from, status])).id;
    f.assign = (stay, room = f.rooms[0]) => rpc(db, "front_desk_assign_room", { p_reservation_id: stay, p_room_id: room.id, p_reason: "Test", p_staff_user_id: f.users.front_desk });
    f.act = (name, id, args = {}) => one(`maintenance_${name}`, { p_order_id: id, p_staff_user_id: f.tech, ...args });
    f.claim = async id => { await f.act("assign_work_order", id, { p_assigned_user_id: f.tech }); await f.act("start_work_order", id); };
    f.diagnose = (id, impact) => f.act("record_diagnosis", id, { p_diagnosis: "Checked the drain", p_severity: "normal", p_serviceability_impact: impact, p_serviceability_reason: impact === "serviceable" ? null : "Leak",
      p_parts_required: false, p_parts_status: "none", p_external_service_required: false, p_estimated_completion: null });
    f.resolve = (id, cleanup) => f.act("resolve_work_order", id, { p_resolution: "Fixed the drain", p_cleanup_required: cleanup });
    f.raise = (id, priority) => rpc(db, "manager_escalate_maintenance", { p_order_id: id, p_priority: priority, p_reason: "Guest safety", p_manager_user_id: f.users.manager });
    f.inspect = (id, result = "passed") => one("housekeeping_inspect_task", { p_task_id: id, p_result: result, p_reason: result === "failed" ? "Dust" : null, p_idempotency_key: randomUUID(), p_staff_user_id: f.users.manager });
    f.clean = async id => { await rpc(db, "housekeeping_start_task", { p_task_id: id, p_staff_user_id: f.users.housekeeping }); await rpc(db, "housekeeping_complete_task", { p_task_id: id, p_checklist: checklist, p_notes: null, p_staff_user_id: f.users.housekeeping }); };
    return f;
  };
  const order = id => row("select * from maintenance_orders where id=$1", [id]);
  const state = async room => { const r = await row("select status,housekeeping from rooms where id=$1", [room.id]); return [r.status, r.housekeeping]; };
  const blocked = async room => (await row("select maintenance_room_is_blocked($1) b", [room.id])).b;

  await test("high, urgent and critical reports block at once; low and normal do not", async () => {
    for (const [priority, expected] of [["low", false], ["normal", false], ["high", true], ["urgent", true], ["critical", true]]) {
      const f = await setup();
      const id = await f.report(priority);
      const stay = await f.book();
      assert.equal((await order(id)).status, "open");
      assert.equal(await blocked(f.rooms[0]), expected, priority);
      assert.deepEqual(await state(f.rooms[0]), [expected ? "maintenance" : "available", "clean"]);
      assert.equal((await row("select room_is_sellable($1,hotel_today(),null) s", [f.rooms[0].id])).s, !expected);
      if (expected) {
        await assert.rejects(f.assign(stay), /ROOM_NOT_READY|ROOM_UNDER_MAINTENANCE/);
        const event = await row("select * from maintenance_order_events where order_id=$1 and event_type='room_blocked'", [id]);
        assert.equal(event.metadata.priority, priority);
        assert.equal((await row("select user_id from audit_logs where action='maintenance_block_room' and entity_id=$1", [f.rooms[0].id])).user_id, f.users.front_desk);
      } else await f.assign(stay);
    }
  });

  await test("a facility problem and planned equipment service block nothing", async () => {
    const f = await setup();
    const lobby = await row("insert into maintenance_orders(room_number,issue,priority,status,target_type) values('Lobby','Broken door','urgent','open','facility') returning serviceability_impact");
    assert.equal(lobby.serviceability_impact, "serviceable");
    const id = await f.report("normal", f.rooms[0], { p_source_type: "preventive_asset", p_source_id: randomUUID() });
    await f.raise(id, "urgent");
    assert.deepEqual(await state(f.rooms[0]), ["available", "clean"]);
  });

  await test("Housekeeping's own high report blocks, and sending it twice files one", async () => {
    const f = await setup();
    const task = (await row("insert into housekeeping_tasks(room_id,room_number,task,task_type,status) values($1,$2,'Clean','room_preparation','pending') returning id", [f.rooms[0].id, f.rooms[0].number])).id;
    const args = { p_task_id: task, p_category: "Electrical", p_description: "Exposed wire", p_priority: "high", p_idempotency_key: randomUUID(), p_staff_user_id: f.users.housekeeping };
    const id = await one("housekeeping_report_maintenance", args);
    assert.equal(await one("housekeeping_report_maintenance", args), id);
    assert.equal(await blocked(f.rooms[0]), true);
    assert.equal(Number((await row("select count(*) n from maintenance_order_events where event_type='room_blocked' and order_id=$1", [id])).n), 1);
  });

  await test("an approved high-priority guest request blocks the occupied room for the next guest only", async () => {
    const f = await setup();
    const room = f.rooms[0], stay = await f.book(-1, "checked_in", room);
    await db.query("update rooms set status='occupied' where id=$1", [room.id]);
    const request = (await row("insert into guest_requests(reservation_id,guest_id,request,department,priority,status,approval_status) values($1,$2,'Ceiling leaks','maintenance','high','open','pending') returning id", [stay, f.guest])).id;
    await db.query("update guest_requests set approval_status='approved' where id=$1", [request]);
    assert.equal(await blocked(room), true);
    assert.deepEqual(await state(room), ["occupied", "clean"]);
    assert.equal((await row("select status from reservations where id=$1", [stay])).status, "checked_in");
    assert.equal((await row("select room_is_sellable($1,hotel_today()+5,null) s", [room.id])).s, false);
  });

  await test("an assigned booking keeps its room, cannot check in to it, and can be moved", async () => {
    const f = await setup(2);
    const stay = await f.book();
    await db.query("update reservations set identity_status='verified' where id=$1", [stay]);
    await db.query("insert into invoices(reservation_id,guest_name,amount,paid,balance,status) values($1,'Test guest',0,0,0,'paid')", [stay]);
    await f.assign(stay);
    await f.report("urgent");
    const held = () => row("select r.status,r.room_id,a.status as assignment from reservations r join reservation_room_assignments a on a.reservation_id=r.id and a.status='active' where r.id=$1", [stay]);
    assert.deepEqual(await held(), { status: "confirmed", room_id: f.rooms[0].id, assignment: "active" });
    await db.query("update reservations set early_check_in_approved_until=now()+interval '1 hour' where id=$1", [stay]);
    await assert.rejects(rpc(db, "front_desk_check_in", { p_reservation_id: stay, p_room_id: f.rooms[0].id, p_staff_user_id: f.users.front_desk }), /ROOM_NOT_READY|ROOM_UNDER_MAINTENANCE/);
    await f.assign(stay, f.rooms[1]);
    assert.equal((await held()).room_id, f.rooms[1].id);
  });

  await test("raising the priority blocks; lowering it or raising a finished order does not change the room", async () => {
    const f = await setup();
    const id = await f.report("normal");
    await f.raise(id, "high");
    assert.equal(await blocked(f.rooms[0]), true);
    await db.query("update maintenance_orders set priority='low' where id=$1", [id]);
    assert.equal(await blocked(f.rooms[0]), true);
    const g = await setup(), done = await g.report("normal");
    await g.claim(done); await g.diagnose(done, "serviceable"); await g.resolve(done, false); await g.act("close_work_order", done);
    await g.raise(done, "urgent");
    assert.deepEqual(await state(g.rooms[0]), ["available", "clean"]);
  });

  await test("'Yes, usable' releases the room, and a later raise blocks it again", async () => {
    const f = await setup(), id = await f.report("high");
    await f.claim(id);
    assert.equal(await blocked(f.rooms[0]), true);
    await f.diagnose(id, "serviceable");
    assert.deepEqual(await state(f.rooms[0]), ["available", "clean"]);
    await f.raise(id, "urgent");
    assert.deepEqual([await blocked(f.rooms[0]), await state(f.rooms[0])], [true, ["maintenance", "clean"]]);
  });

  await test("a report that blocks a room cannot be cancelled until Maintenance says it is usable", async () => {
    const f = await setup(), id = await f.report("high");
    await assert.rejects(f.act("cancel_work_order", id, { p_reason: "Duplicate" }), /WORK_ORDER_BLOCKS_ROOM/);
    assert.equal((await order(id)).status, "open");
    await f.claim(id); await f.diagnose(id, "serviceable");
    await f.act("defer_work_order", id, { p_status: "deferred", p_reason: "Duplicate", p_parts_status: "none", p_estimated_completion: null });
    await f.act("cancel_work_order", id, { p_reason: "Duplicate" });
    assert.equal((await order(id)).status, "cancelled");
  });

  await test("a room waiting for inspection cannot pass while blocked, then goes repair, clean, inspect, ready", async () => {
    const f = await setup(), room = f.rooms[0];
    await db.query("update rooms set status='dirty',housekeeping='dirty',manager_inspection_required=true where id=$1", [room.id]);
    const first = (await row("insert into housekeeping_tasks(room_id,room_number,task,task_type,status) values($1,$2,'Turnover','checkout_cleaning','pending') returning id", [room.id, room.number])).id;
    await f.clean(first);
    const id = await f.report("urgent");
    const before = await row("select status,inspection_status,version from housekeeping_tasks where id=$1", [first]);
    await assert.rejects(f.inspect(first), /ROOM_UNDER_MAINTENANCE/);
    assert.deepEqual(await row("select status,inspection_status,version from housekeeping_tasks where id=$1", [first]), before);
    await f.claim(id); await f.diagnose(id, "blocked");
    const { cleanupTaskId } = await f.resolve(id, true);
    assert.deepEqual(await state(room), ["dirty", "dirty"]);
    await f.clean(cleanupTaskId);
    assert.equal((await state(room))[1], "inspection");
    await f.inspect(cleanupTaskId);
    assert.deepEqual(await state(room), ["available", "clean"]);
  });

  await test("without extra cleaning, the waiting inspection can pass after the repair", async () => {
    const f = await setup(), room = f.rooms[0];
    await db.query("update rooms set status='dirty',housekeeping='dirty',manager_inspection_required=true where id=$1", [room.id]);
    const task = (await row("insert into housekeeping_tasks(room_id,room_number,task,task_type,status) values($1,$2,'Turnover','checkout_cleaning','pending') returning id", [room.id, room.number])).id;
    await f.clean(task);
    const id = await f.report("high");
    await f.claim(id); await f.diagnose(id, "blocked"); await f.resolve(id, false);
    await f.inspect(task);
    assert.deepEqual(await state(room), ["available", "clean"]);
  });

  await test("a blocked room can still fail inspection, and two problems must both clear", async () => {
    const f = await setup(), room = f.rooms[0];
    await db.query("update rooms set status='dirty',housekeeping='dirty',manager_inspection_required=true where id=$1", [room.id]);
    const task = (await row("insert into housekeeping_tasks(room_id,room_number,task,task_type,status) values($1,$2,'Turnover','checkout_cleaning','pending') returning id", [room.id, room.number])).id;
    await f.clean(task);
    const a = await f.report("high"), b = await f.report("urgent");
    await f.inspect(task, "failed");
    assert.deepEqual(await state(room), ["maintenance", "reclean_required"]);
    await f.claim(a); await f.diagnose(a, "serviceable");
    assert.equal(await blocked(room), true);
    await f.claim(b); await f.diagnose(b, "serviceable");
    assert.deepEqual([await blocked(room), await state(room)], [false, ["dirty", "reclean_required"]]);
  });

  await test("a room being assigned while it is reported ends up refused or flagged, never missed", async () => {
    const f = await setup(), stay = await f.book(), other = await suite.connect();
    try {
      await other.query("begin");
      await rpc(other, "front_desk_assign_room", { p_reservation_id: stay, p_room_id: f.rooms[0].id, p_reason: "Race", p_staff_user_id: f.users.front_desk });
      const report = f.report("urgent");
      await new Promise(done => setTimeout(done, 200));
      await other.query("commit");
      await report;
    } finally { await other.end(); }
    assert.deepEqual([await blocked(f.rooms[0]), await state(f.rooms[0])], [true, ["maintenance", "clean"]]);
    assert.equal((await row("select room_id from reservations where id=$1", [stay])).room_id, f.rooms[0].id);
  });

  console.log(`${passed} passed, ${failed} failed`);
  if (failed) process.exitCode = 1;
} finally { await suite.close(); }
