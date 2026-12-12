// Behaviour checks for 20261212020000_guest_request_closes_room_task.sql.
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
  const guestUser = randomUUID(), worker = randomUUID(), other = randomUUID();
  for (const [id, role] of [[worker, "housekeeping"], [other, "housekeeping"], [guestUser, "guest"]]) {
    await db.query("insert into user_accounts(id,email,name,role,password_hash,active,account_status) values($1,$2,$3,$4,'offline-test-placeholder',true,'active')",
      [id, `${f.tag}-${id.slice(0, 8)}@example.invalid`, `Sync ${role}`, role]);
  }
  const stay = (await row(`insert into reservations(guest_id,user_id,guest_name,room_type,room_id,room_number,status,check_in,check_out,total)
    values($1,$2,'Sync guest',$3,$4,$5,'checked_in',hotel_today()-1,hotel_today()+1,1000) returning id`,
    [f.guest, guestUser, f.type, f.rooms[0].id, f.rooms[0].number])).id;
  const item = (await row("insert into inventory(id,name,category,quantity,reorder_point,unit,status) values($1,'Sync towels','Linen',5,1,'pcs','healthy') returning id", [`${f.tag}-towels`])).id;
  const taskOf = request => row("select * from housekeeping_tasks where guest_request_id=$1", [request]);
  const requestOf = id => row("select * from guest_requests where id=$1", [id]);
  const roomState = () => row("select status,housekeeping from rooms where id=$1", [f.rooms[0].id]);
  // Approval is what routes the request and creates its room task.
  const approved = async (stock = null) => {
    const { id } = await row("insert into guest_requests(reservation_id,guest_id,request,department,status,approval_status,inventory_item_id) values($1,$2,'Extra blanket','housekeeping','open','pending',$3) returning id", [stay, f.guest, stock]);
    await db.query("update guest_requests set approval_status='approved' where id=$1", [id]);
    assert.equal((await taskOf(id)).status, "pending");
    return id;
  };
  const progress = (id, action, actor = worker) => rpc(db, "staff_progress_guest_request", { p_request_id: id, p_action: action, p_staff_user_id: actor });
  const audits = async (task, action) => Number((await row("select count(*) n from audit_logs where entity_type='housekeeping_task' and entity_id=$1 and action=$2", [task, action])).n);
  const stockLeft = async () => Number((await row("select quantity from inventory where id=$1", [item])).quantity);

  await test("completing a request closes its task, uses stock once and leaves other work alone", async () => {
    const id = await approved(item), unrelated = await approved();
    const cleaning = (await row("insert into housekeeping_tasks(room_id,room_number,task,task_type,priority,status) values($1,$2,'Stayover','stayover_cleaning','normal','pending') returning id", [f.rooms[0].id, f.rooms[0].number])).id;
    const before = [await roomState(), await taskOf(unrelated), await row("select * from housekeeping_tasks where id=$1", [cleaning])];
    await progress(id, "complete");
    const task = await taskOf(id);
    assert.equal(task.status, "completed");
    assert.equal(task.completed_by, worker);
    assert.equal(task.assigned_user_id, worker);
    assert.ok(task.completed_at);
    assert.equal(task.inspection_status, "not_required");
    assert.equal((await requestOf(id)).status, "completed");
    assert.equal(await audits(task.id, "housekeeping_complete_task"), 1);
    assert.equal(await stockLeft(), 4);
    assert.deepEqual([await roomState(), await taskOf(unrelated), await row("select * from housekeeping_tasks where id=$1", [cleaning])], before);

    await assert.rejects(progress(id, "complete"), /REQUEST_ALREADY_CLOSED/);
    assert.deepEqual(await taskOf(id), task);
    assert.equal(await audits(task.id, "housekeeping_complete_task"), 1);
    assert.equal(await stockLeft(), 4);
  });

  await test("starting a request starts its task, then completing closes both", async () => {
    const id = await approved();
    await progress(id, "start");
    const started = await taskOf(id);
    assert.deepEqual([started.status, started.started_by, started.assigned_user_id], ["in_progress", worker, worker]);
    assert.equal(await audits(started.id, "housekeeping_start_task"), 1);
    await progress(id, "complete");
    assert.equal((await taskOf(id)).status, "completed");
  });

  await test("a request can still start while its room has other active work", async () => {
    const active = await approved(), waiting = await approved();
    await progress(active, "start");
    await progress(waiting, "start");
    assert.equal((await requestOf(waiting)).status, "in_progress");
    assert.equal((await taskOf(waiting)).status, "pending");
    assert.equal(await audits((await taskOf(waiting)).id, "housekeeping_start_task"), 0);
    await progress(waiting, "complete");
    assert.equal((await taskOf(waiting)).status, "completed");
    assert.equal((await taskOf(active)).status, "in_progress");
    await progress(active, "complete");
  });

  await test("another worker's task is not taken over on start, and closes on completion", async () => {
    const id = await approved();
    await db.query("update housekeeping_tasks set status='assigned',assigned_user_id=$2,assigned_at=now() where guest_request_id=$1", [id, other]);
    await progress(id, "start");
    assert.deepEqual([(await taskOf(id)).status, (await taskOf(id)).assigned_user_id], ["assigned", other]);
    await progress(id, "complete");
    const task = await taskOf(id);
    assert.deepEqual([task.status, task.assigned_user_id, task.completed_by], ["completed", other, worker]);
  });

  await test("completing from Tasks still completes the request", async () => {
    const id = await approved();
    const task = (await taskOf(id)).id;
    await rpc(db, "housekeeping_start_task", { p_task_id: task, p_staff_user_id: worker });
    await rpc(db, "housekeeping_complete_task", { p_task_id: task, p_checklist: {}, p_notes: null, p_staff_user_id: worker });
    assert.equal((await requestOf(id)).status, "completed");
    assert.equal(await audits(task, "housekeeping_complete_task"), 1);
  });

  await test("a refused completion changes neither the request nor the task", async () => {
    const id = await approved(item);
    await db.query("update inventory set quantity=0 where id=$1", [item]);
    await assert.rejects(progress(id, "complete"), /STOCK/);
    await assert.rejects(progress(id, "complete", f.users.front_desk), /REQUEST_DEPARTMENT_FORBIDDEN/);
    assert.deepEqual([(await requestOf(id)).status, (await taskOf(id)).status], ["open", "pending"]);
  });

  await test("withdrawing a request cancels its unclaimed task", async () => {
    // Older requests got their task before approval; that is the case withdrawal cleans up.
    const request = await row("insert into guest_requests(reservation_id,guest_id,request,department,status,approval_status) values($1,$2,'Extra blanket','housekeeping','open','pending') returning id,version", [stay, f.guest]);
    await db.query("insert into housekeeping_tasks(room_id,room_number,reservation_id,guest_request_id,task,task_type,priority,status,source_type,source_id) values($1,$2,$3,$4,'Extra blanket','guest_request','normal','pending','guest_request',$5)",
      [f.rooms[0].id, f.rooms[0].number, stay, request.id, request.id]);
    await rpc(db, "customer_withdraw_guest_request", { p_user_id: guestUser, p_request_id: request.id, p_expected_version: request.version });
    assert.deepEqual([(await requestOf(request.id)).status, (await taskOf(request.id)).status], ["cancelled", "cancelled"]);
    await assert.rejects(progress(request.id, "complete"), /REQUEST_NOT_APPROVED/);
  });
} finally {
  console.log(`${passed} passed, ${failed} failed`);
  await suite.close();
}
if (failed) process.exitCode = 1;
