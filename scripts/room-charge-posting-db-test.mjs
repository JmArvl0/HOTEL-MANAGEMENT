// Nightly room charges (plan Task 30) on a disposable loopback clone, after backend-remediation-db-test.mjs.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { hotelFixture, hotelTestDatabase, rpc } from "./hotel-db-test-helpers.mjs";

const suite = await hotelTestDatabase();
const { db } = suite;
const row = async (sql, args = []) => (await db.query(sql, args)).rows[0];
const call = async (name, args) => (await rpc(db, name, args))[0][name];
let passed = 0, failed = 0;
const test = async (name, check) => {
  try { await check(); passed++; console.log(`PASS ${name}`); }
  catch (error) { failed++; console.log(`::error title=Room charge database test::${name}: ${error.message.replaceAll("\n", "%0A")}`); }
};

const f = await hotelFixture(db, 5);
const { owner, front_desk: desk } = f.users;
await db.query("update reservations set status='cancelled' where status in ('pending','confirmed','checked_in')");
await db.query("update cash_shifts set status='closed',closed_at=coalesce(closed_at,now()),reconciled_at=now()");
await db.query("select sync_invoice_financials(id) from invoices");
// Three finished calendar days are waiting to be closed.
await db.query("update hotel_operational_policies set operating_date=hotel_today()-3,vat_rate_bp=1200,service_charge_bp=1000 where key='default'");
const first = (await row("select operating_date::text d from hotel_operational_policies where key='default'")).d;
const date = async offset => (await row("select ($1::date+$2::int)::text d", [first, offset])).d;

/** A stay from the first open day. Its folio owes the whole stay, as every booking does. */
const stay = async (index, rates, { status = "checked_in", discount = 0, from = 0, snapshot = null } = {}) => {
  const nights = await Promise.all(rates.map(async (rate, i) => ({ date: await date(from + i), rate })));
  const total = rates.reduce((sum, rate) => sum + rate, 0) - discount;
  const { id } = await row(`insert into reservations(guest_id,guest_name,room_type,room_id,room_number,status,check_in,check_out,total,nightly_rates,discount_amount,promo_snapshot,operational_policy_snapshot)
    values($1,$2,$3,$4,$5,'confirmed',$6,$7,$8,$9,$10,$11,$12) returning id`,
    [f.guest, `Guest ${index}`, f.type, f.rooms[index].id, f.rooms[index].number, await date(from), await date(from + rates.length), total,
      JSON.stringify(nights), discount, discount ? JSON.stringify({ discountedTo: await date(from + rates.length) }) : null, snapshot && JSON.stringify(snapshot)]);
  await db.query("insert into invoices(reservation_id,guest_name,amount,paid,balance,status) values($1,'Guest',$2,0,$2,'unpaid')", [id, total]);
  if (status !== "confirmed") await db.query("update reservations set status=$2 where id=$1", [id, status]);
  return id;
};
const preview = (actor = owner) => call("hotel_night_audit_preview", { p_actor: actor });
const close = async (key = randomUUID()) => {
  const { businessDate, version } = await preview();
  return call("hotel_night_audit_close", { p_date: businessDate, p_version: version, p_key: key, p_actor: owner });
};
const posted = async (id, columns = "business_date::text d,amount::float") =>
  (await db.query(`select ${columns} from room_charge_postings where reservation_id=$1 order by business_date`, [id])).rows;
const folios = async () => (await db.query("select id,amount,paid,balance,credit_balance,status from invoices order by id")).rows;

