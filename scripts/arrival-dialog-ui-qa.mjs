// Browser check for the arrival dialog's room step (arrival room suggestions).
// Real Next.js app, real NextAuth session, real PostgREST, fresh loopback PostgreSQL, Microsoft Edge.
// No .env is read; all service/auth credentials are generated in memory. Fictional data only.
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { randomBytes, randomUUID, createHmac } from "node:crypto";
import { spawn, execFileSync } from "node:child_process";
import pg from "pg";
import { encode } from "next-auth/jwt";
import { chromium } from "playwright";
import { createServer } from "node:net";
import { createServer as createHttpServer, request as httpRequest } from "node:http";

const root = process.cwd();
const work = path.join(root, ".tmp/arrival-dialog-qa");
fs.mkdirSync(path.join(work, "evidence"), { recursive: true });
const pgCtl = "C:/Program Files/PostgreSQL/18/bin/pg_ctl.exe";
const pgData = path.join(root, ".tmp/backend-remediation/pg-test");
const connection = { host: "127.0.0.1", port: 55432, user: "backend_audit", connectionTimeoutMillis: 5000 };
const database = "arrival_dialog_" + randomUUID().replaceAll("-", "");
const edge = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";

async function freePort() { const server = createServer(); await new Promise(r => server.listen(0, "127.0.0.1", r)); const port = server.address().port; await new Promise(r => server.close(r)); return port; }
const appPort = await freePort(), restPort = await freePort(), gatewayPort = await freePort();
const origin = "http://127.0.0.1:" + appPort, rest = "http://127.0.0.1:" + restPort, gatewayOrigin = "http://127.0.0.1:" + gatewayPort;
const jwtSecret = randomBytes(32).toString("hex"), authSecret = randomBytes(32).toString("hex");
const b64 = value => Buffer.from(JSON.stringify(value)).toString("base64url");
const unsigned = b64({ alg: "HS256", typ: "JWT" }) + "." + b64({ role: "service_role", iss: "local-arrival-qa", exp: Math.floor(Date.now() / 1000) + 7200 });
const serviceToken = unsigned + "." + createHmac("sha256", jwtSecret).update(unsigned).digest("base64url");

const checks = [], children = [], logFiles = [], contexts = [], users = {};
let db, browser, gateway;
const q = (sql, args = []) => db.query(sql, args);
const one = async (sql, args = []) => (await q(sql, args)).rows[0];

