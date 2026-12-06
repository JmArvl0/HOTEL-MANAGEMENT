// Browser check for "Create room turnover" on a checked-out stay with no active turnover.
// Real Next.js app, real NextAuth sessions, real PostgREST, fresh loopback PostgreSQL.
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
const work = path.join(root, ".tmp/turnover-recovery-qa");
fs.mkdirSync(path.join(work, "evidence"), { recursive: true });
const pgCtl = "C:/Program Files/PostgreSQL/18/bin/pg_ctl.exe";
const pgData = path.join(root, ".tmp/backend-remediation/pg-test");
const connection = { host: "127.0.0.1", port: 55432, user: "backend_audit", connectionTimeoutMillis: 5000 };
const database = "turnover_recovery_" + randomUUID().replaceAll("-", "");
const edge = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";

async function freePort() { const server = createServer(); await new Promise(r => server.listen(0, "127.0.0.1", r)); const port = server.address().port; await new Promise(r => server.close(r)); return port; }
const appPort = await freePort(), restPort = await freePort(), gatewayPort = await freePort();
const origin = "http://127.0.0.1:" + appPort, rest = "http://127.0.0.1:" + restPort, gatewayOrigin = "http://127.0.0.1:" + gatewayPort;
const jwtSecret = randomBytes(32).toString("hex"), authSecret = randomBytes(32).toString("hex");
const b64 = value => Buffer.from(JSON.stringify(value)).toString("base64url");
const unsigned = b64({ alg: "HS256", typ: "JWT" }) + "." + b64({ role: "service_role", iss: "local-turnover-qa", exp: Math.floor(Date.now() / 1000) + 7200 });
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
// Recent-reservation rows on the dashboard are not clickable; staff open the Bookings list.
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
// Opens a booking by its unique reference (e.g. QA-LEG-xxxxxx), shown in the list row and the modal header.
async function openReservation(page, reference) {
  // Close any detail modal left open by an earlier check.
  await page.keyboard.press("Escape").catch(() => {});
  await page.waitForTimeout(500);
  await nav(page, "Bookings");
  await page.waitForTimeout(1500);
  // Front Desk rows are tr[role=row]; the manager table rows are plain tr. Both carry a "View" action
  // (Front Desk "View reservation"; manager " View" with leading whitespace).
  const view = page.locator("tr, [role=row]").filter({ hasText: reference }).first().getByText(/^\s*View( reservation)?\s*$/).first();
  try {
    await view.waitFor({ state: "visible", timeout: 30000 });
  } catch (error) {
    // Keep the markup so the selector can be fixed from evidence rather than guesswork.
    fs.writeFileSync(path.join(work, "evidence", "debug-row-" + reference + ".html"), (await page.content()).slice(0, 400000));
    throw new Error("row action for " + reference + " not found: " + error.message.split("\n")[0]);
  }
  try {
    await view.click();
    // The modal header repeats the reference, so two matches mean the detail is open.
    await until(async () => (await page.getByText(reference, { exact: false }).count()) >= 2, "booking detail for " + reference, 20000);
    await page.locator(".reservation-detail-actions").first().waitFor({ state: "attached", timeout: 20000 });
  } catch (error) {
    await page.screenshot({ path: path.join(work, "evidence", "debug-open-" + reference + ".png"), fullPage: true });
    throw new Error("booking detail did not open for " + reference + ": " + error.message.split("\n")[0]);
  }
}

