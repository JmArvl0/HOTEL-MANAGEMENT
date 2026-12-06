// Arrival room planning: full-date suggestions, and the physical readiness recheck at check-in.
// Runs on a disposable clone of the replayed migrations; the hosted database is never touched.
import assert from 'node:assert/strict';
import {hotelFixture,hotelTestDatabase,rpc} from './hotel-db-test-helpers.mjs';

const testDb = await hotelTestDatabase();
const {db} = testDb;
let checks = 0;
const check = (name, condition) => { assert.ok(condition, name); checks++; console.log('PASS ' + name); };
const q = async (sql, args = []) => (await db.query(sql, args)).rows;

try {
  const f = await hotelFixture(db, 4);
  const [ready, dirty, blocked, occupiedMidStay] = f.rooms;
  await q("update rooms set status='dirty',housekeeping='dirty' where id=$1", [dirty.id]);
  await q("insert into maintenance_orders(room_id,room_number,issue,priority,status,serviceability_impact) values($1,$2,'Arrival block','normal','assigned','blocked')", [blocked.id, blocked.number]);

  // Another guest occupies one room from arrival+1 onward, so it is not free for the whole stay.
  const other = (await q(`insert into reservations(guest_id,user_id,guest_name,room_id,room_number,room_type,check_in,check_out,status,total)
    values($1,$2,'Other guest',$3,$4,$5,hotel_today()+3,hotel_today()+6,'checked_in',100) returning id`,
    [f.guest, f.users.guest, occupiedMidStay.id, occupiedMidStay.number, f.type]))[0].id;
  await q("insert into reservation_room_assignments(reservation_id,room_id,check_in,check_out,status) values($1,$2,hotel_today()+3,hotel_today()+6,'active')", [other, occupiedMidStay.id]);

  // Future arrival (unassigned): the stay covers nights +2 to +5.
  const future = (await q(`insert into reservations(guest_id,user_id,guest_name,room_type,check_in,check_out,status,total)
    values($1,$2,'Planned arrival',$3,hotel_today()+2,hotel_today()+5,'confirmed',300) returning id`,
    [f.guest, f.users.guest, f.type]))[0].id;
  const futureRooms = await q('select room_id,ready_now,reserved_type from front_desk_arrival_room_suggestions($1)', [future]);
  const futureIds = new Set(futureRooms.map(row => row.room_id));

  check('a dirty room that will be cleaned before a future arrival is suggested as ready by arrival',
    futureIds.has(dirty.id) && futureRooms.find(row => row.room_id === dirty.id).ready_now === false);
  check('a room that is ready now is suggested as ready now',
    futureRooms.find(row => row.room_id === ready.id)?.ready_now === true);
  check('a room under a Maintenance block is never suggested, even for a future arrival',
    !futureIds.has(blocked.id));
  check('a room another stay occupies during the arrival window is not suggested',
    !futureIds.has(occupiedMidStay.id));
  check('the reserved room type is listed first', futureRooms[0]?.reserved_type === true);

  // Same-day arrival: the room must be clean now, so a dirty room is not suggested.
  const today = (await q(`insert into reservations(guest_id,user_id,guest_name,room_type,check_in,check_out,status,total)
    values($1,$2,'Same-day arrival',$3,hotel_today(),hotel_today()+2,'confirmed',200) returning id`,
    [f.guest, f.users.guest, f.type]))[0].id;
  const todayIds = new Set((await q('select room_id from front_desk_arrival_room_suggestions($1)', [today])).map(row => row.room_id));
  check('a dirty room is not suggested for an arrival today', !todayIds.has(dirty.id));
  check('a clean room is suggested for an arrival today', todayIds.has(ready.id));

  // Check-in rechecks physical readiness even though the suggestion showed it as ready by arrival.
  // The policy override lets the check run at any hour of the arrival date.
  const policyOverride = '{"checkInTime":"00:00","earlyCheckInAllowed":true}';
  const checkinStay = (await q(`insert into reservations(guest_id,user_id,guest_name,room_id,room_number,room_type,check_in,check_out,status,total,identity_status,operational_policy_snapshot)
    values($1,$2,'Check-in guest',$3,$4,$5,hotel_today(),hotel_today()+2,'confirmed',300,'verified',current_operational_policy_snapshot()||$6::jsonb) returning id`,
    [f.guest, f.users.guest, dirty.id, dirty.number, f.type, policyOverride]))[0].id;
  await q("insert into invoices(reservation_id,guest_name,amount,paid,balance,status) values($1,'Check-in guest',300,300,0,'paid')", [checkinStay]);
  await assert.rejects(rpc(db, 'front_desk_check_in', {p_reservation_id: checkinStay, p_room_id: dirty.id, p_staff_user_id: f.users.front_desk}), /ROOM_NOT_READY/);
  console.log('PASS check-in refuses a room that is still dirty, even if it was suggested for arrival');
  checks++;

  await q("update rooms set status='available',housekeeping='clean' where id=$1", [dirty.id]);
  await rpc(db, 'front_desk_check_in', {p_reservation_id: checkinStay, p_room_id: dirty.id, p_staff_user_id: f.users.front_desk});
  const after = (await q('select status from reservations where id=$1', [checkinStay]))[0];
  check('check-in succeeds once the room is clean and available', after.status === 'checked_in');

  console.log(JSON.stringify({checksPassed: checks, scope: 'Real isolated PostgreSQL functions; owned database clone discarded; hosted database untouched'}));
} finally {
  await testDb.close();
}
