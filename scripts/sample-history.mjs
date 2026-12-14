// SAMPLE DATA ONLY. Invented bookings for a local or demo database, never for the hotel's own.
//   node scripts/sample-history.mjs --database hotel_demo [--port 5432] [--user postgres] [--months 12] [--check]
// The password, when the local server needs one, comes from PGPASSWORD. Nothing is read from .env files.
// --check runs HAVEN's forecast check on the new data, saves it and prints the result.
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { parseArgs } from "node:util";
import { fileURLToPath, pathToFileURL } from "node:url";
import pg from "pg";

export const SAMPLE_SOURCE = "Sample history";
const LOCAL_HOSTS = ["127.0.0.1", "localhost", "::1"];
const DAY = 86_400_000;
const iso = time => new Date(time).toISOString().slice(0, 10);
const shift = (date, days) => iso(Date.parse(`${date}T00:00:00Z`) + days * DAY);
const manila = (date, hour) => new Date(Date.parse(`${date}T00:00:00+08:00`) + hour * 3_600_000);
export const manilaToday = (now = new Date()) => iso(now.getTime() + 8 * 3_600_000);

/** Only this computer, and only a database named as a demo or test copy. */
export function assertSampleTarget({ host, database }) {
  if (!LOCAL_HOSTS.includes(host)) throw new Error(`Refused: "${host}" is not this computer. Sample history never goes to a hosted database.`);
  if (!/(demo|sample|test)/i.test(database ?? "")) throw new Error("Refused: the database name must contain demo, sample or test.");
}

const FIXED_HOLIDAYS = ["01-01", "04-09", "05-01", "06-12", "08-21", "10-31", "11-01", "11-02", "11-30", "12-08", "12-24", "12-25", "12-30", "12-31"];
// Moved or declared each year (Proclamations 1006, 1189, 1264 and 1427).
const DATED_HOLIDAYS = ["2026-02-17", "2026-03-20", "2026-05-27", "2026-08-31", "2027-02-06", "2027-08-30"];
function easter(year) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return `${year}-${String(Math.floor(n / 31)).padStart(2, "0")}-${String(n % 31 + 1).padStart(2, "0")}`;
}
/** Philippine holidays with fixed dates, the declared ones above, and Maundy Thursday to Black Saturday. */
export function isPhilippineHoliday(date) {
  const days = (Date.parse(easter(Number(date.slice(0, 4)))) - Date.parse(date)) / DAY;
  return FIXED_HOLIDAYS.includes(date.slice(5)) || DATED_HOLIDAYS.includes(date) || (days >= 1 && days <= 3);
}

const MONTH_DEMAND = [.02, .03, .05, .10, .08, -.02, -.07, -.08, -.10, -.03, .02, .12];
function demand(date) {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  const eve = isPhilippineHoliday(date) || isPhilippineHoliday(shift(date, 1));
  return Math.min(.97, .5 + MONTH_DEMAND[Number(date.slice(5, 7)) - 1] + ([5, 6].includes(weekday) ? .24 : weekday === 0 ? .06 : 0) + (eve ? .18 : 0));
}

export const SAMPLE_RATE = 2500;
export const SAMPLE_WEEKEND_RATE = 3000; // Friday and Saturday nights.
const sampleNights = (checkIn, count) => Array.from({ length: count }, (_, index) => {
  const date = shift(checkIn, index);
  return { date, rate: [5, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay()) ? SAMPLE_WEEKEND_RATE : SAMPLE_RATE };
});