async function until(run, description, timeout = 90000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    try { const result = await run(); if (result) return result; }
    catch (error) { if (error.message.includes("exited")) throw error; }
    await new Promise(r => setTimeout(r, 150));
  }
  throw new Error("Timed out: " + description);
}
async function check(name, run) {
  try { const evidence = await run(); checks.push({ name, result: "PASS", evidence }); console.log("PASS " + name); }
  catch (error) { checks.push({ name, result: "FAIL", error: error.message }); console.error("FAIL " + name + ": " + error.message); }
}
function child(executable, args, env, label) {
  const output = fs.openSync(path.join(work, label + ".log"), "a"); logFiles.push(output);
  const normalizedEnv = Object.fromEntries(Object.entries(env).map(([key, value]) => [key.toUpperCase(), value]));
  const proc = spawn(executable, args, { cwd: root, env: normalizedEnv, windowsHide: true, stdio: ["ignore", output, output] });
  children.push(proc); return proc;
}
async function session(role, viewport = { width: 1440, height: 1000 }) {
  const user = users[role];
  const token = await encode({ secret: authSecret, maxAge: 3600, token: { sub: user.id, role: user.role, name: user.name, email: user.email, authVersion: user.auth_version, loginIssuedAt: Math.floor(Date.now() / 1000), persistent: false, disabled: false, otpPending: false } });
  const context = await browser.newContext({ viewport, reducedMotion: "reduce" }); contexts.push(context);
  await context.addCookies([{ name: "haven.session-token", value: token, url: origin, httpOnly: true, sameSite: "Lax" }]);
  await context.route("**/*", route => ["127.0.0.1", "localhost"].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort());
  return context;
}
async function shot(page, name) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(work, "evidence", name + ".png"), fullPage: true });
}
async function nav(page, label) {
  const target = page.locator('aside button[title="' + label + '"]');
  const group = target.locator('xpath=ancestor::div[contains(@class,"nav-group-wrap")][1]').locator("button.nav-group-header");
  const open = page.getByRole("button", { name: "Open navigation", exact: true });
  await until(async () => {
    if (await target.isVisible()) return true;
    if (await open.isVisible()) await open.click();
    if (await group.isVisible() && await group.getAttribute("aria-expanded") === "false") await group.click();
    return false;
  }, "sidebar item " + label, 30000);
  await target.click();
}
// Booking detail for a reference, using the Bookings list row action (same as the turnover check).
async function openReservation(page, reference) {
  await nav(page, "Bookings");
  await page.waitForTimeout(1500);
  const view = page.locator("tr, [role=row]").filter({ hasText: reference }).first().getByText(/^\s*View( reservation)?\s*$/).first();
  try { await view.waitFor({ state: "visible", timeout: 30000 }); }
  catch (error) {
    fs.writeFileSync(path.join(work, "evidence", "debug-row-" + reference + ".html"), (await page.content()).slice(0, 400000));
    throw new Error("row action for " + reference + " not found: " + error.message.split("\n")[0]);
  }
  await view.click();
  await until(async () => (await page.getByText(reference, { exact: false }).count()) >= 2, "booking detail for " + reference, 20000);
}
// Opens the arrival dialog through "Assign & check in" and advances to the room step.
async function openArrivalRoomStep(page, reference, guestName) {
  // The row's next action is "Select room" for an unassigned arrival, and a detail action otherwise.
  await nav(page, "Bookings");
  await page.waitForTimeout(1500);
  const action = page.locator("tr, [role=row]").filter({ hasText: reference }).first()
    .getByText(/^\s*(Select room|View reservation|View)\s*$/).first();
  try { await action.waitFor({ state: "visible", timeout: 30000 }); }
  catch (error) {
    fs.writeFileSync(path.join(work, "evidence", "debug-row-" + reference + ".html"), (await page.content()).slice(0, 400000));
    throw new Error("row action for " + reference + " not found: " + error.message.split("\n")[0]);
  }
  await action.click();
  const dialogTitle = page.getByText("Check in " + guestName, { exact: false }).first();
  const assignButton = page.getByRole("button", { name: "Assign & check in" });
  await until(async () => (await dialogTitle.isVisible()) || (await assignButton.isVisible()), "arrival entry for " + reference, 30000);
  if (!(await dialogTitle.isVisible())) {
    await assignButton.click();
  }
  await dialogTitle.waitFor({ timeout: 30000 });
  await until(async () => {
    if (await page.getByRole("radiogroup", { name: "Eligible rooms" }).isVisible()) return true;
    const next = page.getByRole("button", { name: /^Continue/ }).first();
    if (await next.isVisible() && await next.isEnabled()) await next.click();
    return false;
  }, "room step for " + reference, 90000);
}

