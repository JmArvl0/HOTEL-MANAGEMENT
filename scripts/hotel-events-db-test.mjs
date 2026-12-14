// Run after backend-remediation-db-test.mjs on the isolated loopback Postgres cluster.
import assert from "node:assert/strict";
import { hotelFixture, hotelTestDatabase } from "./hotel-db-test-helpers.mjs";

const suite = await hotelTestDatabase();
const { db } = suite;
const save = (actor, over = {}) => {
  const event = { id: null, name: "City fiesta", type: "local_event", start: "2027-01-20", end: "2027-01-21", confirmed: true, note: "", ...over };
  return db.query("select save_hotel_event($1,$2,$3,$4,$5,$6,$7,$8) id", [event.id, event.name, event.type, event.start, event.end, event.confirmed, event.note, actor]).then(result => result.rows[0].id);
};
try {
  // Official dates: 20 for 2026, and 20 for 2027 of which two wait for their own proclamation.
  const seeded = (await db.query("select extract(year from start_date)::int as year,count(*)::int n,count(*) filter(where not confirmed)::int open from hotel_events group by 1 order by 1")).rows;
  assert.deepEqual(seeded, [{ year: 2026, n: 20, open: 0 }, { year: 2027, n: 20, open: 2 }]);
  const on = async date => (await db.query("select name from hotel_events where start_date=$1", [date])).rows.map(row => row.name);
  assert.deepEqual(await on("2026-08-31"), ["National Heroes Day"]);
  assert.deepEqual(await on("2027-03-26"), ["Good Friday"]);
  assert.deepEqual(await on("2027-02-25"), [], "EDSA anniversary is a working day");
  assert.equal((await db.query("select bool_and(note like '%Proclamation No.%') ok from hotel_events where confirmed")).rows[0].ok, true);

  const { users } = await hotelFixture(db);
  for (const role of ["guest", "front_desk", "housekeeping", "accounting"]) {
    await assert.rejects(save(users[role]), /EVENT_FORBIDDEN/, role);
    await assert.rejects(db.query("select delete_hotel_event((select id from hotel_events limit 1),$1)", [users[role]]), /EVENT_FORBIDDEN/, role);
  }
  await assert.rejects(save(null), /EVENT_FORBIDDEN/);
  for (const bad of [{ name: " " }, { name: "x".repeat(81) }, { type: "party" }, { type: null }, { start: null }, { end: "2027-01-01" }, { end: "2027-04-01" }, { confirmed: null }, { note: "x".repeat(201) }])
    await assert.rejects(save(users.manager, bad), /INVALID_EVENT/, JSON.stringify(bad));

  const id = await save(users.manager, { name: "  City fiesta " });
  await assert.rejects(save(users.owner, { name: "city FIESTA" }), /EVENT_EXISTS/);
  assert.equal(await save(users.owner, { id, name: "City fiesta", end: "2027-01-22", confirmed: false }), id);
  const saved = (await db.query("select name,end_date::text as end,confirmed,note,updated_by from hotel_events where id=$1", [id])).rows[0];
  assert.deepEqual(saved, { name: "City fiesta", end: "2027-01-22", confirmed: false, note: null, updated_by: users.owner });
  await assert.rejects(save(users.owner, { id: "00000000-0000-4000-8000-000000000000" }), /EVENT_NOT_FOUND/);
  await db.query("select delete_hotel_event($1,$2)", [id, users.manager]);
  await assert.rejects(db.query("select delete_hotel_event($1,$2)", [id, users.manager]), /EVENT_NOT_FOUND/);
  const log = (await db.query("select action,user_id,before_data->>'name' before,after_data->>'name' after from audit_logs where entity_type='hotel_event' and entity_id=$1 order by created_at", [id])).rows;
  assert.deepEqual(log, [
    { action: "create_hotel_event", user_id: users.manager, before: null, after: "City fiesta" },
    { action: "update_hotel_event", user_id: users.owner, before: "City fiesta", after: "City fiesta" },
    { action: "delete_hotel_event", user_id: users.manager, before: "City fiesta", after: null }
  ]);

  await db.query("update user_accounts set active=false where id=$1", [users.manager]);
  await assert.rejects(save(users.manager), /EVENT_FORBIDDEN/);

  for (const role of ["anon", "authenticated"]) {
    await db.query(`set role ${role}`);
    await assert.rejects(db.query("select * from hotel_events"), /permission denied/);
    await assert.rejects(save(users.owner), /permission denied/);
    await assert.rejects(db.query("select delete_hotel_event($1,$2)", [id, users.owner]), /permission denied/);
    await db.query("reset role");
  }
  await db.query("set role service_role");
  assert.equal((await db.query("select * from hotel_events")).rowCount, 40);
  await assert.rejects(db.query("delete from hotel_events"), /permission denied/);
  await assert.rejects(db.query("insert into hotel_events(name,event_type,start_date,end_date) values('x1','local_event',current_date,current_date)"), /permission denied/);
  await save(users.owner);
  await db.query("reset role");
  console.log("PASS hotel events database test");
} finally { await suite.close(); }