try {
  const plain = await stay(0, [1232, 1500, 1500, 1500]);
  const promo = await stay(1, [1000, 1000, 1000, 1000], { discount: 100.01 });
  // Left after one night. The booked nights stay charged, so they keep posting.
  const early = await stay(2, [900, 900], { status: "checked_out" });
  const noTax = await stay(3, [777.77, 777.77, 777.77, 777.77], { snapshot: { vatRateBp: 0, serviceChargeBp: 0 } });
  const before = await folios();

  await test("the review lists each room-night for the Owner and hides amounts from Front Desk", async () => {
    const review = await preview();
    assert.deepEqual(review.blockers, []);
    assert.deepEqual(review.roomCharges.map(charge => charge.reservationId).sort(), [plain, promo, early, noTax].sort());
    assert.deepEqual(review.roomCharges.find(charge => charge.reservationId === plain),
      { reservationId: plain, guest: "Guest 0", room: f.rooms[0].number, roomType: f.type, amount: 1232 });
    assert.equal((await preview(desk)).roomCharges, null);
  });

  await test("nothing is posted before the close, and a blocked close posts nothing", async () => {
    await db.query("update reservations set nightly_rates='[]' where id=$1", [plain]);
    await assert.rejects(close(), /NIGHT_AUDIT_BLOCKERS/);
    assert.equal((await row("select count(*)::int n from room_charge_postings")).n, 0);
    await db.query("update reservations set nightly_rates=$2 where id=$1", [plain,
      JSON.stringify(await Promise.all([1232, 1500, 1500, 1500].map(async (rate, i) => ({ date: await date(i), rate }))))]);
  });

  const key = randomUUID();
  let closed;
  await test("closing posts one line per room-night and the lines equal the closed total", async () => {
    closed = await close(key);
    const sums = await row("select count(*)::int n,sum(amount)::float total from room_charge_postings where business_date=$1", [first]);
    assert.deepEqual([sums.n, sums.total], [closed.snapshot.bookedNights, closed.snapshot.roomAccrual]);
    assert.equal(sums.n, 4);
  });

  await test("VAT and service charge are inside the amount and follow the booking's own terms", async () => {
    const split = "amount::float,net_amount::float,service_charge::float,vat_amount::float";
    assert.deepEqual(await posted(plain, split), [{ amount: 1232, net_amount: 1000, service_charge: 100, vat_amount: 132 }]);
    assert.deepEqual(await posted(noTax, split), [{ amount: 777.77, net_amount: 777.77, service_charge: 0, vat_amount: 0 }]);
  });

  await test("no folio total, payment or balance changes", async () => {
    assert.deepEqual(await folios(), before);
    assert.equal((await row("select count(*)::int n from folio_charges where reservation_id=$1", [plain])).n, 0);
  });

  await test("repeating the same close does not post twice", async () => {
    await call("hotel_night_audit_close", { p_date: first, p_version: 0, p_key: key, p_actor: owner });
    assert.equal((await posted(plain)).length, 1);
  });

  await test("the next closes post the next nights, and a discount adds up to the centavo", async () => {
    await close(); await close();
    assert.deepEqual(await posted(plain), [{ d: first, amount: 1232 }, { d: await date(1), amount: 1500 }, { d: await date(2), amount: 1500 }]);
    assert.equal((await posted(early)).length, 2, "an early departure keeps its booked nights");
    const { rate: lastNight } = await row("select promo_net_night(nightly_rates,$2,discount_amount,check_out)::float rate from reservations where id=$1", [promo, await date(3)]);
    const nights = await posted(promo);
    assert.equal(nights.length, 3);
    assert.equal(Math.round((nights.reduce((sum, night) => sum + night.amount, 0) + lastNight) * 100), 389999);
  });

  await test("today cannot be closed early, so tonight is not posted", async () => {
    await assert.rejects(close(), /CALENDAR_DAY_STILL_OPEN/);
    assert.equal((await posted(plain)).length, 3);
  });

  await test("a posted night can never be edited, removed or written by the app", async () => {
    await assert.rejects(db.query("update room_charge_postings set amount=1,net_amount=1,service_charge=0,vat_amount=0"), /CLOSED_DAY_IMMUTABLE/);
    await assert.rejects(db.query("delete from room_charge_postings"), /CLOSED_DAY_IMMUTABLE/);
    const rights = await row(`select has_table_privilege('service_role','room_charge_postings','select') as read,
      has_table_privilege('service_role','room_charge_postings','insert') as write,
      has_table_privilege('anon','room_charge_postings','select') or has_table_privilege('authenticated','room_charge_postings','select') as open`);
    assert.deepEqual(rights, { read: true, write: false, open: false });
  });

  await test("Finance still receives one summary per closed day with the same room total", async () => {
    const { rows } = await db.query("select source_id,(payload->'metrics'->>'roomAccrual')::float total from finance_handoffs where kind='operating_day' order by source_id");
    assert.equal(rows.length, 3);
    assert.deepEqual([rows[0].source_id, rows[0].total], [first, closed.snapshot.roomAccrual]);
  });
} finally {
  await suite.close();
}
console.log(`${passed} passed, ${failed} failed`);
if (failed) process.exitCode = 1;
