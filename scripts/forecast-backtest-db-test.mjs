// Run after backend-remediation-db-test.mjs on the isolated loopback Postgres cluster.
import assert from "node:assert/strict";
import { hotelTestDatabase } from "./hotel-db-test-helpers.mjs";
import { assertSampleTarget, checkForecast, insertSampleHistory, manilaToday, sampleBookings } from "./sample-history.mjs";

// Sample data can never reach a hosted database.
for (const host of ["db.example.supabase.co", "aws-0-ap-southeast-1.pooler.supabase.com", "10.0.0.5"])
  assert.throws(() => assertSampleTarget({ host, database: "hotel_demo" }), /Refused/);
assert.throws(() => assertSampleTarget({ host: "127.0.0.1", database: "postgres" }), /Refused/);
assertSampleTarget({ host: "127.0.0.1", database: "hotel_demo" });

const suite = await hotelTestDatabase();
const { db } = suite;
try {
  const today = manilaToday();
  const bookings = sampleBookings({ today, months: 26 });
  assert.deepEqual(bookings, sampleBookings({ today, months: 26 }), "the same seed gives the same bookings");
  for (const status of ["checked_out", "checked_in", "confirmed", "cancelled", "no_show"]) assert(bookings.some(row => row.status === status), status);
  await insertSampleHistory(db, bookings, 20);
  await assert.rejects(insertSampleHistory(db, bookings, 20), /already has sample history/);

  const started = performance.now();
  const result = await checkForecast(db, today);
  console.log(`${bookings.length} bookings, ${result.nightsChecked} nights checked in ${Math.round(performance.now() - started)} ms`);
  console.table(result.scores);
  assert.equal(result.nightsChecked, 90);
  const score = key => result.scores.find(entry => entry.key === key);
  assert(score("week").meanError > 0 && score("week").meanError < 25);
  assert(score("next-day").meanError <= score("days-4-7").meanError, "tomorrow is easier than next week");
  for (const key of ["days-8-30", "days-31-60", "days-61-90"]) {
    assert(score(key).meanError < score(key).baselineError, `${key} beats repeating last week`);
    assert(score(key).insideRange >= 70 && score(key).insideRange <= 100, `${key} range`);
  }

  // Rerunning the same day replaces the row.
  await checkForecast(db, today);
  const saved = (await db.query("select * from analytics_backtests")).rows;
  assert.equal(saved.length, 1);
  assert.deepEqual(saved[0].scores, JSON.parse(JSON.stringify(result.scores)));

  for (const args of [["", today, today, 1, 1, "[]"], ["v", today, "2020-01-01", 1, 1, "[]"], ["v", today, today, -1, 1, "[]"], ["v", today, today, 1, 1, "{}"], ["v", today, today, 1, 1, null]])
    await assert.rejects(db.query("select save_analytics_backtest($1,$2,$3,$4,$5,$6)", args), /INVALID_BACKTEST/);

  for (const role of ["anon", "authenticated"]) {
    await db.query(`set role ${role}`);
    await assert.rejects(db.query("select * from analytics_backtests"), /permission denied/);
    await assert.rejects(db.query("select save_analytics_backtest('v',current_date,current_date,1,1,'[]')"), /permission denied/);
    await db.query("reset role");
  }
  await db.query("set role service_role");
  assert.equal((await db.query("select * from analytics_backtests")).rowCount, 1);
  await assert.rejects(db.query("delete from analytics_backtests"), /permission denied/);
  await db.query("select save_analytics_backtest('service',current_date,current_date,1,1,'[]')");
  await db.query("reset role");
  console.log("PASS forecast backtest database test");
} finally { await suite.close(); }