const results = { startedAt: new Date().toISOString(), checks, database };
let recovered = false;
try {
  // 1. Fresh database, every migration, and fictional fixtures.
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
    users[key] = await one("insert into user_accounts(id,email,name,role,password_hash,active,account_status,last_seen_at) values($1,$2,$3,$4,'offline-test-placeholder',true,'active',now()) returning id,email,name,role,auth_version", [id, id + "@example.invalid", "QA Turnover " + key, role]);
  }
  const tag = randomUUID().slice(0, 6), type = "QA-TURN-" + tag;
  await q("insert into room_types(name,description,max_guests,beds,base_rate) values($1,'Fictional QA room type',2,'Twin',100)", [type]);
  const roomFor = async number => (await one("insert into rooms(number,floor,type,rate,status,housekeeping) values($1,1,$2,100,'available','clean') returning id", [number, type])).id;
  const legacyRoom = await roomFor("LEG-" + tag), departedRoom = await roomFor("DEP-" + tag), managerRoom = await roomFor("MGR-" + tag);
  async function departedStay(id, roomId, guestName) {
    await q(`insert into reservations(id,user_id,guest_name,room_id,room_number,room_type,check_in,check_out,status,total,checked_out_at)
      values($1,$2,$3,$4,(select number from rooms where id=$4),$5,current_date-1,current_date+1,'checked_out',0,now()-interval '1 day')`,
      [id, users.guest.id, guestName, roomId, type]);
    await q("insert into invoices(id,reservation_id,guest_name,amount,balance,status) values($1,$2,$3,0,0,'paid')", [id + "-I", id, guestName]);
    await q("insert into audit_logs(user_id,action,entity_type,entity_id,before_data,after_data) values($1,'reservation_checkout','reservation',$2,'{}'::jsonb,'{\"folioState\":\"settled\"}'::jsonb)", [users.fd.id, id]);
  }
  const legacy = "QA-LEG-" + tag, departed = "QA-DEP-" + tag, managerView = "QA-MGR-" + tag;
  await departedStay(legacy, legacyRoom, "QA Legacy Guest (fictional)");
  await departedStay(departed, departedRoom, "QA Departed Guest (fictional)");
  await departedStay(managerView, managerRoom, "QA Manager Guest (fictional)");
  await q(`insert into housekeeping_tasks(room_id,room_number,reservation_id,task,task_type,priority,status,due,notes,source_type,source_id)
    values($1,(select number from rooms where id=$1),$2,'Post-checkout room turnover','checkout_cleaning','high','pending','Before next arrival','Fixture turnover','checkout',$2)`, [departedRoom, departed]);
  console.log("PASS isolated database: " + migrations.length + " migrations and fictional stays");

  // 2. Real PostgREST and loopback gateway, as the existing harnesses use.
  // Windows may expose both "Path" and "PATH"; keep one value with the PostgreSQL bin folder first so PostgREST loads its DLLs.
  const baseEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => key.toUpperCase() !== "PATH"));
  const postgrest = child(path.join(root, ".tmp/staff-walkthrough/postgrest/postgrest.exe"), [], { ...baseEnv, PATH: "C:/Program Files/PostgreSQL/18/bin;" + process.env.PATH, PGRST_DB_URI: `postgresql://backend_audit@127.0.0.1:55432/${database}`, PGRST_DB_ANON_ROLE: "anon", PGRST_DB_SCHEMAS: "public", PGRST_JWT_SECRET: jwtSecret, PGRST_SERVER_HOST: "127.0.0.1", PGRST_SERVER_PORT: String(restPort), PGRST_LOG_LEVEL: "info" }, "postgrest");
  await until(async () => { if (postgrest.exitCode !== null) throw new Error("PostgREST exited: " + postgrest.exitCode); return (await fetch(rest + "/user_accounts?select=id&limit=1", { headers: { Authorization: "Bearer " + serviceToken } })).ok; }, "PostgREST ready");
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

  // 4. Browser checks in Microsoft Edge.
  browser = await chromium.launch({ executablePath: edge, headless: true });
  const fd = await session("fd"), manager = await session("manager");
  const fdSession = await (await fd.request.get(origin + "/api/auth/session")).json();
  assert.equal(fdSession.user.role, "front_desk");
  const fdPage = await fd.newPage();
  await fdPage.goto(origin + "/manager_dashboard", { timeout: 120000 });
  await fdPage.waitForLoadState("networkidle", { timeout: 120000 }).catch(() => {});
  await shot(fdPage, "00-front-desk-dashboard");
  results.frontDeskTitle = await fdPage.title();
  await check("Front Desk opens the booking detail of a legacy departure and sees the recovery button", async () => {
    await openReservation(fdPage, legacy);
    await fdPage.getByRole("button", { name: "Create room turnover" }).waitFor({ timeout: 30000 });
    await shot(fdPage, "01-legacy-detail-before");
    return "button visible";
  });
  await check("Recovery creates one linked pending turnover and dirties the room", async () => {
    await fdPage.getByRole("button", { name: "Create room turnover" }).click();
    await fdPage.getByText("turnover is recorded", { exact: false }).waitFor({ timeout: 30000 });
    const task = await one("select id,status from housekeeping_tasks where source_type='checkout' and source_id=$1 and task_type='checkout_cleaning' and status<>'cancelled'", [legacy]);
    const room = await one("select status,housekeeping,readiness_task_id from rooms where id=$1", [legacyRoom]);
    results.recoveryDiagnostics = { task, room, rows: (await q("select id,status,task_type,source_type,source_id from housekeeping_tasks where reservation_id=$1", [legacy])).rows };
    assert.ok(task && task.status === "pending", "linked pending turnover");
    assert.equal(room.status, "dirty"); assert.equal(room.readiness_task_id, task.id);
    await shot(fdPage, "02-legacy-detail-after");
    recovered = true;
    return { taskId: task.id, room: room.status };
  });
  await check("The button disappears once the departure has an active turnover", async () => {
    assert.ok(recovered, "precondition: recovery must have succeeded first");
    await fdPage.getByRole("button", { name: "Create room turnover" }).waitFor({ state: "detached", timeout: 30000 });
    return "button removed";
  });
  await check("A departure that already has a turnover shows no recovery button", async () => {
    await openReservation(fdPage, departed);
    await fdPage.getByText("QA Departed Guest", { exact: false }).first().waitFor({ timeout: 30000 });
    assert.equal(await fdPage.getByRole("button", { name: "Create room turnover" }).count(), 0);
    await shot(fdPage, "03-departed-with-turnover");
    return "no button";
  });
  await check("A manager viewing the same kind of departure sees no recovery button", async () => {
    const managerPage = await manager.newPage();
    await managerPage.goto(origin + "/manager_dashboard", { timeout: 120000 });
    await managerPage.waitForLoadState("networkidle", { timeout: 120000 }).catch(() => {});
    await openReservation(managerPage, managerView);
    await managerPage.getByText("QA Manager Guest", { exact: false }).first().waitFor({ timeout: 30000 });
    assert.equal(await managerPage.getByRole("button", { name: "Create room turnover" }).count(), 0);
    await shot(managerPage, "04-manager-view");
    return "no button for manager";
  });
  await check("On a 390 px phone Front Desk sees the recovery button, at least 44 px tall, on a turnover-less stay", async () => {
    const phone = await session("fd", { width: 390, height: 844 });
    const page = await phone.newPage();
    await page.goto(origin + "/manager_dashboard", { timeout: 120000 });
    await page.waitForLoadState("networkidle", { timeout: 120000 }).catch(() => {});
    await openReservation(page, managerView);
    const button = page.getByRole("button", { name: "Create room turnover" });
    await button.waitFor({ timeout: 30000 });
    const box = await button.boundingBox();
    assert.ok(box && box.height >= 44, "button height " + (box && box.height));
    await shot(page, "05-phone-legacy");
    return { height: Math.round(box.height), width: Math.round(box.width) };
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
