// Behaviour checks for 20261224040000_housekeeping_hand_over.sql.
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
const CHECKLIST = { bed_and_linen: true, bathroom: true, trash: true, amenities: true, damage_found: false };

try {
  const f = await hotelFixture(db, 12);
  const ana = randomUUID(), ben = randomUUID();
  for (const id of [ana, ben]) await db.query("insert into user_accounts(id,email,name,role,password_hash,active,account_status) values($1,$2,'Test worker','housekeeping','offline-test-placeholder',true,'active')", [id, `${f.tag}-${id.slice(0, 8)}@example.invalid`]);
  let next = 0;
  const job = async (type = "checkout_cleaning", status = "dirty", housekeeping = "dirty") => {
    const room = f.rooms[next++];
    await db.query("update rooms set status=$2,housekeeping=$3 where id=$1", [room.id, status, housekeeping]);
    const { id } = await row("insert into housekeeping_tasks(room_id,room_number,task,task_type,status) values($1,$2,'Hand over test',$3,'pending') returning id", [room.id, room.number, type]);
    return { id, room: room.id };
  };
  const task = id => row("select * from housekeeping_tasks where id=$1", [id]);
  const roomState = async id => (await row("select housekeeping from rooms where id=$1", [id])).housekeeping;
  const start = (id, who) => rpc(db, "housekeeping_start_task", { p_task_id: id, p_staff_user_id: who });
  const finish = (id, who) => rpc(db, "housekeeping_complete_task", { p_task_id: id, p_checklist: CHECKLIST, p_notes: null, p_staff_user_id: who });
  const defer = (id, who) => rpc(db, "housekeeping_defer_task", { p_task_id: id, p_reason: "Guest asked for later", p_staff_user_id: who });
  const move = async (id, to, by, extra = {}) => rpc(db, "housekeeping_hand_over_task", { p_task_id: id, p_assigned_user_id: to, p_reason: "Shift ended", p_expected_version: (await task(id)).version, p_staff_user_id: by, ...extra });

  await test("a worker hands over a started room and the teammate finishes it", async () => {
    const { id, room } = await job();
    await start(id, ana);
    await move(id, ben, ana);
    const moved = await task(id);
    assert.deepEqual([moved.status, moved.assigned_user_id, moved.started_by, moved.started_at], ["assigned", ben, null, null]);
    assert.match(moved.notes, /Handed over: Shift ended/);
    assert.equal(await roomState(room), "dirty");
    await assert.rejects(finish(id, ana), /TASK_NOT_COMPLETABLE/);
    await assert.rejects(start(id, ana), /TASK_ASSIGNED_TO_ANOTHER_WORKER/);
    await start(id, ben);
    await finish(id, ben);
    assert.equal(await roomState(room), "clean");
    const history = await row("select previous_user_id,assigned_by,reason from housekeeping_task_assignments where task_id=$1 and assigned_user_id=$2", [id, ben]);
    assert.deepEqual(history, { previous_user_id: ana, assigned_by: ana, reason: "Shift ended" });
    const audit = await row("select before_data,after_data from audit_logs where entity_id=$1 and action='housekeeping_hand_over_task'", [id]);
    assert.deepEqual([audit.before_data.startedBy, audit.after_data.assignedUserId, audit.after_data.reason], [ana, ben, "Shift ended"]);
  });

  await test("the Manager or Owner frees the started room of a worker whose account is off", async () => {
    for (const by of [f.users.manager, f.users.owner]) {
      const { id, room } = await job();
      await start(id, ana);
      await db.query("update user_accounts set active=false where id=$1", [ana]);
      try { await move(id, null, by); } finally { await db.query("update user_accounts set active=true where id=$1", [ana]); }
      assert.deepEqual([(await task(id)).status, (await task(id)).assigned_user_id, await roomState(room)], ["pending", null, "dirty"]);
      await start(id, ben);
      await finish(id, ben);
      assert.equal(await roomState(room), "clean");
    }
  });

  await test("nobody else can move the task, and bad requests change nothing", async () => {
    const { id } = await job();
    await assert.rejects(move(id, ben, f.users.manager), /TASK_NOT_HANDED_OVER/);
    await start(id, ana);
    const before = await task(id);
    await assert.rejects(move(id, ben, ben), /TASK_ASSIGNED_TO_ANOTHER_WORKER/);
    await assert.rejects(move(id, ben, f.users.front_desk), /HOTEL_FORBIDDEN/);
    await assert.rejects(move(id, f.users.front_desk, ana), /INVALID_HOUSEKEEPING_ASSIGNEE/);
    await assert.rejects(move(id, ana, ana), /SAME_HOUSEKEEPING_ASSIGNEE/);
    await assert.rejects(move(id, ben, ana, { p_reason: " " }), /HAND_OVER_REASON_REQUIRED/);
    await assert.rejects(move(id, ben, ana, { p_expected_version: before.version - 1 }), /STALE_VERSION/);
    assert.deepEqual(await task(id), before);
    await finish(id, ana);
    await assert.rejects(move(id, ben, ana), /TASK_NOT_HANDED_OVER/);
  });

  await test("two hand overs at once have one winner", async () => {
    const { id } = await job();
    await start(id, ana);
    const peer = await suite.connect();
    try {
      const args = { p_task_id: id, p_reason: "Shift ended", p_expected_version: (await task(id)).version };
      const tries = await Promise.allSettled([
        rpc(db, "housekeeping_hand_over_task", { ...args, p_assigned_user_id: ben, p_staff_user_id: ana }),
        rpc(peer, "housekeeping_hand_over_task", { ...args, p_assigned_user_id: null, p_staff_user_id: f.users.manager }),
      ]);
      assert.equal(tries.filter(item => item.status === "fulfilled").length, 1);
    } finally { await peer.end(); }
  });

  await test("Do later puts back the room state from before the work", async () => {
    for (const before of ["dirty", "clean"]) {
      const { id, room } = await job("stayover_cleaning", "occupied", before);
      await start(id, ana);
      assert.equal(await roomState(room), "cleaning");
      await defer(id, ana);
      assert.equal(await roomState(room), before);
      await start(id, ana);
      await finish(id, ana);
      assert.equal(await roomState(room), "clean");
    }
    // Work started before the migration has no saved state.
    const { id, room } = await job("stayover_cleaning", "occupied", "clean");
    await start(id, ana);
    await db.query("update housekeeping_tasks set room_state_before=null where id=$1", [id]);
    await defer(id, ana);
    assert.equal(await roomState(room), "dirty");
  });

  await test("a deferred task that is handed over stays deferred", async () => {
    const { id } = await job("stayover_cleaning", "occupied");
    await start(id, ana);
    await defer(id, ana);
    await move(id, ben, ana);
    assert.deepEqual([(await task(id)).status, (await task(id)).assigned_user_id], ["deferred", ben]);
    await start(id, ben);
  });

  await test("a guest request that is put off or handed over can be started again", async () => {
    const room = f.rooms[next++];
    const stay = (await row(`insert into reservations(guest_id,user_id,guest_name,room_type,room_id,room_number,status,check_in,check_out,total)
      values($1,$2,'Test guest',$3,$4,$5,'checked_in',hotel_today()-1,hotel_today()+1,1000) returning id`, [f.guest, f.users.guest, f.type, room.id, room.number])).id;
    const { id: request } = await row("insert into guest_requests(reservation_id,guest_id,request,department,status,approval_status) values($1,$2,'Extra blanket','housekeeping','open','pending') returning id", [stay, f.guest]);
    await db.query("update guest_requests set approval_status='approved' where id=$1", [request]);
    const { id } = await row("select id from housekeeping_tasks where guest_request_id=$1", [request]);
    const progress = (action, who) => rpc(db, "staff_progress_guest_request", { p_request_id: request, p_action: action, p_staff_user_id: who });
    const status = async () => [(await row("select status from guest_requests where id=$1", [request])).status, (await task(id)).status];
    await progress("start", ana);
    await defer(id, ana);
    assert.deepEqual(await status(), ["open", "deferred"]);
    await progress("start", ana);
    await move(id, ben, ana);
    assert.deepEqual(await status(), ["open", "assigned"]);
    await progress("start", ben);
    await progress("complete", ben);
    assert.deepEqual(await status(), ["completed", "completed"]);
    assert.equal(await roomState(room.id), "clean");
  });

  await test("signed-out and browser roles cannot call the new functions", async () => {
    for (const name of ["housekeeping_hand_over_task(text,uuid,text,integer,uuid)", "housekeeping_release_started_work(housekeeping_tasks)", "housekeeping_defer_task(text,text,uuid)"])
      for (const who of ["anon", "authenticated"]) assert.equal((await row("select has_function_privilege($1,$2,'execute') ok", [who, `public.${name}`])).ok, false);
  });
} finally {
  console.log(`${passed} passed, ${failed} failed`);
  await suite.close();
}
if (failed) process.exitCode = 1;