const results = { startedAt: new Date().toISOString(), checks, database };
try {
  // 1. Fresh database, every migration, and fictional stays and rooms.
  const status = spawn(pgCtl, ["-D", pgData, "status"], { windowsHide: true, stdio: "ignore" });
  if ((await new Promise(r => status.on("exit", r))) !== 0) {
    execFileSync(pgCtl, ["-D", pgData, "-l", path.join(work, "postgres.log"), "-o", "-p 55432 -h 127.0.0.1 -c timezone=UTC", "-w", "start"], { windowsHide: true, stdio: "ignore" });
  }
  const admin = new pg.Client({ ...connection, database: "postgres" }); await admin.connect();
  await admin.query("create database " + database); await admin.end();
  db = new pg.Client({ ...connection, database }); await db.connect();
  await q(`create schema auth; create function auth.uid() returns uuid language sql as 'select null::uuid';
    create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text,metadata jsonb);
    create schema supabase_migrations; create table supabase_migrations.schema_migrations(version text primary key,name text,statements text[]);`);
  const migrations = fs.readdirSync("supabase/migrations").filter(name => name.endsWith(".sql")).sort();
  for (const name of migrations) {
    await q(fs.readFileSync(path.join(root, "supabase/migrations", name), "utf8"));
    await q("insert into supabase_migrations.schema_migrations(version,name) values($1,$2)", [name.slice(0, 14), name]);
  }
  await q("grant usage on schema public to service_role; grant select,insert,update,delete on all tables in schema public to service_role; grant usage,select on all sequences in schema public to service_role");
  for (const [key, role] of Object.entries({ fd: "front_desk", manager: "manager", guest: "guest" })) {
    const id = randomUUID();
    users[key] = await one("insert into user_accounts(id,email,name,role,password_hash,active,account_status,last_seen_at) values($1,$2,$3,$4,'offline-test-placeholder',true,'active',now()) returning id,email,name,role,auth_version", [id, id + "@example.invalid", "QA Arrival " + key, role]);
  }
  const tag = randomUUID().slice(0, 6), type = "QA-ARR-" + tag;
  await q("insert into room_types(name,description,max_guests,beds,base_rate) values($1,'Fictional QA room type',2,'Twin',100)", [type]);
  // Fixed, distinct room numbers so the page text can be matched exactly.
  const readyNumber = "9101", dirtyNumber = "9102", blockedNumber = "9103";
  const roomId = async (number, housekeeping, status = "available") => (await one("insert into rooms(number,floor,type,rate,status,housekeeping) values($1,9,$2,100,$3,$4) returning id", [number, type, status, housekeeping])).id;
  await roomId(readyNumber, "clean");
  await roomId(dirtyNumber, "dirty", "dirty");
  const blockedRoom = await roomId(blockedNumber, "clean");
  await q("insert into maintenance_orders(room_id,room_number,issue,priority,status,serviceability_impact) values($1,$2,'Fictional blocking repair','normal','assigned','blocked')", [blockedRoom, blockedNumber]);
  const guestRow = await one("insert into guests(name,email,user_account_id) values('QA Arrival Guest',$1,$2) returning id", [users.guest.email, users.guest.id]);
  // Unassigned confirmed stays. Arrival tomorrow, and arrival today for the same-day case.
  async function arrivalStay(id, checkInSql, checkOutSql) {
    await q(`insert into reservations(id,guest_id,user_id,guest_name,room_type,check_in,check_out,status,total,identity_status)
      values($1,$2,$3,'QA Arrival Guest',$4,${checkInSql},${checkOutSql},'confirmed',300,'verified')`,
      [id, guestRow.id, users.guest.id, type]);
    await q("insert into invoices(id,reservation_id,guest_name,amount,paid,balance,status) values($1,$2,'QA Arrival Guest',300,300,0,'paid')", [id + "-I", id]);
  }
  const tomorrow = "QA-ARR-T-" + tag, sameDay = "QA-ARR-S-" + tag;
  await arrivalStay(tomorrow, "current_date+1", "current_date+3");
  await arrivalStay(sameDay, "current_date", "current_date+2");
  console.log("PASS isolated database: " + migrations.length + " migrations and fictional arrivals");

  // 2. Real PostgREST and loopback gateway, as the existing harnesses use.
  const baseEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => key.toUpperCase() !== "PATH"));
  // PostgREST sometimes exits at startup with no output (exit 3) on this machine. Retry the start
  // with a fresh child and keep every attempt's output, so only a repeated failure stops the run.
  const postgrestEnv = { ...baseEnv, PATH: "C:/Program Files/PostgreSQL/18/bin;" + process.env.PATH, PGRST_DB_URI: `postgresql://backend_audit@127.0.0.1:55432/${database}`, PGRST_DB_ANON_ROLE: "anon", PGRST_DB_SCHEMAS: "public", PGRST_JWT_SECRET: jwtSecret, PGRST_SERVER_HOST: "127.0.0.1", PGRST_SERVER_PORT: String(restPort), PGRST_LOG_LEVEL: "info" };
  let postgrest = null;
  for (let attempt = 1; attempt <= 3 && !postgrest; attempt++) {
    await new Promise(r => setTimeout(r, 2000 * attempt));
    const started = child(path.join(root, ".tmp/staff-walkthrough/postgrest/postgrest.exe"), [], postgrestEnv, "postgrest-attempt-" + attempt);
    try {
      await until(async () => {
        if (started.exitCode !== null) throw new Error("PostgREST exited: " + started.exitCode);
        return (await fetch(rest + "/user_accounts?select=id&limit=1", { headers: { Authorization: "Bearer " + serviceToken } })).ok;
      }, "PostgREST ready");
      postgrest = started;
    } catch (error) {
      if (!error.message.includes("exited") || attempt === 3) throw error;
      console.warn("PostgREST attempt " + attempt + " exited; retrying");
    }
  }
  gateway = createHttpServer((incoming, outgoing) => {
    if (!incoming.url.startsWith("/rest/v1/")) { outgoing.writeHead(404); outgoing.end(); return; }
    const target = httpRequest(rest + incoming.url.slice("/rest/v1".length), { method: incoming.method, headers: { ...incoming.headers, host: "127.0.0.1:" + restPort } }, response => { outgoing.writeHead(response.statusCode, response.headers); response.pipe(outgoing); });
    target.on("error", () => { outgoing.writeHead(503); outgoing.end(); }); incoming.pipe(target);
  });
  await new Promise(r => gateway.listen(gatewayPort, "127.0.0.1", r));

  // 3. Next.js development app against the isolated gateway.
  const appEnv = { ...process.env, NODE_ENV: "development", NEXTAUTH_URL: origin, NEXTAUTH_SECRET: authSecret, NEXT_PUBLIC_SUPABASE_URL: gatewayOrigin, SUPABASE_SERVICE_ROLE_KEY: serviceToken, SUPABASE_URL: gatewayOrigin, NEXT_PUBLIC_SUPABASE_ANON_KEY: "", GEMINI_API_KEY: "", GOOGLE_API_KEY: "", OPENAI_API_KEY: "", SMTP_HOST: "", SMTP_USER: "", SMTP_PASSWORD: "", SMTP_FROM: "", PAYMONGO_SECRET_KEY: "", NEXT_TELEMETRY_DISABLED: "1" };
  const app = child(process.execPath, ["node_modules/next/dist/bin/next", "dev", "--hostname", "127.0.0.1", "--port", String(appPort)], appEnv, "next");
  await until(async () => { if (app.exitCode !== null) throw new Error("App exited"); return (await fetch(origin + "/api/auth/providers")).ok; }, "Next app ready", 240000);

  // 4. Browser checks in Microsoft Edge, as Front Desk.
  browser = await chromium.launch({ executablePath: edge, headless: true });
  const fd = await session("fd");
  const fdPage = await fd.newPage();
  const openDashboard = async () => { await fdPage.goto(origin + "/manager_dashboard", { timeout: 120000 }); await fdPage.waitForLoadState("networkidle", { timeout: 120000 }).catch(() => {}); };
  await openDashboard();

  await check("Arrival tomorrow: a room that is not clean yet is listed as Ready by arrival", async () => {
    await openArrivalRoomStep(fdPage, tomorrow, "QA Arrival Guest");
    const group = fdPage.getByRole("radiogroup", { name: "Eligible rooms" });
    const dirtyOption = group.locator("label").filter({ hasText: "Room " + dirtyNumber });
    await dirtyOption.waitFor({ timeout: 30000 });
    assert.match(await dirtyOption.innerText(), /Ready by arrival/);
    await shot(fdPage, "01-tomorrow-room-step");
    return "Room " + dirtyNumber + " labelled Ready by arrival";
  });

  await check("Arrival tomorrow: the suggested room is one that is ready now", async () => {
    const group = fdPage.getByRole("radiogroup", { name: "Eligible rooms" });
    const suggested = group.locator("label").filter({ hasText: "Suggested room" });
    await suggested.waitFor({ timeout: 30000 });
    const text = await suggested.innerText();
    assert.ok(text.includes("Room " + readyNumber), "suggested label on: " + text.split("\n")[0]);
    assert.doesNotMatch(text, /Ready by arrival/);
    return "Suggested room " + readyNumber;
  });

  await check("Arrival tomorrow: a room under a Maintenance block is not offered", async () => {
    const group = fdPage.getByRole("radiogroup", { name: "Eligible rooms" });
    assert.equal(await group.locator("label").filter({ hasText: "Room " + blockedNumber }).count(), 0);
    return "Room " + blockedNumber + " absent";
  });

  await check("Arrival today: a room that is not clean is not offered (it must be clean at check-in)", async () => {
    await openDashboard();
    await openArrivalRoomStep(fdPage, sameDay, "QA Arrival Guest");
    const group = fdPage.getByRole("radiogroup", { name: "Eligible rooms" });
    await group.locator("label").filter({ hasText: "Room " + readyNumber }).waitFor({ timeout: 30000 });
    assert.equal(await group.locator("label").filter({ hasText: "Room " + dirtyNumber }).count(), 0);
    await shot(fdPage, "02-same-day-room-step");
    return "Room " + dirtyNumber + " absent for arrival today";
  });

  await check("On a 390 px phone the arrival room options are at least 44 px tall and keep the Ready by arrival label", async () => {
    const phone = await session("fd", { width: 390, height: 844 });
    const page = await phone.newPage();
    await page.goto(origin + "/manager_dashboard", { timeout: 120000 });
    await page.waitForLoadState("networkidle", { timeout: 120000 }).catch(() => {});
    await openArrivalRoomStep(page, tomorrow, "QA Arrival Guest");
    const options = page.getByRole("radiogroup", { name: "Eligible rooms" }).locator("label");
    await options.first().waitFor({ timeout: 30000 });
    const heights = [];
    for (let i = 0; i < await options.count(); i++) heights.push(Math.round((await options.nth(i).boundingBox()).height));
    assert.ok(heights.length >= 2, "expected at least two room options, saw " + heights.length);
    assert.ok(heights.every(height => height >= 44), "option heights " + heights.join(","));
    assert.match(await page.getByRole("radiogroup", { name: "Eligible rooms" }).innerText(), /Ready by arrival/);
    await shot(page, "03-phone-room-step");
    return { optionHeights: heights };
  });
} catch (error) {
  checks.push({ name: "runner", result: "FAIL", error: error.message });
  console.error("FAIL runner: " + error.message);
} finally {
  results.finishedAt = new Date().toISOString();
  fs.writeFileSync(path.join(work, "evidence", "results.json"), JSON.stringify(results, null, 2));
  if (browser) await browser.close().catch(() => {});
  if (gateway) { gateway.closeAllConnections(); await new Promise(r => gateway.close(r)); }
  for (const proc of children.reverse()) if (proc.exitCode === null) { try { execFileSync("taskkill", ["/PID", String(proc.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" }); } catch { proc.kill(); } }
  for (const fd of logFiles) fs.closeSync(fd);
  if (db) {
    await db.end().catch(() => {});
    const cleanup = new pg.Client({ ...connection, database: "postgres" }); await cleanup.connect();
    await cleanup.query(`drop database if exists ${database} with (force)`).catch(() => {}); await cleanup.end();
  }
  const failed = checks.filter(c => c.result === "FAIL").length;
  console.log(`${checks.length - failed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
}
