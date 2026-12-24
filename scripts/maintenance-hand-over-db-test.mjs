// Behaviour checks for 20261224050000_maintenance_hand_over.sql.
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
  const f = await hotelFixture(db, 12);
  const ana = randomUUID(), ben = randomUUID();
  for (const [id, name] of [[ana, "Ana"], [ben, "Ben"]]) await db.query("insert into user_accounts(id,email,name,role,password_hash,active,account_status) values($1,$2,$3,'maintenance','offline-test-placeholder',true,'active')", [id, `${f.tag}-${name}@example.invalid`, name]);
  let next = 0;
  const report = async (priority = "normal") => {
    const room = f.rooms[next++];
    const id = Object.values((await rpc(db, "maintenance_create_work_order", { p_room_id: room.id, p_target_type: "room", p_target_label: null, p_category: "Plumbing", p_description: "Leak in the sink", p_priority: priority, p_reservation_id: null, p_guest_request_id: null, p_source_type: "manual", p_source_id: null, p_idempotency_key: randomUUID(), p_staff_user_id: ana }))[0])[0];
    return { id, room: room.id };
  };
  const order = id => row("select * from maintenance_orders where id=$1", [id]);
  const roomStatus = async id => (await row("select status from rooms where id=$1", [id])).status;
  const claim = (id, who, client = db) => rpc(client, "maintenance_assign_work_order", { p_order_id: id, p_assigned_user_id: null, p_staff_user_id: who });
  const start = (id, who) => rpc(db, "maintenance_start_work_order", { p_order_id: id, p_staff_user_id: who });
  const cause = (id, who, impact = "serviceable") => rpc(db, "maintenance_record_diagnosis", { p_order_id: id, p_diagnosis: "Loose pipe", p_severity: "normal", p_serviceability_impact: impact, p_serviceability_reason: impact === "serviceable" ? null : "Wet floor", p_parts_required: false, p_parts_status: "none", p_external_service_required: false, p_estimated_completion: null, p_staff_user_id: who });
  const hold = (id, who) => rpc(db, "maintenance_defer_work_order", { p_order_id: id, p_status: "waiting_parts", p_reason: "New valve", p_parts_status: "ordered", p_estimated_completion: null, p_staff_user_id: who });
  const fix = (id, who) => rpc(db, "maintenance_resolve_work_order", { p_order_id: id, p_resolution: "Tightened", p_cleanup_required: false, p_staff_user_id: who });
  const close = (id, who) => rpc(db, "maintenance_close_work_order", { p_order_id: id, p_staff_user_id: who });
  const move = async (id, to, by, extra = {}) => rpc(db, "maintenance_hand_over_order", { p_order_id: id, p_assigned_user_id: to, p_reason: "Shift ended", p_expected_version: (await order(id)).version, p_staff_user_id: by, ...extra });
  const active = id => db.query("select assigned_user_id from maintenance_order_assignments where order_id=$1 and released_at is null", [id]).then(result => result.rows.map(item => item.assigned_user_id));

  await test("two technicians who claim at once have one winner", async () => {
    const { id } = await report(), peer = await suite.connect();
    try {
      const tries = await Promise.allSettled([claim(id, ana), claim(id, ben, peer)]);
      assert.equal(tries.filter(item => item.status === "fulfilled").length, 1);
      assert.match(tries.find(item => item.status === "rejected").reason.message, /WORK_ORDER_ASSIGNED_TO_ANOTHER_TECHNICIAN/);
      const winner = tries[0].status === "fulfilled" ? ana : ben;
      assert.equal((await order(id)).assigned_user_id, winner);
      assert.deepEqual(await active(id), [winner]);
      await claim(id, winner); // The same technician can repeat an unclear claim.
    } finally { await peer.end(); }
  });

  await test("a technician hands over a started repair, and the teammate finishes it", async () => {
    const { id, room } = await report("urgent");
    await claim(id, ana); await start(id, ana); await cause(id, ana, "blocked");
    await move(id, ben, ana);
    const moved = await order(id);
    assert.deepEqual([moved.status, moved.assigned_user_id, moved.assignee, moved.diagnosis, moved.serviceability_impact], ["assigned", ben, "Ben", "Loose pipe", "blocked"]);
    assert.match(moved.notes, /Handed over: Shift ended/);
    assert.equal(await roomStatus(room), "maintenance");
    assert.deepEqual(await active(id), [ben]);
    await assert.rejects(start(id, ana), /WORK_ORDER_ASSIGNED_TO_ANOTHER_TECHNICIAN/);
    await start(id, ben); await fix(id, ben); await close(id, ben);
    assert.equal(await roomStatus(room), "dirty");
    const audit = await row("select before_data,after_data from audit_logs where entity_id=$1 and action='maintenance_hand_over_order'", [id]);
    assert.deepEqual([audit.before_data.assignedUserId, audit.after_data.assignedUserId, audit.after_data.reason], [ana, ben, "Shift ended"]);
    assert.equal((await row("select count(*)::int n from maintenance_order_events where order_id=$1 and event_type='handed_over'", [id])).n, 1);
  });

  await test("the Manager or Owner frees a blocked room whose technician's account is off", async () => {
    for (const by of [f.users.manager, f.users.owner]) {
      const { id, room } = await report("urgent");
      await claim(id, ana); await start(id, ana); await cause(id, ana, "blocked");
      await db.query("update user_accounts set active=false where id=$1", [ana]);
      try { await move(id, null, by); } finally { await db.query("update user_accounts set active=true where id=$1", [ana]); }
      assert.deepEqual([(await order(id)).status, (await order(id)).assigned_user_id, (await order(id)).assignee, await roomStatus(room)], ["open", null, null, "maintenance"]);
      assert.deepEqual(await active(id), []);
      await claim(id, ben); await start(id, ben); await fix(id, ben);
      assert.notEqual(await roomStatus(room), "maintenance");
    }
  });

  await test("a repair on hold stays on hold, and anyone can pick it up", async () => {
    const { id } = await report();
    await claim(id, ana); await start(id, ana); await hold(id, ana);
    await move(id, null, ana);
    assert.deepEqual([(await order(id)).status, (await order(id)).waiting_reason, (await order(id)).assigned_user_id], ["waiting_parts", "New valve", null]);
    await claim(id, ben); await start(id, ben);
  });

  await test("a fixed repair goes only to a named technician, who closes it", async () => {
    const { id } = await report();
    await claim(id, ana); await start(id, ana); await cause(id, ana); await fix(id, ana);
    await assert.rejects(move(id, null, f.users.manager), /FIXED_ORDER_NEEDS_TECHNICIAN/);
    await move(id, ben, f.users.manager);
    assert.equal((await order(id)).status, "resolved");
    await close(id, ben);
    await assert.rejects(move(id, ana, f.users.manager), /WORK_ORDER_NOT_HANDED_OVER/);
  });

  await test("nobody else can move a repair, and bad requests change nothing", async () => {
    const { id } = await report();
    await assert.rejects(move(id, ben, f.users.manager), /WORK_ORDER_NOT_HANDED_OVER/);
    await claim(id, ana); await start(id, ana);
    const before = await order(id);
    await assert.rejects(move(id, ben, ben), /WORK_ORDER_ASSIGNED_TO_ANOTHER_TECHNICIAN/);
    await assert.rejects(move(id, ben, f.users.front_desk), /HOTEL_FORBIDDEN/);
    await assert.rejects(move(id, f.users.housekeeping, ana), /INVALID_MAINTENANCE_ASSIGNEE/);
    await assert.rejects(move(id, ana, ana), /SAME_MAINTENANCE_ASSIGNEE/);
    await assert.rejects(move(id, ben, ana, { p_reason: " " }), /HAND_OVER_REASON_REQUIRED/);
    await assert.rejects(move(id, ben, ana, { p_expected_version: before.version - 1 }), /STALE_VERSION/);
    assert.deepEqual(await order(id), before);
  });

  await test("signed-out and browser roles cannot call the changed functions", async () => {
    for (const name of ["maintenance_hand_over_order(text,uuid,text,integer,uuid)", "maintenance_assign_work_order(text,uuid,uuid)"])
      for (const who of ["anon", "authenticated"]) assert.equal((await row("select has_function_privilege($1,$2,'execute') ok", [who, `public.${name}`])).ok, false);
  });
} finally {
  console.log(`${passed} passed, ${failed} failed`);
  await suite.close();
}
if (failed) process.exitCode = 1;
