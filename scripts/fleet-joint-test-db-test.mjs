// Isolated loopback-only SQL regression; replay the migration template first.
// Covers 20261229010000_fleet_joint_test.sql.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { hotelTestDatabase, hotelFixture, rpc } from "./hotel-db-test-helpers.mjs";
const suite = await hotelTestDatabase(); const { db } = suite;
let passed = 0;
const test = async (name, run) => { await run(); passed++; console.log(`PASS ${name}`); };
const call = async (name, args) => (await rpc(db, name, args))[0][name];
const one = async (query, args) => (await db.query(query, args)).rows[0];
try {
  const f = await hotelFixture(db);
  const profile = { travelerName: "Synthetic passenger", phone: "+12025550101", sharingEnabled: true, ridePreferences: [], luggageCount: 0 };
  async function ride() {
    const stay = await one(`insert into reservations(guest_id,user_id,guest_name,room_type,check_in,check_out,status,total)
      values($1,$2,'Ride QA',$3,hotel_today()+10,hotel_today()+12,'confirmed',200) returning id,check_in::text,check_out::text`, [f.guest, f.users.guest, f.type]);
    const saved = await call("submit_fleet_transportation_request", { p_actor: f.users.guest, p_reservation_id: stay.id, p_profile: profile, p_idempotency_key: randomUUID(),
      p_ride: { serviceType: "ROUND_TRIP", pickupLocation: "Test airport", pickupDate: stay.check_in, pickupTime: "14:00", returnLocation: "Test airport", returnDate: stay.check_out, returnTime: "11:00", passengerCount: 1 } });
    const rows = (await db.query("select o.id,l.id link,l.external_request_id ref,l.leg from fleet_transport_outbox o join fleet_transport_links l on l.id=o.link_id where l.request_id=$1 order by l.leg", [saved.id])).rows;
    for (const row of rows) { const lease = randomUUID(); assert.ok(await call("claim_fleet_transport", { p_id: row.id, p_lease: lease }));
      await call("finish_fleet_transport", { p_id: row.id, p_lease: lease, p_reference: row.leg, p_error: null, p_review: false }); }
    const receive = (leg, version, status, driver = null) => call("receive_fleet_transport_status", { p_event: {
      event_id: randomUUID(), source_system: "PMS", external_request_id: rows.find(row => row.leg === leg).ref, fleet_reference: leg, request_version: version, status,
      assignment_active: Boolean(driver), assignment_reference: driver, driver: driver && { name: driver }, vehicle: driver && { plate_number: "QA 1" }, tracking: null, occurred_at: new Date().toISOString() } });
    const link = leg => one("select * from fleet_transport_links where request_id=$1 and leg=$2", [saved.id, leg]);
    return { stay, id: saved.id, receive, link };
  }
  const first = await ride();
  await test("a ride that loses its driver before pickup gets the next driver and finishes", async () => {
    const steps = [["RECEIVED"], ["ASSIGNED", "Driver A"], ["SCHEDULED"], ["ASSIGNED", "Driver B"], ["IN_TRANSIT", "Driver B"], ["SCHEDULED"], ["ASSIGNED", "Driver C"], ["IN_TRANSIT", "Driver C"], ["PICKED_UP", "Driver C"]];
    for (const [index, [status, driver]] of steps.entries()) {
      assert.equal((await first.receive("OUTBOUND", index + 1, status, driver)).outcome, "APPLIED", `${index} ${status}`);
      const saved = await first.link("OUTBOUND");
      assert.equal(saved.partner_status, status); assert.equal(saved.assignment_active, Boolean(driver)); assert.equal(saved.guest_safety?.driver?.name ?? null, driver ?? null);
    }
  });
  await test("switching pickup reporting off mid-ride keeps the ride moving", async () => {
    assert.equal((await first.receive("OUTBOUND", 10, "IN_TRANSIT", "Driver C")).outcome, "APPLIED");
    assert.equal((await first.receive("OUTBOUND", 11, "PICKED_UP", "Driver C")).outcome, "APPLIED");
  });
  // PostgreSQL array literal: the shared helper would send a JSON array.
  const tags = list => `{${list.map(tag => JSON.stringify(tag)).join(",")}}`;
  const rate = (over = {}) => call("save_fleet_ride_rating", { p_actor: f.users.guest, p_request: first.id, p_leg: "OUTBOUND", p_stars: 5, p_tags: tags(["On time"]), p_comment: "Smooth", ...over });
  await test("a rating waits for the completed leg", async () => {
    await assert.rejects(rate(), /RIDE_RATING_NOT_COMPLETED/);
    assert.equal((await first.receive("OUTBOUND", 12, "COMPLETED")).outcome, "APPLIED");
    await assert.rejects(rate({ p_leg: "RETURN" }), /RIDE_RATING_NOT_COMPLETED/);
  });
  await test("losing the driver after pickup still needs a person", async () => {
    const other = await ride();
    for (const [index, status] of ["RECEIVED", "ASSIGNED", "PICKED_UP"].entries()) await other.receive("OUTBOUND", index + 1, status, index ? "Driver A" : null);
    assert.equal((await other.receive("OUTBOUND", 4, "SCHEDULED")).outcome, "NEEDS_REVIEW");
  });
  await test("check-in and checkout keep both legs updating", async () => {
    // The synthetic stay starts later; only the early check-in rule is out of the way here.
    await db.query("alter table reservations disable trigger stay_time_check_in_guard");
    await db.query("update reservations set status='checked_in' where id=$1", [first.stay.id]);
    assert.equal((await first.link("OUTBOUND")).needs_review, false); assert.equal((await first.link("RETURN")).needs_review, false);
    assert.equal((await first.receive("RETURN", 1, "ASSIGNED", "Driver D")).outcome, "APPLIED");
    await db.query("update reservations set status='checked_out' where id=$1", [first.stay.id]);
    assert.equal((await first.link("RETURN")).assignment_active, true);
    assert.equal((await first.receive("RETURN", 2, "PICKED_UP", "Driver D")).outcome, "APPLIED");
  });
  await test("a changed stay date reviews only the unfinished leg, and so does a cancellation", async () => {
    await db.query("update reservations set check_out=check_out+1 where id=$1", [first.stay.id]);
    assert.equal((await first.link("RETURN")).needs_review, true); assert.equal((await first.link("OUTBOUND")).needs_review, false);
    const other = await ride(); await db.query("update reservations set status='cancelled' where id=$1", [other.stay.id]);
    assert.equal((await other.link("OUTBOUND")).needs_review, true);
  });
  let link;
  await test("one rating per leg, only from the guest who took the ride", async () => {
    const stranger = await hotelFixture(db);
    await assert.rejects(rate({ p_actor: stranger.users.guest }), /RIDE_RATING_NOT_FOUND/); await assert.rejects(rate({ p_actor: f.users.front_desk }), /RIDE_RATING_FORBIDDEN/);
    for (const bad of [{ p_stars: 0 }, { p_stars: 6 }, { p_tags: tags(["x".repeat(41)]) }, { p_tags: tags(Array(11).fill("x")) }, { p_comment: "x".repeat(501) }]) await assert.rejects(rate(bad), /RIDE_RATING_INVALID/);
    link = await rate(); assert.equal(await rate(), link); await assert.rejects(rate({ p_stars: 1 }), /RIDE_RATING_EXISTS/);
    assert.equal((await one("select count(*)::int n from fleet_ride_ratings", [])).n, 1);
  });
  await test("delivery is leased, backs off, respects a longer wait and stops once sent", async () => {
    const lease = randomUUID(), claim = id => call("claim_fleet_ride_rating", { p_link: link, p_lease: id });
    const finish = (id, state, wait = null) => call("finish_fleet_ride_rating", { p_link: link, p_lease: id, p_state: state, p_error: null, p_retry_after: wait });
    const sent = await claim(lease); assert.deepEqual([sent.stars, sent.tags, sent.comment], [5, ["On time"], "Smooth"]); assert.match(sent.externalRequestId, /^haven:.+:outbound$/);
    assert.equal(await claim(randomUUID()), null); assert.equal(await finish(randomUUID(), "SENT"), null);
    assert.equal(await finish(lease, "FAILED", new Date(Date.now() + 7200000).toISOString()), "FAILED"); assert.equal(await claim(randomUUID()), null);
    assert.ok((await one("select next_attempt_at>now()+interval '110 minutes' ok from fleet_ride_ratings", [])).ok);
    await db.query("update fleet_ride_ratings set next_attempt_at=now()"); const again = randomUUID(); assert.ok(await claim(again)); assert.equal(await finish(again, "SENT"), "SENT"); assert.equal(await claim(randomUUID()), null);
  });
  await test("browser roles cannot read or write ratings", async () => {
    await db.query("set role authenticated"); try {
      await assert.rejects(db.query("select * from fleet_ride_ratings"), /permission denied/);
      await assert.rejects(db.query("select save_fleet_ride_rating(null,null,'OUTBOUND',5,null,null)"), /permission denied/);
    } finally { await db.query("reset role"); }
  });
  console.log(`Fleet joint test: ${passed} real PostgreSQL cases passed.`);
} finally { await suite.close(); }