/** The same seed always gives the same bookings, so results can be compared. */
export function sampleBookings({ today, rooms = 20, months = 12, seed = 20261213, ahead = 90 }) {
  let state = seed >>> 0;
  const random = () => { // mulberry32
    state = state + 0x6d2b79f5 >>> 0;
    let t = Math.imul(state ^ state >>> 15, 1 | state);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
  const inHouse = new Map();
  const bookings = [];
  const start = shift(today, -Math.round(months * 30.4));
  for (let date = start; date <= shift(today, ahead); date = shift(date, 1)) {
    const wanted = Math.round(rooms * Math.max(.08, Math.min(1, demand(date) + (random() - .5) * .22)));
    for (let attempts = 0; (inHouse.get(date) ?? 0) < wanted && attempts < rooms * 3; attempts++) {
      const nights = 1 + Math.floor(random() * random() * 4.5);
      const leadDays = Math.min(120, Math.floor(-Math.log(1 - random()) * 16));
      const bookedOn = shift(date, -leadDays);
      const fate = random();
      const outcome = fate < .12 ? "cancelled" : fate < .16 ? "no_show" : "stayed";
      const cancelledOn = outcome === "cancelled" ? shift(bookedOn, Math.floor(random() * leadDays)) : outcome === "no_show" ? shift(date, 1) : null;
      const checkOut = shift(date, nights);
      if (outcome === "stayed") {
        const span = Array.from({ length: nights }, (_, index) => shift(date, index));
        if (span.some(night => (inHouse.get(night) ?? 0) >= rooms)) continue;
        for (const night of span) inHouse.set(night, (inHouse.get(night) ?? 0) + 1);
      }
      if (bookedOn >= today) continue; // Not booked yet. It still takes a room in this plan.
      const released = cancelledOn !== null && cancelledOn < today;
      const arrived = outcome === "stayed" && date < today;
      const left = arrived && checkOut <= shift(today, -1);
      bookings.push({
        checkIn: date, checkOut, guests: 1 + Math.floor(random() * 2), nightlyRates: sampleNights(date, nights),
        status: released ? outcome : left ? "checked_out" : arrived ? "checked_in" : "confirmed",
        createdAt: manila(bookedOn, 8 + random() * 5).toISOString(),
        checkedInAt: arrived ? manila(date, 14 + random() * 7).toISOString() : null,
        checkedOutAt: left ? manila(checkOut, 8 + random() * 4).toISOString() : null,
        releasedAt: released ? manila(cancelledOn, outcome === "no_show" ? 9 : 13.5 + random() * 8).toISOString() : null
      });
    }
  }
  return bookings;
}

/** Adds sample rooms, bookings and their cancellation log entries in one transaction. */
export async function insertSampleHistory(db, bookings, roomCount) {
  await db.query("begin");
  try {
    if ((await db.query("select 1 from reservations where source=$1 limit 1", [SAMPLE_SOURCE])).rowCount) throw new Error("This database already has sample history. Use a fresh copy.");
    await db.query("insert into room_types(name,description,max_guests,beds,base_rate) values('Sample room','Sample data',2,'Queen',$1)", [SAMPLE_RATE]);
    // Bits 4 and 5 are Friday and Saturday. The plan covers every sample night and the next 90.
    await db.query(`insert into room_rate_plans(room_type_id,name,start_date,end_date,days_of_week,nightly_rate,status,decided_at)
      select id,'Sample weekend rate',current_date-900,current_date+400,48,$1,'active',now() from room_types where name='Sample room'`, [SAMPLE_WEEKEND_RATE]);
    await db.query(`insert into rooms(number,floor,type,rate,status,housekeeping)
      select 'SAMPLE-'||lpad(n::text,3,'0'),1,'Sample room',2500,'available','clean' from generate_series(1,$1::int) n`, [roomCount]);
    await db.query(`with rows as (
        select 'SAMPLE-'||lpad(position::text,6,'0') id, entry from jsonb_array_elements($1::jsonb) with ordinality t(entry,position)
      ), added as (
        insert into reservations(id,guest_name,room_type,check_in,check_out,guests,status,source,total,nightly_rates,created_at,checked_in_at,checked_out_at)
        select id,'Sample guest','Sample room',(entry->>'checkIn')::date,(entry->>'checkOut')::date,(entry->>'guests')::int,entry->>'status',$2,
          (select sum((night->>'rate')::numeric) from jsonb_array_elements(entry->'nightlyRates') night),entry->'nightlyRates',(entry->>'createdAt')::timestamptz,(entry->>'checkedInAt')::timestamptz,(entry->>'checkedOutAt')::timestamptz
        from rows returning id
      )
      insert into audit_logs(action,entity_type,entity_id,before_data,after_data,created_at)
      select case entry->>'status' when 'no_show' then 'reservation_no_show' else 'cancel_reservation' end,'reservation',id,
        '{"status":"confirmed"}',jsonb_build_object('status',entry->>'status','sample',true),(entry->>'releasedAt')::timestamptz
      from rows where entry->>'releasedAt' is not null`, [JSON.stringify(bookings), SAMPLE_SOURCE]);
    await db.query("commit");
  } catch (error) { await db.query("rollback"); throw error; }
}

/** Lets this script use the app's own forecast code instead of a copy. */
export async function loadBacktest() {
  const root = new URL("../", import.meta.url);
  registerHooks({
    resolve(specifier, context, next) {
      if (!specifier.startsWith(".") && !specifier.startsWith("@/")) return next(specifier, context);
      const base = specifier.startsWith("@/") ? new URL(specifier.slice(2), root) : new URL(specifier, context.parentURL);
      const typed = new URL(`${base.href}.ts`);
      return existsSync(fileURLToPath(typed)) ? { url: typed.href, shortCircuit: true, format: "module-typescript" } : next(specifier, context);
    }
  });
  return import(new URL("lib/analytics/backtest.ts", root));
}

export async function readSample(db) {
  const { bookingRecords } = await loadBacktest();
  const reservations = (await db.query(`select id,status,check_in::text,check_out::text,created_at,checked_in_at,checked_out_at
    from reservations where source=$1`, [SAMPLE_SOURCE])).rows;
  const endings = (await db.query(`select entity_id,created_at,before_data->>'status' was from audit_logs
    where entity_type='reservation' and action in('cancel_reservation','reservation_no_show')`)).rows;
  const activeRooms = (await db.query("select count(*)::int n from rooms where type='Sample room' and administratively_active is not false")).rows[0].n;
  const text = value => value?.toISOString() ?? null;
  const records = bookingRecords(
    reservations.map(row => ({ ...row, created_at: text(row.created_at), checked_in_at: text(row.checked_in_at), checked_out_at: text(row.checked_out_at) })),
    [], endings.map(row => ({ reservationId: row.entity_id, at: text(row.created_at), wasConfirmed: row.was === "confirmed" })));
  const events = (await db.query(`select id,name,event_type as type,start_date::text "startDate",end_date::text "endDate",confirmed,note from hotel_events`)).rows;
  return { records, reservations, activeRooms, events };
}

/** Same reads as lib/analytics/backtest-data.ts, over a direct connection. */
export async function checkForecast(db, today) {
  const { BACKTEST_VERSION, runBacktest } = await loadBacktest();
  const { records, activeRooms, events } = await readSample(db);
  const result = runBacktest({ records, activeRooms, today, events });
  await db.query("select save_analytics_backtest($1,$2,$3,$4,$5,$6)",
    [BACKTEST_VERSION, result.from, result.through, result.activeRooms, result.nightsChecked, JSON.stringify(result.scores)]);
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({ options: {
    host: { type: "string", default: "127.0.0.1" }, port: { type: "string", default: "5432" }, user: { type: "string", default: "postgres" },
    database: { type: "string" }, months: { type: "string", default: "12" }, check: { type: "boolean", default: false }
  } });
  assertSampleTarget(values);
  const db = new pg.Client({ host: values.host, port: Number(values.port), user: values.user, database: values.database });
  await db.connect();
  try {
    const today = manilaToday(), bookings = sampleBookings({ today, months: Number(values.months) });
    await insertSampleHistory(db, bookings, 20);
    console.log(`Added ${bookings.length} sample bookings to ${values.database}.`);
    if (values.check) { const result = await checkForecast(db, today); console.log(`${result.nightsChecked} nights checked`); console.table(result.scores); }
  } finally { await db.end(); }
}
