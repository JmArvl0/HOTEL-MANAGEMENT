// Behaviour checks for 20261215110000_maintenance_request_room_number.sql.
// Loopback-only: uses hotel-db-test-helpers (127.0.0.1:55432), never .env or a remote project.
// First run scripts/backend-remediation-db-test.mjs so the template holds every migration.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { hotelFixture, hotelTestDatabase } from "./hotel-db-test-helpers.mjs";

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
  const guestUser = randomUUID();
  await db.query("insert into user_accounts(id,email,name,role,password_hash,active,account_status) values($1,$2,'Room guest','guest','offline-test-placeholder',true,'active')", [guestUser, `${f.tag}-room@example.invalid`]);
  const booking = async (roomNumber) => (await row(`insert into reservations(guest_id,user_id,guest_name,room_type,room_id,room_number,status,check_in,check_out,total)
    values($1,$2,'Room guest',$3,$4,$5,'checked_in',hotel_today()-1,hotel_today()+1,1000) returning id`, [f.guest, guestUser, f.type, f.rooms[0].id, roomNumber])).id;
  const approve = async (reservation) => {
    const { id } = await row("insert into guest_requests(reservation_id,guest_id,request,department,status,approval_status) values($1,$2,'Light flickers','maintenance','open','pending') returning id", [reservation, f.guest]);
    await db.query("update guest_requests set approval_status='approved' where id=$1", [id]);
    return id;
  };

  await test("approving works when the booking has a room but no room number", async () => {
    const reservation = await booking(null);
    const request = await approve(reservation);
    assert.equal((await row("select approval_status from guest_requests where id=$1", [request])).approval_status, "approved");
    const order = await row("select * from maintenance_orders where guest_request_id=$1", [request]);
    assert.deepEqual([order.room_id, order.room_number, order.target_label, order.status, order.reservation_id], [f.rooms[0].id, f.rooms[0].number, f.rooms[0].number, "open", reservation]);
  });

  await test("the room record wins over an out-of-date booking copy", async () => {
    const request = await approve(await booking("OLD-NUMBER"));
    assert.equal((await row("select room_number from maintenance_orders where guest_request_id=$1", [request])).room_number, f.rooms[0].number);
  });

  await test("approving twice still opens one work order", async () => {
    const request = await approve(await booking(null));
    await db.query("update guest_requests set approval_status='pending' where id=$1", [request]);
    await db.query("update guest_requests set approval_status='approved' where id=$1", [request]);
    assert.equal(Number((await row("select count(*) n from maintenance_orders where guest_request_id=$1", [request])).n), 1);
  });

  await test("the backfill fills only missing room numbers and records which bookings", async () => {
    const empty = await booking(null), kept = await booking("KEEP-ME");
    const sql = readFileSync(new URL("../supabase/migrations/20261215110000_maintenance_request_room_number.sql", import.meta.url), "utf8");
    const backfill = sql.slice(sql.indexOf("with filled as"), sql.indexOf("notify pgrst"));
    await db.query(backfill);
    assert.equal((await row("select room_number from reservations where id=$1", [empty])).room_number, f.rooms[0].number);
    assert.equal((await row("select room_number from reservations where id=$1", [kept])).room_number, "KEEP-ME");
    const audit = await row("select after_data from audit_logs where action='backfill_reservation_room_number' order by created_at desc limit 1");
    assert.ok(audit.after_data.reservationIds.includes(empty));
    assert.ok(!audit.after_data.reservationIds.includes(kept));
    const before = Number((await row("select count(*) n from audit_logs where action='backfill_reservation_room_number'")).n);
    await db.query(backfill);
    assert.equal(Number((await row("select count(*) n from audit_logs where action='backfill_reservation_room_number'")).n), before, "a second run with nothing to fill writes no audit row");
  });
} finally {
  console.log(`${passed} passed, ${failed} failed`);
  await suite.close();
}
if (failed) process.exitCode = 1;
