// Behaviour checks for 20261215100000_guest_request_closes_work_order.sql.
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
  const f = await hotelFixture(db, 2);
  const tech = randomUUID(), other = randomUUID(), guestUser = randomUUID();
  for (const [id, role] of [[tech, "maintenance"], [other, "maintenance"], [guestUser, "guest"]]) {
    await db.query("insert into user_accounts(id,email,name,role,password_hash,active,account_status) values($1,$2,$3,$4,'offline-test-placeholder',true,'active')",
      [id, `${f.tag}-${id.slice(0, 8)}@example.invalid`, `Repair ${role}`, role]);
  }
  const stay = (await row(`insert into reservations(guest_id,user_id,guest_name,room_type,room_id,room_number,status,check_in,check_out,total)
    values($1,$2,'Repair guest',$3,$4,$5,'checked_in',hotel_today()-1,hotel_today()+1,1000) returning id`,
    [f.guest, guestUser, f.type, f.rooms[0].id, f.rooms[0].number])).id;
  await db.query("update rooms set status='occupied' where id=$1", [f.rooms[0].id]);
  const orderOf = request => row("select * from maintenance_orders where guest_request_id=$1", [request]);
  const requestOf = id => row("select * from guest_requests where id=$1", [id]);
  const roomState = () => row("select status,housekeeping from rooms where id=$1", [f.rooms[0].id]);
  const events = async order => (await db.query("select event_type from maintenance_order_events where order_id=$1 order by event_type", [order])).rows.map(event => event.event_type); // events in one transaction share a time, so compare names, not order
  const audits = async order => Number((await row("select count(*) n from audit_logs where entity_type='maintenance_order' and entity_id=$1 and action='maintenance_complete_from_guest_request'", [order])).n);
  // Approval routes the request to Maintenance and opens its work order.
  const approved = async (text = "Shower is cold") => {
    const { id } = await row("insert into guest_requests(reservation_id,guest_id,request,department,status,approval_status) values($1,$2,$3,'maintenance','open','pending') returning id", [stay, f.guest, text]);
    await db.query("update guest_requests set approval_status='approved' where id=$1", [id]);
    assert.equal((await orderOf(id)).status, "open");
    return id;
  };
  const complete = (id, note, actor = tech) => rpc(db, "staff_progress_guest_request", { p_request_id: id, p_action: "complete", p_staff_user_id: actor, ...(note === undefined ? {} : { p_repair_note: note }) });

  await test("completing without a repair note changes nothing", async () => {
    const id = await approved();
    const before = [await requestOf(id), await orderOf(id), await roomState()];
    await assert.rejects(complete(id), /REPAIR_NOTE_REQUIRED/);
    await assert.rejects(complete(id, "   "), /REPAIR_NOTE_REQUIRED/);
    assert.deepEqual([await requestOf(id), await orderOf(id), await roomState()], before);
  });

  await test("completing with a note closes the work order with the repair recorded", async () => {
    const id = await approved();
    const room = await roomState();
    await complete(id, "  Replaced the heater element; hot water tested.  ");
    const order = await orderOf(id);
    assert.equal((await requestOf(id)).status, "completed");
    assert.deepEqual([order.status, order.assigned_user_id, order.started_by, order.resolved_by, order.completed_by], ["completed", tech, tech, tech, tech]);
    assert.equal(order.resolution, "Replaced the heater element; hot water tested.");
    assert.equal(order.diagnosis, "Replaced the heater element; hot water tested.");
    assert.ok(order.resolved_at && order.completed_at);
    assert.deepEqual((await events(order.id)).filter(type => type === "resolved" || type === "closed"), ["closed", "resolved"]);
    assert.equal(await audits(order.id), 1);
    assert.deepEqual(await roomState(), room);
    assert.equal(Number((await row("select count(*) n from housekeeping_tasks where source_type='maintenance_order' and source_id=$1", [order.id])).n), 0);
    await assert.rejects(complete(id, "again"), /REQUEST_ALREADY_CLOSED/);
    assert.equal(await audits(order.id), 1);
  });

  await test("a diagnosis already recorded is kept", async () => {
    const id = await approved();
    await db.query("update maintenance_orders set status='in_progress',assigned_user_id=$2,started_by=$2,started_at=now(),diagnosis='Thermostat failed' where guest_request_id=$1", [id, tech]);
    await complete(id, "Thermostat replaced");
    const order = await orderOf(id);
    assert.deepEqual([order.status, order.diagnosis, order.resolution], ["completed", "Thermostat failed", "Thermostat replaced"]);
  });

  await test("another technician's work order is not closed", async () => {
    const id = await approved();
    await db.query("update maintenance_orders set status='assigned',assigned_user_id=$2 where guest_request_id=$1", [id, other]);
    const before = [await requestOf(id), await orderOf(id)];
    await assert.rejects(complete(id, "Fixed it"), /WORK_ORDER_ASSIGNED_TO_ANOTHER_TECHNICIAN/);
    assert.deepEqual([await requestOf(id), await orderOf(id)], before);
  });

  await test("a work order that blocks its room must be resolved from Maintenance orders", async () => {
    const id = await approved();
    await db.query("update maintenance_orders set status='in_progress',assigned_user_id=$2,serviceability_impact='blocked',serviceability_reason='Leak' where guest_request_id=$1", [id, tech]);
    const before = [await requestOf(id), await orderOf(id), await roomState()];
    await assert.rejects(complete(id, "Fixed the leak"), /WORK_ORDER_BLOCKS_ROOM/);
    assert.deepEqual([await requestOf(id), await orderOf(id), await roomState()], before);
  });

  await test("an already resolved work order is closed without a new note", async () => {
    const id = await approved();
    await db.query("update maintenance_orders set status='resolved',assigned_user_id=$2,diagnosis='Loose fitting',resolution='Tightened',resolved_by=$2,resolved_at=now() where guest_request_id=$1", [id, tech]);
    await complete(id);
    const order = await orderOf(id);
    assert.deepEqual([order.status, order.resolution, order.completed_by], ["completed", "Tightened", tech]);
    assert.deepEqual((await events(order.id)).filter(type => type === "resolved" || type === "closed"), ["closed"], "no second resolved event");
  });

  await test("starting a request and the three-argument call still work", async () => {
    const id = await approved();
    await db.query("select staff_progress_guest_request($1,'start',$2)", [id, tech]);
    assert.equal((await requestOf(id)).status, "in_progress");
    assert.equal((await orderOf(id)).status, "open");
    await assert.rejects(db.query("select staff_progress_guest_request($1,'complete',$2)", [id, tech]), /REPAIR_NOTE_REQUIRED/);
  });

  await test("the function stays service-role only", async () => {
    const grants = (await db.query("select grantee from information_schema.routine_privileges where routine_schema='public' and routine_name='staff_progress_guest_request' and privilege_type='EXECUTE'")).rows.map(grant => grant.grantee);
    assert.ok(!grants.some(grantee => ["PUBLIC", "anon", "authenticated"].includes(grantee)), grants.join(","));
    assert.equal(Number((await row("select count(*) n from pg_proc where proname='staff_progress_guest_request'")).n), 1);
  });
} finally {
  console.log(`${passed} passed, ${failed} failed`);
  await suite.close();
}
if (failed) process.exitCode = 1;
