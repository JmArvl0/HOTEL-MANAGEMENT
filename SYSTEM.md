# SYSTEM.md — Haven Hotel Management

Complete reference to this codebase, from end to end. Covers what the system does (every surface,
role, and workflow) and how it is built (architecture, data model, Postgres functions, API, security,
tests, deployment).

- **Reference point:** branch `main` @ commit `f49a737` **plus the current working tree**
  (audited 2026-09-09). The working tree includes the post-commit feature blocks documented here,
  including request-type governance, controlled room-assignment exceptions, durable guest
  notifications/optional email, and required payment-proof uploads.
- **Status:** every claim below was re-checked against the current route handlers, domain modules,
  components, migrations, tests, environment template, and package manifest. This describes the
  local source tree; it does not claim that every local migration is already deployed remotely.
- **Verification (2026-09-09):** `npm run typecheck`, `npm run lint`, and `npm run build` pass.
  Lint exits successfully with 72 warnings. `npm test` currently has **671 passing / 3 failing**
  cases across 54 files; the three UI assertion failures are recorded in §12.
- **Source of truth for the database** is `supabase/migrations/` (54 files). The consolidated
  `supabase/schema.sql` is a deployed-database snapshot, not the migration authority, and currently
  lags the local 20260918–20260921 migrations (see §15).

---

## 1. What this is

**Accounting role retired (2026-12-12, branch `task-1-remove-accounting`; migration
`20261212010000_retire_accounting_role` is NOT applied to hosted Supabase).** Real accounting
belongs to the separate Finance subsystem, which the hotel feeds through `finance_handoffs`.
Inside the hotel, Front Desk keeps cashiering (payments, receipts, folios, its own drawer). The
designated day-close Manager (`hotel_operational_policies.day_close_primary_id` /
`day_close_backup_id`) takes folio corrections, reversals and adjustments up to the Owner's
per-correction limit (`manager_correction_limit`, default PHP 5,000, Owner-editable in Haven
Money, Rules), overpayment acceptance, cash drawer variance review and reconciliation (any drawer),
and operating-day activation and close. Over-limit Manager attempts fail with
`MANAGER_CORRECTION_LIMIT_EXCEEDED` ("The Owner must make it"); an undesignated Manager gets
`FINANCIAL_MANAGER_NOT_DESIGNATED`. The Owner can do all of it with no limit, and alone sets
hotel fees, runs payment-period reconciliation and Finance exports, resolves Xendit exceptions,
and records Finance refund outcomes. System Admin has no hotel financial authority (accounts, security
and system health only). Refund payouts stay with Finance: the hotel payout routes
(`/api/accounting/refunds/[id]/process|fail`) refuse every role. The `accounting` value stays
in the DB role type and in historical rows, but cannot be assigned; an existing accounting login
lands on `/role-retired` ("contact the Owner"). Older paragraphs below that describe Accounting
duties are history and are superseded by this note and the §6 capability map.

**Reservation closure, refunds and folio corrections (2026-12-31).**
Guests review their own eligible cancellations. Front Desk handles staff cancellations and
no-shows. Manager and Owner can review cancellation estimates. A read-only
`GET /api/staff/reservations/[id]/cancellation-preview` uses the folio access gate,
checks group membership and reads payments, transport charges, reversals and invoices
in batches. The server calculates the cutoff using the booking policy. The existing
write procedures remain authoritative for eligibility and settlement.
Haven Money and Cash Review show refund handoffs and prior attempts. Only the Owner
records Finance outcomes. Guest status uses the guest's own refund record.
`GET /api/staff/reservations/[id]?view=correction` reads one folio for Manager or
Owner, including current correction authority and the Manager limit. The shared
correction dialog uses the existing idempotent posting routes and a receipt.
The journal shows recorded changes and linked charges without reconstructing past balances.

**Hotel subsystem scope (2026-11-23, local):** Front Desk opens billing from
the selected reservation and uses `/api/front-desk/cash-drawer` for the open
drawer, the latest shared closed drawer, and its 25 most recent own drawers.
The property-wide accounting ledger is reserved for Owner and existing
Accounting users. New Accounting role assignments are retired while existing
users retain the Hotel close, refund, reconciliation, and export workflows.
The closed-day export also supports versioned JSON review batches with PHP
amounts in centavos and no guest details. No request is sent to Finance.
New staff schedules, purchase order creation, submission and approval, and
equipment registry writes and preventive scheduling are retired at the Hotel
application boundary. Hotel staff can still record handovers, post supply
movements, receive previously approved deliveries, close eligible legacy
orders, and report and clear room restrictions through the Hotel maintenance
workflow. Existing linked work orders can still record service completion.
See [Hotel integration readiness](docs/plans/2026-11-23-hotel-integration-readiness.md)
for the partner handoffs and cutover gates.

**Focused HMS update (2026-11-03):** The approved workflow prototype is implemented
in the current local application. The configured database now includes scoped
versions `20261103010000`, `20261103030000`, `20261103070000`,
`20261103080000`, `20261103090000`, `20261103100000`, `20261103110000`, and
`20261103120000`. Stock changes and
mapped request fulfillment are atomic and retry-safe; new supply corrections use
`hms_stock_movement`, with generic quantity PATCH blocked. Guest profile/account
save and uploaded-ID review use protected atomic RPCs. Payment collection creates
its receipt in the same transaction; shared drawer counts retain explained
variance. Pending department work is created after approval; withdrawal serializes
with approval/assignment. Physical stock-count drafts retain their original item
version through refresh until an explicit clear/recount; cash-count draft state
resets when drawer/operator identity changes, and blank counts cannot submit.
Standalone operational handover replaces the roster screen in shared staff
navigation. At that checkpoint, HR, procurement, assets, and Lost & Found
migrations were held.
See `docs/HMS-WORKFLOW-IMPLEMENTATION-2026-11-03.md` for exact versions, scope,
test evidence and the signed-in/browser/application-deployment limitations.

**Cash & Shifts UI (2026-11-04, local):** The existing shared drawer now has a
dedicated workspace with independently entered count review, connected
expected/count/variance, paid-linked cash-in/refund-out, complete paged history
and shift details. Closed values remain recorded truth; reconciliation retains
the original difference. The source-linked handover summary reads plural
`/api/staff/handovers` and opens its existing follow-up record. Count drafts and
retry keys survive same-drawer refresh; drawer/operator/role changes reset them.
Failed refresh labels the cached ledger. Accounting reconciliation uses an
explicit dialog whose Cancel sends no request, including balanced shifts.
Existing cash roles, routes, locking and financial RPCs are unchanged. No schema
change or deployment accompanies this UI work. See
`docs/qa/cash-shifts-ui-implementation-2026-11-04.md` for verification limits.
The 2026-12-27 Cash & Shifts workspace gives Front Desk and Manager four
views. Drawer pairs the expected balance with the authorized physical count.
Only Front Desk can open a shift. Another cashier cannot see the opener's draft.
Replacing a typed amount with a bill count requires confirmation. Local entries
survive switching these tabs. Save draft before leaving the module. Closing
requires a separate review.

Activity plots opening cash and paid linked payments less refunds in posting
order. Missing amounts or times and inconsistent balances suppress the graph.
Transaction filters affect the list only. History keeps detailed records, PDF
access, authorized reconciliation and movement links. Search, Manila opening
dates, review state and recorded difference scope the filtered net variance
separately from the full authorized ledger.

Handover links to the selected Operational Handover record for acknowledgement
and resolution. Front Desk can start a linked note and open the day report after
close. Failed reads keep the follow-up state unconfirmed. Manager Cash Review
and Owner Haven Money → Records → Drawers use the existing drawer summaries.
Those summaries lack linked transactions for a graph. Admin gains no cash access.
Data-flow QA verified local SQL persistence and identified KI-021. The local
repair in migration `20261104040000` lets Accounting record a cash refund against
the open drawer shown in Refunds. The payout and drawer close share a lock, so
the payout enters that drawer's cash out exactly once or is rejected if the
drawer closed first. Noncash refunds stay outside the drawer. Both enter the
operating-day refund total. Unsubmitted count drafts remain in the form until saved.
See `docs/qa/cash-shifts-data-flow-qa-2026-11-04.md` for field destinations.

A **single-property hotel operations system** with a ~48-room sample property model
(working brand: **Haven**). The user confirmed on 2026-11-06 that Haven is fictional
and no client hotel has been selected. Existing Makati labels, contact details,
stock imagery and seeded transport coordinates do not establish a real hotel
location. Public hotel location, nearby-place and route content must be editable
for a future client; the implemented content guide is documented in
`docs/plans/2026-11-06-location-nearby-directions-proposal.md`. One Next.js deployment
serves four surfaces:

| Surface | Where | Auth | Purpose |
|---|---|---|---|
| Public site + room catalogue | `/` and `/booking/*` | none (guest booking verifies the email with a code, or uses a guest login) | Marketing, photo catalogue, and the connected guest booking flow |
| Customer self-service portal | `/my-reservations`, `/account/*` | guest | Manage reservations, submit request batches, request transportation, deposit/stay payments, receipts, notifications |
| Staff role portals | `/manager_dashboard` | staff roles | Front Desk, Housekeeping, Maintenance, Accounting, Manager, Admin, Owner workspaces |
| Account & auth | `/login`, `/register`, `/auth/continue`, `/recover/[token]` | varies | One login for all roles; self-service guest registration; password recovery |

It is built for **real (Supabase/Postgres) operation** and also runs in a **demo mode** with an
in-memory store when no database is configured. Production refuses demo mode.

The product idea: reservations, room inventory, housekeeping, maintenance, guest requests,
transportation, billing/folios, refunds, daily operations reporting, and manager approval/exception
handling are **one connected lifecycle** — a checkout turns a room dirty and opens a housekeeping
task, a maintenance diagnosis can block a room from sale, a verified deposit (Accounting's decision
alone) confirms a website booking, a booking's transport preference is filed as a live
transportation request the moment the reservation confirms, and the Front Desk closes each day with
an immutable operations report the Manager reviews. Role and workflow are enforced twice: on the
API route *and* inside the database function that performs the work.

**Scale target:** one property, tens of rooms, a handful of concurrent staff, guest-facing website
booking. Not a multi-property (PMS/chain) system.

## 2. Stack & tooling

| Layer | Choice | Version |
|---|---|---|
| Framework | Next.js (App Router) | ^16.3.2 |
| UI | React, TypeScript, `lucide-react` icons, Recharts | 18.3.1 · ES2017 target |
| Auth | next-auth v4, CredentialsProvider, stateless JWT | ^4.24 |
| Database | Supabase / Postgres via `@supabase/supabase-js` **service-role key, server-only** | ^2.57 |
| Passwords | bcryptjs (cost 12 for registration) | ^3.0.2 |
| Validation | zod — request bodies, env, schemas | ^3.25 |
| Styling | Hand-written CSS, no framework; `Modal.css`, `haven-loader.css` + theme CSS files | — |
| AI (innovation layer) | `@google/genai` — **server-side only**, advisory Gemini assistance (`GEMINI_API_KEY`, never `NEXT_PUBLIC_`) | ^2.21 |
| Guest email (optional) | Shared authenticated SMTP with TLS | Nodemailer |
| QR (innovation layer) | `qrcode` (server-side PNG data-URL rendering) · `jsqr` (browser camera scanning) | — |
| Migrations | `supabase/migrations/*.sql` applied with **`supabase db push`** | — |
| Tests | vitest domain/contract tests + jsdom component tests + rollback-safe live system script | ^4.1 |

**npm scripts.** `dev`, `build` (`next build`), `start`, `lint` (flat `eslint.config.mjs`), `typecheck`
(`tsc --noEmit`), `test` (`vitest run`), `test:watch`. Helper scripts live in `scripts/` (§4, §12):
`migrate.mjs` (legacy), `set-passwords.mjs`, `verify-auth.mjs`, `row-counts.mjs`,
`system-test.mjs` (live end-to-end, §12), and `ai-smoke.mjs` (opt-in single live Gemini probe, §12).

## 3. Repo map

```
app/
  layout.tsx                     root layout: fonts, SessionProvider, global CSS
  (landing-page)/page.tsx        public landing + room catalogue (static shell + live data)
  (auth)/login, register,        auth pages; /auth/continue routes a fresh login to its role portal
        auth/continue
  (booking)/booking/search,      public guest booking flow (see §7)
        booking/details, booking/review/[token],
        booking/payment/[token], booking/confirmation/[id]
  (booking)/(customer)/          self-service portal (own layout)
        layout.tsx  my-reservations(+/[id])  account(+/payments, requests,
        transportation, notifications, receipts/[id], find-room, help, stay-guide, profile, settings)
  (manager)/manager_dashboard/page.tsx   ONE staff route; role-switches the portal component
  scan/page.tsx                  QR operations scanner (camera via jsQR + manual token entry)
  qr-placard/[roomId]/page.tsx   printable per-room QR operations placard (staff-only)
  recover/[token]/page.tsx       public secure-account-recovery
  api/**                         93 route handlers (full map in §11)

components/
  ui/         Modal, FormDialog, FormField, StatusBadge, AccessibleChart, Navigation,
              Performance, DataTable (unused), action-dialogs (promise-based dialog bridge),
              haven-loader, index
  landing/  auth/  booking/  customer/  account/     per-surface components
  manager/    manager-dashboard-client  (operational workspace shell for 5 staff roles; split
              2026-12-19 into manager-overview, manager-resource-view, reservation-detail-modal,
              manager-approvals, accounting-view, guest-profile and manager-dashboard-shared;
              source-contract tests read them together via lib/testing/manager-dashboard-source),
              transportation-panel, front-desk-reports-panel, guest-requests-panel,
              room-roster-panel            (physical-room configuration)
              predictive-insights-panel    (Predictive Analytics workspace, §7.13)
  haven-ai/   haven-ai                     (HAVEN AI workspace — brief + Ask HAVEN, §7.13)
  admin/      admin-dashboard-client      (governance)
  owner/      owner-dashboard-client      (executive/exceptions)
  catalog/    room-catalog-panel
  qr/         qr-scanner (camera + manual entry, role-aware outcomes), qr-placard (print/rotate)
  providers.tsx  theme-toggle.tsx

lib/          domain layer, pure and unit-tested (see §5)
  types.ts permissions.ts auth.ts customer-auth.ts env.ts data.ts staff-data.ts
  booking.ts customer.ts accounting.ts admin.ts manager.ts hotel-policy.ts
  admin-route.ts owner-route.ts manager-route.ts housekeeping-route.ts financial-route.ts
  transportation-route.ts      transportation.ts  transportation-display.ts
  front-desk-reports.ts        request-batches.ts  request-catalog.ts
  notifications.ts             email.ts            staff-duty.ts  approval-display.ts
  receipt.ts                   the customer receipt model: eligibility, ReceiptDocument,
                               the ordered receiptRows() every renderer walks (§7.3)
  receipt-pdf.ts               dependency-free A4 text PDF (isomorphic: browser + email attachment)
  receipt-image.ts             canvas PNG painter ("use client"; receipt document only, no page capture)
  analytics/  occupancy, housekeeping, inventory, maintenance, runner, data
              (Predictive Analytics engine — HAVEN's own forecasts, §7.13)
  ai/         gemini-client, guard, prompts, schemas, tools, audit, brief, explain
              (advisory Gemini layer — explains, never predicts or executes)
  qr/         tokens (opaque hashed QR tokens — issue/validate/rotate, scan audit)
  fake-supabase.ts demo-store.ts theme.ts format.ts room-images.ts request-options.ts

supabase/
  migrations/   54 files, 2026-08-26 … 2026-09-24 (authoritative schema + 178 function
                definitions, 109 distinct public function names)
  schema.sql    deployed-database dump (currently lags migrations — see §15)

scripts/        migrate.mjs  set-passwords.mjs  verify-auth.mjs  row-counts.mjs  system-test.mjs
                ai-smoke.mjs (opt-in single live Gemini probe)
docs/           FRONT_DESK_OPERATIONS.md  MANAGER_OPERATIONS.md  PROVISIONAL_BUSINESS_POLICIES.md
                TRANSPORTATION_FUTURE_ENHANCEMENTS.md  innovation-architecture.md  (§7.13 defense doc)
                lacking-of-the-system/  (split gap notes)
tests           vitest, co-located domain and component tests — 54 files / 674 cases
HAVEN-FINAL-DEPLOYMENT-REPORT.md  SYSTEM-TEST-REPORT.md  DESIGN-STATUS.md  DESIGN.md
.vercel/project.json  design-system/haven-hotel/  research-paper/
.env.example    tracked template (real env vars are git-ignored: .env*)
```

## 4. Running & environments

**Two database modes**, decided purely by environment (`lib/env.ts`, `resolveEnv()`):

| Mode | Trigger | Behaviour |
|---|---|---|
| `supabase` | `NEXT_PUBLIC_SUPABASE_URL` **and** `SUPABASE_SERVICE_ROLE_KEY` both present | All reads/writes go to Postgres through service-role; booking, deposits, workflow, everything works |
| `demo` | either var missing | In-memory `demoStore` seed data; UI shows a "Demo data" pill; booking/registration/portal routes that need Postgres return "unavailable"; **`process.env.NODE_ENV === "production"` refuses to boot in demo mode** (throws `EnvironmentError`) |

`.env.example` categories: `NEXTAUTH_URL`, `NEXTAUTH_SECRET` (session signing; a hard-coded
dev-only secret is used in non-production for zero-config demo runs), `NEXT_PUBLIC_SUPABASE_URL`,
`SUPABASE_SERVICE_ROLE_KEY`, `DIRECT_URL` (used by maintenance and system-test scripts), and — for
the innovation layer only — `GEMINI_API_KEY` + optional `GEMINI_MODEL` and `GEMINI_FAST_MODEL` (server-side Gemini access;
**never** a `NEXT_PUBLIC_` Gemini variable) and `CRON_SECRET` (Vercel cron bearer for
`/api/analytics/generate`). The server uses the same SMTP settings for account and guest email.
Durable in-app notifications continue to work without SMTP.
Optional server-only `FINANCE_HANDOFF_TOKEN` (≥32 characters in production) enables the Finance
inbound placeholder route; unset, that route returns 503.
The Xendit sandbox checkout (§7.2.2) uses server-only `XENDIT_SECRET_KEY`,
`XENDIT_WEBHOOK_TOKEN`, and HTTPS-origin `APP_BASE_URL`; only `xnd_development_` secret keys and
test-hosted checkout URLs are accepted. Unconfigured selected Xendit shows its unavailable
state and never silently falls back to real wallet transfer. zod validates the app's
required environment at boot. Guest transportation maps fill optional addresses.
Route calculations and map-based pricing are outside the transportation flow (§7.11).

**Bringing up a real environment.**
1. Provision a Supabase project and `supabase link`.
2. Apply migrations: **`supabase db push`** (this is the supported path — not `npm run migrate`;
   see memory note `supabase-migration-ledger-drift`). `supabase/schema.sql` is only a
   deployed-database snapshot.
3. Create accounts. The base migration seeds 8 role accounts whose shared bcrypt hash is
   deliberately **locked** by a later migration (idempotent update that sets
   `active=false`); run `scripts/set-passwords.mjs` against `DIRECT_URL` to give each a real
   password and activate it.
4. Verify: `scripts/verify-auth.mjs` (sign-in probe) and `scripts/row-counts.mjs` (table census).
5. Optional live end-to-end: `node scripts/system-test.mjs` against the configured database
   (rollback-safe by design — §12).

## 5. Architecture at a glance

Layered request flow — **client → route handler → lib domain module → Postgres `SECURITY DEFINER`
function** — with no middleware and no client-direct database reads:

```
React client component          (fetch to same-origin /api/*)
  → route handler               (Next.js app/api/*/route.ts)
      session gate               NextAuth JWT → user_accounts re-checked per request
      zod body parse
      lib/permissions           capability check (route-level)
  → lib domain module           pure logic + thin supabase access (service role)
  → Postgres SECURITY DEFINER   fn(…actor_id, …payload) — RE-CHECKS role & row-locks & audits
```

Key properties:

- **Server-only service role.** The Supabase client is created with the service-role key and is only
  ever imported from server code. The browser talks to Next route handlers, never to Postgres.
- **Definer functions do the real work.** Privileged state changes are not plain table upserts from
  the API — they are named RPCs that own the transaction, row locks, business rules, and audit
  writes. Generic `/api/resources/[resource]` CRUD exists but **cannot** mutate the protected
  workflows (its PATCH/POST refuse protected flows with 403).
- **Domain layer is testable.** `lib/*.ts` modules are mostly pure or take an injected query
  builder, so `lib/fake-supabase.ts` (an in-memory `select/eq/in/order` query-builder) lets vitest
  run the same code the route handlers call. The current suite also includes jsdom component tests;
  see the exact gate state in §12.
- **Two-mode data layer.** `lib/data.ts` (`databaseMode`, `list/create/update`, `getDashboard(role)`)
  and `lib/staff-data.ts` (`listForRole`) branch on mode; demo store keeps operational rows only.
- **Role is enforced twice** (route module + RPC body) — §6/§13.
- **Dashboard numbers are computed, not literal.** `getDashboard(role)` derives role-scoped metrics
  (occupancy %, arrivals/departures, dirty/ready/out-of-service rooms, open housekeeping/maintenance
  counts, collections, balances, manager alert policy thresholds) from the reservations/room rows;
  occupancy history and room-mix are aggregated, not canned. The trailing seven-day occupancy series
  is **booked** occupancy — `bookedOccupancyTrend` in `lib/analytics/occupancy.ts`, the same
  night-covering basis as the forecast (confirmed/checked_in covering the night, plus checked_out for
  nights already past), measured from reservation stay dates. The live figure in
  `metrics.occupancy`/`roomMix` is the room rack (`rooms.status`), which Front Desk updates
  independently — so the two can legitimately differ, and every surface that shows both labels which
  is which (Reports, Dashboard, Owner Executive). The Owner executive trend
  (`/api/owner/data`) is computed by the same helper, never a second copy.
- **Promise-based dialog bridge.** All three dashboards run their confirm/prompt/form dialogs
  through `components/ui/action-dialogs.tsx` (`useActionDialogs`) — no ad-hoc dialog state.
- **Unsaved changes in a dialog.** `Modal` watches typed changes. A click outside, X or Esc then asks
  "Discard your changes?" (Keep editing / Discard). Cancel buttons close directly. Dialogs whose fields
  only filter or save at once pass `confirmDiscard={false}`. Dialog bodies use `components/ui/modal-parts.tsx`
  (`ModalAnswer`, `ModalRows`, `ModalNote`); see `DESIGN.md` §6. The guest details step keeps the browser's
  own leave-page prompt, because it must answer at once.

## 6. Auth, roles & RBAC

**Account screens (Walk, 2026-12-27).** `/login`, `/register`, `/verify` and `/recover/[token]` share
`AuthVaultShell`. The unnumbered door and key card appear beside the form or above it at 900px and below.
Forms report the name, email, code digits, refusal and success with `useKeyCard`. After successful sign-in,
`enterAccount` in `components/auth/key-walk.ts` starts navigation immediately. The decorative scene stays
visible until the card taps and the destination shell mounts. The door opens directly onto that screen.
The default and site-root callbacks use `/auth/continue`, which routes guests to `/account` and staff to
`/manager_dashboard` according to the verified server session. Specific booking and workflow returns are
preserved. Pending OTP never triggers Walk. Reduced motion skips the overlay.
One login page serves guests and staff without mentioning staff. Create account saves once after two steps
(details, then password). A detail error returns to the first step. With a booking, a short stay card sits
above the form. `EmailCodeStep` is the one code screen for booking, email-code
login, `/verify` and password reset. All shared logo callers, the loader, app-header mark and browser icons use
`haven-logo-small.png`.

**Forgot password within sign-in (live since 2026-12-13).**
`/forgot-password` redirects to `/login?view=forgot-password`. Back to sign in keeps
the safe callback and booking intent. After the emailed reset code is verified,
active guests who do not require administrator assistance can set a first or
replacement password in the same browser without a selfie or a second email link.
`/api/password-reset/request` gives every address the same answer, with the code expiry and resend times from the
security policy, so the screen can show a timer.
The server issues a ten-minute HttpOnly cookie scoped to `/api/password-reset/complete`.
It needs migration `20261213040000_guest_password_reset` (live since 2026-12-13).
The service-only `complete_guest_password_reset` RPC checks the hashed proof against
the consumed password-reset challenge, account, email, status and auth version.
Completion consumes the grant, rotates the session version, invalidates pending
login and reset codes, records the reset and verifies the email. The app then
sends a change notification and invites the guest to sign in. Staff receive a
one-time recovery link by email and set the new password there.

**No Supabase Auth.** next-auth v4 `CredentialsProvider` authenticates against the app's
`user_accounts` table; sessions use JWTs signed with `NEXTAUTH_SECRET` plus server-side
role, policy and per-device activity enforcement.

**Registration & recovery.** The public guest registers via `/api/register` →
`register_guest_account` RPC (bcrypt cost 12; guest role). Staff accounts are minted by Admin
(`admin_create_staff`) starting **inactive + `recovery_required`**; `admin_initiate_account_recovery`
mints a one-time hashed token (public `/recover/[token]` → `complete_account_recovery`, which is
unauthenticated by design — the token is the credential). An account must be `active` **and**
`recovery_required = false` to sign in. Self-service password recovery preserves account
governance: suspended/inactive accounts need administrator assistance. An administrator-created
onboarding token may activate an inactive recovery-required account. Suspending or deactivating an account
cancels its unused links (migration `20261225020000_removed_access_cancels_links`, applied to live).
Before a status change, role change or one-time link, Haven Access reads `GET /api/admin/users/[id]/open-work`
(Admin/Owner) and names an open cash drawer, unfinished cleaning or repair tasks, and a day-close duty. It never
blocks the change and moves no work: tasks and drawers stay under the person until a Manager handles them.
Admin and Owner dashboards ask before a page change drops unsaved edits in Website Content, Location & Places or
Hotel Policies (`components/ui/unsaved-changes.ts`). No recovery needs a
selfie (D-042, migration `20261213050000_recovery_without_selfie`, live since 2026-12-13). `complete_account_recovery` takes the token and password
hashes plus the caller's IP address and user agent, and in one transaction consumes the link, saves the
password, ends all sessions, writes the `account_recovery_completed` audit row and completes the
`password_reset_logs` row, creating one for administrator-issued links. Guest reset grants are refused
there. Admin and Owner can still open existing selfies from the private `recovery-selfies`
bucket through a 60-second signed URL. No new selfies are collected.

Admin and Owner can preview up to 100 eligible photos at a time with
`POST /api/admin/identity-media/purge`. Only JSON `{"confirm":true}` starts deletion.
The database waits 30 days after reset completion or, for unfinished resets, token expiry.
The `guest-ids` bucket has no current uploader. Its old document table was dropped.
Only a verified historical link in `legacy_guest_id_media` can qualify a guest ID, and only
30 days after actual checkout (`reservations.checked_out_at` on a checked-out stay).
Unlinked files stay untouched. No other bucket participates.

A confirmed batch clears the source paths, records one `identity_media_purge_queued`
audit event per object and keeps paths in `identity_media_deletions` until Storage removal
is acknowledged. Retry pending items through the same endpoint. Historical audit records
may contain the original path and remain immutable. Run a new preview before each batch.

Staff reset emails use the HTTPS origin of `NEXTAUTH_URL` in production. Only development
and tests can fall back to the request origin. Before bcrypt, the recovery route checks for
an unused, unexpired token hash with no guest reset version. The RPC rechecks under lock.
After success, the server uses the returned account ID to send a password change notice.
For Owner, Admin and Manager resets, it also alerts each other active Owner and Admin
separately with the account email, role and Manila time. Delivery runs after the response.

New registration, password changes, and recovery reject passwords over bcrypt's 72 UTF-8
byte limit before hashing; existing sign-in hashes remain compatible. Public login,
registration, and reset requests use atomic hashed email/IP budgets. Reset requests return
the same public response and defer delivery; OTP challenges are purpose-bound so a reset
code cannot complete login. Public registration never claims a historical guest record by
an unverified email match. Conflicting contact email is retained separately for verification.

**Guest email verification** (migration `20261213020000_guest_email_verified`, live since 2026-12-13). `user_accounts.email_verified_at` is null until someone enters a code sent to that address.
Registration creates the account unverified, then signs in and goes to `/verify`. Any guest with a null
value, including every account that existed before the migration, must enter a code at the next
password sign-in even when `login_otp_enabled` is off. This fails closed without SMTP and
`OTP_HASH_SECRET`. A correct login code or a completed guest password reset sets the mark.
Verifying a reset code alone leaves the mark unchanged. When a booking
code reaches an existing unverified account, `booking_email_code_verify` replaces its password with an
unknown one (with no password, since D-041), rotates `auth_version` (ending all sessions), cancels pending login codes, writes an
`unverified_account_claimed` audit row, and the route emails the owner. Staff accounts are not affected.

**Guest sign-in by email code, optional password** (D-041, migration
`20261213030000_guest_login_code`, live since 2026-12-13). `/login` always opens on email and password with **Log in**, then
**Email me a code** below it (since 2026-12-26). A finished recovery and a password change show a short
note there. `POST /api/auth/email-code` issues a `guest_login` challenge for any address
(own budget: 5 an hour per email, 30 per network) and always gives the same answer; the account lookup
and the email happen after the response, and only an active guest is emailed. `POST
/api/auth/email-code/verify` calls `guest_login_code_verify`, which refuses staff, unknown, inactive and
recovery-locked accounts with the dead-code answer, then issues a normal non-persistent guest session.
Staff sign-in is unchanged. `user_accounts.password_hash` may now be null, for guests only
(`user_accounts_staff_password_check`): accounts made by booking, and unverified accounts claimed by a
booking code, have **no** password instead of an unknown one. No password matches a null hash. A code
sign-in to an unverified account that has a password changes neither: its password sign-in still asks
for an emailed code. A confirmed booking shows "Your guest account is ready!" to guests without a password, and
the profile's security dialog offers Create or Change password to match. `POST /api/account/password` creates
the first password without a selfie when the sign-in is at most 15 minutes old (`session.signedInAt`);
otherwise the form asks for a new emailed code. It never replaces an existing password.
Changing a password (`PATCH`) spends the `login` budget under the account's own key: 10 attempts per
15 minutes, then a 429 before the password is checked.

**Guest-to-staff conversion.** A guest role is never changed to staff through the generic
`admin_change_user_role` RPC. `admin_convert_guest_to_staff` is the only supported boundary:
it locks and matches the exact account ID + email, refuses any booking hold or reservation
(including reservations linked through the guest profile), preserves the account/guest/audit rows,
creates the required `staff` mirror, replaces the prior password with the recovery sentinel, starts
the account inactive + recovery-required, invalidates pending OTP challenges and prior JWT authority
(`auth_version` rotation), mints one hashed one-hour recovery token, and writes one conversion audit
event atomically. System Administrators may assign only the five operational staff roles; only an
authenticated Owner may assign protected Owner/Admin roles. Accounts with guest business history
remain guests unless a future explicit identity/history model is approved—records are never detached
or rewritten merely to make conversion pass (migrations `20261012010000` +
`20261012020000`, [[D-023]]). The approved model is
`admin_convert_guest_to_staff_with_history` (migration `20261013010000`,
[[D-024]]): an **owner-only** variant with identical onboarding that carries
holds/reservations untouched, censuses them into the conversion audit row
(`convertedWithHistory`, `holdsCarried`, `reservationsCarried`), and flags the
staff mirror (`converted_with_guest_history`). Converted accounts lose
guest-portal access through the existing role gates; operating on one's own
live stays through staff powers remains a disclosed, audited residual risk.

**Per-request re-validation.** `callbacks.jwt` re-reads the account row on session validation.
Deactivation, required recovery or a changed `auth_version` disables the session. Each request reads the account, the session
policy and the last activity from the database together, and route guards reuse that account row within the same request only
(`lib/session-account.ts`). Functions run in Tokyo (`vercel.json`), next to the database. Route guards
apply role and action permissions to that validated session. `guardAdmin`, `guardCatalog`
and `guardOwner` perform an additional account read. Privileged workflow RPCs recheck the
actor and their action authority at the database write boundary.

**Account photos (2026-12-28).** Staff and guest Settings use
`/api/account/profile/photo`. PUT saves the authenticated user's photo and DELETE
removes it. The server validates and re-encodes still images as WebP and checks
the private profile-photos bucket, provisioning it on first save. POST batches
lookups for the viewer, active staff in the permitted assignment directory and
linked guests visible to Front Desk, Manager or Owner. Signed links last an hour.
Unlinked records display a static profile icon. Profile photos are separate from
identity checks, transport pickup photos and maintenance evidence.

**Admin sign-out (2026-12-26).** The profile menu and command palette both wait for NextAuth to sign out
and replace the current dashboard history entry with the public home page. Before the browser caches an
Admin document for Back or Forward, the dashboard hides it, including dialogs. A restored document stays
hidden while a full reload runs the dashboard route's session check again.

**Session security policy** (System Administration → Security Configuration, D-021,
migration `20261009010000`, cookie policy + extended ranges in `20261023010000`). One authoritative `security_policies` row: the **cookie-policy toggle is the
single session-policy switch** (inactivity timeout 1–480 min — 1–59 min plus
1/2/4/8 h options, absolute lifetime from 5/10/15/30 min or 1/2/4/8/12/24 h with
absolute ≥ idle, versioned, reasoned — every change requires a recorded reason —
audited as `security_policy_updated`) — deliberately
separate from `hotel_operational_policies` so auth values never freeze into booking
snapshots. Remember Me ("Keep me signed in") is always available by default;
there is no persistence toggle. Cookie policy OFF suspends the session policy:
browser-session cookies only (no `maxAge`, die on browser close), Remember Me
hidden on `/login`, the sign-out warning hidden, and live Remember-Me sessions
collapse to the idle window at the next validation — login itself keeps working.
Cookie policy ON restores the full policy and the warning resumes. Enforcement is live in the NextAuth `session` callback (which runs on every
`getServerSession`; JWT revalidation also runs there): idle timeout against
server-side `auth_session_activity.last_seen_at`, keyed by the individual signed-in device
(activity writes throttled to one per minute), absolute lifetime against immutable `loginIssuedAt` (legacy tokens pin their
original `iat` once), so cookie renewal cannot reset the login clock. Standard sign-in is bound by the
inactivity window; Remember-Me opt-in extends
to the configured maximum. Freshly minted cookies carry a policy-derived `maxAge`
(absolute window when persistent, idle window otherwise; none when the cookie policy
is off). Expired sessions are neutralized centrally (`disabled` + guest
role + blank id). Legacy device activity falls back to signed login issuance, never another
device's activity. An unreadable activity authority fails closed; `SESSION_MAX_AGE` (24 h + 5 min) remains the hard
ceiling. Cookie protections (`HttpOnly`, `Secure` in production, `SameSite=lax`) are hardcoded with no
disable path. Mutation is System Administrator (`admin`) only, at both the route and the
RPC (`SECURITY_ADMIN_ONLY`); Owner has no edit path.

Authenticated shells receive `sessionExpiresAt`, the earliest idle or absolute
server deadline. Background dashboard polling and non-mutating
`GET /api/auth/session-status` checks never extend inactivity; only the throttled
`POST` made after explicit pointer or keyboard activity updates
the current device's `auth_session_activity.last_seen_at`. Staff see no
permanent countdown. In the last five minutes a band says "You will be signed out in m:ss" with
**Stay signed in**. The guest portal keeps the same session guard without the band.
On expiry, the server neutralizes the session before the client
shows a blocking "Welcome back" dialog whose only recovery is **Sign in again**. Signing in returns
the person to the page they were on.

**Email login OTP** (D-022, migration `20261010010000`, Nodemailer SMTP,
server-side only) is a single global toggle (`login_otp_enabled`, default off)
for all roles. When on, `authorize` verifies the password, then mints only a
pending token (`otpPending` + `challengeId` — no role, no user id, disabled, so
every guard and page rejects it) and emails a 6-digit code; `POST
/api/auth/otp/verify` checks the code through the atomic `auth_otp_verify` RPC
(row lock: expiry, attempts, single-use consume) and only then mints the full
session cookie through NextAuth's own encode. Codes come from
`crypto.randomInt`; PostgreSQL stores only an HMAC verifier (`OTP_HASH_SECRET`,
per-challenge); resend rotates with a server-side cooldown; failed passwords
are audit-logged with a per-account lockout threshold. Policy holds TTL
(3/5/10 min), cooldown (30/60/120 s), and attempts (3/5/10). SMTP failure fails
closed. One-hour single-use recovery links are a separate, untouched flow.

**Booking without an account** (D-038, migration
`20261213010000_booking_email_verification`, live since 2026-12-13) adds a
`booking` purpose to the same challenge table, verifier and policy. A booking challenge belongs to
`contact_email` instead of `user_id`, because no account may exist yet. `POST
/api/booking/email-code` validates the full guest form, spends the `booking` request budget
(5 an hour per email, 30 per network) and emails the code; its answer is the same whether or not
the email has an account. `POST /api/booking/email-code/verify` calls
`booking_email_code_verify`, which checks the code and then finds or creates the guest account in one
transaction. Staff, inactive and `recovery_required` accounts are refused after the code. Only then
is the normal session cookie issued (never persistent). A new account has no password; the guest can
create one later. This code step does not depend on
`login_otp_enabled` but needs SMTP and `OTP_HASH_SECRET`; without them visitors must sign in.

**New passwords (local, 2026-12-19).** Registration, first password, password
change, guest reset and recovery links share `lib/password-policy.ts` and the
server schema in `lib/input-validation.ts`. Require at least 12 characters,
uppercase and lowercase letters, a number and a symbol or punctuation mark.
The bcrypt limit is 72 UTF-8 bytes. Login and current-password verification
continue to accept existing credentials without applying the creation policy.

**The 8 roles:** `owner`, `admin`, `manager`, `front_desk`, `housekeeping`, `maintenance`,
`accounting` (**retired 2026-12-12** — no workspace or authority, kept for history; see the note at
the top), `guest`.

**Capability map** (`lib/permissions.ts`; route level — RPC bodies re-check):

| Capability | Roles |
|---|---|
| `canManageReservation` (check-in, room change, extend, checkout) | `front_desk` |
| `canViewGuestContact` | `owner`, `manager`, `front_desk` |
| `canViewReservationFinancials` | `owner`, `manager`, `front_desk` |
| GCash payment-destination edit (account name, number, QR, enabled flag) | `owner` **only** — enforced in `owner_update_payment_destination` (`PAYMENT_DESTINATION_OWNER_ONLY`); System Administration is read-only |
| `canCollectPayment` / `canOperateCashShift` / `canIssueFinancialDocument` | `front_desk` |
| `canPostFolioCharge` | `front_desk` |
| `canProcessRefund` (hotel refund payout) | none — payouts stay with Finance (`finance_handoffs`) |
| `canAdjustFolio` / `canAcceptOverpayment` / `canReconcileFinancials` / `canCloseAnyCashShift` | `manager`, `owner` (RPCs require the Manager to be the designated day-close Manager and apply the Owner's correction limit) |
| `canReconcilePaymentPeriods` / `canSetHotelFees` / `canResolveGatewayExceptions` / `canExportFinance` | `owner` |
| `canViewAccountingLedger` | `owner` (all sections), `manager` (folios, cash shifts, reconciliation, active drawer) |
| `canRequestManagerApproval` | `front_desk`, `housekeeping`, `maintenance` |
| `canReviewManagerApprovals` | `manager` |
| `canExecuteManagerApproval` / `canExecuteManagerFinancialApproval` | `front_desk` / `manager`, `owner` |
| `canCoordinateOperations` | `manager` |
| `canPerformHousekeeping` | `housekeeping` |
| `canViewTransportation` | `front_desk`, `manager`, `owner` |
| `canOperateTransportation` (review→schedule→assign→start→complete) | `front_desk` |
| `canCancelTransportation` (cancel/reject with reason) | `front_desk`, `manager` |
| `canGenerateFrontDeskReport` (daily operations report) | `front_desk` |
| `canReviewFrontDeskReports` | `manager` |
| `canViewStaffDuty` (Staff & Duty supervision view, §7.14) | `manager` |
| `canAdministerSystem` | `owner`, `admin` |
| `canManageCatalog` (room types/photos, transfer vehicle types) | `owner`, `admin`, `manager` |
| `canSetRoomTypeRate` (set `base_rate` directly, review rate proposals) | `owner`, `admin` |
| `canProposeRoomTypeRate` (submit rate changes for approval) | `manager` |
| `canDispatchReclean` (request urgent cleaning on an eligible dirty room) | `front_desk`, `manager` |

**Approval filing and read boundaries (local, 2026-11-23).** Front Desk files stay
exceptions, including refund and compensation exceptions. Housekeeping
and Maintenance can escalate approved, open or in-progress requests in their
own department. Front Desk may escalate those requests across its inbox.
Migration `20261123020000` binds each escalation to its approved source row
under lock and records the authenticated actor's role on the audit event.
Department filer history uses a reduced projection. Manager review, Owner
escalation and department execution still have independent grants.

**Resource and navigation boundaries (local, 2026-11-23).** Generic resources
are read-only. Guest reservation/invoice reads inherit the reservation's
account ownership. Department room detail omits rate and administrative
fields, and Accounting reservation detail omits non-financial service history.
Room Rack dispatch uses `hotel_dispatch_reclean`, which checks eligibility,
reuses existing open room-cleaning work and atomically audits newly created
tasks. The app then saves the chosen reason (`lib/reclean.ts`) as the task text; if only that
save fails, the task stays and staff are told. Staff navigation and section selection share `config/role-navigation.ts`.
See [the RBAC audit and access matrix](docs/qa/rbac-audit-2026-11-23.md).

**Room-type governance** (rate changes are propose→approve). Manager creates room types and owns
their guest-facing content — description, photos, amenities, capacity, beds, size, and the
`active` visibility flag on the public booking page — but never writes `base_rate` directly:
a Manager rate change lands in `room_rate_proposals` (one pending per room type) and applies only
when an Owner/Admin approves (`admin_review_room_type_rate_proposal`; approval writes the rate and
bumps the room-type version). **Approve = activate** (`20260927010000`): for a still-inactive
type — the shape every Manager creation takes — one approval sets the rate *and* publishes the
type (badge color included); already-active types keep rate-only approval. Server-side
invariants: Manager-created types start **inactive**
with their desired rate filed as a pending proposal; a room type cannot be activated while a rate
proposal is pending (`RATE_APPROVAL_PENDING`) or its rate is 0 (`ROOM_TYPE_RATE_REQUIRED`); and
Manager edits that change the rate are refused (`RATE_CHANGE_APPROVAL_REQUIRED`). Room types are
never hard-deleted — `rooms.type`/`reservations.room_type` reference the name loosely as text, so
deactivation and guarded archival preserve the record (see Room configuration below).
Front Desk and Housekeeping have no catalog access at all (guardCatalog + nav gating).

Manager, Owner and Admin share Studio for Room Types & Photos. The catalog
includes pending plan status alongside rate proposals. Open a type for its
photos, room roster, history and guest preview. Full plan details and dated
price estimates load on demand. Breakfast offers share the same workspace.

The catalog and Predictive Analytics share the per-room rate-plan desk.
Manager and Owner see the nightly Calendar, Trends and supporting evidence.
The Manager can submit selected rates for Owner review. Admin can decide
manual plans in the catalog. The pricing response includes the first room
photo when available and the pending predictive plan ID for each room and
night. Pending status is independent of the 50-row outcomes display cap.
Neither display field participates in the recommendation key or pricing math.

**Rate plans** (migration `20260929010000`) — dated per-night price overlays on `base_rate`
(weekday/weekend, seasonal, holiday/peak periods). `room_rate_plans`
rows (room type, name, date range, ISO day-of-week bitmask where bit 0 = Monday … bit 6 = Sunday,
nightly rate, status) are governed exactly like rate proposals: **Manager proposes**
(`manager_propose_room_rate_plan`), **Owner/Admin approves manual plans and only Owner approves
predictive plans** (`admin_review_room_rate_plan`,
approve or reject; both audited), and any catalog role can **retire** (`manager_retire_room_rate_plan`;
retiring never reprices anything already booked). One pending-or-active plan per (room type, name);
approving a plan never touches `base_rate` — plans are additive overlays on top of it. **ONE
authoritative resolver**, `room_nightly_rates(room_type, from, to)` → one row per night with the
winning rate, and every booking-price computation in Postgres goes through it (hold creation, deposit
submission, walk-in creation, extension + preview, guest change requests, approval/exception stamps).
Overlap priority is deterministic and documented: an active plan matching date + day-of-week beats
`base_rate`; among matches the **narrowest date range** wins; ties break on `decided_at` desc, then
`id` desc — never DB order. **Agreed rates freeze at booking**: `booking_holds` and `reservations`
carry `nightly_rates jsonb` (array of `{date, rate}`) written once at creation, and the hold's
`nightly_rate`/stamp `rate` fields keep a single figure only when every night prices the same (null
otherwise — UIs then show the per-night breakdown). `total` stays the frozen monetary authority, so a
later plan change can never reprice a confirmed booking, live hold, or settled folio; `submit_reservation_deposit`
re-verifies by comparing the recomputed per-night **sum** against the frozen hold subtotal
(`RATE_CHANGED` — a single-rate comparison could not detect plan changes). Legacy rows with null
`nightly_rates` fall back to `base_rate` for display only; nothing is recomputed for them. The TS
mirror `lib/rate-plans.ts` (same priority rule, centavo-exact totals) exists purely so booking
search/catalog can show honest **estimates** — it never computes a charge. UI: a Rate Plans modal in
the Room Types & Photos panel (Manager proposes/retires, Owner/Admin approves; per-plan status,
dates, days, rate, decision trail); booking review, reservation detail, the extend-stay and
arrival dialogs, and approval financials render the frozen per-night breakdown whenever rates vary.

**Promo codes** (migration `20261220010000`, not applied yet; apply it before deploying this code,
because reads select the new columns). `promo_codes` rows follow rate-plan governance: **Manager
proposes** (`manager_propose_promo_code`), **Owner/Admin approves or rejects**
(`admin_review_promo_code`), Manager/Owner/Admin can **stop** one (`manager_retire_promo_code`). All
three write audit rows. A code gives 1-99% or fixed pesos off the **room charge only** and has a
booking window, a stay window (every night slept must be inside it), optional room types, minimum
nights and room charge, and optional total and per-account use limits. One code per booking, online only.

- **Money.** `nightly_rates` and `subtotal` stay gross. `booking_holds` and `reservations` add
  `promo_code_id`, a frozen `promo_snapshot` and `discount_amount`; `total` is net. The hold RPC applies
  the code after pricing and works out the deposit from the discounted total. Percent rounds to the
  centavo, and a discount that would cover the whole room charge is refused. Deposit, Xendit, folio,
  balance, loyalty and cancellation all start from the net total. `RATE_CHANGED` still compares gross
  with gross. Revenue and ADR spread the discount over its nights (`netFrozenRates`).
- **Uses are counted, not stored**, with the promo row locked while a hold is made. Live holds and
  reservations made from a hold count. An unpaid, expired or rejected booking gives its use back; a
  confirmed booking that is cancelled later does not. Replacing a hold never counts twice.
- **Later changes.** Stopping a code never changes a hold or booking that has it. On a date or room
  type change the discount never grows: a percent is recalculated but capped at the agreed amount, a
  fixed amount stays. A change that breaks the code's own terms is refused
  (`PROMO_AMENDMENT_UNAVAILABLE`). Nights added in house are full price (`promo_snapshot.discountedTo`).
- **Limits.** `POST /api/booking/promo-code` previews a code for a visitor or guest, capped at 20 tries
  an hour per account (or visitor address) and 60 per address. Waiting and rejected codes answer as
  unknown. The per-guest limit is per account, so it does not catch one person with several accounts.
  Front Desk walk-ins and staff bookings do not take codes.
- Rules and wording: `lib/promo-codes.ts`. Screens: `promo-code-field.tsx` on Guest details and
  `promo-codes-panel.tsx` in the Promos & Stay Rules tab (Manager, Owner, Admin). DB test: `scripts/promo-codes-db-test.mjs`.

**Stay rules** (migration `20261220020000`, not applied yet; apply it after `20261220010000`). `stay_rules`
rows hold a **minimum stay** (2 to 30 nights) or a **closed to arrival** rule for a range of arrival dates,
optionally only some weekdays or room types. Governance matches promo codes: Manager proposes
(`manager_propose_stay_rule`), Owner/Admin reviews (`admin_review_stay_rule`), any of the three stops one
(`manager_retire_stay_rule`), each with a reason and an audit row. All functions are service-role only.

- **The arrival date decides.** A rule never looks at the other nights, so guests can stay through, or leave
  on, a closed date. The strictest active rule wins: closed beats a minimum, the longest minimum beats a
  shorter one. `stay_rule_arrival` is the only resolver; `lib/stay-rules.ts` mirrors it for estimates.
- **Calendar:** a date is closed only when rooms are free but no free type that fits the party takes a
  check-in. The minimum shown is the lowest among those types. Sold out takes precedence over closed.
- **Search and room pages:** a type that cannot take the stay stays visible with the reason (`stayBlock`),
  apart from sold out, and cannot be booked.
- **Hold:** `create_booking_hold_attempt` refuses with `STAY_MIN_NIGHTS:<n>` or
  `STAY_CLOSED_TO_ARRIVAL:<date>`. Retries return their hold. A guest may still edit their own live hold for
  the same dates and room type. New rules never change existing holds or bookings.
- **Guest date change** (`customer_request_reservation_change`): the same dates are never checked. A new
  arrival, or new nights together with another room type, is checked in full. Same arrival and fewer nights
  checks only the minimum. Same arrival and more nights is always allowed. Staff approving or carrying out a
  request later is not checked again.
- **Not checked:** in-house extensions and staff bookings. The staff booking dialog warns and lets staff continue.
- **Before the migration:** a missing table means no rules, so guest pages work. The staff list says
  "Unable to load stay rules." `getActiveStayRules` never throws.
- Manager, Owner and Admin share Promos & Stay Rules (`booking-rules-panel.tsx`).
  Brief and Calendar use the hotel date from the catalog response. Calendar
  distinguishes booking days, stay nights and arrival restrictions. Test stay
  checks dated rates and online terms locally. It can preview a pending proposal.
  It cannot confirm availability, reserve inventory or change usage counts.
  DB test: `scripts/stay-rules-db-test.mjs`.

**Several rooms in one booking** (plan Task 28, migration `20261223020000_multi_room_booking`). One reservation per room stays the rule, so check-in,
room moves, folio, checkout, night audit and refunds are unchanged. `booking_groups` (reference `HVG-...`) links them, with
`booking_group_id` and `group_position` on `booking_holds` and `reservations`.
- **Limits:** 2 to 4 rooms (`booking_group_max_rooms()`, `MAX_GROUP_ROOMS`), same dates. The single-room limit of 3 holds
  is unchanged. A guest's held rooms and unpaid online checkouts together may not pass 4 when a group is made.
- **Hold:** `create_group_booking_hold_attempt` holds every room or none, takes room types in one fixed order, counts the
  group's own rooms, and checks stay rules, capacity, breakfast and the exact room for each.
- **Promo:** one code per booking, on the one room where it saves most. It counts as one use, and that room alone must
  meet the minimum amount.
- **Payment:** one Xendit checkout. Each room keeps its own deposit or total as its share (`payments.gateway_checkout_amount`),
  so the shares equal the charge to the centavo. All rooms are confirmed or none; webhook replay and polling change nothing.
- **Linked rooms UI.** Board and Floor plan share the booking group and room search. Floor diagrams are illustrative.
  Search leaves the full group balance intact. Missing active invoices prevent quoting or collecting a partial group total.
- **Online payment review.** The guest can resume an eligible hold or return to an available checkout.
  Staff with reservation financial access can inspect that stay's payments in the folio. The Owner can review
  exceptions in Haven Money → Online payments. Recording findings closes the review without moving money or restoring a room.
- **Change requests.** Guest and staff Compare and Calendar use the recorded quote where available.
  Approval and application remain separate events. Only authorized staff see the existing decision and execution controls.
- **Front Desk:** `hotel_staff_booking_group_create` books 2 to 4 rooms by type for a walk-in or phone guest, with the
  request id for recovery. `hms_collect_group_payment` shares one payment over the open balances, with one receipt per room.
- **Cancel:** `cancel_booking_group` cancels chosen rooms or all of them in one transaction, each under its own policy and
  refund. Unpaid online rooms share a payment, so they are only cancelled together (`GROUP_PAYMENT_PENDING`).
- **First room only:** special requests and the ride. The arrival time is copied to every room.
- **Requests after a cancellation** (migration `20261223030000_group_request_follows_booking`, NOT applied yet): when a room is
  cancelled, its notes and the checkout requests nobody has reviewed move to the next booked room. With no room left, and for
  requests made for the cancelled room itself, unreviewed requests become `withdrawn`. This also covers single-room bookings.
  Reviewed requests and the ride stay where they are. Bookings cancelled before the migration are not changed.
- **Screens:** `/booking/several-rooms` shows the real rooms by floor (`lib/group-offer.ts`), ready-made choices and guest
  spread (`lib/room-fit.ts`), then a receipt with one stub per room and one pass per room. Staff see one door per room in the
  reservation detail (`rooms-booked-together.tsx`). DB test: `scripts/multi-room-booking-db-test.mjs`.
- **Routes:** `POST/GET /api/front-desk/booking-groups`, `POST .../[id]/payment`, `POST .../[id]/cancel`, and
  `GET/POST /api/account/booking-groups/[id]/cancel` (`?room=` previews chosen rooms). `/api/booking/holds`, `promo-code` and
  `email-code` also accept `rooms`.

**Predictive rate recommendations** (migration `20261018010000`) remain a human-in-the-loop
input to that same rate-plan pipeline, never a second pricing authority. `lib/analytics/dynamic-pricing.ts`
combines the 7-day occupancy forecast, room-type confirmations and confirmed-booking reversals recorded over the prior 48 hours, and
Friday/Saturday demand into explainable centavo-exact recommendations. Occupancy ≥80% yields a
15–35% surge band; 50–<80% stays within ±5%; <30% yields a 10–20% discount; the 30–<50% gap uses
a conservative 0–5% discount. Every result is clamped to generated room-type bounds
(`dynamic_rate_floor` = 80% and `dynamic_rate_ceiling` = 135% of `base_rate`). These bounds are
advisory guardrails only; `room_nightly_rates` remains the price authority.

**Per room type (2026-12-19, branch `task-18-room-type-forecast`, model `dynamic-pricing-v3`).**
Each room type is priced from its own occupancy, not the whole hotel's
(`lib/analytics/room-type-occupancy.ts`). Booked rooms are counted per type from
`reservations.room_type` against active `rooms.type`; when the hotel forecast has a pickup
estimate for a night, that pickup is shared out by the type's share of active rooms and capped at
the type's rooms (pickup history is only kept hotel-wide). A type with no active rooms falls back
to the hotel figure and is marked `occupancyScope: "hotel"`. The response adds `roomTypeNights`,
shown as a "Demand by room type" table in the Demand & Rate view; reasoning names the type and its
booked count. No migration.

`GET /api/analytics/pricing-recommendations` is server-authorized to Manager/Owner/Admin and
returns the effective nightly selling rate and recommendations with FACT/PREDICTION basis,
recorded observation counts, pace, bounds, and reasoning. The suggested amount is tied to the
configured base-rate rule. The displayed change uses the active selling rate for that stay date.
Only Manager may call `POST /api/analytics/pricing-recommendations/propose`; the server rebuilds
the current recommendations and checks each selected review fingerprint, model-run ID,
and permitted centavo-exact rate, then calls `manager_propose_analytics_rate_plans`. That transaction calls the existing
`manager_propose_room_rate_plan` for every selected date, leaves each row `pending`, stamps
`created_from_analytics = true` + `analytics_model_run_id`, and adds a dedicated audit event.
Owner/Admin still must call `admin_review_room_rate_plan` before any overlay becomes `active`.
The Predictive Analytics **Demand & Rate Forecast** view presents the review/edit modal; the Rate Plans review
surface labels analytics-origin proposals. Recent rate outcomes show proposal status and recorded
frozen nightly rates when a comparable set of stays is available. These figures describe bookings.

**Room-type badge colors** (migrations `20260925010000` + `20260927010000`). Each room type carries
a semantic color key on `room_types.badge_color_key` — one of eight curated HAVEN palette keys
(`sage`, `gold`, `ocean`, `plum`, `terracotta`, `slate`, `sand`, `lavender`; unknown/legacy values
fall back to a neutral badge client-side) — rendered by the shared `RoomTypeBadge` component
wherever staff see a room-type pill: the Rooms & Availability card grid, the check-in Select Room
dialog, and the physical-room roster. The key never changes with room status; room status and
housekeeping colors live on entirely separate rules. Physical rooms inherit the color from their
type (`rooms.type` name → key) — there is no per-room color.

**Color governance** (`20260927010000`). A color is **reserved** by any type in the reservation
scope: active types *and* inactive types with a pending rate proposal (a proposal is a type on its
way live). All four claim paths — `admin_create_room_type`, `admin_update_room_type`,
`admin_propose_room_type_rate`, and approval — take the same per-color transaction advisory lock
(`pg_advisory_xact_lock(hashtext('rt-badge:' || key))`) before an existence check, so concurrent
claims serialize; the `20260925010000` partial unique index `room_types_badge_color_active` remains
the race-proof backstop for the active scope. Unknown keys raise `INVALID_ROOM_TYPE_COLOR`;
conflicts raise `ROOM_TYPE_COLOR_TAKEN`. Rejection frees the color automatically — the scope is
derived from live rows, nothing is stored on the proposal. **Approve = activate** (2026-09-24
ruling): approving a rate proposal on a still-inactive type sets the rate *and* publishes the type
with its badge in one decision (rate must be > 0 at that point; the color is revalidated first as
stale-form protection). **Active-type recolors are Owner/Admin-only**: a Manager's edit form shows
the color read-only (`BADGE_COLOR_CHANGE_APPROVAL_REQUIRED` server-side); Managers choose freely
at creation and on still-inactive types. Creation requires a color (API zod enum, no null); the
swatch selector in Room Types & Photos disables reserved colors with the holding type named —
never hidden — and previews through the same shared badge component. The key rides the normal
audited, version-checked RPC paths and `rooms` listings / the eligible-rooms endpoint join the key
by type name (`badge_color_key` / `badgeColorKey`).

**Physical-room governance** (`canManageCatalog`, so Owner/Admin/Manager). A physical room is the
unit, not the product: number, floor, wing, administrative designation, room type, and the
`administratively_active` inventory switch. Nothing else is configurable, and none of it duplicates
room-type marketing content. Two RPCs own the whole surface, both audited under
`entity_type='room'` and both reached through Manager's
`/api/catalog/rooms*` and Governance's `/api/admin/rooms/[id]` routes.
Creation takes no user-entered reason (a room that does not exist yet has no
prior configuration to explain); the `admin_create_room` audit row itself is
the record, carrying the supplied reason only when one was given. Updates
require a reason:

- `admin_create_room` — number must be free (`ROOM_NUMBER_TAKEN`, backed by `rooms_number_key` for
  the race), type must exist (`ROOM_TYPE_NOT_FOUND`). `rate` is copied from `room_types.base_rate`
  to satisfy the NOT NULL; no per-room rate is ever exposed, since pricing lives on the type behind
  the approval flow. `status`/`housekeeping` come from the column defaults (`available`/`clean`).
- `admin_update_room_metadata` — `for update` lock, optimistic concurrency on
  `configuration_version` (`ROOM_CONFIGURATION_STALE`), and two refusals: retyping a room that
  carries a forward commitment (`ROOM_HAS_FUTURE_COMMITMENT` — an active assignment or a
  pending/confirmed/checked_in reservation, because `front_desk_assign_room` and
  `front_desk_check_in` would then raise `ROOM_TYPE_MISMATCH` at the counter), and deactivating one
  that has a live stay (`ROOM_HAS_ACTIVE_ASSIGNMENT`). Deactivation stamps `deactivated_at` +
  `deactivation_reason`; reactivation clears both.

**Room lifecycle.** Administrative state and operational state are orthogonal and neither can write
the other:

```
create ──▶ administratively_active = true ──deactivate(reason)──▶ false ──reactivate(reason)──▶ true
                                     ⟂  orthogonal  ⟂
available ⇄ reserved ⇄ occupied ⇄ dirty · maintenance   (workflow-owned)
```

Room numbers are permanent — they are denormalized into `reservations.room_number`,
`housekeeping_tasks.room_number`, and `maintenance_orders.room_number`, so renumbering would rewrite
history; retire and re-create instead. Rooms are never hard-deleted
(`reservation_room_assignments.room_id` is ON DELETE RESTRICT).
`administratively_active = false` **is** the archive state and is not a maintenance substitute — a
room can be administratively active while operationally in maintenance, and the roster states both
facts side by side. `status`/`housekeeping` remain written only by the Front Desk, Housekeeping,
Maintenance, and cancellation RPCs (§7.4–§7.6); the configuration surface adds zero writes to them
and the Manager roster renders them read-only.

Plus a resource matrix (`access: Record<Role, Resource[]>`) for list views. Admin/owner sit outside
the operational grid (they get their own governance screens, §7.10). The client dashboards carry a
*presentational* mirror of these rules to hide buttons; nothing a client can send bypasses the
server and DB checks.

**The null-safe guard rule.** Guards must be written `if actor is null or actor not in (…)` — never
bare `actor not in (…)`, because `NULL not in (…)` is `NULL` (never true), which let an unknown or
deactivated account's NULL role slip through the gate. This was retrofitted across the function set
by `20260830040000_null_safe_actor_role_guards.sql` and is written by hand in every migration after
it (project memory: `plpgsql-null-role-guard-bypass`).

## 7. Surfaces & flows — the system from start to finish

### 7.1 Public site and room catalogue

`/` (`(landing-page)/page.tsx`) is the marketing landing and room browser. Live room types come from
`room_types` (name, description, max guests, beds, size, amenities, base rate); room **photos** load
from a public Supabase Storage bucket (`room-photos`, 5 MB, jpeg/png/webp) through the single RLS
policy in the whole repo (`room_photos_public_read`). A second bucket, **`payment-proofs`, is
private** (no policies at all — service-role-only access; see §7.2 for the deposit-proof flow). Room types are created and maintained by
managers (`catalog/room-catalog-panel`: name on create only — immutable afterwards — description,
photos, amenities, capacity, beds, size, visibility, badge color), with rate changes propose→approve per the
governance rules in §6. The **transfer vehicle types** (seats, base fare, per-km/per-minute rates,
booking fee, the fare model behind §7.11) have no staff page since 2026-12-23. The table and
`/api/catalog/transport-vehicle-types` stay, because guest booking still reads the rates.

**Featured Stays (2026-11-07):** The landing displays all active room types in a
two-column grid, with room photography beside catalog description, facts, the
first four amenities and live base rate. Above 900px the four current types fit
a 2×2 comparison below the fixed nav. At 681–900px, photo-over-details cards use
two columns; at 680px and below they stack in one column. These layouts grow
with their content in the normal page flow. Descriptions, amenities, photo
thumbnails, rates and booking actions are shown in each card. Extra desktop
types stay reachable through the region's own scrolling; short desktop
landscape/zoomed windows use normal flow. The first three thumbnails, when shown,
select the main image; the shared full-screen viewer exposes the complete
gallery, including bathroom photos, with keyboard navigation and zoom. The hero's
selected dates/guest count remain on room-search links. Existing Admin/Owner
Room types & photos controls manage this content; no separate landing catalog or
schema was added. Successful create/edit/photo saves and approved rate proposals
invalidate `/` for the next visit. The homepage prefers working uploads in saved
order. If none load, it labels the room type's sample gallery as illustrative.
`public/room-samples/` includes the three approved Deluxe King concepts and
local copies of the eight existing stock photos. The homepage retries a failed
optimized image from its original URL before switching photos. The location
card can use a published featured place photo if the property image fails.

**Homepage recovery (2026-12-20).** `lib/homepage-server.ts` caches the active
catalog, published guide and published website separately for the homepage.
Each refreshes after five minutes. Failed refreshes keep the last successful
value. A successful empty list or unpublished guide clears the previous data.
With no usable cache the server retries each failed read once, allowing five
seconds per attempt. If rooms or directions still fail, the browser rechecks
that section once via `/api/featured-rooms` or `/api/location` and offers manual
retry. The room endpoint returns only active catalog fields, with no date
availability. Booking search and checkout still use their own live reads.

The **Guest experiences** section renders only when `stay_reviews` returns verified
stays. It shows rating, comment, guest first name and last initial, room type and
stay month. The landing prioritizes booking essentials, active room types,
facilities, gallery, contact, the location guide and FAQ.

The homepage and booking views share a gallery and full review reader.
Booking search can filter the existing room summaries and falls back to
clearly labelled hotel reviews. Checked-out guests preview their masked
review in My Reservations before publishing once. The Manager's feedback
view separates the latest five reviews from the 30-day count and average.

**Public navigation (2026-12-24).** `components/landing/public-header.tsx` serves the homepage,
`/booking/search`, `/gallery` and `/booking-policy`. It marks the current page or homepage section,
opens a menu drawer on phones, and shows Back to top after scrolling. The chosen stay (dates and
guests) is kept for the browser tab in `sessionStorage` (`haven-stay`, `lib/public-stay.ts`), so every
public page shows the same dates. Past or damaged values are dropped, and the server checks the
dates again. The stay button opens the stay editor (`stay-editor.tsx`): a dialog on desktop, a bottom
sheet on phones. Dates start empty, a new check-in clears check-out, and both are required. It uses
the homepage room capacity limit, hotel time and the shared calendar grid. Saving sends
checkIn, checkOut and guests to `/booking/search`. `/booking-policy` applies the refund rules to the
kept stay.

**Homepage first screen (2026-11-13).** The hero and Plan your stay form fill a
stage at least one viewport tall. Rooms & suites and its decorative arch start
after that stage. Narrow windows and long booking copy can grow in normal flow.
The homepage snapshot was removed at the user's request. The footer links to
`/booking-policy`, which answers pay, cancel, arrive and leave from live settings.

**Homepage scroll reveals (2026-11-13).** `HotelScrollReveal` provides one-time
IntersectionObserver entrances below the hero through the Web Animations API.
Headings, room cards, amenities, location, reviews when present, FAQ and closing
content use a 650ms/6px entrance with the premium easing; room and review cards
add short uneven delays (0–140ms) so each grid reads as one entrance. Entrances
start just before the viewport edge to avoid a visible reset. It retains the existing
main structure, observes streamed content and cancels active entrances on focus
or reduced-motion changes. Visible content at hydration skips the entrance.
The default markup has no animation hiding styles. Gallery owns its existing
entrance independently.

**Homepage polish (2026-12-08).** `components/landing/landing-polish.css` is imported
after the room styles. Room cards put the Illustrative photo label top-left and
the photo action (“View N photos”) bottom-right; desktop windows 851–1000px tall
show one row of amenity chips. Buttons use one family: navy primary, outline
secondary (Explore nearby places) and ivory on photography (Get directions), all
Inter in sentence case with a 0.97 press scale; card and button hover lifts are
dropped on touch devices. Location (“Getting here”, eyebrow Location) and FAQ
(“Before you arrive”, ornament above) share the Rooms/Amenities heading sizes and
an Inter subhead; nearby-place descriptions use Inter. While the Google embed
loads, the map card shows a pin, the place and an Open in Google Maps link. The
closing card lists live availability, the deposit hold and Front Desk help
beside Check availability. On phones (≤680px) amenities follow the page flow and
the Top button is hidden. The dining action defaults to “Add breakfast when you
book”. Hero and gallery navigation were deliberately left unchanged.

**Homepage image motion (2026-12-08).** On pointer devices, room photos zoom
slowly to 1.07 (1.2s ease-out, slightly brighter) and the "View N photos" action
rises in; nearby-place photos zoom to 1.09, and the location and dining photos to
1.05. Room thumbnails lift and zoom, button arrows nudge right, amenity icons tilt
and scale, and FAQ questions indent with a larger icon. When room, location and
nearby photos first scroll into view they settle from a 1.12 zoom over 1.3s
(`scale` property, so hover's `transform` is unaffected). Touch devices skip the
hover effects, and the existing reduced-motion rule disables all of it.

**Booking policy (2026-12-31).** The public `/booking-policy` page opens with My Dates.
It shares the header stay editor, public policy readers and published website content.
The cancellation timeline uses hotel calendar days. It starts at the hotel’s current date
when there is a usable stay, disables elapsed refund periods and shows relative days without
a stay. The sticky Pay, Cancel, Arrive and Leave links retain `before-you-reserve`,
`cancellation-refunds`, `arrival-departure` and `departure`. Guide opens on arrival and also
covers booking, time at the hotel and checkout. Answers searches the policy and, when
enabled, the published hotel FAQ, including custom questions. The policy header's FAQ
shortcut stays on this page. Homepage FAQ behavior is unchanged.

The payment and refund sheets are local estimates. The existing cached room catalog supplies
eligible base rates. Guests can instead enter a room total for payment or the verified amount
already paid for refunds. No quote, hold, payment, refund or reservation is written. Final
prices depend on availability and offers. Existing bookings keep their saved policy. The
compact footer retains Booking policy and Privacy. `/terms` redirects to `/booking-policy`
and `/privacy` is separate.

**Before you arrive FAQ (2026-11-12).** The reference-style FAQ preserves
policy-derived answers and Website Content custom questions. Five shortcuts open
and focus the related native disclosure, retaining every question. The support
strip always shows Contact Front Desk and Email us, using the published Website
Content phone/email fields in both modes; demo values are explicitly approved
mock contacts. Owner/Admin configure them in Contact & arrival, then save,
review and publish through the existing editor. It shares the ivory background and adapts to
tablet/phone widths without changing policy ownership or adding CMS fields.

**Haven Studio and Explore (3C–3D).** Website Content distinguishes unsaved
edits, the private saved draft and the published version. A damaged draft
can only be reset from valid published content using the current version.
An unreadable published document blocks writes. If a cache refresh fails
after a successful publish or location mutation, the editor reports the delay
without asking the user to repeat a completed change. Location & Places saves
independently. Review the impact on places and routes before changing the hotel
pin, including changes to the Google Place ID. The directory map starts with
saved coordinates and loads external street tiles only on request.

**Website Content (2026-11-11).** Owner → Catalog and System Administrator →
Configuration expose the same versioned editor. Its nine areas cover identity,
arrival, media, facilities, location, guest information, legal pages, footer
social links and section visibility. Saves stay private until an authorized
editor reviews the diff and publishes with a reason. The public projection
only returns published copy and referenced media. Uploads go to private
`website-images`. Client publication
requires reviewed information, verified non-demo location and uploaded property
photos for hero and gallery. The default document is explicitly fictional.
Room types/rates still come from the catalog, deposit and operating policies from
the existing settings, and verified pin, nearby places and routes from Location &
Places. Public `/booking-policy` and `/gallery` use these sources; legacy
`/privacy` and `/terms` URLs now redirect to Booking policy. See
`docs/qa/landing-audit-implementation-2026-11-11.md` and the later policy-link QA.

**Footer & social links (2026-12-15).** The version 1 Website Content JSON
stores an ordered `socialLinks` array of platform, HTTPS URL and enabled flag.
Demo documents without the field start with Facebook, Instagram, TikTok and
YouTube homepage links. An explicitly empty list stays empty. Client profiles
exclude placeholder URLs and retain edited profiles. The editor and save endpoint check
the destination against the selected platform and allow one account per
platform. The public website filters out disabled links. The editor previews
the current draft, with separate controls for testing a link and moving it.

**Amenities & dining (2026-11-12).** The homepage and editor preview share the
published facilities and dining card. Enabled facilities retain their saved
order; the first eight appear initially and a native disclosure exposes the
rest (up to32). Cards are informational, without arrows or false actions.
Owner/Admin can choose facility icons/order and edit the dining schedule,
price caption and internal action text/path in the existing versioned JSON.
Older documents retain their defaults. The dining card stays top-aligned as
the facilities grow, uses the first Dining gallery photo, and links to booking
search by default. Only the unchanged fictional gallery seed receives the
disclosed generated breakfast concept; client profiles use their own gallery.
Above 680px the frame fills the viewport beneath the fixed navigation. The six
default facilities and dining fit together at common desktop/laptop sizes;
extra or longer content scrolls inside the frame. Tablets use one scrollable
area. On phones the page scrolls. The combined Amenities & dining link
resets its panes and stays current throughout the section, including when a
guest follows a direct `#dining` link. Editor previews keep natural height. No database
migration is needed. See `docs/qa/amenities-dining-2026-11-12.md` and
`docs/qa/amenities-screen-fit-2026-11-12.md`.

**Inside Haven gallery (2026-12-12).** The homepage uses up to five expanding
photo panels in `components/landing/hotel-gallery.tsx`. The untouched demo
opens on the lobby. Edited galleries start with the first saved photo.
All photos opens a native dialog over the homepage, with the complete
ordered collection, All Photos selected initially and category filters. Its
three-column grid shows nine demo photos at once on common viewport sizes and
scrolls as needed for the viewport and collection. The footer gallery link
returns to the homepage section. Direct `/gallery` links use the shared grid.
The homepage anchor reserves the fixed nav once and the
gallery fills the remaining viewport height, with flexible image space. Narrow
screens stack the panels. Short windows and expanded credits allow page scroll.
Arrows, keyboard controls and horizontal swipes navigate the photos. Clicking the
expanded photo or a full-gallery tile opens a focus-contained Cinema viewer with
Escape, focus restoration, a five-thumbnail window and a Fit photo control for
uncropped images. Closing Cinema from the homepage keeps the last photo selected.
The grid viewer follows its
selected category. Closing it returns to the tile and collection. Closing the
collection restores the homepage position and trigger focus. The grid includes
photo credits and demo disclosures.
Optional `category` and `caption` gallery fields round-trip through the existing
versioned Website Content JSON, with controls in the Owner/Admin editor and
legacy-category inference. No schema migration is required. Only an unchanged
fictional seed receives the nine-photo local concept journey from
`lib/website-gallery.ts`; any gallery edit/removal or client mode uses the saved
selection, and missing categories remain truthful empty states. Sample asset
provenance is in `public/website-samples/gallery/README.md`.

**Room configuration (2026-11-11).** Existing catalog workflows create, edit,
activate and deactivate types. Owner/Admin may archive a type with a reason
after resolving active rooms, live holds, future commitments and pending rate
proposals. Rooms can be assigned to a non-archived type before publication.
`room_types.amenities` contains standard amenities. `rooms.amenity_additions`
and `rooms.amenity_exclusions` define per-room exceptions. Effective amenities
are inherited defaults plus additions minus exclusions. Reviewed changes to
upcoming commitments preserve the captured `amenity_snapshot` on holds and
reservations. Older stays without a snapshot show no captured amenity list.
The room lifecycle migration and the follow-up booking/configuration mutex are
applied through `20261111050000`. Both commit orders passed in local PostgreSQL.

**Location and nearby guide (2026-11-06, schema applied; hosted application release pending).**
The public `#how-to-go` section pairs an area/property photo with the live map;
`#nearby` contains three highlights and an Explore Nearby Places button that
opens a full-screen Nearby Guide. Desktop shows the configured Google area map
and a scrollable results list side by side. Phones start on the list and switch
between View map and View list. The guide retains search and category choices
and restores focus to the opener when closed. Each published place retains its
own Google Maps link. Clicking a place card also focuses the guide map on its
reviewed coordinates or published demo search. Phones switch to the map view
and keep the selection when returning to the list. Reset map restores the
configured overview. Both views use Google's native map controls.
The homepage overview fits one viewport beneath the fixed navigation. The
photo/map pair stacks on phones; tablet/phone highlights scroll horizontally
with native touch and keyboard access. Expanded photo notes and very short
windows use normal page flow so the complete content remains reachable.
Client contact details follow the guide; the fictional demo's contact anchor
points to the location section without repeating its photo.
The map and nearby guide use the published Location & Places records. The
server-rendered published projection comes from `website_location_public()` via
`lib/location-content-server.ts`; category/search/route selection live in the
separate landing client. Retrieval failure is local to the guide, with retry;
no location means no invented map/destination. Google Share/Embed uses an
allowlisted HTTPS iframe, lazy loading, native gesture controls/fullscreen and a
directions fallback. The map fills its rounded card without an address/action
footer (user correction, 2026-11-12); View Directions remains on the photo.
No paid Maps API, application-side geocoding or calculated travel-time estimates.

`website_hotel_location`, `website_place_categories`, `website_nearby_places`,
`website_route_guides` and `website_location_images` are introduced by
migration `20261106010000_website_location_content.sql`, applied through an isolated
Supabase CLI push on November 6 (ledger112 →113; 17 unrelated pending files excluded).
The local production app on3008 now renders the published demo; hosted application
deployment and authenticated/browser QA remain pending. All tables have RLS and no
browser-role privileges; protected, audited writes recheck active/recovered
Owner/Admin and expected versions. Service role cannot directly write these
tables. Hotel pin/address/place-ID/embed/demo-mode changes increment the location
revision and draft all existing nearby claims/routes for review. Featured is a
unique flag on an existing place. In-use categories/images cannot be deleted.

Admin and Owner edit the same **Location & Places** area inside Website Content,
independently of operational workflows. Search also opens it as its own page. `/api/admin/location` GET/POST/
DELETE and `/api/admin/location/images` POST/DELETE use `guardAdmin`, excluding
Manager/catalog and operational roles. The private `location-images` bucket has
no public storage policy. JPEG/PNG/WebP uploads must match magic bytes and decode
as single-frame images, ≤5 MB / 6000 px / 24 MP, then are re-encoded with existing
Sharp (now explicitly required) into owned WebP objects. Draft previews require
admin authority. `/api/location/images/[id]` checks current publication on every
non-cacheable public read; removal tombstones prevent attachment/cleanup races.
Cached/downloaded copies already held by a visitor cannot be revoked.

The fictional Manila demo uses a Rizal Park landmark pin. It includes attributed
real photographs of Rizal Park, the National Museum of Fine Arts and Pedro Gil
LRT-1 station. Other concept photos are labeled. The unchanged demo highlights
use the supplied reference's illustrative walking times, explained in the area
guide disclosure, plus generated sunset/dining art. Edited demo records retain
their saved copy; the full guide hides fictional-hotel distances. Client content
uses reviewed distances without inventing walking times. Client location mode requires verified coordinates/source/date
and rejects demo photos/category searches on publication. Route navigation uses
each record's own origin and the centrally configured hotel destination. Public
JSON-LD is emitted only for a verified, published, non-demo hotel. Verification
and release limits: `docs/qa/location-content-implementation-2026-11-06.md`.

### 7.2 Guest booking flow (`/booking/*`)

**Guest audit implementation (November 24, 2026).** Search distinguishes
zero sellable rooms, invalid search criteria and a temporarily unavailable
lookup. Date corrections retain valid entered values, and dates with several
prices label the lowest nightly rate as a starting price. A sellable room gets
a Front Desk booking link when online checkout is closed. The payment provider
remains sandbox-only. The checkout summary follows the selected breakfast
quote. The database still owns inventory, price, hold and settlement decisions.

Confirmation distinguishes a cancelled reservation from a provider-expired
checkout. The cancelled view uses verified collections and the recorded
terminal fee and each recorded refund, including when folio balances have
already been netted. It identifies the fee as the amount assessed and
marks missing legacy collection evidence as unavailable. The guest details
form warns on in-app links, booking Back, portal navigation and sign-out when
there are unsaved changes. The room hold is the first persistence boundary.
Browser Back and Forward within the same document can restore the pre-hold
draft to its original history entry while the signed-in booking remains
valid. The history entry carries an opaque ID. Form values stay in tab
memory. Confirmed in-app departure and a successful hold clear that draft.
Reload and close warnings depend on browser support.

Guest history reads use the owning reservation or invoice relationship and
page through the REST response cap. My Reservations renders six stays per
page, Payments & Folio loads line items for four folios per page, and Requests
pages ten complete submission batches. Counts, balances and filter totals
are calculated across the matching guest history. My Stay selects its primary
stay and the five most recent updates with bounded, guest-scoped reads.
Activity keeps the verified, submitted and creation timestamp precedence used
by the full history.

My Reservations opens in Stay pass. The inline Calendar shares its selection and
uses only matching, guest-scoped stays, including overlaps and stays on other
pages. Only the six current page entries carry invoice and deposit summaries.
For other dates, open the linked bill or reservation to read payment details.
Display assigned room numbers only for checked-in or checked-out stays. The
existing Express Pass, payment, hold and change routes enforce eligibility.

The `/privacy` page gives guest-facing processing information. The appointed
controller, retention periods, privacy contact and final notice require property
approval before real guest onboarding. See the [guest resolution register](docs/audits/GUEST-AUDIT-RESOLUTION-REGISTER.md).

**Breakfast (2026-11-15, reviewed implementation).** With `HAVEN_BREAKFAST_ENABLED=true`,
Room Types offers breakfast configuration. Manager/Owner/Admin can propose,
and Owner/Admin can publish or decline. One published offer per type covers
the stated service dates and hotel-local hours. Optional breakfast requires
selection, and included breakfast adds zero to the room rate. The exact-room
hold records a meal snapshot and prices the booked guests for each morning,
including checkout morning. The current `create_booking_hold_attempt` entry point
retains actor-bound retries. Xendit checkout uses the combined total and deposit,
preserves the meal snapshot, and creates one entitlement per date. New guest
manual and PayMongo payments remain retired.
Legacy amendments that would reprice or invalidate the covered stay are blocked.

The breakfast offers screen (2026-12-24, `components/catalog/breakfast-offers.tsx`) puts every room type on
one 28-day calendar with a movable example stay and what the booking page would show for it.
Publishing replaces the live offer at once, so the dialog names the mornings it would leave without
breakfast. Room types are saved one at a time. If one fails, the dialog names what was saved.

Guests open the date-specific Breakfast Pass from confirmation, My Reservations
or Stay guide and can save its PNG. The screen and download hide room numbers
before check-in. Front Desk and Manager can check a pass and record meals
in Breakfast service. The hotel database checks the service date, current stay
and remaining meals, and applies redemptions once per accepted request. The
separate outlet API remains disabled until restaurant onboarding. The migration
`20261113030000_hotel_breakfast.sql` is already present on `origin/main` and the
hosted ledger. This port adds no migration. Real local SQL verifies concurrent
attempt retries, Xendit settlement, partial service and redemption replays.
Breakfast sales default to disabled. Restaurant acceptance remains pending.
See `docs/integrations/RESTAURANT_BREAKFAST_HANDOFF.md`.

**Approved exact-room journey (2026-11-11):** Landing `Choose this type` retains
the type/dates/party, then `/booking/rooms/[type]` lists that type's published
physical rooms. Available rooms sort first; unavailable rooms stay gray and last,
with booking disabled. The calendar supplements editable stay dates. Book Room
goes straight to guest details without a login and preserves `roomId` through details, review, payment
and confirmation. Account pages show the chosen room and stay; saved registration
mobile prefills details. Shared phone input has SVG flags, country/code search,
default PH+63 and PH local/international normalization (eight country choices).

Public room search and the signed-in Find a Room page use the same Gallery.
The featured type shows photos, capacity, the stay estimate, nightly rate
and estimated deposit. Selecting a thumbnail or comparing two types reads
the current results without placing a hold. The exact-room picker keeps the
dates and guest count editable. Multiple rooms can be selected by floor.

Exact-room selection groups the room type photo and rates above individual
room numbers. Guests can inspect each room's amenities and return to the room
types with the searched stay intact. The visitor details page keeps the selected
room and stay in the sign-in return link. Its summary shows the stay total,
estimated deposit and remaining balance.

Public search adds a night count and an editable stay above results. Undated
browsing starts with blank dates and offers Add dates. Guests can sort the
displayed room types by price or capacity without another availability lookup.
The default is lowest estimated stay total first, or lowest starting nightly
rate while browsing. Unavailable types stay last.

Guest room cards (search, portal Find a Room, and `/booking/rooms/[type]`) also say which
inclusive charges the price contains and, once dates are chosen, the current cancellation tier
with its last day: free cancellation, partial deposit refund, or non-refundable deposit.
`roomPriceTerms` (`lib/public-booking-information.ts`) derives both from the operational policy;
a tier lasts through 11:59 PM hotel time because `cancel_reservation` counts whole calendar days.

Migration `20261111010000_guest_exact_rooms` is applied. `create_exact_booking_hold`
wraps the existing pricing/policy RPC under the same type advisory lock, checks
the continuous room claim and saves `selected_room_id/number`. Owned hold edits
replace the previous hold atomically. Manual/gateway conversion assigns that room
in the conversion transaction; staff assignment writes honor active exact holds.
With local migration `20261126010000_front_desk_exact_hold_eligibility`, the
Front Desk eligible-room list also excludes overlapping, unconverted exact holds
whose deadline has not elapsed. If a hold starts after the list loads,
pre-assignment, guided check-in and room changes return HTTP 409 with
`ROOM_HELD_FOR_GUEST` and display the explanation above the dialog actions.
Guided check-in clears the stale selection and returns to the room step.
Both guided check-in and room changes offer **Refresh eligible rooms** after
the rejection. A fresh list can offer the room as soon as the hold expires,
before cleanup updates the hold row.
Availability exposes only room ID/number/floor/availability through service-role
server reads. Existing type-capacity RPCs remain for legacy/staff callers. The
older focused-type search description below is superseded for landing type links.
Implementation QA: `docs/qa/exact-room-booking-2026-11-11.md`; visual browser QA
remains pending because Computer Use stopped on browser URL-confidence policy.

A **guest** books online, signed in or without an account (see step 3). Flow: **Search → Dates/Guest details → Review → Payment link →
Confirmation**, wired through search-params → a server-issued **hold token** → reservation id.

0. **Date picker prices** — the stay calendar (search form and homepage planner) reads
   `GET /api/booking/calendar?start&days≤42&guests` (public, read-only, 60s cache;
   `lib/booking-calendar`): per night, free rooms of types that fit the party (same
   `countAvailableUnits` rule as search) and the lowest active nightly rate among them. Days show
   ₱5.8k-style prices or “Full”; full nights stay pickable (estimates only). While choosing
   check-out, dates after the first full night are marked. Up to 548 days ahead.
1. **Search** (`/booking/search`) — dates + guest count, zod-validated (`searchSchema`): check-in not
   in the past, check-out after check-in, 1–8 guests. Availability is computed server-side
   (`lib/booking.getAvailability` → `countAvailableUnits`): per room type, the **minimum free
   capacity on any night** in `[check_in, check_out)` (inventory minus that night's blocking
   reservations and unconverted active holds). Consecutive stays do not consume simultaneous
   capacity. Count only administratively active rooms and exclude
   maintenance-blocked/out-of-service rooms. Housekeeping state no longer removes a room from
   same-day inventory (migration `20261209050000`); readiness is enforced
   at room assignment and check-in. Front Desk arrival room suggestions still offer only rooms that
   are clean now for a same-day arrival (local migration `20261209070000`). Types with
   `availableUnits > 0` are offered first, cheapest first; sold-out types stay visible as
   Unavailable with booking disabled (details page redirects them back to search). The list
   (`components/booking/room-list.tsx`) is shared by `/booking/search` and `/account/find-room`. Guests can
   filter by bed (read from `room_types.beds`), change the order, and compare two room types side by
   side. These controls are client-only and never change availability or price. `StayBar` says which
   stay the prices are for and opens the stay editor. Search
   and room pages show completed-stay reviews (`lib/stay-reviews.getBookingReviews`: newest 500,
   average per room type and hotel-wide, newest three comments, names masked, low ratings not
   filtered out; nothing shown when there are no reviews) and the ways to pay: GCash/Maya for the
   online deposit (hidden when deposits are off) and card or cash at the hotel. The
   hotel day for the same-day rule comes from the `hotel_timezone` policy, matching
   `hotel_today(policy)`. **The SQL gates apply the same four
   predicates**: every inventory count in Postgres goes through `room_is_sellable(room_id,
   check_in, policy)` — `create_booking_hold`, `customer_request_reservation_change`,
   `front_desk_create_reservation`, `front_desk_execute_manager_approval`,
   `review_manager_approval`, `submit_reservation_deposit`, `verify_reservation_deposit`. Before
   `20260916010000` those seven counted only `status <> 'maintenance'`, ignoring
   `administratively_active` and `maintenance_room_is_blocked` — an oversell path that disagreed
   with the TypeScript count. Sites with no policy in scope pass `null`, which the helper resolves
   via `hotel_today` from `hotel_operational_policies`, so the same-day boundary is hotel-local
   rather than UTC `current_date`.

   **Nightly inventory correction (2026-11-03, migration `20261103130000_hotel_nightly_availability`, deployed 2026-11-03):**
   `hotel_available_units` shares that arithmetic across all nine SQL gates: the seven above
   plus `submit_gateway_deposit` and `confirm_gateway_payment`. All use the same normalized
   room-type advisory-lock key, include outstanding holds (including Front Desk creation),
   exclude the converting hold or current reservation, and preserve pending-website expiry.
   This is type capacity; physical room assignment still independently requires a continuous,
   conflict-free assignment. Pricing and frozen nightly rates are unchanged. Public/portal
   search errors retain search details and offer retry; a failed lookup never claims sold out.

   **Intent-aware room discovery (2026-09-10):** the landing page's three room-discovery CTAs all
   land on `/booking/search`, whose mode is *derived from the URL* by `lib/booking.parseSearchIntent`
   (there is no `mode` param, so back/forward/refresh keep the intent): **Check availability**
   (hero form GET submit, `checkIn`/`checkOut`/`guests`) → *availability mode* — live per-type
   inventory, summary chip counts room **types and physical units**; **View all rooms** →
   *browse mode* — `lib/booking.getRoomCatalog()` (same `room_types` table, `active = true`, same
   photo chain; no second catalog), base rates only, "Choose dates" on every card — never a
   fabricated count; **Featured Stay card** (`?roomType=<name>`; room-type *name* is the stable
   identifier used across reservations/booking) → *focused room mode* — the type is sorted first,
   featured with "Selected from homepage" and scrolled into view
   (`components/booking/room-focus.tsx`, reduced-motion aware). The guest still
   chooses a numbered room before proceeding to details. Dates chosen
   in the landing hero ride along on featured links through the kept stay
   (`components/landing/booking-intent.tsx`, `lib/public-stay.ts`). Invalid dates/guests fall back to browse with the
   zod issue as a notice; unknown/unpublished `roomType` is dropped with a notice. Signed-in
   guests are redirected to `/account/find-room` with all params (including `roomType`)
   forwarded, and that page derives modes identically.
2. **Room details** — type facts + photos; per-night rate × nights = subtotal (rates from the
   rate-plan resolver §6 — per-night when a weekend/seasonal plan varies them). Every room
   photo (result card, View Details gallery) opens one shared full-screen viewer
   (`RoomPhotoLightbox`, `--z-index-lightbox: 1400` above every modal): looping prev/next +
   arrow keys, `Photo N of M`, 100–200% zoom with clamped drag-pan and double-click toggle,
   Escape/backdrop close returning focus to the exact trigger. Presentation-only — no
   booking, availability, pricing, or auth change.
3. **Guest details** (`/booking/details`) — visitors need no account: they fill in the form, enter the
   emailed code (§5, Booking without an account), and the same `/api/booking/holds` request then
   places the hold for their verified account. No hold exists before that. Signed-in guests keep
   their prefilled form and skip the code. Expired and disabled sessions count as visitors; a URL
   naming an existing `hold` still requires sign-in. The form collects names, email, mobile, address, nationality, expected
   arrival, **structured multi-select request options** (`request_options`, up to 12), free-text
   special requests, and an **optional transportation preference** (service type, locations, dates,
   times, passengers — see §7.11). Pre-arrival amenities shown there are Manager-linked live
   inventory (active catalog row + `pre_arrival_requestable` + quantity > 0, revalidated at
   hold creation; quantities never shown to guests), while high floor / early check-in /
   celebration stay structured service constants — see §7.7. The Review page's back link, breadcrumb, and "Change"
   links open here with `hold=<token>`; the page then prefills the form from that hold (same
   room/dates/guests, active and unexpired) so entered guest info, expected arrival, preparations,
   and the transportation request survive the round-trip. A stable actor-bound booking-attempt
   key returns the same hold after a lost response. Changed details require a new attempt;
   an explicitly replaced hold is released transactionally. Flow pages share a compact back link
   (`components/booking/booking-page-frame.tsx` + `BackButton`) that pushes deterministically to
   the previous breadcrumb step (never `router.back()`), labelled "Back to <step>".
   The booking card beside the form shows the typed name, arrival time, breakfast, ride and the page's own estimate; it calculates no new price.
4. **Review** (`/booking/review/[token]`) — the hold countdown, guest and ride details, payment schedule and held stay summary. Narrow screens show the amount due today and expand the breakdown on request. Edit links open Guest details at the corresponding answer.
5. **Payment link** (`/booking/payment/[token]`) — Xendit sandbox GCash or Maya with deposit and full-payment options (§7.2.2). The summary and wallet action show the selected amount. New ride requests carry no checkout price.
6. **Confirmation** (`/booking/confirmation/[id]`) — shows a copyable reference, stay times from the saved operational policy and actual folio amounts. The pending-payment watcher refreshes the page on settlement or review changes. During review, the guest sees guidance to avoid a second payment and the retry controls are hidden. It reads the filed ride and links to the reservation's transportation page. If filing failed, the guest can arrange the ride from that page.

**Guest recovery.** Account overview and My Reservations show each active, unconverted room hold
with its expiry in hotel time and a link back to Review. Guests can release their own unconverted
hold. The release updates only an owned active row without a linked reservation, so the payment
conversion and release cannot both succeed. My Reservations shows the recorded status of older
manual deposits, with the submitted amount kept separate from the verified balance. A failed detail,
confirmation, or folio read offers retry and a link to reservation history. Missing or unowned
reservations still return the regular not-found response.

Server-side, `POST /api/booking/holds` validates the guest details and the transportation
preference (strict, service-type-conditional: the client never supplies the hotel side of the
route — the filer fills it from `hotel_operational_policies`), then calls the actor-bound
`create_booking_hold_attempt` wrapper around `create_booking_hold`,
which prices the stay — per-night through `room_nightly_rates` (§6 rate plans), freezing the agreed
nightly breakdown, any promo discount (§6 promo codes) and total onto the hold — and takes a **15-minute booking hold** (`booking_holds`,
`expires_at now() + hold_minutes`). A guest account can keep at most three active, unexpired
holds without a reservation across all dates and room types. Replaying a successful attempt
reuses its token. Supplying the matching hold token for the same exact room replaces the
old hold. A fourth hold returns HTTP 429 (`HOLD_LIMIT_REACHED`). The deposit policy (§8) fixes the required amount. Guests pay through Xendit when checkout is enabled.
Guests with an outstanding balance after booking can settle it through Front Desk.

Booking dates use real calendar dates and the configured hotel-local day. New online stays
are bounded to 365 nights and check-in within 730 days, including a database guard before
nightly expansion. These are implementation defaults chosen during the validation audit.
Checkout requires a positive active deposit policy and configured Xendit before accepting
guest details. Unknown arrival time is an explicit choice when policy permits it. Conditional
transport legs must be ordered and fall within the stay, including checkout-day drop-off.

**§7.2.1 Retired guest payment paths (2026-11-15).** PayMongo checkout and callbacks,
guest proof upload and deposit submission, guest stay-balance submissions, and Owner QR
configuration returned HTTP 410; on 2026-12-09 the ten unused 410 stub routes were deleted
(no client code called them), so those paths now return 404. Prior payment records and proof remain available. The proof endpoint
`GET /api/booking/payments/[id]/proof` issues 60-second signed URLs only to the paying guest
and Accounting. The manual guest-payment approval and rejection routes were removed the same way.
Payment History shows the recorded status and proof. Guests with unsettled legacy attempts are
directed to Front Desk with their original payment reference before paying again. Staff collection
and refund workflows continue through their existing routes.

**§7.2.2 Xendit sandbox (GCash and Maya).**
Owner/Admin may select `deposit_method='xendit'`. `POST /api/booking/payments/xendit`
requires the authenticated guest's own hold and accepts that token, an optional
`GCASH`/`PAYMAYA` selection, and an optional `deposit`/`full` choice. `hotel_begin_xendit_checkout` reuses the established atomic gateway
conversion, frozen pricing, exact-room allocation, guest restrictions and breakfast snapshot.
It creates one pending deposit in existing `payments` (`gateway_xendit`, provider `xendit`),
keeps the reservation pending and claims one external-create attempt. The server calls
Xendit `POST /sessions` using Basic `secret-key:` auth, `PAY`/`PAYMENT_LINK`, PHP/PH,
automatic capture, the selected server-priced deposit or stay total in pesos, and a unique stored reference. The initial
16-minute deadline leaves margin over the provider's ten-minute minimum. Returned session ID,
test checkout URL and expiry are saved before redirect; retries reopen an active session.
Definitive rejections permit retry; uncertain creation responses remain claimed to prevent
duplicate sessions. An authenticated notification can recover an initially lost binding.

`POST /api/webhooks/xendit` verifies `x-callback-token` in constant time before data access.
Known PAY session notifications (`payment_session.completed`, `payment_session.expired`)
are independently retrieved with the test API credential and matched on session/reference,
PHP currency, amount and transaction. Transactional settlement reuses the existing inventory,
invoice, confirmation and audit logic. A verified full payment settles the deposit and the remaining stay
balance from one provider transaction. Accounting retains separate ledger amounts so deposit-based fees
still use the required deposit. Duplicate delivery is idempotent; paid deposits cannot
be downgraded, manually verified or settled through the PayMongo boundary. Unmatched Dashboard
samples are acknowledged without booking writes. Missing tokens return401, invalid details400,
and transient failures503 for provider retry. Logs exclude credentials and raw customer payloads.

Expiry releases the pending reservation/hold through both notifications and the existing
availability sweep. Guest status polling also invokes that sweep. A payment received after
inventory release is retained with its transaction ID and an Accounting-review note/audit
outcome; it never resurrects a room claim. Success/cancel return URLs are display-only, and
the existing confirmation page shows pending, cancelled-return, expired/retry or confirmed
states with sandbox labeling and a transaction reference when paid. Legacy manual/PayMongo
records remain intact. The Xendit checkout presents official GCash/Maya logo choices
alongside the server-priced stay summary, which updates the amount due today and remaining balance
as the guest selects deposit or full payment. Narrow screens stack the summary below the checkout controls.
On a confirmed stay, the Xendit receipt appears when the guest review check
returns clear, the deposit is paid with a verification time, a booking reference
is present and no pending, failed or processed refund is displayed. It shows
the verified checkout amount (the deposit amount for older deposit-only rows),
the reported wallet when known, and the current folio balance. This summary
does not issue a financial document or change settlement. The existing status
watcher refreshes confirmation when a pending reservation settles.

Normal provider-verified payments settle automatically. The local audit repairs add
`xendit_payment_reviews` for uncertain session creation and captures after inventory release.
Accounting's paginated reconciliation panel can check a provider session and record an
evidenced resolution; this does not restore guest manual-payment Verify/Reject. Checkout
retry and a bounded scheduled sweep reconcile independently verified completed sessions.
Unresolved attempts block a second checkout and retain their references for recovery.
The base Xendit checkout is deployed and has hosted sandbox verification. These new audit
repairs and their six migrations remain local pending rollout. See
`docs/integrations/XENDIT_SANDBOX.md` for setup and verification limits.

**Payment Diagnostics (2026-12-29).** Owner Payment Settings and Admin System Health
share `components/owner/payment-settings-panel.tsx`. Admin uses the System Health snapshot.
Owner loads the settings with change history. Setup details, gateway checks and the
guest preview are separate from the versioned switch. Previewing either state cannot
change checkout, open a payment or create a booking.

**Checkout configuration.** Owner Payment Settings and Admin System Health offer
`xendit` and `off` for new online payments. Both use `PATCH /api/admin/deposit-method`
and the existing versioned `admin_update_deposit_method` RPC with a required audit reason.
Legacy modes show checkout unavailable. Previously selected Xendit continues to use its
configured credentials and webhook.

**Guest requests (2026-12-19, local).** Selected extra towels and pillows start
at one each. The request form includes the selected counts in the existing
shared description alongside the guest's note, within the 500-character limit.
The original request keys still determine routing and Front Desk review.

**Guest experience (2026-12-30, local).** My Stay counts days to confirmed arrivals
using the hotel date. The account Index links personal details to `/account/profile`
and preferences, profile photo and sign-in security to `/account/settings`.
Staff use the same Index inside My settings with their own photo, appearance,
sound and password controls. Payments shows the folio
state alongside the remaining balance. My Stay and My Reservations reuse the booking reference copy
control. Account security and staff settings mount the password form only after
the user opens Sign-in security. Required credential flows are unchanged.

**Guest portal (2026-12-30, local).** Pocket shows the current stay or next
eligible reservation. Express Pass fetches the guest-scoped QR on demand.
Arrival requirements use the booked policy. Breakfast links use the saved
breakfast snapshot. My Stay shows three of the latest updates with a link to
the full history. Gallery and Tray share the live request catalog and submit
one reviewed batch. Wallet leads with the current stay and keeps summary
totals across matching folios in the picker. Its meter uses reconciled
verified payments only and never establishes settlement or receipt eligibility.

My Stay links confirmed guests to the Express Pass. Once checked in, Request
service opens the sheet for that reservation. Guest request and ride links
preserve the owned stay through submission and history. A change of stay
clears ride details and consent. Without an active stay or hold, recent
activity can surface a receipt for an eligible payment on a completed stay.
Receipt access still requires the existing ownership and eligibility checks.
My Stay, My Reservations and Payments use the same guest folio amounts.
Applied credits are separate from verified payments. A search with no results
does not imply settlement. Missing final balances are excluded from settlement
claims and shown as unavailable.

**My Stay (2026-11-14, deployed guest release `0f81105`).** The account overview leads with the current/upcoming
reservation or active owned room holds, then the next action, verified payment
summary, stay shortcuts and recent updates. A hold never renders the no-stay
empty state. Saved preferences remain explicitly subject to confirmation and
are also visible from Requests before conversion. Submitted manual proofs are
separate from verified paid money; gateway sessions awaiting payment are not
described as verified. Pending reservations show the booking timeline on the
detail page. Reservation details and booking confirmation share the booking
reference and stay summary. Details show room numbers only after check-in.
For checked-in stays the Express Pass remains available without a check-in
prompt. Manage reservation uses the saved deposit policy for balance timing.
Cancelled and no-show stays display the recorded settlement fee and invoice
balance. If the settlement or its balance is missing, guests see an unavailable
final balance and a Front Desk contact prompt.
Guest Help searches common questions locally, links to relevant actions and
shows published Front Desk contacts before confirmation. Demo contacts are labeled.
The authenticated `/account/stay-guide` combines published property and location
content with the guest's own eligible stays. Today uses the hotel clock, saved
arrival and departure terms and same-date approved exceptions. The selected
stay's daily breakfast records determine pass availability. The guide receives
no QR code or room number. Without a stay it still offers hotel information
and directions. Reservation details retain booking-time policy authority.
Credentials navigation uses an internal callback path on the current browser
origin. Expected arrival is visibly required with an inline error. Unavailable
checkout offers refresh/retry, support and hold-expiry guidance. No payment,
inventory, confirmation or cancellation authority changed.
Confirmation access failures retain the private 404 boundary and provide a
destination-preserving sign-in link, Front Desk help and advice to check a
successful payment before paying again. The return URL never confirms payment.

A guest sees only their own data (every query filters `user_id`). Reservations are grouped into
**current / upcoming / past / cancelled** (`lib/customer.groupReservations`). Each reservation shows
its folio: room obligation, deposit, posted charges, payments, refunds, change requests, adjustments,
and issued documents (`lib/customer` financial query bundle).

Self-service actions and their constraints:

- **Cancel** — one modal (`ReservationActions`): a server-authoritative read-only preview
  (`GET /api/account/reservations/[id]/cancel/preview`, snapshot-derived eligibility/amount/summary
  via `lib/cancellation-preview`, never trusted for settlement) plus a required free-text reason
  (textarea with three one-tap common reasons, min 3 / max 500, client and server). The refund or fee
  shows first, and the named "Cancel reservation" button stays off until there is a reason. There is
  no second confirmation dialog. `POST .../cancel` sends only `{reason}`;
  `cancel_reservation` re-verifies ownership/status, recomputes entitlement from the *booking's
  frozen policy snapshot* (Asia/Manila day count) against settled `reservation_deposit` payments,
  cancels atomically, releases the assignment via trigger, and inserts exactly one
  `refund_requests` row when eligible > 0 (retry on cancelled returns existing state — idempotent).
  Migration `20261103160000` records the unused obligation release and named cancellation fee;
  the refund is the resulting folio credit, capped by settled funds. Independent transportation
  charges retain their existing Accounting-only reversal rule.
  Website cancels are subject to the snapshot. Success fires a shared ToastStack confirmation and
  a persistent `reservation_cancelled` bell entry (migration `20261008010000`, per-reservation
  dedupe index; never fails the response). The cancelled detail page shows a REFUND section
  (eligible amount, processing status, `View refund status` → `/account/payments?stay=cancelled&pay=refund`);
  there is no manual Request Refund step — Accounting processes the auto-created request, and
  Manager authorization applies only to policy exceptions (`refund_exception`).
- **Change request** — one complete modal (new dates via date pickers, requested room type as
  choices over live inventory for the chosen dates through `GET
  /api/account/reservations/[id]/room-options`, required reason ≤500 chars), with the new price shown beside
  the form while the guest chooses, then checked again on Review in the same modal. `GET .../change-request` (`customer_preview_reservation_change`) returns the current total, new
  total, difference and whether the hotel must review, and writes nothing. The guest then confirms or sends
  the request; `customer_confirm_reservation_change` undoes everything with `CHANGE_PREVIEW_MOVED` (409) if
  the total or the reviewer is no longer what was shown. Self-executes when
  the change is far enough ahead (> `selfServiceModificationDays` by the hotel's local day),
  inventory permits, and the existing physical room can be kept. A change close to arrival
  or requiring a replacement room files a **manager approval** (`reservation_modification`).
  Manager authorizes the change and Front Desk selects any required replacement with the guest.
  Approved guest changes appear in the Front Desk **All requests** queue while awaiting execution.
  A live exact hold on the selected replacement returns `ROOM_HELD_FOR_GUEST` and the approval
  dialog offers another room selection or a retry after the hold expires.
  Notes-only changes preserve the exact room, rates, and all folio amounts. Date or type changes
  preserve the rates on retained nights of the same room type and apply only the lodging delta
  to the existing folio. Date, room-type, and guest-count changes wait until pending online
  checkout settles. An amendment that conflicts with transport dates or includes legacy bundled
  transport requires Front Desk coordination. **One unresolved request per reservation** (`pending` /
  `approved`): the RPC refuses a second open request (`CHANGE_ALREADY_OPEN`, 409), the UI
  replaces the button with a non-action "Change request under review" state plus a status panel,
  and submission carries one idempotency key per modal with a double-submit guard. Success
  records a `reservation_change_submitted` notification (per-request deduped) and a centered
  success toast.
- **Payments** — view transactions, balances and receipts. Front Desk collects balances after booking.
- **Guest requests** — submitted as a **batch** (§7.7): up to 12 structured picks per submission,
  routed to departments only after Front Desk approves the batch.
- **Transportation** (`/account/transportation`) — request a pickup, drop-off or round trip against a
  confirmed or current stay, follow the ride and cancel eligible requests. The shared request
  form collects route and times, preferences, then review and consent. The **Ride Pass**
  (`ride-pass.tsx`, `ride-tracker.tsx`, rules in `lib/ride-progress.ts`) shows the next unfinished
  leg, pickup time, stops, progress and available driver and vehicle details. Its actions include
  the pickup sign, tracking and link sharing when available. Ride details include notes,
  passenger details and fare. Only `fare_posted_at` confirms an actual posting to the folio.
  "Driver on the way" is Fleet's `IN_TRANSIT` (the driver set off). "Picked up"
  shows only when Fleet sends `PICKED_UP`. A lost driver shows as waiting for a new one. A completed Fleet leg
  can be rated once. The on-demand map (`ride-map.tsx`, `lib/ride-map.ts`) is a stored picture in
  `public/ride-maps`, with pins from the published hotel coordinates and a named NAIA terminal or
  dropped pin. It shows the planned trip, never the car. Other places get no pin and no road line;
  a ride outside the pictures gets no map. An open page reloads when the ride's signature changes.
  Links from confirmation
  and reservation details scope the page and request form to the selected stay.
- **Haven Rewards** (`/account/loyalty`) shows available credit, tier progress, benefit
  comparison and a stay estimate. The six-month balance chart filters the searchable
  points ledger. Unknown history outside the 100-entry window stays unplotted. The
  guest-only `GET /api/account/loyalty?view=redemption` reads eligible stays on demand
  with both guest and user scoping. The Rewards and reservation flows use the same
  review and confirmation UI and existing server-validated redemption operation.
- **Notifications** — durable, user-scoped event rows for guest-request review and transportation
  schedule/cancellation actions, plus historical payment notices. The bell is
  **click-to-open** (hover shows only the tooltip/header highlight) and shows one aggregate unread
  badge (exact 1–99, `99+` above, hidden at 0). The dropdown previews at most 7 events from the
  same authoritative source as the modal — unread first (newest), then an "Earlier" read group —
  each row rendered by the shared `HavenNotificationItem` (semantic per-type icon from
  `NOTIFICATION_TYPE_ICONS`, relative Manila time, accessible unread dot), with "Mark all read"
  (server-authoritative `POST /api/account/notifications/read` with `{all:true}`) plus loading/
  empty/error states. Row click marks that one read optimistically and routes to its `href` when
  present. "View all notifications" opens the history modal
  (`HavenNotificationModal` in `components/ui/haven-notifications.tsx`) instead of navigating — **All / Unread /
  Read quick-filter tabs** (All first and default, counts from the loaded set), a
  Newest/Oldest sort, the retained hotel-day filter (All days / Today / Yesterday / loaded days /
  custom date, Asia/Manila bucketing). Brief highlights one update, prioritizing unread
  critical notices. Remaining items are grouped under Up next and Updates. Inbox details
  retain the filtered selection and allow moving between notices. The modal loads
  100 rows and pages through the complete history via additive `?offset=` on
  `GET /api/account/notifications` ("Load more"; cap 200/window, deduped on append). The modal's
  "Mark visible as read" action affects only the unread rows in the current filter result.
  Opening either surface never marks anything read by
  itself. Transient ToastStack feedback stays separate from persistent history.
  `/account/notifications` uses the same Brief, details and guest read state. Optional SMTP delivery is a
  non-blocking copy, so email failure never rolls back the completed hotel action. (The former
  manual deposit-verification confirmation email was retired with manual payment review; see
  Booking confirmation below for the current online confirmation.)
- **Booking confirmation and checkout receipt** (`lib/guest-stay-emails.ts`, 2026-12-10) —
  (1) after the Xendit webhook settles a deposit as `confirmed`, a one-time confirmation email
  with confirmation number, room type, stay dates, guests, check-in/checkout times from the policy
  snapshot, and the deposit received; (2) after Front Desk checkout succeeds, a one-time receipt
  email only when the folio balance is zero, with folio total, paid amount, and "Settled in full".
  Both use stable keys (`booking-confirmation:<reservation>`, `checkout-receipt:<reservation>`),
  re-read the reservation before sending, send only to the reservation's `guest_email`, and run
  via `after()` through `scheduleGuestStayEmail`, which never fails the webhook or checkout.
  No payment session, gateway, or transaction identifiers are included. Pre-arrival reminders
  still carry the check-in details ~24 h before arrival.
- **Reminders** — daily automated guest communication (§7.13): a **pre-arrival** email/notification
  ~24 h before check-in (confirmation, room type, stay + guests, check-in time from the policy
  snapshot, approved early check-in, scheduled transportation) and a **pre-departure** reminder
  ~24 h before checkout (checkout time, outstanding balance when > 0, scheduled transportation).
  `guest_email_deliveries` stores delivery outcomes by reservation, reminder kind, and stay
  date; current eligibility is rechecked before dispatch. SMTP acceptance and a message ID are required for
  sent status. The database claim prevents ordinary duplicate sends. Explicit retries reuse
  a hashed Message-ID, with at most three attempts inside 23 hours. SMTP cannot guarantee
  deduplication after an ambiguous failure. Historic `guest_reminder_deliveries` remains readable;
  rescheduling a stay can generate its new dated reminder.
- **Receipts** — the customer-facing receipt surface (2026-09-18). A payment row on
  `/account/payments` shows its settlement state and, when settled, a **View Receipt** action;
  the receipt opens in a **modal** (no navigation) with `Email receipt` / `Print` / `Download`
  (PDF, PNG). One server-authoritative document is the only source: `getCustomerReceipt(userId,
  paymentId)` in `lib/customer` decides ownership *and* eligibility, returning `null` — which both
  routes surface as `404` — unless the payment is settled and not a refund. `lib/receipt` builds
  the `ReceiptDocument` and its ordered `receiptRows()`; the modal/print sheet
  (`components/customer/receipt-document-view.tsx`), the canvas PNG painter
  (`lib/receipt-image.ts`), the dependency-free text PDF (`lib/receipt-pdf.ts`) and the email body
  all walk that same row list, so no format can disagree about a number (the PDF spells the
  currency `PHP` because base-14 fonts have no `₱`). **A payment awaiting verification shows
  "Payment proof submitted — awaiting verification" and no receipt action** — payment proof is the
  customer's upload, not a HAVEN-issued document. A `financial_documents` `RCP-` number appears
  only when one was actually issued (never synthesised) and is labelled *Receipt number*, distinct
  from the *Payment reference*. `GET /api/account/receipts/[paymentId]` is the only authorized
  door; `POST .../email` sends to `session.user.email` only (no address is read from the request
  body) with the PDF attached, and reports `EMAIL_UNAVAILABLE` rather than faking a send when
  SMTP is unconfigured. `/account/receipts/[id]` remains the canonical linkable/printable
  route and renders the same component. The receipt preview groups PDF, PNG and Print receipt
  in the shared Download menu. Route-level ownership and unwrapped page navigation are
  asserted in `lib/receipt-route.test.ts` and `lib/customer-ownership.test.ts`. Profile/password/
  settings and a public find-room view live alongside.
- **Hotel PDF downloads (2026-11-23, local).** The branded A4 downloads under
  `/api/documents/[kind]/[id]` recheck the role and record scope on every request.
  Guests can download their confirmed booking and an issued checkout folio for
  their own stay. Front Desk and Accounting can issue the folio through the
  existing document action. Cash Shift Close Summary uses a closed, permitted
  drawer and its stored count, expected cash and variance. Reports downloads
  use a saved Daily Operations snapshot and its actual review status. These
  read-only, private downloads exclude payment references, identity material
  and internal adjustment reasons. They require no database migration.
- **Stay reviews** — after checkout (`checked_out` only), the reservation detail page offers one
  review per stay (`stay_reviews`, UNIQUE on `reservation_id`; `customer_submit_stay_review` RPC
  enforces ownership + completion: `NOT_BOOKED` / `STAY_NOT_COMPLETED` / `ALREADY_REVIEWED`).
  Submitted reviews publish instantly to the landing Guest-stories section; no moderation queue.

### 7.4 Reservation lifecycle (authoritative narrative)

**Shared departure and room readiness (2026-12-01, local):** Ordinary checkout
and a Front Desk operator executing an approved balance exception now use
the same departure transaction. It completes the active room assignment,
records the checked-out stay, marks housekeeping dirty, and creates one
reservation-linked `checkout_cleaning` task. Active maintenance restrictions
keep the room in maintenance. The API returns the committed turnover and
folio outcome, including on retry. An executed checkout exception allows
staff to collect the outstanding amount through the existing payment and
receipt flow. Staff can still issue a statement from the booking.
Guest deliveries leave cleaning and inspection evidence untouched. Inspection
uses the shared maintenance restriction check and current cleaning evidence.
A departure authorized by a manager-approved exception stores that approval on
its turnover as `housekeeping_tasks.checkout_approval_id`. Departure lock order:
approval row (when executing an approval), reservation, invoice, active
assignment, room advisory lock, room row, then document advisory locks.
A departure recorded without an active turnover (for example, before automatic
turnover creation) can be repaired by Front Desk through
`POST /api/front-desk/reservations/[id]/turnover-recovery`, which calls
`front_desk_recover_departure_turnover`. It requires a recorded
`reservation_checkout` audit entry, refuses while another stay occupies the
room, creates one checkout turnover, sets the room dirty (or maintenance when
a restriction is active), and replays to the same task. The migration is
`20261201030000_legacy_departure_turnover_recovery.sql`. The migration is
`20261201010000_shared_departure_and_room_readiness.sql`.

**Automatic checkout folios (2026-12-01, local):** Automatic issuance is
gated by `hotel_automation_settings.automatic_checkout_folio_enabled`, which
defaults to off until the Hotel Owner decides (Decisions for property review).
When enabled, a settled departure issues one downloadable folio from the saved
ledger. For an approved outstanding balance, the final payment issues the
folio alongside the payment receipt. When the gate is off, the departure and
payment still complete and staff issue the folio from the booking. In-stay and
outstanding statements have a distinct document stage. The checkout PDF
remains available to authorized staff and the booking owner, including for
previously issued legacy folios. Staff can issue the folio from the booking if
automatic issuance fails. The migration is
`20261201020000_automatic_checkout_folios.sql`.

**Haven Today (Front Desk, 2026-12-20)** reads the dashboard and `GET /api/front-desk/today`
in parallel. The visible overview refreshes every 30 seconds, on return to the tab
and after booking, check-in, payment or checkout. Failed refreshes show a warning
and retry. The previous priority list stays readable with its primary shortcuts disabled.
The first task in rank order is shown large with its action. Skip moves it to the end in this browser tab only, until its action or rank changes.
Count buttons open today's arrivals, today's departures, in-house stays and the available
Room Rack. Overdue departures remain in priorities and outside today's departure count.
Each reservation has one priority row combining flags, payment, readiness, notes,
requests and transfer legs. The schedule and priority list open the specific outbound or
return leg in Transportation requests, including trips beyond the first page. A missing target shows
a recovery action without selecting another trip. Only operational flag instructions are selected. Unknown
balances require review. The schedule uses hotel time and keeps untimed arrivals separate.
Clean rooms by type include assigned rooms. All final checks stay in the existing workflows.

**Dashboard views (2026-12-29).** Manager, Front Desk, Housekeeping, Maintenance,
Owner and Admin start in Brief and can switch to Timeline in place. The switch
uses the active role's existing data and actions. Event times come from the
records. Untimed work keeps its status and action without a guessed hour.
Shift homes keep room and repair actions in their existing detail dialogs.
Opening an Admin chart interval shows its matching activity records.

Front Desk receives in-house lookup fields, unresolved handover counts for the current
assignee and department, and approval steps scoped like Approvals & Escalations.
On the Front Desk overview, the command palette searches these stays and recent bookings
locally after a query is entered. It uses the signed-in role's existing destinations and
actions on every other page. Split previews the selected result. Quick opens a tapped
result at widths up to 700px. Ctrl/Cmd+K toggles search outside modal workflows.
Up to seven shortcuts can be saved per account and role in browser storage. Only approved
static IDs are stored. Booking matches, queries, sign-out and record data cannot be pinned.
The current menu still determines which shortcuts can run.

The shared drawer
shows opening float, gross receipts, refunds and expected cash from linked paid transactions.
Missing drawer data is unavailable. Manager keeps the two-minute Today panel without
balances, cash, Front Desk follow-ups or the additional in-house lookup list.

**Arrival room suggestions (2026-12-06, local):** For a confirmed stay that has no room, `GET /api/front-desk/reservations/[id]/arrival-rooms` (Front Desk only) calls `front_desk_arrival_room_suggestions` (migration `20261201040000`). It lists active rooms that `room_is_sellable` accepts for the arrival night and that no other active assignment occupies during any night of the stay. The reserved type is listed first, then ready-now rooms. A room that is dirty today but will be cleaned before arrival is listed as "Ready by arrival". The arrival dialog uses this list, falling back to the ready-now list when it is empty. Physical readiness is rechecked at check-in (`ROOM_NOT_READY`, `ROOM_UNDER_MAINTENANCE`, `ROOM_ALREADY_ASSIGNED`), and the in-house move picker keeps its ready-now rule. Verified by `scripts/arrival-room-suggestions-db-test.mjs` (9 checks) and `lib/arrival-room-suggestions.test.ts`.

**Check-in and check-out Split (2026-12-27).** The guest queue
reads the daily rows of `GET /api/staff/bookings?scope=board` on demand.
Staff search due and overdue confirmed arrivals or checked-in departures
by guest, room or reference. Queue signals are advisory. Front Desk opens
the selected stay for check-in or departure review. Manager and Owner
can review stays and readiness without gaining cashier or release access.
Payment and room release remain separate. Ordinary checkout and execution
of a checkout exception both require confirmation that the guest has left.

The check-in dialog pairs guest and folio requirements with room selection.
Staff can review each requirement, see the assigned or selected room,
and refresh the assessment after changing guest details, collecting
payment, or selecting a room. The arrival payment dialog starts with the
recorded amount due and retains explicit tender confirmation. A missing
balance appears as unavailable. Check-in still uses the protected server
operation and its existing policy and inventory checks.

The one connected spine everything else hangs off. Reservation statuses:
`pending → confirmed → checked_in → checked_out`, plus terminal `cancelled` and `no_show`.

```
website guest books ──room hold──> Xendit checkout ──verified settlement──> confirmed
                                                                               │
walk-in / phone (front desk create) ────────────────────────────────────────> confirmed
                                                                               │  (identity verified, zero balance,
                                                                               │   check-in window, early-check-in rule)
checked_in ──charges/payments on folio──> checkout (balance cleared) ───────> checked_out
                                                                               │  room → dirty; turnover task auto-created
pending/confirmed ── cancel ──────────> cancelled            (refund queue if deposit eligible)
pending/confirmed ── no-show ─────────> no_show              (only after local no-show cutoff)
```

**Refunds have two paths, and only the exception path involves the Manager** (D-006: Accounting owns
routine financial operations). `cancel_reservation` computes the entitlement from the reservation's
frozen policy snapshot. New cancellations release the unused reservation obligation through an explicit credit adjustment and post a `cancellation_fee` equal to the settled deposit less its policy refund. The remaining folio credit (including other advance payments, less independently posted transportation charges) creates the `refund_requests` row with
`exception_approval_id NULL` — that policy computation **is** the authorization, so Accounting settles
it directly (`process_refund`) with no Manager step. Only when the requested refund departs from the
policy amount does the refund_exception approval engine run (§7.8): Manager approves the exception
amount (validated ≤ settled deposit − already refunded; the approved amount is written to
`eligible_amount` with `normal_policy_amount` as baseline), and Accounting then executes exactly that
approved amount. The refund queue badges each row "Within policy" vs "Approved exception" so the
distinction is visible at settlement time.

**Finance handoff (migration `20261209010000`).** Every refund
request, closed drawer and closed operating day writes an idempotent `finance_handoffs` row in
the same transaction (record format and statuses: `docs/plans/2026-11-23-hotel-integration-readiness.md`).
The hotel makes no outbound call to Finance. Staff see "Sent to Finance" on the refund queue and
guests see "Refund in process". The Owner records Finance's outcome
(`/api/owner/finance-handoffs/[id]/outcome`); a paid refund runs the existing `process_refund`
settlement. A token-guarded inbound route (`/api/integrations/finance/handoffs/[id]/outcome`,
`FINANCE_HANDOFF_TOKEN`, 503 when unset) is the placeholder for Finance itself.
A refund cannot be marked paid while its outgoing Finance message is being sent
(`FINANCE_HANDOFF_SENDING`, 409: wait a minute and try again).

**Shared integration outbox (plan Task 31, migration `20261221030000`).** One outbox for every outgoing partner message. `integration_outbox`
holds a stable envelope (event ID, partner, event type, schema version, `occurred_at`, source
table/ID/version, optional ordering key, payload) plus `delivery_mode` (`live` for real messages,
`mock` only when explicitly enqueued so) and a status: `pending → delivering → delivered`, `failed`
(retry after backoff), `dead` (parked after `max_attempts`, default 8, or a permanent refusal) and
`superseded` (a version older than one already queued for its ordering key; never sent).
`integration_outbox_enqueue` is idempotent per partner, mode, event type and source version; changed
content, or an event ID reused within a mode, raises `INTEGRATION_OUTBOX_CONFLICT`. Live and mock are
independent queues: identity, ordering, the per-ordering-key lock and expired-lease cleanup are all
per mode. `integration_outbox_claim` leases ONE due message of one mode, right before it is sent
(`FOR UPDATE SKIP LOCKED`, 15–300 s lease), releases an ordering key one message at a time in
version order, then queue order (`queue_no`) for equal versions (a delivering, failed or dead earlier message holds later ones back), and logs
abandoned leases as `DELIVERY_UNCONFIRMED`. `integration_outbox_finish` accepts only the current
lease, is idempotent per lease, and refuses a mock transport on a real message (and the reverse).
Every attempt writes one row to the append-only `integration_delivery_attempts` log, which keeps an
allowlisted error code, HTTP status, Retry-After and a pattern-checked partner reference only.
Every parking, including a final lease expiry, is audited.
Guarantee: at-least-once attempts only; not exactly-once and not guaranteed eventual delivery.
Unknown results are resent with the same event ID, so receivers must deduplicate durably by event
ID, ignoring the attempt number. Every new `finance_handoffs` row also queues one live
`finance_handoff.<kind>` message through an added insert trigger; if that insert fails, the refund
request, drawer close or day close rolls back with it. No backfill; the Finance tables, routes and
contract are unchanged. Fleet keeps its own `fleet_transport_outbox`; Workforce and Restaurant are
inbound only. Transports are pluggable per partner in `lib/integration-outbox.ts`; only mocks exist,
so live messages stay pending. The worker sends one claimed message at a time, aborts a send 15 s
before its lease ends, retries saving a result, and stops the pass on a lost lease or an unsaved
result. It runs from `POST /api/admin/integration-outbox` (Admin/Owner) only when
`INTEGRATION_OUTBOX_WORKER=mock` and not in production, and is audited before and after (no start
audit, no run). No scheduler calls it.

**Reviewing parked messages (plan Task 34, migration `20261221040000`; needs `20261221030000` first).** Admin and Owner have an Integration Status page
(`components/admin/integration-status-panel.tsx`), under Governance for the Owner and a tab in System Health for Admin.
Command separates Live and Test, with a partner overview, a searchable register and
Queue, History and Details for each parked message. A failed refresh blocks decisions
on stale results. `GET /api/admin/integration-outbox`
returns `integration_outbox_overview` for `live` and for `mock` as two separate results: counts per
status and the last message per partner, plus the oldest 100 parked messages with their problem, latest
20 attempts and how many later messages of the same partner, mode and ordering key they hold back. It
never selects a payload. `GET /api/admin/integration-outbox/[id]` (Admin or Owner) names the next two messages
that wait behind a parked one, also without a payload. `POST /api/admin/integration-outbox/[id]` calls
`integration_outbox_review` with `retry` (active Admin or Owner) or `skip` (active Owner only, checked in
the database). It replaces `integration_outbox_requeue`, which is dropped. Both need a parked message, a
3-500 character reason, a request key (`hotel_request_result`: same key and content replays the saved
result, changed content is `IDEMPOTENCY_CONFLICT`) and the attempt count on the person's screen
(`INTEGRATION_OUTBOX_STALE` when it changed). A row lock gives a concurrent retry and skip one winner
(`INTEGRATION_OUTBOX_NOT_PARKED` for the other). The change, its audit row
(`integration_message_requeued` / `integration_message_skipped`) and the saved result share one
transaction. Neither action sends anything. Retry returns the same event ID to the queue ahead of the
later messages of its key with up to three more attempts, to the 100-attempt ceiling. Skip sets the
final status `skipped`: the row is kept, is never delivered, and cannot change again. The claim then
releases the next oldest message of that key only, and a late version older than the skipped one is
still `superseded`. Finance messages cannot be skipped in either mode
(`INTEGRATION_OUTBOX_FINANCE_SKIP_BLOCKED` and a check constraint). Finance is not connected, so its
messages wait.

**Answered Finance records are never sent (migration `20261221040000`).** A Finance message is sent only
while its handoff is `ready_for_finance`. When the handoff is accepted, paid or rejected, by any route
including a direct `process_refund`, the trigger `integration_outbox_finance_answer` sets its waiting,
retrying or parked message to the final status `withdrawn` in the same transaction and audits it
(`integration_message_withdrawn`, with the attempts so far). The claim withdraws any left over, such as
a message that was being sent when the answer came. A row lock makes a payout and a claim take turns:
the claim finds the message withdrawn, or the payout is refused with `FINANCE_HANDOFF_SENDING` while the
lease is running. A withdrawn message with attempts above 0 may already have reached Finance, so Finance
must still deduplicate by event ID. Not covered: a refund whose message was already delivered. From then
on Finance pays it and the Owner only records Finance's payout reference.

Accounting records the payout method and transaction reference. The refund form
checks the current shared drawer before offering cash and sends that drawer's ID
when saving. A replacement drawer requires a new confirmation. Settled cash
refund links are immutable. The legacy three-argument `process_refund` call
retains manual noncash behavior during rollout. The updated app requires the
matching refund migration, after the operating-day and cancellation settlement migrations.

**Explicit cancellation/no-show settlements (local implementation, migration `20261103160000`).**
No-show fees equal settled reservation deposits after the frozen local cutoff. Pending proofs
create neither charges nor refundable funds. Both transitions release the unused booking
obligation, preserve independently posted transportation, post a named policy fee, and
recompute paid/balance/credit. New refunds are capped by folio credit and settled receipts.
Accounting execution of an approved refund exception posts a linked fee reversal before payout.
`invoices.terminal_settlement` and charge `fee_snapshot` retain the original amount, exact fee,
policy snapshot and timing; issued folio documents include that settlement. Daily close metrics
show cancellation/no-show fees separately, net of posted fee reversals. Tax treatment continues
using the reservation snapshot; this change does not define a new tax rule or GL journal.
Historical closed reservations and issued documents are not backfilled. The statement
viewer displays the original reservation obligation for new terminal settlements;
reservation summaries distinguish booked totals from current balances and never
assume a missing balance means settled. Closure refreshes both the room board and
its full reservation history while retaining the selected view. Residual independent
service balances on newly settled terminal reservations remain collectible through staff payment
collection. Production continues the prior workflow until this migration and app release deploy.

Staff operations (each a named RPC with row locks + audit, §10):

- **Front Desk create** (walk-in/phone), **assign room** (pre-arrival; eligibility =
  administratively active, clean, serviceable, no overlap, respects the room-type/upgrade
  rules — a retired room is refused with `ROOM_INACTIVE`), **check-in** (identity verified,
  zero balance, check-in window vs `checkInTime` (local migration `20261209040000`: a guest
  arriving after midnight on the last night may still check in while the open operating day is
  before checkout, or, with operating-day tracking inactive, until checkout's `checkOutTime`), `earlyCheckInAllowed`, honouring a
  manager-approved early check-in (the approval runs through the *requested arrival time*
  on the check-in date; legacy or already-passed requests fall back to an 8-hour window);
  records the active room assignment), **change room** (cross-type = upgrade needing
  owner/admin/manager), **extend stay** (in-house only; extra nights — the checkout *date* moves,
  distinct from late checkout which is a same-day time exception. Floors and Compare share
  a room selection across assignment, transfer and arrival. For approved moves the desk
  can browse candidates for the original window or enter a room number or ID. Execution
  validates the actual dates, room type and availability. Front Desk's Calendar dialog
  previews every figure from `front_desk_extend_stay_preview` (nights, per-night rates, additional
  lodging, projected folio total, room conflict — never client-derived); `front_desk_extend_stay`
  posts one idempotent `extension` folio charge at the room type's current per-night resolver rates
  (added nights only; the frozen breakdown is appended), pushes
  check-out and the active assignment. Local migration `20261124030000` also
  records a private replay receipt in that transaction. A retry with the same
  staff account, reservation, checkout and reason returns the original checkout,
  charge and balance. The dialog keeps the attempt key while it is open.
  Local migration `20261209030000` makes the extension and its preview take the same room-type
  advisory lock as `create_booking_hold` and require a free unit of the type on every added night
  (`EXTENSION_INVENTORY_UNAVAILABLE`). If the room is taken it refuses with
  `EXTENSION_REQUIRES_ROOM_CHANGE`, and the dialog hands off to the `stay_extension` Manager
  exception — see §7.8. Before arrival, a later checkout is a `reservation_modification`, not an
  extension), **update guest** (phone/arrival/notes), **checkout** (folio must balance —
  `FOLIO_BALANCE_REQUIRED`; closes assignment, room dirty, creates a typed `checkout_cleaning`
  housekeeping task), **verify identity**, **record payment / post folio charge**, **review guest
  request batches** (§7.7).
- **Payment History** is the standalone Accounting ledger. Front Desk sees
  payments, receipts and the current balance from the selected booking's folio,
  and manages authorized drawer activity in **Cash & Shifts**.
  Legacy manual submissions retain their recorded status, amount, reference, and proof.
  Signed proof remains accessible to Accounting and the paying guest. Staff record actual
  collections through the existing collection workflow. Xendit confirms online payments
  through verified provider settlement.

- **Payment Details** shows the guest and reservation, payment amount, method, reference,
  status, Manila timestamp, and proof when available. Deposits include their expected amount
  and over/under comparison. The record scrolls under a persistent header with a close
  control and supports Escape.

- **Housekeeping owns the dirty→ready leg** (§7.5); **Maintenance owns serviceability** (§7.6).

### 7.5 Housekeeping workflow

Housekeeping opens in Split on desktop and Focus on phones. Staff can switch
between Split, Floors and Focus without losing the selected task or its draft. Urgent tasks,
work for today’s arrivals, in-progress tasks and inspections filter the loaded
queue. These counts may overlap. Room checklist drafts stay in the mounted
queue by task ID and prefill the completion form. Pass and reclean choices
prefill the inspection form. No checklist or decision is submitted until staff
confirm the existing action form.

Task types: `checkout_cleaning`, `stayover_cleaning`, `inspection`, `maintenance_cleanup`,
`guest_request`, legacy free-text. Statuses: `pending → assigned → in_progress → (inspection) →
completed`, with `deferred` and `cancelled`; rooms carry `housekeeping ∈ {dirty, cleaning, clean,
inspection, reclean_required}`.

**Local unreleased service instructions** (migration `20261103200000`): an active DND belongs to
one in-house reservation, is audited on set/clear, and is cleared with history at checkout. It
follows the reservation's active room assignment and blocks starting routine stayover cleaning.
Front Desk can set/clear it; Housekeeping can set it only from an active room-care task. A recorded
guest decline defers the task with a structured outcome; late service raises priority and records
an immediate due time. Neither outcome changes room cleanliness. These service actions are not
deployed until the migration and matching application release are applied.

Assign → start (advisory lock on the room; task-type/room-state compatibility) → **complete** (next
room state from whether the Manager must inspect it and whether an open work order blocks
the room; completes a linked guest request; emits a `housekeeping_room_ready` audit event only when
the room truly becomes available) → **inspect** (pass → clean/available; fail → `reclean_required`
**plus a child reclean task**). Only `stayover_cleaning`/`guest_request` can be deferred (DND etc.).
Housekeeping can report a maintenance issue from a task (opens a work order; high and urgent block the
room, §7.6). One exclusive in-progress task per room is a DB invariant. Tasks auto-created by triggers:
turnover on checkout, cleanup after a resolved maintenance order, a request from a routed housekeeping
guest request, and deferred creation when a pending task's reservation gets its room.

**A blocked room cannot pass inspection** (`ROOM_UNDER_MAINTENANCE`, migration `20261223040000`). It can still fail, which creates the reclean.

**Checklist and inspection** (migration `20261223050000`). A cleaning can only be
finished with every checklist item true (`bed_and_linen`, `bathroom`, `trash`, `amenities`) and
`damage_found` answered (`CHECKLIST_INCOMPLETE`). When damage was found, a problem report for that task
must exist first (`DAMAGE_REPORT_REQUIRED`); the app opens the report form. Guest deliveries have no
checklist. A finished vacant room is Ready directly, with `completed_by` and `completed_at` and a
`housekeeping_room_ready` audit.

The Manager inspects only a room that comes back from a high, urgent or critical repair block.
`rooms.manager_inspection_required` is set when such an order is fixed, or when Maintenance calls the
room usable after confirming the block. "Usable" on a report nobody had confirmed is a false alarm and
sets nothing. With no cleaning ahead, a clean room gets an `inspection` task at once; otherwise the next
cleaning ends in one, also after a guest's stay. Pass clears the flag; fail (reason mandatory) opens a
child `reclean`, which is inspected again. A newer cleaning replaces an older waiting inspection. The
policy `housekeepingInspectionRequired` ("Manager inspects after a serious repair") switches this rule.
Only a Manager records a result (`HOUSEKEEPING_INSPECTION_FORBIDDEN` for every other role).

**Room check.** In Room Details a Manager can send a Ready room without a guest back for cleaning
(`manager_send_room_back`, `POST /api/manager/rooms/[id]/send-back`). The reason is required and audited;
Housekeeping gets a high-priority `reclean`. It needs no inspection afterwards.

**Operational queue.** Housekeeping, Manager and Front Desk use
`components/manager/housekeeping-queue-panel.tsx`. Split shows five tasks beside
the selected handoff. Floors groups by the recorded floor and opens each room
in a dialog. Missing floors stay in “No floor set”. Focus shows one task with
Previous, Next, a task picker and Up next. The Owner department and overdue
room-care reviews use the same layouts with the read-only oversight snapshot.

The worker’s current assignment comes first, followed by other personal work.
Priority, next arrival and task age order comparable tasks. Search and task,
floor, type and status filters narrow the list. Completed work from today stays
below active work. Earlier history lives in Room Details. In progress includes
work under maintenance hold. The dashboard’s `outOfServiceRooms` total counts
rooms even without an open task. Suggested assignments and Workforce stay
available on demand. Staff actions use the existing permission checks and RPCs.
The live queue also exposes a selected Room Handoff pane to Housekeeping, Manager, and Front Desk.
It reads the current task and room state, arrival date, assignee, service notes, and recorded
timestamps. Inspection Pass and Fail open the existing guarded form with the chosen result;
failure still requires a reason. The pane grants no new role access and never infers a check-in
time from the arrival date.

**Housekeeping Home (2026-12-24, `components/manager/housekeeping-home.tsx`).** It opens on one card:
the room to do now, why, and one main button (take, start or finish). The started room stays first,
then the worker's own work and requests by guest time, then free rooms. To finish, every checklist
item must be ticked and the damage question answered. "No damage" waits 8 seconds for Undo before it
is sent. Pointing at the note pauses that time, for 30 seconds at most, and signing out saves a waiting step first
(`saveHeldSteps`). "Yes" sends the problem report first, then finishes the room. Rooms waiting for an
inspection are never the worker's next job and say "Manager checks it". A finished room is shown as
Ready only after the server says so.
Below the card, "Ready before the guest" lists today's arrivals that have a room, by expected time,
or the hotel by floor. It reads `GET /api/housekeeping/arrivals` (Housekeeping only, read only, room and
time without guest names, 503 on failure). At the side, only when there is something to show: other
work, rooms sent back by the Manager with the reason, stayovers held by Do Not Disturb, and supplies
at or below reorder point (Maintenance categories left out). Rules live in `lib/housekeeping-home.ts`
and `lib/housekeeping-arrivals.ts`.
VIP flags and early check-in approvals are not shown: the Housekeeping role cannot read them.
Starting or completing a request also starts or completes its linked room task in the same
transaction (migration `20261212020000`). On start the task
waits when another worker holds it or the room already has active work. Tasks left open before the
migration stay open; Home counts them as finished.
The mobile navigation provides Home, Tasks, Rooms, Requests, and More. Rooms
uses the shared room view with operational states, search, type filters, and
pagination. More links to the existing ancillary modules. Authorized views
persist in the URL, with task room search kept in browser history. The task
queue API pages by task ID and returns current work, outstanding inspections, and the Manila calendar
day's completions. Earlier completed work remains in the room dossier. A
blocked room opens the dossier's read-only Maintenance tab. The inspection
form requires an explicit result and only the Manager sees it.

**Hand over and Reassign.** A task that somebody has can change hands through `POST /api/housekeeping/tasks/[id]/hand-over`
(`housekeeping_hand_over_task`): Housekeeping hands over its own tasks from Home or Tasks, and the Manager uses Reassign on
anyone's (the Owner is allowed by the server too). It goes to a named active Housekeeping account or to anyone on the team, needs a
reason, and refuses a task that changed since it was opened. Started work goes back to not started, so the next worker starts it and
passes the same checks; its room returns to the state it had before. The reason is added to the task notes, the assignment history and
the audit log. **Do later** (`housekeeping_defer_task`) also returns the room to its earlier state (`housekeeping_tasks.room_state_before`,
or dirty when unknown), never to clean, and a guest request that is put off or handed over is open again.
A finish that fails after the worker left Home shows a "Not saved" message with Try again on whatever page is open (also in Maintenance).

**Suggested assignments** (roadmap Phase 6 — advisory only). `GET /api/housekeeping/
assignment-suggestions` (housekeeping/manager/owner/admin) returns a suggested plan for the queue's
unassigned open tasks (inspections excluded): tasks ordered by stored priority → next arrival →
age, dealt round-robin to the Housekeeping teammate carrying the fewest open assignments — workload
from the Staff & Duty derivation (§7.9: operational records only, **login is never a duty signal**),
never a skill score, never an invented preference. The queue renders the plan as a clearly labeled
"Suggested assignments — suggestion, you decide" strip; a row drops out the moment its task stops
being open unassigned work. Applying one still routes through the audited
`housekeeping_assign_task` RPC via `POST /api/housekeeping/tasks/[id]/assign`: Housekeeping
self-assigns ("Assign to me" — the RPC's `SELF_ASSIGNMENT_ONLY` rule unchanged), the Owner assigns
the suggested teammate, and the Manager — who has no assign authority — sees the plan read-only and
acts through Prioritize, or Reassign once somebody has the task. The staff dashboard reads it only while Housekeeping's queue is open.
This suggestion endpoint remains advisory. The separate,
explicitly enabled Workforce checkout-assignment path below can assign checkout
cleaning automatically.

**Workforce integration preparation (2026-11-14, local).** Workforce Management
owns official shift, attendance, leave and employment evidence. Hotel Admin/Owner
map immutable source/property/employee IDs to existing Hotel accounts. Protected
`POST /api/integrations/workforce/availability` accepts the proposed
`haven-workforce-v1` contract with a dedicated bearer credential, event UUID,
monotonic employee version, complete attendance/shift evidence and expiry of at
most 15 minutes. Exact replay never refreshes validity. Wrong property, unmapped
employees and conflicting replay are rejected. Cached facts never grant roles
or reactivate an account. RLS/service-only RPCs protect all writes.

With the separate database assignment setting enabled, checkout task creation
atomically picks active, recovered Housekeeping accounts whose mapped Workforce
evidence is fresh, clocked in, in the current scheduled shift, and employment/
department eligible. Lowest unfinished Housekeeping workload wins, random on
ties. Automatic selections serialize, preserve existing assignments and audit
system method/source version without impersonating staff. No eligible worker
leaves pending checkout cleaning unassigned. Accepted new evidence or explicit
activation distributes up to 200 pending checkout tasks by priority/age.
Cleaning/inspection/readiness rules remain authoritative. Clock-out or expiry
prevents new automatic work and preserves existing tasks for handover.

`GET/POST /api/staff/workforce` provides DB-scoped personal/team evidence and
Admin/Owner-only reviewed configuration/mapping writes. The Admin Users & Staff,
Manager Staff & Duty, and Housekeeping queue show this separately from operational
activity. Both the inbound receiver and assignment default off. Migration
`20261114030000` is applied to hosted. Partner agreement, credentials
and deployment remain pending. See `docs/integrations/WORKFORCE_MANAGEMENT.md`.

### 7.6 Maintenance workflow

Work orders: `open → assigned → in_progress → resolved → completed`, plus `waiting_parts`,
`deferred`, `cancelled`. A **serviceability model** decides room blocking: diagnosis sets
`serviceability_impact ∈ {serviceable, blocked, out_of_service}` — a blocked room flips to
`maintenance` and is invisible to availability until `maintenance_restore_room_state` un-blocks it
(only when nothing else blocks it).

**Problems outside a room** (migration `20261223060000`): a report for a facility or equipment needs no
room number. A report for a room still needs one. "Report a problem" (`components/maintenance/report-problem-dialog.tsx`) asks
"A room" or "Another place". A place needs a name, which is saved in `target_label` and shown in the Maintenance list and the
work order. It never blocks a room. A room number typed as a place is refused, so a serious room problem cannot miss the block.
Maintenance opens the form in Haven Repairs, Front Desk in Haven Today, and Housekeeping with "Report another place" on its home,
all through `POST /api/maintenance/orders`. Housekeeping needs no task for it (migration `20261224010000`).

**Serious problems block at once** (migration `20261223040000`): a report on a
room with priority `high`, `urgent` or `critical`, or an open report raised to one of them, sets
`serviceability_impact='blocked'` in the database, whoever files it (Housekeeping, Front Desk,
Maintenance or an approved guest request). The room leaves assignment, check-in and sale without waiting
for a diagnosis. Lower priorities only open the work order; planned equipment service never blocks. An
occupied room keeps its guest and a booking keeps its assigned room: Front Desk and the Manager see it
under "Rooms to replace". Maintenance releases the room by resolving the order or by recording it as
usable. Lowering the priority does not release it, and the order cannot be cancelled while it blocks
(`WORK_ORDER_BLOCKS_ROOM`). Reports open before the migration are not changed.

**Handing over a repair** (migration `20261224050000`): `maintenance_hand_over_order`, through
`POST /api/maintenance/orders/[id]/hand-over`, moves a claimed repair to another technician or to anyone. A technician
moves only their own ("Hand over"). The Manager moves anyone's ("Reassign"), also when that account is off. The server
allows the Owner too, but the Owner has no button for it. It needs a reason, checks `version`, and is audited. Started
work goes back to claimed, or to open when it is left for anyone. The cause, parts, hold and room block stay. A fixed
order needs a named technician, who closes it. The repair shows its notes, so the next technician can read the reason.
A claim on a repair that another technician already has is refused.

Technicians self-assign; roles are re-checked. Resolution
requires a diagnosis, and if `cleanup_required` it creates the housekeeping cleanup task. Room-level
departments are coordinated, not owned, by maintenance (escalation is a Manager action, §7.8).

The legacy equipment registry table (`maintenance_assets`, migrations
`20260932010000` and `20260933010000`) stays as history only. Facilities owns
the register: the Hotel registry routes and the functions behind them were
removed on 2026-12-19 (migration `20261219010000`, Task 37), so new
registration, registry updates and preventive scheduling no longer exist here. The Maintenance workspace reads existing links through
`GET /api/maintenance/asset-work`. An authorized user can record completed
service on an existing linked order, preserving service evidence and the audit
log. Hotel work-order diagnosis and room inspection govern room serviceability.

**Maintenance home (2026-12-24).** Maintenance's Dashboard is `components/maintenance/maintenance-shift.tsx`: one
repair to do now with its next step, then the rest of the route floor by floor. Steps use the Haven
Repairs dialog and routes, and simple ones can be undone for 8 seconds. Both shift homes share
`components/shift/*`. The Maintenance section itself is Haven Repairs (below). `GET
/api/maintenance/home` (Maintenance and Manager only, read only; other roles 403; errors a
short 503) via `lib/maintenance-home.ts` supplies:
- Open work orders (open, assigned, in progress, waiting for parts, deferred) are sorted:
  critical first, then urgent anywhere, then a guest arriving today in that room (pending/confirmed reservation with `check_in` today),
  then a guest in the room now (room status occupied), then room blocked by diagnosis or a
  high priority problem in a shared place, then priority and age. Chips say it in words.
- KPI cards: open orders, orders in arriving rooms, critical/urgent (plus high and waiting),
  and the oldest open order in hotel days.
- Preventive service due: overdue or due within 7 days, read only from the existing
  equipment register (`maintenance_assets.next_service_date`). No schedule model was added,
  because the 2026-11-23 Hotel subsystem decision retired schedule creation in this app.
- Repeat problems: same room and same category (case-insensitive) two or more times in 90
  days, cancelled orders left out.
- Empty sections are hidden; with nothing to do it shows one "All clear" line.

**Billing Desk (3M, 2026-12-27).** The staff directory and financial overview
are shared. The selected stay and permitted actions come from the current role.
- Front Desk uses Bookings → Billing. `GET /api/staff/bookings?scope=board&billing=1`
  requires Front Desk and a successful guarded booking RPC. Only its daily reservation
  IDs are enriched with invoice balance and credit. Missing or ambiguous amounts show
  as unavailable. The overview covers in-house stays and due arrivals only.
- Managers use Guest Folios, also reachable from Bookings → Billing. The existing
  `GET /api/manager/folios` is Manager only and returns 503 for a failed read.
  The Owner uses Haven Money → Records → Guest bills with the existing Owner payload.
- The overview separates amounts to collect, credit and settled counts. Departure timing,
  guest, room, reference and status narrow the directory. Overstays count as today.
  Future arrivals do not count toward collections. Missed arrivals are flagged.
- Front Desk reviews the exact amount, method and remaining balance before recording
  payment. Issuing a numbered document requires confirmation. Checkout remains a separate
  review. A payment record alone does not prove settlement.
- A cancelled or no-show booking with no `terminal_settlement` (an abandoned or expired online checkout)
  owes only the charges added to it, never the room. A settled one keeps its stored fee. Haven Money and
  Owner Departments use the same rule (`lib/folios.ts`); stored balances are not changed.
- `lib/folios.ts` splits the stored folio total into the booking, charges and corrections, in centavos.
- Correct this folio uses the existing adjustment and charge reversal routes. It shows the balance
  before and after, and the Owner's limit before saving. A retry reuses its idempotency key.
- Among Managers, only the assigned primary or backup sees the correction button. The database functions
  still decide.

**Haven Money (3O, 2026-12-23).** The Owner's `financial` section renders
`components/owner-money/haven-money.tsx` with Now, Records and Rules tabs. It reads
`GET /api/owner/money` (Owner only, read only, 503 if any part fails), which reuses `loadFolioDesk`
and `loadCashReview`.
- Now pairs the next action with a 7- or 14-day closed-day chart. Received, room revenue and
  refunds use the saved figures. Missing days break the line. Select a date to open its records.
  The flow below groups open items by who holds them (You, Finance, Day-close Manager and Guests).
  Guests who have not arrived are not counted as owing. Short and over are never netted.
- A closed-day figure that was not saved reads "Not available", never zero.
- The Owner records Finance's answer. HAVEN sends no money; Paid posts the refund to the folio. A
  returned refund cannot be answered, but the Owner can send it to Finance again with a note on what was
  fixed (`POST /api/owner/finance-handoffs/[id]/resend`, function `finance_resend_refund`, migration
  `20261225010000_finance_resend_refund`, applied to live). The same handoff reopens, so the refund is
  still paid at most once, and a new version of its message is queued. It is refused when another refund
  with Finance already covers the money. The note stays in HAVEN. Earlier answers stay in `audit_logs`.
- Records covers guest bills, payments, drawers, statement checks and receipts. Rules is the one place for
  the day-close Managers, correction limit, hotel fees, and early check-in, late checkout and cleaning
  times. Day close links to it. The read-only Counter in Hotel Operations previews
  a sample receipt and links the Owner to the selected versioned fee in Rules.
  Only Front Desk posts catalog fees from checked-in folios, after reviewing a
  matching server quote. Changing the fee, quantity or stay clears the quote.
- The Owner dashboard warns when fewer than two assigned day-close Managers can still act, for example
  after an account is turned off or changes role. Turning off the account itself is not blocked.
- If a refresh fails, the last records stay readable and changes are off.

**Haven Cash Review (3N, 2026-12-23).** For the Manager the Drawer & Refund Review section renders
`components/cash-review/haven-cash-review.tsx`; the Owner uses Haven Money. It reads
`GET /api/manager/cash-review` (Manager only, read only, 503 instead of partial amounts).
- It shows closed drawers by the hotel day they closed, cash payments with no drawer, and refunds by
  Finance step. The List tab has search, short and over bars, and reviewed drawers from the last 60 days.
- An open drawer review shows how the expected cash was reached. A gap between the stored total and
  the linked payments appears as Other changes.
- Finish review uses the existing cash-shift `reconcile` action. A reason is required when the count is
  off. Notes on cash with no drawer use the existing cash exception route and change no payment.
- Refunds are view only. The step comes from `refund_requests` and `finance_handoffs`; the Owner still
  records Finance's outcome.
- Only the primary or backup day-close Manager can review. The database functions still decide.

**Haven Repairs (2026-12-28).** Dispatch is the starting view for Maintenance and Manager.
Floors groups rooms and shared areas. Route presents one stop at a time. Switching views
keeps the same filters and selection. The Owner can switch layouts in Maintenance oversight
and the critical repairs view using the existing read-only snapshot. The dashboard still
checks permissions for linked work. Staff can claim, start, diagnose, resolve and close
through the existing role-specific actions. Technical severity and the decision to release
a room stay with Maintenance. A Manager can give a reason to escalate an eligible order.
The server chooses High or Urgent using the reason and current level.

**Automatic priority.** `lib/repair-priority.ts` evaluates the issue, equipment and reported
impact at intake. The UI previews the reason and any room hold. The server recomputes the
level independently. Maintenance can report Low through Critical. Guest, Front Desk and
Housekeeping reports stay within Normal through Urgent. Immediate dangers in those channels
carry an urgent review warning. Unrecognized descriptions default to Normal with a review
prompt. The rules can miss unfamiliar phrasing. Staff should record observable impact and
use emergency procedures when needed. Front Desk approval still gates guest work orders.
The approval route verifies an assigned room and retries priority calculation before routing.

`lib/service-priority.ts` applies common impact rules to service requests and Housekeeping.
Staff request intake, AI-assisted drafts and escalation use the same reported facts.
Active queues can show higher priorities for new risks, overdue service or expected arrivals
without rewriting historical records. In Front Desk and Manager guest-service queues only,
a verified active VIP flag breaks ties for routine work without an explicit deadline.
Priority, escalation and overdue work come first. VIP flag notes stay out of the queue.

**Equipment and photos.** `lib/repair-catalog.ts` maps 50 stable keys to the SVG symbols,
150 issue shortcuts and a generic fallback. A custom issue can keep a selected illustration.
Reported events hold original equipment, issue, priority, reason and impact flags under
`metadata.repair`. Guest submissions use `requested_action.repair` on the existing batch.
Only the maintenance line uses that information. The server strips photo metadata and
stores WebP files in the private `repair-evidence` bucket, created at first upload if absent.
Manager and Maintenance can read order activity through `/api/maintenance/orders/[id]/evidence`.
Only the assigned technician can add progress photos on eligible orders. The guest photo
route checks reservation ownership, Front Desk or Manager access, or a Maintenance role
with an approved linked order. Photo links require a session and are served without caching.
A failed evidence write after successful intake returns a warning to avoid duplicate orders.

**Completing a maintenance request closes its work order (2026-12-15, migration
`20261215100000_guest_request_closes_work_order`).** `staff_progress_guest_request` gains an
optional `p_repair_note` (the three-argument form is replaced; three-argument calls still work
through the default). When Maintenance completes a request, each linked open work order is
resolved with the note (also used as the diagnosis when none exists) and completed, with
`resolved` and `closed` events and one `maintenance_complete_from_guest_request` audit row. It
is refused, with nothing changed, when the note is missing (`REPAIR_NOTE_REQUIRED`), the order
belongs to another technician, or the order blocks its room (`WORK_ORDER_BLOCKS_ROOM`: resolve
it from Maintenance orders so the room checks run). Room state never changes here and no
cleanup task is created. The Guest Requests screens ask Maintenance "What did you repair?"
before completing. Orders already left open before this migration are not changed.

**Maintenance request approval with a missing room number (2026-12-15, migration
`20261215110000_maintenance_request_room_number`).** Approving a maintenance guest request
opens its work order through `create_maintenance_for_guest_request`, which copied the
booking's `room_number`. A booking with `room_id` but no `room_number` made the approval fail
(the work order's room number is required). The number now comes from `rooms.number`, then the
booking's copy. The migration also fills `reservations.room_number` from the room where it is
empty (never overwriting) and writes one `backfill_reservation_room_number` audit row with the
filled booking ids. A booking with no room at all still cannot open a work order.

### 7.7 Guest requests (structured, batched, approved)

Chosen at booking (`request_options`) and auto-filed when a website reservation confirms
(`file_booking_guest_requests` — idempotent per option, one `batch_id` per booking), or submitted
live by a guest (`customer_submit_guest_requests`, up to 12 picks per submission, each submission a
batch). A single router `guest_request_route(type)` maps every type to a department — front desk,
housekeeping, maintenance, … — and auto-creates the matching housekeeping task / maintenance order.
Requests carry priority/severity and can be escalated to a Manager. Filed rows stamp
`inventory_item_id` when their active catalog type links an inventory item. Migration
`20261120010000` adds that behavior to portal submissions and preserves their
existing retry fingerprints and filed links. Older consumable requests with a missing
link require stock mapping review. Fulfillment consumes the saved item and records one
movement in the same transaction as task or direct request completion. Insufficient
stock rolls back fulfillment. Staff quantity changes use the locked `adjust_inventory_stock` RPC.

**Batch approval.** `guest_requests` carry `batch_id` + `approval_status ∈ {pending, approved,
rejected, withdrawn}` (+ `approved_by/at/note`). A customer submission (or a booking's auto-filed batch) starts
`pending`; **Front Desk reviews the batch as one decision**
(`front_desk_review_guest_request_batch` covers the remaining pending items together).
A decline requires a guest-visible reason. Only approved requests enter the departmental lane. Live staff routing from the Front Desk
uses the same lane (`components/manager/guest-requests-panel.tsx`).
The generic `/api/resources/guest_requests` route lists requests. Creation, review, and fulfillment
use the respective guest or staff workflow endpoints.
In Bookings, a full reference (`HVN-…`) is searched in the full history whatever dates are selected. Any other
search that finds nothing in the selected dates offers "Search full history".

Guest Requests opens in **Next up**. Front Desk handles intake and review, Housekeeping
sees approved work in its lane and Manager has a read-only queue with links to related
workspaces. The selected submission leads with the room, service, wait, receiving team,
stock blockers and allowed next step. Opening a different submission leaves the order
intact. A searchable queue works at every width. Team, priority and attention filters
narrow the list independently of the collapsible shift summary. Owner oversight groups
matching lines in a submission and keeps its limited read-only data.
Front Desk can start a request from the queue or the reservation. Both use the existing
reservation workflow. Guests review their selection before submitting. My requests
shows active requests first, with progress, individual outcomes, eligible withdrawals
and linked repairs in the detail.
The staff view displays the portal's towel and pillow quantities and shared guest
instructions. These quantities are informational. The saved inventory link and
fulfillment transaction still govern consumption. Withdrawn items remain visible
in history and are excluded from reviews, work counts and stock warnings.
`GET /api/staff/guest-request-stock` is
permission-gated for staff who can view both guest requests and inventory. It
returns every active stock-linked catalog type with the linked item's on-hand
quantity and reorder point. Stock state derives from quantity, not the
staff-maintained `inventory.status`. The panel flags zero-stock linked work and
disables its Complete action; the fulfillment RPC remains the transactional
authority and rejects insufficient stock.

### 7.8 Manager approvals & exceptions

The staff Approvals & Escalations workspace opens in Brief using role-scoped
records from `/api/manager/approvals`. One case shows the recorded terms,
requested change, impact and allowed next step. Case history shows the
available events. Up next lists five other requests at most. The full queue
supports search, paging and keyboard selection. Search and filters narrow
the visible list independently of workload counts. Manager decisions exclude
requests sent to the Owner.
Front Desk sees its requests and eligible approved guest amendments. A paid
mid-stay upgrade that needs acceptance is counted separately from work ready
to execute. Room-type exceptions at arrival still go through guided check-in.
Housekeeping and Maintenance can track their own filed escalations here.
The confirmation checks the current record version and keeps replacement-room
entry in the same dialog. Existing routes and RPCs enforce authorization.

The escalation engine over the operational workflow. Anything the policy would refuse — room
upgrade, reservation modification, early check-in, late checkout, guest compensation, refund
exception, checkout exception, stay extension, guest escalation — can be filed as a **manager approval
request** (`request_manager_approval`, Front Desk, Housekeeping and Maintenance subject to request type).
Each request records severity, the proposed `requested_action`, and the *normal policy result* it
would overrule. Optimistic versioning (`version` + partial-unique "one pending per entity").

**Review** (`review_manager_approval`, owner/admin/manager; self-approval forbidden) re-feasibility-
checks each approve *at review time*: the upgrade needs a same-type-away + target room free, a
modification checks nightly inventory and the existing room under the booking locks. Execution
rechecks the amendment before committing, keeps the booked nightly prices where applicable,
and adds the lodging delta to the existing folio. The application keeps the quote recorded on a
guest request even when catalog rates change during approval.
Late checkout checks the assignment
conflict, compensation ≤ folio, refund exception ≤ settled deposit. **Execution is separated from
approval**: the front desk (`front_desk_execute_manager_approval`) executes the approved operational
exception, accounting executes the financial one (`accounting_execute_manager_financial_approval`,
guest compensation as a credit). **Compensation above the Manager limit** (`manager_correction_limit`,
migration `20261224060000_manager_approval_gaps`, applied to live) cannot be approved by a Manager
(`MANAGER_CORRECTION_LIMIT_EXCEEDED`). The Manager sends it to the Owner whatever its severity, and the
Owner approves it and applies the credit in Owner decisions. The limit is checked per request.
Rejecting a guest escalation sets it to `resolved` and keeps the reason in `manager_resolution`, which staff
see on the guest request; they can escalate it again. A refund exception also subtracts refund exceptions
that are approved but not paid (`REFUND_ALREADY_APPROVED`); the waiting policy refund is not subtracted.
High/critical exceptions can be **escalated to Owner**
(`escalate_manager_approval_to_owner`), after which only an Owner re-read as `owner` can review them
(`review_owner_exception` → delegates to `review_manager_approval` then stamps the owner review).

**Room-type exceptions are guided, never free-typed.** When check-in Step 3 finds no eligible room of
the reserved type, the arrival dialog offers a **Target room type** dropdown populated only from
`GET reservations/[id]/eligible-rooms` (`front_desk_eligible_room_inventory` RPC: active type,
administratively active, available + clean, not maintenance-blocked, no overlapping assignment — the
server is the sole eligibility authority), then a **Physical room** dropdown of that type's eligible
rooms. The request carries structured IDs (`requestedRoomTypeId`, `requestedRoomId`,
`originalRoomTypeId`, plus display names) and is validated at three points by
`validate_room_type_exception_request/approval/check_in` triggers (migration 20260919): a fabricated
or stale room/type is rejected at insert, the Manager's approve re-checks eligibility, and check-in
re-checks the exact approved room (`ROOM_TYPE_EXCEPTION_ROOM_CHANGED` when it no longer matches).
The generic "Request Manager exception" form no longer offers this type — only the arrival dialog
creates it.

**Room-type change financial responsibility is derived from an approved structured reason — never a
manual "who pays?" control** (migration 20260922). Every `room_type_exception` and `room_upgrade`
request must carry a `reasonCode` from the allowlist in `room_type_change_responsibility()` (mirrored
in `lib/room-type-change-reasons.ts`); `hotel_early_checkin_failure` additionally requires an
approved early check-in (`early_check_in_approved_until`) — an unapproved early arrival is never
hotel-caused. `request_manager_approval` strips any client-submitted financial field and stamps a
server-computed snapshot into `requested_action.financials`
(`{reasonCode, responsibility, originalTotal (= reservations.total), targetRate (single figure only
when every night prices the same), nights, targetTotal, nightlyRates, difference}`), frozen at
request time; approval and execution consume the stamp, so
history is reproducible even if base rates later change (a nights change at check-in raises
`APPROVAL_STALE`). Consumption branches on the derived responsibility:

- **Hotel-caused** (type unavailable, unserviceable, maintenance, overbooking, hotel error, failed
  approved early check-in): the guest keeps the original agreed price — `reservations.total` and the
  folio are untouched; the absorbed amount is recorded in the audit trail.
- **Guest-requested** (larger room, premium type, better view, early-arrival upgrade): the guest pays
  the positive difference. Front Desk records the guest's acceptance
  (`record_room_type_change_acceptance` — posts the difference to the folio through the standard
  `folio_charges`/`invoices` architecture, idempotent on the approval id; for arrival-time
  `room_type_exception`s the charge posts at acceptance so the existing `REMAINING_BALANCE_REQUIRED`
  gate enforces settlement before check-in; mid-stay `room_upgrade`s post at execution), and
  execution raises `ROOM_TYPE_EXCEPTION_ACCEPTANCE_REQUIRED` without it. Local migration
  `20261126020000_grant_room_type_change_acceptance` grants execute to the server's
  `service_role`. Front Desk records mid-stay acceptance from the approved
  request dialog. The in-house type-change validator matches the approved
  `room_upgrade` and its authorized assignment. Initial check-in still needs
  the exact room named by a `room_type_exception`. The manual
  `priceDifference`/`waived` inputs on the legacy `room_upgrade` form are gone.
- **Negative difference (downgrade)**: displayed and flagged for Manager review; pricing stays at
  the original total — no refund policy exists for this path.
- **Same-type reassignment** remains ₱0 and needs no exception (`type_mismatch=false` path).

The "same-type room available ⇒ exception unnecessary" gates (`ROOM_TYPE_EXCEPTION_NOT_NEEDED`,
`SAME_TYPE_ROOM_AVAILABLE`) apply to **hotel-caused** changes only — a guest-requested voluntary
upgrade is legitimate while reserved-type rooms remain, so the eligible-rooms endpoint always offers
alternative types and the dialog warns before submitting a hotel-caused reason in that situation.
Requests predating the reason model (no `financials` stamp) can no longer be approved — they are
rejected with `ROOM_TYPE_EXCEPTION_REASON_REQUIRED` and must be re-requested. Check-in no longer
rewrites the invoice for an exception: the folio already reflects any posted difference (the old
rewrite also silently dropped unrelated charges such as transportation fares from
`invoices.amount`).

**Early check-in and late checkout limits** (Task 26, migrations `20261221020000_stay_time_approval_limits` and
`20261221050000_stay_time_policy`, applied to the hosted database on 2026-12-22). Three things are kept apart: normal times (operational policy),
the fee rule and the approval limits (`stay_time_rules`, one row per kind, separate versions). The Owner edits
the last two in the Day close tab of the Operations Hub. Every value starts unset, and bill posting starts off:

| Setting | When unset |
|---|---|
| Front Desk limit | Front Desk approves nothing; every request goes to a Manager |
| Manager limit | A Manager can approve any time. When set, anything above it needs the Owner |
| Manager waiver limit (% of the fee) | Only the Owner can waive a fee. Front Desk never waives |
| Fee rule / free time | No fee is quoted or charged. Flat and hourly prices come from `hotel_fee_catalog` |
| Cleaning time | A late checkout is refused when any arrival needs the room that day |
| Cleaning time per room type (`stay_time_cleaning`) | The general time applies. A type can only be longer; it is provisional until Housekeeping confirms |
| Past checkout alert times | No alerts, and an overstayed room is not taken off sale |

Front Desk opens **Early check-in** (confirmed) or **Late checkout** (in house) from Reservation tools. The generic
approval form no longer offers them and `request_manager_approval` refuses them (`STAY_TIME_FORM_REQUIRED`).
`front_desk_stay_time_quote` returns the fee, the approver and any room blocker; `front_desk_stay_time_request`
works it all out again under the booking locks, refuses a changed fee, and records the guest's answer, the decision
and any waiver in `stay_time_decisions`. Within the limit it applies at once. Above it, the request joins
`manager_approval_requests` with the terms in `requested_action.stayTime`; triggers check the authority and the
room again at review and at execution. When posting is on, a late fee posts once applied, and an early fee posts only
if the guest checks in before the normal time. A granted late checkout blocks its room for the next guest: `stay_time_room_claims` lists each such room and night, and
`guest_room_is_free`, `hotel_available_units` (every booking path) and the website's own count (`lib/booking.ts`) all
read that list, by the room's real type. The room is free again at checkout, or straight away when the cleaning time
saved with the approval (`room_ready_at`) still fits before check-in. Requests, approvals and bookings take the same
room-type lock, so only one of them can take the last room. A guest with a late checkout cannot be moved to a room that is needed that day.
**Percentage fee:** `fee_percent` of one night's rate up to `fee_first_minutes`, then `fee_later_percent` instead. The night is
the first one (early) or the last one (late), taken by `promo_net_night` from the booking's saved rates. Rates include VAT and
service charge, so the fee does too: it posts as it is and receipts take the tax out from inside it. A booking with no saved
rate is not charged and goes to a Manager. **Waivers:** a request can waive part of a fee, and the guest agrees to the rest
first. After approval, `manager_stay_time_fee` waives any remaining part with a reason and a cause (goodwill or hotel). A
posted charge stays, with a reversal beside it. This action follows the waiver limit, not the Manager correction limit or the
day-close assignment, which still cover every other correction. If the room was not ready, Front Desk records it before
check-in (`front_desk_stay_time_delay`) and the fee stays off the bill until a Manager decides.

**Past checkout:** `stay_time_overstays` lists checked-in guests after their checkout or approved later time, as Past checkout,
Escalated, then Manager needed. `GET /api/stay-time` feeds one panel on Haven Today, Bookings, Room Rack, Approvals and the Owner
dashboard, refreshed each minute while the page is open. Desk and Clock share the same records, selection and search.
A Manager or Owner records a decision with a note. The decision grants nothing by itself.
No fee, task or guest message is created. Once a room can no longer be cleaned before check-in, `stay_time_room_claims` also
lists it for tonight, so it comes off sale until checkout. This stops new sales only: a guest who already booked or is paying
keeps the booking, and the alert shows the conflict.

`reservations.early_check_in_from` is the approved time; `early_check_in_approved_until` is now the normal
check-in time for new approvals. Not covered: staying past checkout without a
request is never charged.

**Stay extension (extra nights) is an explicit exception type — and a last resort** (migration
20260923). A stay extension changes the checkout *date* (extra nights); a late checkout changes the
checkout *time on the same day* — the two are never interchangeable, and the dropdown labels say so
("Stay extension (extra nights)" vs the separate Late checkout form). The normal path comes first: Front
Desk extends in place whenever the room is free, with no Manager involved. Only when
`front_desk_extend_stay` refuses (`EXTENSION_REQUIRES_ROOM_CHANGE` — the room is taken during the
added nights) does the `stay_extension` request exist, filed from the Extend stay dialog's handoff
(or the generic form, which demands a `requestedCheckOut`). Status rules: in-house only
(`STAY_EXTENSION_REQUIRES_IN_HOUSE`; a pre-arrival checkout change is a `reservation_modification`,
not duplicated here), and the requested date must be later than the current checkout
(`STAY_EXTENSION_INVALID_DATE`). Like `financials`, any client-supplied `stayExtension` snapshot is
stripped and the RPC stamps its own server-computed
`{currentCheckOut, requestedCheckOut, nights, rate, nightlyRates, additionalAmount, projectedTotal,
roomConflict, roomNumber, roomType}` (per-night resolver rates for the added nights — the same rule
as the normal path; `rate` is a single figure only when those nights price uniformly. No separate
extension pricing exists). Approval is allowed **with** a room conflict — the
conflict is why the exception exists — but only in-house with a valid stamp. Execution (Front Desk)
performs the *same* `front_desk_extend_stay` with the approval id as idempotency key, so every guard
re-runs atomically; an optional `room_id` parameter executes a validated **same-type** room move
first (`EXTENSION_ROOM_NOT_READY` / `EXTENSION_ROOM_UNAVAILABLE`; a cross-type move must go through
the room-change exception first, then extend normally at the new type's rate) — an overlap can never
be created. Departure transportation booked on the old checkout date is flagged, never rescheduled.

The normal extension preview checks live exact guest holds on the assigned room for
the added nights. It reports a guest hold separately from a conflicting stay so Front
Desk can refresh availability in place and retain their checkout date and reason. The
assignment guard rechecks the hold when the extension is submitted and returns
`ROOM_HELD_FOR_GUEST` through the extension API on rejection. An expired hold clears
on refresh without waiting for cleanup. A retry with the same request key returns
the committed result and leaves one extension charge.

When a guest hold blocks an approved extension in the current room, the approval
dialog directs Front Desk to retry **Extend stay** after expiry.

**The dropdown audit (2026-09-23)** traced every generic "Request Manager exception" option end to
end (form → route → RPC → review → execution → audit): all eight are live business cases with
working handlers — none removed. Label clarifications only. `room_type_exception` stays absent from
the generic form by design (arrival dialog only, D-003).

### 7.9 Role portals (`/manager_dashboard` — one route, role-switched)

A single route renders the right client by role: `owner` → OwnerDashboardClient, `admin` →
AdminDashboardClient, everything else (manager, front_desk, housekeeping, maintenance, accounting)
→ ManagerDashboardClient. The operational client is one screen whose **navigation is gated per role**
(client-side mirror of permissions) and organized into **collapsible sidebar categories** —
Workspace, Front Office, Operations, Cashiering and Management. Empty groups are
omitted and single destinations can appear directly in the list. The active page
opens its group on navigation unless already visible as a shortcut. The user can
collapse the group. Grouping does not grant access or replace per-module gates.

**Pages that share a menu entry (2026-12-29).** The menu went from 97 entries to 71 across the seven
roles, without removing a page or changing who may open it. A menu family (`config/menu-families.ts`)
is one entry that holds several pages: `MENU_FAMILIES` in `config/role-navigation.ts` for the staff
roles, and in the Owner and Admin clients for theirs. Every page keeps its own section key, so alerts,
HAVEN AI, `?view=` addresses, Ctrl K and shortcuts saved earlier still open it. Never remove a page
from `NAV_ITEMS` to shorten the menu, because `staffSections` computes staff access from that list.

| Role | Entries | Entries that hold several pages (tabs) | Pages without an entry or a tab |
|---|---|---|---|
| Manager | 22 → 17 | Hotel Operations (Operations, Operational Handover), Billing & Cash (Guest Folios, Cash & Shifts, Drawer & Refund Review), Room Types & Promos | Request Types: button in Guest Requests |
| Front Desk | 14 → 12 | Hotel Operations | Housekeeping (read only): button in Room Management |
| Housekeeping | 10 → 8 | Hotel Operations | Approvals: link in an escalated request |
| Maintenance | 7 → 5 | Hotel Operations | Approvals: search and alerts only, no Maintenance screen files one |
| Owner | 19 → 13 | Executive Operations (with Departments), Admin Governance (with Roles & Permissions), Policies & Payments (Critical Policies, Payment Settings), Room Types & Promos | Security Events: switch in System Audit. Location & Places: area in Website Content |
| Admin | 17 → 8 | Users & Staff (with Roles & Permissions, Admin Reports), Rooms & Promos (Room Configuration, Room Types, Promos & Stay Rules), Audit Logs (with Password reset audit), System Health (with Integration Status, Forecast Accuracy) | Same two as the Owner |
| Guest | 8 | None | None |

`components/ui/page-tabs.tsx` shows the tabs under the top bar, or one link back for a page that a
button opened. Department follow-ups and Operational Handover stay separate records on separate tabs.
`components/dashboard-menu.test.tsx` pins every role's menu and this table's last column.

Workspaces offered per role:

| Role | Sections offered |
|---|---|
| Manager | Dashboard (risk command centre), reservations, rooms (+ **Manage rooms** roster, §6), guests, guest requests, **Transportation**, **Room Types & Photos**, housekeeping, maintenance, inventory, **Lost & Found**, **Approvals & Escalations**, **Reports** (performance center + daily-report review, §7.12), **Guest Folios** (corrections within the Owner's limit), **Cash & Shifts** (review and close any drawer), **Drawer & Refund Review** (drawer variances, refunds "Sent to Finance") |
| Front Desk | Dashboard (arrivals/departures/in-house/rooms ready), reservations with stay-level billing, rooms, guests, guest requests, **Transportation**, housekeeping, **Lost & Found**, **Cash & Shifts**, Approvals, **Reports** (daily operations report, §7.12) |
| Housekeeping | Dashboard, rooms, guest requests, housekeeping tasks, **Lost & Found**, inventory, Approvals |
| Maintenance | Dashboard, rooms, guest requests, maintenance orders, inventory, Approvals |
| Accounting | **Retired (2026-12-12).** No sections; sign-in redirects to `/role-retired`. Billing, Payment History, Refunds, Transactions and Documents screens were removed with it. |

**Front Office modules (2026-11-04).** Staff navigation separates Room Management
(`room_rack`), Reservations (`reservations`), and Guest Management (`guests`).
Room Management uses `FrontOfficeRack` in rooms mode. The Room Board groups
rooms by floor and remembers Detailed or Compact density across searches.
Both show room condition, linked guest and stay dates. Calendar switches in
place and shares search, filters and booking allocation logic with the board.
The room calendar initially shows seven days around today, or three days
on small screens. A separate current snapshot drives operational actions.
When a stay ends on the first day of the rack window and is still checked
in, the rack keeps the guest and folio balance available for checkout.
This does not add a night to room assignments or the calendar.
Detailed adds room type, next arrival, blockers and the priority action.
The room opens its dossier, including available photos, and the actions
button opens a popover. Assignment requires a compatible confirmed arrival
and still uses the existing server validation. Summary counts and filters
use the same room states as the cards. Filters show rooms needing attention,
departures today and dirty rooms with arrivals due. The priority strip links
to a blocked arrival and shows the expected time when recorded. Reservation Desk
and Room Calendar share hotel-day counts and hints for room assignment,
positive balances on stays due out and overdue checkouts. The same card
presentation covers Approvals and the transactions, folios, reconciliation
and documents ledgers without changing their totals or access controls.
Only catalog-authorized roles see Manage rooms.
The Bookings calendar places rooms down the left and dates across the top. Guest
names span assigned nights with checkout day excluded. Recorded room-move
segments determine each room's allocation, overlapping records occupy separate
lanes, and unassigned stays appear above the schedule. The default is a
seven-day timeline or a daily agenda on small screens. Both support the
3/7/14 day shortcuts and a custom 1–14 day window. Current conditions
come from the operational rack even when viewing a different period.
An empty cell records no allocation and does not guarantee availability.
Hover or focus previews a stay, while touch opens a preview with a link
to the reservation. Front Desk and Manager can switch between the views
with the shared search, applicable room filters and calendar selection.
Front Desk and Manager share the Reservation Desk and inline Calendar.
The default Today queue combines pending and confirmed arrivals for the
Manila hotel day with checked-in stays. A departure appears once. Advanced
filters use the same day condition before pagination. The separate attention
list includes overdue items. A full booking reference searches across dates.
The selected stay and linked reservation dialogs share Overview, Folio,
Requests and History. The History timeline groups recorded events by Manila
date with search and links to supporting records. Front Desk can issue eligible
receipts. Manager and Owner can inspect stay milestones. My Reservations uses
the same timeline for the guest's own stay and folio without staff notes,
room assignments or internal actions. Staying guest edits use the protected register dialog.
Manager oversight remains a separate view. The shared UI does not grant
Front Desk operations or change which roles can enter Bookings.
Guest Management uses the Guest Concierge directory and shared keycard
for current and upcoming stays. The directory groups guests by stay stage
and sorts today's arrivals by recorded expected time, with unknown times last.
The stay plan links to the existing reservation, the assigned room and related
requests when available. The room dossier links back to the guest only with
booking visibility and guest contact access. The paginated
directory supports name, room number, guest ID, email, alias and phone search, including
local and international Philippine mobile prefixes. Search and loyalty
filters narrow stay, VIP and attention counts. Attention includes unassigned
in-house guests, unassigned arrivals today and active non-VIP flags. The selected guest remains identified
across filters and pagination. Narrow layouts wait for selection before
loading details. Selecting any part of a guest row opens the inline profile.
The guest button also supports keyboard selection. The profile shows current
and historical stays, saved preferences, identity/contact details, financial
summary where permitted, the Guest Flags Desk and a dedicated Requests tab. The Desk
shows operational instructions to Front Desk. Manager and Owner can review Do Not Rent
exceptions for a selected reservation here or in reservation details. Profile editing uses the
existing protected staff actions. Guest profiles do not offer staff rebooking;
customers choose new stays through the guest booking flow.
The Front Office workflow
migration adds scoped phone, address and confirmed-preference edits for Front Desk,
Manager and Owner. The edit compares the saved values before writing and audits the
changed fields. Profile email remains part of the account identity workflow.
Its shared list/profile reads support the deployed schema
before the reviewed-merge and soft-removal migrations: absent merge markers skip
alias enrichment; only the exact missing merge/removal column permits the legacy
profile/membership read. Upgraded alias/canonical history and removal filtering
remain intact; other database errors still surface. See
`docs/qa/guest-management-load-fix-2026-11-06.md` for verification limits.

**Front Office workflow (2026-11-23, local).** Walk-in, phone and future Front Desk
bookings share the Compare dialog. Staff can search for a guest while comparing
dated room quotes, inspect room details and review before creation. Editing guest
details preserves the current quote. Changing profiles clears stay-specific
contact overrides. Front Desk can start a new stay from a guest profile.
The create RPC locks the quote and inventory,
uses a selected guest ID, snapshots the phone for this stay, and returns the original
result for an unchanged actor-bound retry. A separate read can recover a completed
request before another submission. In the staff dialog, **Check booking status**
only reads the original request. If the server finds no booking, staff must
explicitly submit again. An unchanged retry reuses the original request key.
A rate or inventory conflict refreshes availability and requires a new selection.
The booking dialog compares the old and refreshed totals only for the same
room type, dates and party size. Both amounts come from server quotes.
Staff bookings and the legacy RPC share the same
reservation, invoice and audit transaction. The booking source uses the existing
`source` field. Cancellation and no-show presets record a reason code alongside
the established financial settlement. Visible arrival rows use a bounded readiness
read; the guided arrival opens at the applicable step and the check-in RPC validates
again before committing. Apply `20261123010000_front_office_booking_flow.sql` with the
matching application release. The migration was exercised locally.
Clickable summaries route to today's arrivals,
today's in-house departures, all current in-house stays, or clean/available rooms
in the selected board window. List queues distinguish arrivals, upcoming, in-house,
departures and closed outcomes (completed/cancelled/no-show). An explicit selected
window/full-history control governs dates; arrival/departure queues still mean
hotel-local today. The Front Desk resource read paginates reservations, invoice
balances and guest-phone joins; missing balances remain unknown. History refreshes
independently every 30 seconds and on browser focus, with visible failures/retry
instead of partial window fallback. The reservation ledger's Needs attention rail previews today/overdue issues
without authorizing actions. Contextual actions reuse the existing arrival and
reservation-detail workflows; server readiness/RBAC are unchanged. Room history
is a disclosure in reservation details, replacing the module-wide assignment diary.

**Consolidated guest profile (roadmap Phase 2).** The Guests module is more than a raw grid: every
row opens a dossier (`GET /api/staff/guests/[id]`, gated on `canViewGuestContact` —
owner/manager/front desk; `getStaffGuestProfile` in `lib/staff-data.ts`). It consolidates, in one
batched query set, the guest identity (contact, nationality, address, loyalty tier, ID-verification
status from their stays), the full stay history grouped current/upcoming/completed/cancelled/
no-show, service history (guest requests, transportation, room changes, and — manager/owner only —
the manager-approval trail), preferences **strictly from explicitly saved records** (stored guest
preferences, special requests, and request options chosen across bookings — nothing inferred, no
invented tiers or auto-VIP), and a financial summary across the guest's folios. Payment-proof
images and identity documents are never selected. Reservations reuse the same profile
in a task dialog. The Stays tab groups current, upcoming, past and accompanying
stays, with a separate newest-first activity timeline. The editor retains the
original field snapshot and requires confirmation to discard edits. Tests include
`lib/guest-profile.test.ts` and `components/manager/guest-management-workspace.test.tsx`.

The **accounting workspace is ledger-readonly**: every action posts to an accounting route that calls
a definer RPC — corrections are reversals/adjustments, settled payments are never edited (§13). The
refund queue distinguishes **Within policy** (policy-computed, settle directly) from **Approved
exception** (Manager-authorized amount) on each row, so routine refunds never loop through the
Manager. Cash-shift expected cash is derived from recorded payments; counted differences are stored
as a variance, never used to rewrite a guest payment. Reconciliations compare recorded vs
external-statement totals and only record variance. Documents (receipts `RCP-`, folio statements
`FOL-`) are generated server-side snapshots; each carries a **VAT-inclusive tax breakdown**
(net subtotal / service charge / VAT / gross, §8) derived at issue time from the reservation's
frozen tax rates — the lines always sum exactly to the gross (the VAT line absorbs rounding).
Issued documents are immutable: a later tax-rate change never rewrites them, and documents
issued while both rates are 0 carry no breakdown at all. A customer never reaches these tables
directly: `getCustomerReceipt` re-derives the same VAT-inclusive breakdown for the *customer's*
receipt from the reservation's frozen snapshot (falling back to `getOperationalPolicy()`), and
attaches an `RCP-` number only when a `financial_documents` row already exists for that payment.

**Staff notification surfaces (standardized 2026-09-19)** — three complementary mechanisms with
distinct meanings. Operational roles (Manager, Front Desk, Accounting, Housekeeping, Maintenance)
share the same visual notification component family as the customer portal. Owner and System
Administrator retain shared transient toasts but have no persistent notification source; audit,
health, and governance records are not repurposed as notifications.

1. **Sidebar module badge = pending actionable workload.** A compact amber pill (`sn-count`,
   capped `99+`, absent at 0) on a module whose queue holds work the *current role can act on*:
   Guest Requests (front desk/manager: pending submission batches, i.e. distinct `batch_id` with
   `approval_status='pending'`, matching the panel's "Awaiting approval" card; housekeeping/
   maintenance: approved requests routed to their department, status open/in-progress),
   Transportation (`REQUESTED` rides awaiting review; front desk/manager), Approvals & Escalations
   (pending approvals; manager only), Housekeeping (open tasks — the pre-existing meaning,
   unchanged), Maintenance (open work orders), and Refunds (pending + failed, Accounting only).
   Collapsed categories sum their module badges. Counts come from the corresponding
   workload metrics in `getDashboard`. Payment History has no manual review backlog.

2. **Header bell = live derived alerts.** The shared `HavenNotificationBell` and
   `HavenNotificationPopover` render `dashboard.notifications` —
   role-scoped alerts computed per request in `getDashboard` (§5). Deliberately *not* a persistent
   server-side read/unread inbox: no `staff_notifications` table exists, alerts resolve with the underlying work,
   and no schema change was made. The bell button shows the live alert count.
   The popover is click-only, previews at most seven unread-first records, and shows one aggregate
   unread badge. "View all notifications" opens the shared `HavenNotificationModal` instead of
   navigating away: All/Unread/Read quick-filter tabs, a Newest/Oldest sort, the hotel-day filter
   (Today / Yesterday / loaded days / custom date, Asia/Manila bucketing via
   `lib/notifications.ts`), recency-grouped full-history sections, visible-result mark-read,
   and rows rendered through the shared `HavenNotificationItem` with semantic module icons.
   The same Brief and Inbox details link to the alert's authorized module. Housekeeping
   and Maintenance can reach their permitted work queues from an empty bell. Staff
   read/dismissed ids are per-device UI state (`localStorage`, keyed per user+role, capped) —
   the server alert list stays authoritative, opening the modal never clears anything, and
   sidebar workload badges are untouched by reads.
3. **Transient in-app toast = new-event alert** (`components/ui/toast-stack.tsx`). The client diffs
   the polled notification list by id: the first poll after load seeds silently (a refresh never
   replays history as toasts), and only alerts appearing later pop a centered-below-header toast
   (info/success 6 s, warning/error 8 s; hover or focus pauses the timer; max 3 visible with overflow queued; "View" jumps to
   the alert's module; × removes only the popup). Local action feedback (`notify()`) uses the same
   stack with a success tone. Admin/Owner governance shells render the same centered viewport for
   local action feedback (their former ad-hoc corner `.toast` is retired). A toast's disappearance never resolves anything — the bell keeps
   listing the alert and the badge keeps counting the work until it is genuinely handled.

Refresh architecture: no Supabase Realtime exists anywhere (the browser never talks to Supabase —
service-role-only, §13 — and realtime would require anon-key policies). Instead the operational
client polls `/api/manager_dashboard` every 30 s even on non-Dashboard sections (a dedicated
   `refreshAlerts` interval) so badges, bell, and toasts stay live everywhere — the same cadence as the
   section-data poll, never faster.
   Operational lists use `hooks/use-visible-refresh.ts`: they stop in a hidden tab and refresh once on return.
   Alerts and the session check keep running while hidden, so the alert sound still plays.
   Front Desk and Housekeeping pages have their own address, `/manager_dashboard?view=<section>`; `sectionFromView`
   allows only sections the role can open and falls back to the Dashboard. Other roles keep one address.
   Contract tests: `lib/staff-notification-badges.test.ts` (count
   definitions, role gating, silent seed, id dedup); history tests: `lib/notification-history.test.ts`
   (Manila day bucketing, day resolution, unread-first grouping, guest read scoping),
   `components/customer/notification-history-modal.test.tsx` (filtering, sorting, counts, empty
   states, visible-result mark-read, Escape), `components/customer/customer-shell-notifications.test.tsx`
   (guest bell badge, modal-without-navigation, focus return),
   `components/manager/staff-notification-history.test.tsx` (View-all wiring, module jump,
   per-user read key); behavior tests: `components/ui/toast-stack.test.tsx`
   and the sidebar badge cases in `manager-sidebar-nav.test.tsx`.

Admin and Owner get dedicated governance screens (§7.10).

### 7.10 Admin governance & Owner executive

Both governance clients use the same collapsible category sidebar as the operational client
(§7.9): Admin groups its modules into Workspace · Accounts · Configuration · Governance, Owner into
Executive · Governance · Catalog. The Guest shell keeps its links and the staff shells
retain their own selection handlers. All seven roles use `components/ui/account-sidebar.tsx`.
Each shell passes only the pages that it permits. Pinned, Recent, All pages and the
compact category menus resolve stored IDs against that same list. The search
button uses the existing command palette. Housekeeping keeps its mobile More menu.

Expanded reserves 232px. Compact and Auto-hide reserve 72px. The temporary
Auto-hide panel overlays the workspace. Open the panel from the logo or hover,
then select a page, move away or press Escape to dismiss it. Assistant use can
temporarily compact the menu without replacing the saved preference. Desktop
layout, pins, the six most recent destinations and a group choice are browser
preferences scoped by role and account under `haven:nav:v1:<role>:<user-id>`.
The previous collapse and group keys seed the initial preference. Turning off
Remember stops persisting the layout. Mobile keeps labelled navigation.

- **System Administrator** (internal role `admin`, displayed as "System Administrator" /
  "System Administration" in the UI; `AdminDashboardClient`, `/api/admin/*`): HAVEN's
  system administrator — maintains users, system configuration, hotel setup, technical
  health, security administration, and administrative auditability. It is NOT a hotel
  operations role and does not bypass department authority (no check-in/out, no payment
  verification, no housekeeping/maintenance execution, no transport operation, no Manager
  approvals). Scope: staff account lifecycle
   (`admin_create_staff` — a taken email raises speakable `EMAIL_TAKEN`, email stays unique,
   status changes, role changes, metadata), **secure account recovery** tokens,
   room/room-type/policy editing, plus **Haven Security (2Y)** in Governance.
   Security Configuration (GET/PATCH /api/admin/security-policy) previews the sign-in
   journey for a new guest or staff member. It shows session limits, OTP rules, a
   24-hour reset count and the five most recent policy revisions. The preview uses
   the saved policy and sends no code. Admin reviews the field differences, impact and required
   reason before the version-checked, audited update. Switching login OTP from
   off to on requires email and code configuration and a fresh, recorded SMTP
   connection check. Other edits and disabling OTP do not require mail availability.
   GET/POST /api/admin/email-delivery separates current setup from the eight most
   recent checks. The connection test sends no message. An explicit test email
   goes only to the signed-in administrator. A submission cannot prove delivery.
   Password Reset Audit (admin data section password_resets) filters and counts
   records on the server before returning five attempts per page. The rolling
   24-hour default, inclusive hotel dates, all dates, search and status controls
   cover records beyond the former 100-row limit. A request alone proves neither
   delivery nor completion. Activity and Password reset audit share the Admin
   Audit Logs entry. Both open in Desk and support Timeline. Reset details
   identify the request, recorded code verification and outcome separately.
   Legacy selfies use the existing guarded viewer on explicit request.
  **Haven Access (2X)** shares the Accounts Roster for Admin Users & Staff and the Owner's
  privileged-account directory. The existing guarded data sections return five accounts
  per page, ordered by name then ID by default. The roster can also sort by role,
  department, account status or last update before pagination. Server-side search (name, email, employee
  reference), role, status, department and recovery filters apply before sorting. Owner results, counts,
  department choices and history targets are scoped to Owner and Admin accounts.
  Summary counts describe the full directory. Active requires the active flag and no
  recovery requirement. Setup pending is the inactive subset of recovery-required
  accounts, including resets. Suspensions use the stored status. Counts can overlap.
  Profiles read up to five matching account events by target ID from the Activity
  audit source, with no raw payloads. The Owner workspace manages Admin status and
  recovery only. Admins cannot govern protected accounts or convert guests with
  booking history. Existing RPCs remain authoritative. Recovery checks the submitted
  account version and suspension before the RPC, replaces prior links and returns the
  one-hour setup link without caching. Copy is explicit with a manual fallback.
  **Haven Activity** powers Owner System Audit and Admin Audit Logs. Audit trail
  and Security events share the read-only Desk and Timeline views. Desk opens one
  event alongside the list or in a mobile sheet. Timeline shows the chart and
  expandable events by date. Each role's guarded data route reads the audit index for the last
  24 hours, 7 or 30 hotel days, or an inclusive custom range of up to 31 days. Owner sees
  system history. Admin retains the administrative and authentication action scope.
  Security narrows each scope to authentication, recovery, access and configuration.
  Login and OTP verification failures count attempts. The full-period totals remain
  separate from filtered results. Each interval includes a total and a breakdown by
  permitted category after applying filters and before selecting the interval.
  Compare adds only counts for the preceding period with the same filters and a
  matching hotel clock cutoff for a partial last day. Legend visibility affects only
  the graph. Changes between breakdown and total need no further data read.
  The server fetches details for the five visible events only. Return allowlisted
  field differences and screened reasons. IP addresses are Owner-only. Actor labels
  use the current directory, with guests anonymized. No raw snapshots reach this view.
  The overview summaries remain separate from this paginated read.
  **Haven Spaces (3B)** opens Floor Studio for Admin, Manager and Owner with the same
  guarded catalog roster and versioned editor. Directory and Workshop share the search
  and filters for floor, type, wing, inventory, protected rooms and amenities.
  GET /api/catalog/rooms includes room-type beds and one cover in the existing read.
  The floor and wing diagrams are schematic. Operational state remains read-only.
  Stay and hold indicators restrict edits without treating overlapping assignment
  and reservation records as distinct bookings. Review the changed fields and reason
  before saving. The room-type gallery filters publication, pending rates and
  archive state independently of physical room availability.
  **Roles & Permissions** renders the fixed `ROLE_CAPABILITIES` catalogue in a read-only
  Desk comparison of two roles. Matching capability labels appear once in the shared list.
  Role links open a scoped account list. Admin report links open the selected
  profile only after the roster matches the account ID in a fresh result.
  Other listings describe catalogue differences, not explicit permission denials. **Hotel Policies**
  (2026-12-29, `components/policies/hotel-policies.tsx`, shared by Admin and Owner) uses Studio
  with five groups, a sample stay per group and a shared review of all edits. Times and refund
  days can be dragged or typed. Owner can inspect policy history. Both roles can navigate to
  their payment setup through the unsaved-changes guard. Rules and values that this page does not
  edit stay under "Other settings on record", so no setting is hidden (`lib/policy-rules.ts`). The
  operational policy and the guest checks are separate records, and each is sent only when it changed; **Admin Reports**
  opens **Haven Governance (3G)**. `GET /api/admin/data?section=reports` reads every account and
  unexpired setup link, then classifies each account once with `accountState()`. Totals, role
  counts, review checks and the five-row lists share that classifier. Missing sources return 503
  without counts. Row actions reuse the Haven Access dialog and its restrictions. CSV and print
  carry the role-by-status counts. Room setup counts stay in Room Configuration and Room Types.
  **Haven Command (3A)** prioritizes Admin account, security and service signals.
  It reuses Pulse checks and the Admin audit endpoint for 24-hour and seven-day
  activity, interval records and period comparisons. The chart uses the overview
  timestamp as its cutoff. It derives account review counts from the
  Users & Staff register and counts recorded sign-in/OTP failures over the last 24 hours.
  System Health is fetched independently; failed or unknown probes stay visibly unknown
  and do not suppress available account evidence. The queue is read-only; actions remain
  in their guarded source modules. Owners retain their separate executive dashboard.
  Everything is
  version-checked (`ACCOUNT_STALE`,
  `ROOM_CONFIGURATION_STALE`, `ROOM_TYPE_STALE`, `POLICY_STALE`); protected roles (owner/admin),
  self-lifecycle changes, and the last active Owner are guarded; timezone changes are
  Owner-or-System-Administrator (migration `20261001010000` intentionally removed the
  former Owner-only gate — hotel timezone is system configuration);
  a room with an active/upcoming assignment cannot be deactivated.
- **Admin System Health** (`/api/admin/data?section=system`, migration
  `20260924010000`): a technical-operations module in the Governance group. It
  probes the live database (trivial query, timed for latency — reachable or
  unreachable with the error message, never a 500), reports system activity
  (last audit event, audit events in 24h, pending Manager approvals), and
  compares local migration files against the remote ledger via the
  service-role-only `admin_read_migration_ledger()` RPC (reads
  `supabase_migrations.schema_migrations`; EXECUTE revoked from
  public/anon/authenticated). `next.config.mjs`
  (`outputFileTracingIncludes`) bundles `supabase/migrations/**` with the route
  so local versions can be compared with the remote ledger. Only a verified
  empty ledger counts as zero. Compare in both directions, including equal-length
  lists. Missing files or unavailable remote versions yield Unknown.
  **System Health Command** shares a visibility-aware, one-minute check with Admin
  Overview. A failed refresh preserves the last Pulse snapshot with a warning.
  Dashboard review counts use only confirmed signals. Eight technical services
  contribute to four state filters. Pending approvals are separate workload
  evidence. Guest experience and Infrastructure open per-service detail dialogs.
  The service actions link to settings, version comparison and activity. Diagnostic
  copies exclude actor history. Both ledger panels stay mounted while the dialog is
  open. Pending files open a separate review with a route back to the ledger.
  On narrow screens each row stacks and identifiers wrap. The desktop ledger
  tables are at `width:100%` (so the header band and
  row rules span the card) and the module gives a width to **every column except the
  last one of each table** — Status in migrations, Entity in the audit trail. That
  unconstrained last column is what carries the leftover width, and it is a
  deliberate trade-off, not an oversight: the last column's content is
  left-aligned, so this is what keeps the Status badge flush against the migration
  name, at the cost of the Status column itself being wide with its header label
  sitting mid-card. The only alternative is to give Status a width and let Name
  carry the slack, which pushes the badge ~600px right of the name — the "columns
  are too far apart" defect this replaced. Do not "fix" the wide Status column
  without confirming the user wants that gap back. `width:100%` on a column is
  never the fix either: a percentage column demands the whole table and Chrome
  crushes every other column to min-content. Extended
  (Unknown-first, read-only, no secrets): **Application** (environment from `NODE_ENV`,
  `package.json` version, Vercel commit short hash when present — otherwise `Unknown`),
  **Storage** (service-role `list` probe on the `room-photos` bucket — status only, never
  keys or URLs), **Email** (setup and dated evidence shared with Haven Security,
  with a 24-hour window for a passing connection test). **Scheduled automations**
  show hotel-local times for daily guest reminders at 01:05 UTC and analytics at
  18:35 UTC. Managers alone can generate forecasts manually. Admin sees the latest
  model run, cooldown from the latest successful run and Forecast Accuracy.
  Manual reminders require confirmation and report the returned sent, skipped
  and error counts. A delivery attempt does not represent a full job. The
  guest_email_deliveries table denies direct service-role reads. The restricted
  pulse_last_reminder and pulse_retry_failed_reminder RPCs are staged in
  docs/plans/haven-pulse-reminders.sql awaiting live-ledger verification and
  migration numbering. Until available, the UI marks history unavailable and
  disables retry. Failed-only claims use an atomic update with a three-attempt
  limit and a 23-hour window. They never insert new deliveries or trigger new
  in-app notifications. **Deployment** (two tiers. Tier 1, always available: Vercel injects
  `VERCEL_ENV`/`VERCEL_GIT_COMMIT_SHA`/`VERCEL_GIT_COMMIT_REF`/`VERCEL_DEPLOYMENT_ID` into
  the function, so the card reports the environment/branch/short commit actually serving
  the request — public identifiers only. Tier 2, when `VERCEL_TOKEN` is set: the newest
  deployment's `readyState` from `GET /v6/deployments`, i.e. the only real "did the last
  build succeed" signal. A missing token is not an error — the card falls back to tier 1
  and says so; any API or parse failure leaves `unknown`. The token never enters the
  payload), **Domain** (`Not connected` — no domain feed exists), and a
  **Recent technical issues** list derived from live probes only. No deploy/redeploy/
  rollback/SQL/shell/env controls exist anywhere in the workspace.
- **Owner** (`OwnerDashboardClient`, `/api/owner/data`, `/api/owner/exceptions/[id]/review`):
  executive data, the top-tier exception review above Manager authority, plus read-only views of the
  room-type catalogue, transfer vehicle types, and the live Transportation workspace
  (`TransportationPanel` with no action buttons — `canOperate`/`canCancel` are false for owner).

**Per-module quick overview cards.** Modules that carry operational status render a compact
summary-card strip via the shared `ModuleSummaryCards` component
(`components/manager/module-summary-cards.tsx`), always in the order
page title → cards → filter chips → search/table: label, count (or peso total), one-line hint,
and an icon chip with a restrained semantic tone (`attention` / `today` / `active` / `done`).
A card whose `queue` maps to an existing filter renders as a button (`aria-pressed`, reusing
the module's filter state — clicks never duplicate filtering logic); informational cards are
non-interactive `<article>`s. All counts derive client-side from the already-loaded,
role-scoped, unpaginated rows using the *same* predicates as the module's filters or grouped
queue, so card count == filter count == table rows by construction; the workspace loading gate
means cards never render false zeros, and `today` comes from the shared Asia/Manila
`Intl.DateTimeFormat` string (never UTC drift). The grid keeps any card count in one row
(`repeat(auto-fit,minmax(0,1fr))`; 2 columns ≤1000px with an odd last card spanning the row,
1 column ≤480px).

Cards live in: **Reservations** (front desk: Active / Arrivals today / Departures today /
In-house / Arrivals needing prep — today's confirmed arrivals still missing ID verification,
a room, or settlement, the retired ArrivalLane strip's blocker logic — with Arrivals /
Departures / In-house clickable onto the queue filters; manager oversight panel: Attention
Required — the authoritative `needsAttention` definition from `lib/manager-attention.ts` —
plus Arrivals / Departures / In-house, all clickable), the seven status modules
(Maintenance, Rooms, Inventory, Payment History, Refunds, Billing, and the
Housekeeping/Maintenance view of Guest Requests — informational, via one shared
`moduleSummary` helper in the generic `ResourceView`), **Transportation** (its KPI cards
migrated onto the shared component, still queue-clickable), the **Accounting**
sections (Transactions/Folios/Cash/Reconciliation/Documents, informational),
**Approvals & Escalations** (role-specific filters for Manager review, priority,
guest escalations and Owner decisions, or Front Desk decisions, execution,
acceptance and completion, as described in §7.8), **Housekeeping** (five cards from the same
`groupQueueTask` grouping the queue renders: Needs attention / In progress / Waiting for
inspection / Blocked by Maintenance / Completed today), the **Guest Requests panel** for
Front Desk, Manager, and Housekeeping (Needs review / In service / Resolved / All,
informational; separate count badges beneath search filter submissions), and the **Front Desk Reports history** (Awaiting
review, Needs revision, Acknowledged and Total reports control the status filter directly). The **admin
governance modules** follow the same pattern: Users & Staff (Active / Setup pending / Suspended /
Recovery required clickable onto the selects, one state per account from `accountState` in `lib/access.ts`,
as in Haven Governance and the Admin and Owner attention counts), Room Configuration (Administratively
inactive and Rooms on record control the status filter, Room types and Floors
informational). Admin Reports uses the Haven Governance layout instead of summary cards.
Reference/summary
surfaces (Guests, the Manager performance-report page, Insights, HAVEN AI, Room Types,
Request Types) and Staff & Duty (its own KPI cards) deliberately have
none. The "needs attention" count is intentionally absent from the front-desk Reservations
queue itself — no authoritative definition exists there; arrival readiness is the
"Arrivals needing prep" card.

### 7.11 Transportation service and Fleet preparation

Guest pickup, drop-off, and round-trip rides share an operational queue. Locations are plain
validated text, and `lib/transportation.test.ts` enforces that no
`api.tomtom.com` / `TOMTOM_API_KEY` code ships anywhere (a TomTom-priced variant was built and then
deliberately removed; `docs/TRANSPORTATION_FUTURE_ENHANCEMENTS.md` records what was deferred).

- **Origins.** My Stay reuses saved passenger contact and prompts only for missing or
  invalid details. Guests can select 4, 6, or 10 passenger seats, or let Fleet choose.
  A selection must fit the passenger count and travels in Fleet's special requests.
  Ride preferences remain optional. Luggage assistance requires the bag count,
  sent in the Fleet payload. Fleet sharing requires explicit permission.
  Guests can type each non-hotel location or use a map pin to fill an editable
  address. The map loads OpenStreetMap tiles when opened and uses Photon for a
  reverse lookup when the guest confirms the pin. Coordinates fill the field
  when the lookup returns no address. Map selection does not affect fares.
  Website checkout keeps the same
  preferences with the hold, including the mobile number entered for that booking. The
  confirmation trigger files and queues the ride only when the reservation first confirms.
  Front Desk may book for a guest who asks at the counter by searching the existing account
  and selecting a confirmed or current stay. Each of these paths writes one Fleet delivery
  record per leg using the same durable request and event IDs. The server attempts delivery
  after the guest submission or payment confirmation response. Eligible retries use the
  same saved payload when a guest revisits the ride or the daily reconciliation runs.
  Older submissions without recorded sharing permission retain their local workflow.
  `customer_cancel_transportation_request` version-checks guest cancellations
  at REQUESTED or REVIEWED before an outbound Fleet attempt. Cancellation of a stay closes those
  same uncommitted requests. Front Desk coordinates dispatched or later-stage rides separately.
  The hotel endpoint comes from `hotel_operational_policies` (`transfer_hotel_label`).
  The partial unique index prevents duplicate active requests by reservation, service type,
  pickup date and pickup location.
- **Lifecycle.** Fleet handles automatic rides without Front Desk approval. Front Desk
  sees delivery issues and can retry the saved request. For hotel-operated rides the local
  sequence is `REQUESTED → REVIEWED → SCHEDULED → ASSIGNED → IN_PROGRESS → COMPLETED`, plus
  terminal `CANCELLED`/`REJECTED`. Every transition goes through one version-guarded RPC,
  `staff_transition_transportation_request(p_request_id, p_action, p_details, p_staff_user_id,
  p_expected_version)`: **Front Desk executes** the operational path (review with internal/guest
  notes → schedule the pickup date/time the guest sees → assign driver + vehicle type → start →
  complete); **Manager may only cancel/reject with a required reason**; **Owner is read-only**.
- **Money.** The checkout price excludes new transportation requests. Historical prepaid
  `transport_lines` remain readable. For hotel-operated rides, Front Desk confirms the available
  vehicle and its flat fare `(base_fare + booking_fee) × legs` at assignment. Fleet ride
  billing uses the latest applied PHP fare revision for each required leg.
  Since 2026-12-29 Fleet fares are information only: `FLEET_FARE_BILLING` (`lib/transportation-display.ts`)
  is off, so Pickup & Fleet shows the fare without a folio button and the route refuses `confirmFare`,
  until both accounting teams agree who collects. When on, Front Desk confirms the agreed fare there. Migration
  `20261120030000_confirmed_transportation_folio_fares.sql` posts positive confirmed fares once
  to the existing folio and recomputes its balance and available credit. Guests can see the item
  in their reservation's Folio tab. Accounting handles adjustments, later fare revisions, and
  reversals of posted fares. The vehicle-type catalogue is manager-maintained (§7.1).
- **Guard rails.** Database triggers check both legs against the stay window, require different
  endpoints within a leg, and require a later return time for same-day round trips.
  Departure dates default to checkout and can be changed within the stay. The staff workspace
  (`components/manager/transportation-panel.tsx`)
  uses Transportation requests. Today counts open requests with at least one leg today in Manila.
  The leg count and next hour hint count movements separately. A return goes from the
  outbound drop-off to the return destination. Local requests filters open hotel review,
  scheduling and assignment work. Awaiting confirmation counts open requests once
  when a leg has a receipt or pending delivery without a reconciliation flag. On the road includes
  in-progress hotel trips and trusted Fleet transit updates. Needs attention filters Fleet exceptions.
  Staff GET /api/transportation separates per-leg delivery from partner status and
  exposes farePosted from the posting timestamp. RECEIVED only acknowledges receipt.
  Open Fleet requests flag missing or disputed delivery, declined legs and past Manila
  pickup dates without completion. Needs attention focuses the affected leg unless a
  specific leg was requested. These flags never send, charge or change a booking.
  Migration 20261221010000 prepares an append-only manual contact log per Fleet link.
  Applied and verified on Supabase 2026-12-21. Staff GET /api/transportation/[id]/follow-ups
  loads history for one leg. Only Front Desk can POST a manual contact attempt, successful
  contact, escalation or resolution. The server records the signed-in actor. Manager and
  Owner can review entries. Open follow-ups counts requests with an unresolved latest
  entry on either leg. Optional next-contact times use Manila time and appear in the list
  on refresh. No external message or automatic reminder is sent. Resolution closes the
  manual thread only. Partner discrepancies remain visible until independently reconciled.
  All, Upcoming, History, search and service type refine the queue. The visible workspace
  refreshes every 30 seconds and on tab return. Failed refreshes preserve the last itinerary
  and disable transitions. Pickup & Fleet keeps its existing permissions. Local actions retain
  the request version and assignment sends the previewed fare for server verification.
- **Pickup profiles (local unreleased).** Guest Transportation → Passenger details and staff
  Transportation → Pickup & Fleet collect the actual lead traveler's name, normalized mobile,
  optional email and optional dedicated pickup photo. Per-ride sharing permission is explicit.
  Private `transport-pickup-photos` objects are separate from identity/recovery documents.
  Owners and authorized transport staff can read through server-scoped routes; the guest
  owner and Front Desk can edit with optimistic version checks. Link issuance is audited,
  uses a 60-second lifetime and no-store responses. Revocation stops future partner links;
  an issued URL can remain valid until expiry and downloaded copies need partner handling.
- **Ride preferences and guest safety (local unreleased).** Photo remains optional; no
  registration/ride gate requires it. A new ride profile starts with the guest account's saved
  name/email and unambiguous guest mobile, editable for another actual passenger. Per-ride
  requests include quiet ride, luggage assistance and cool cabin, luggage count/details and
  notes. Migration `20261105020000_transport_ride_preferences_and_safety.sql` adds these
  fields and attaches them to every prepared leg. Fleet acknowledgment must confirm both
  pickup_profile_accepted and ride_details_accepted. Preferences are requests, not promises.
  Valid ordered callbacks atomically project Fleet's current plate/driver/vehicle and optional
  assignment-bound tracking snapshot. Guest-only `/api/account/transportation/[id]/ride-safety`
  rechecks ownership, active identity/stay/trip and projection authority, excludes raw evidence,
  and returns no-store data. Only HTTPS tracking URLs from HAVEN_FLEET_TRACKING_ORIGINS with
  the current assignment, plate and unexpired timestamp become guest links. The guest tracker refreshes
  every 30 seconds/foreground and hide expired links locally. Track opens Fleet's page;
  Share uses the native share sheet with clipboard fallback. Reassignment replaces old fields;
  completion, cancellation, sharing/local-detail/stay changes clear the projection. Fleet must
  separately revoke already-shared public tokens. Haven hosts no map/GPS service or SOS dispatch.
  Partner instructions: `docs/integrations/FLEET_TEAM_RIDE_SAFETY_INSTRUCTIONS.md`.
- **Fleet adapter (supplied schema received 2026-11-13).**
  `docs/integrations/contracts/fleet-haven-2026-11-06.schema.json` is Fleet's supplied
  local contract; its metadata includes uncommitted partner implementation, not hosted proof.
  Migration `20261113010000_fleet_wire_and_tracking_renewal.sql` persists flat guest fields,
  envelope `round_trip_reference`/lowercase `leg_kind`, and source HAVEN.
  `HAVEN_FLEET_MODE` supports explicit `staging` and `production`. Both require
  `fleet-haven-2026-11-06`, distinct directional credentials and an HTTPS intake.
  Connection defaults to off. Guest-authorized dispatch uses the Fleet delivery
  queue; Front Desk can still prepare older local requests and resolve failed deliveries.
  Wrapped ACKs require a complete versioned HAVEN snapshot and both stored acceptance
  flags. Reference, status and inbox evidence commit atomically. Public callbacks use
  the same complete plain snapshot, dedicated inbound credential and matching
  Idempotency-Key; immutable wire evidence is retained. New PMS callbacks are rejected;
  previously stored identical legacy events can replay. Journey, leg and external revision
  must match the saved create. Changed repeats conflict; stale versions do not regress
  projections. Callbacks store PHP-centavo fare and correction evidence. Front Desk confirmation
  is a separate folio operation. Guests can see the current published status of each leg.
  Photo signing requires external request ID, photo reference/version and current assignment
  UUID, permission and active trip/stay. It returns url/expires_at with a 60-second private
  HTTPS URL. Explicit Front Desk tracking renewal saves a durable command with original
  version/assignment, lease and bounded retries; uncertain retries retain the same event ID.
  Wrapped outcome:renewed must carry a higher version and replaced unexpired tracking URL.
  No automatic renewal runs. Consent, current assignment and stay/trip are rechecked before
  sending. Older responses cannot resurrect completed/cleared rides. Fleet enforces public
  revocation. Fleet supplied its DELETE contract at published commit
  `3cf85b5b193d2953a183fd0656678284646b1abf`. Migration20261113020000 adds durable
  per-leg tracking withdrawals. Guest consent withdrawal queues attempted legs atomically;
  Front Desk can explicitly revoke/retry one leg, including a terminal leg. DELETE keeps
  its saved version through uncertainty and accepts current-snapshot already_revoked.
  Unknown initial versions use authenticated source lookup;409 stops for explicit current-
  version review/confirmation. Retry-After, leases, backoff and an eight-attempt bound apply.
  Withdrawal intent prevents later callbacks/re-consent from restoring public tracking or
  renewing it. No-attempt legs have no remote operation. Disabled/outage delivery stays
  pending for Front Desk follow-up; local save alone does not imply public-token invalidation.
  This does not implement Fleet booking cancellation or general source reconciliation.
  Callback/photo authentication now requires two distinct purpose-specific Haven keys,
  plus a distinct Fleet-issued outbound key; the legacy shared inbound key is ignored.
  Existing projects are used for testing: Haven at https://haven-hotel-management-ten.vercel.app,
  Fleet/base/tracking at https://fleet-transpo.vercel.app. The hosted ledger read on 2026-11-20
  includes the four existing Fleet migrations. Live partner acceptance is pending.
  Lead Programmer is the Haven contact role. Fleet accepted
  Bitwarden Send (separate password-protected text sends,24h,max access1, verified private
  recipients/passwords through another channel). No real credentials/Send exchanged here.
  See `docs/integrations/HAVEN_FLEET_PREPARATION.md` for production configuration.
  Credential provisioning and the coordinated hosted QA ride remain pending.
  See `docs/integrations/HAVEN_FLEET_PREPARATION.md` for the wire and manual QA.
- **Joint-test additions (branch `fleet-joint-test`, migration `20261229010000_fleet_joint_test.sql`, not applied).**
  `PICKED_UP` is accepted as an active status between `IN_TRANSIT` and `COMPLETED`. Before pickup, Fleet may
  move a leg back to `SCHEDULED` (waiting for a replacement driver) or `ASSIGNED`, and later updates keep
  applying; `PICKED_UP → IN_TRANSIT` is allowed because Fleet can switch pickup reporting off. Other backward
  moves still need review. Check-in and checkout no longer hold a leg's updates; changed dates, cancellation
  and no-show still do, except for a completed leg. Optional `driver.phone` stays in the saved evidence and is
  returned only to Front Desk, only for the current assignment. A guest can rate each completed leg once
  (`POST /api/account/transportation/[id]/rating`, table `fleet_ride_ratings`, `lib/fleet-rating.ts`); it is
  sent to Fleet's `/rating` address after the response, retried up to 8 times by the daily reminder run.

### 7.12 Daily Front Desk Operations Report

The centralized reporting surface for Front Desk (§7.9). The shared Download
menu groups each screen's supported output. Reports, operating-day assessment,
the restricted in-house register and room placards offer Print / Save as PDF
through the browser. The guest express pass downloads its PNG. Staff receipt and
folio issuance remains a separate financial-document workflow.

- **Generation.** `lib/front-desk-reports.buildDailyReport(date)` calls a single SQL snapshot
  aggregation over the configured hotel timezone's day window, without API row limits, across reservations
  (created/by-source, arrivals, departures, cancellations + no-shows from audit actions), guest
  requests (opened, escalated, open by department), collections (settled payments, count/total/by
  purpose — front-desk scope only), **room-care turnover** (completed housekeeping tasks: count, by
  type, awaiting inspection, average turnaround minutes — aggregated from the authoritative
  `housekeeping_tasks` table, not a duplicate), rooms, transportation, and manager approvals. The
  default date is the hotel's local today.
- **Submission.** `POST /api/front-desk/reports` supplies the preview's snapshot version to
  `submit_front_desk_daily_snapshot`. SQL builds the snapshot and compares its version in the same
  transaction. Changed totals return 409 and require a refreshed preview; the browser never
  supplies snapshot content. The RPC is front-desk-guarded, future dates refused,
  `front_desk_reports` row with id/timestamps/submitter/status, one **live submission per hotel day**
  via a partial unique index.
- **Downloads and review.** The report's Download menu prints the selected preview or saved
  snapshot. Submit to Manager stores a snapshot for review through the submission route.
- **Review.** The Manager (only) acknowledges or returns a submitted report
  (`review_front_desk_report`, optimistic-`version` guarded; a return requires a note). A returned
  report can be **resubmitted** with `p_supersedes` — the original stays in history, the new
  submission supersedes it (lineage is a self-referencing column). Notifications flow both ways:
  the Manager's bell shows submitted reports, Front Desk's shows returned ones.
- **History.** The operational workspace reads the authorized history index from
  `GET /api/front-desk/reports?view=index` in one response. The server reads ordered
  batches of metadata and projects three frozen figures per version from the
  snapshot JSON. Collections, arrivals and departures supply the 14-day chart.
  The latest submission represents each day unless a preview or another version
  is being inspected. Missing figures stay unavailable. The index omits the full
  snapshots. Workload totals use the complete index.
  Status, report dates and submitting staff filter history before ten-row pagination.
  Needs revision counts the current returned version for a day. Total reports includes
  superseded versions. `?record=<id>` retrieves one saved snapshot for review. Verify
  its version and date against the selected row. The paginated `?page=` API remains
  available. Changing the hotel day invalidates the previous preview and any pending read.
  Snapshots are never updated — immutability comes from RLS-with-no-policies + service-role-only
  writes through the two RPCs (same trust model as `financial_documents`).

**Reports and Executive Reports.** Manager and Owner open Performance with Trends
and can switch to Daily operations. Seven measures share a daily or weekly chart,
day and week details, breakdowns and exports. The analytical view retains its dates, measure and
filters when opening saved daily reports or Forecast Accuracy. The selected day opens
the latest indexed version by ID with version and date verification.
Only Manager reviews submitted daily snapshots. Owner can read the same saved history. Front
Desk retains preview, submit, and resubmission. Accounting retains its financial workspace.

`GET /api/staff/analytical-report` returns a completed hotel-date range of up to 90 days
and daily values for an equal preceding period. Weekly groups start at each period's
first day and include a final partial group. Ratios use summed inputs within each
interval. Property booked occupancy, ADR and RevPAR are operational
room-accrual measures based on immutable night audits and dated serviceable room supply.
Their range totals require complete inputs. The report shows Phase 1 recorded occupancy as a
separate daily series. Settled payments and refunds are grouped by operating posting date,
falling back to local settlement date for older payments. Room type and source filters apply
to reservations and contracted room accrual by type. Historical capacity by room type is
unavailable, and the breakdown identifies the current reservation type as its grouping basis.
Service measures use traceable checkout-task and guest-request timestamps. Checkout
turnaround follows the linked reservation even when checkout predates the period.
The report shows repeated maintenance groups and links to saved occupancy forecast
evaluation for the same period. CSV and print include both periods and the applied booking filters.
A failed refresh labels the last loaded analytical report and disables export.
An authorization denial clears the analytical snapshot.

**Hotel Command Center.** Manager and Owner open the same read-only operating overview
via `GET /api/staff/command-center`. It shows live occupancy of serviceable rooms, current
arrivals and departures, room readiness, workload, transport, stock, and forecast alerts.
Management approval counts follow the actor's authority level. The financial projection uses
the existing operating-day summary and labels its date when the operating day differs from the
calendar. Queue cards route to the role's permitted module. The overview distinguishes failed
reads from actual zero counts, with local disclosure for partial data.
**Manager home · Haven Brief (2R, local).** A single refresh updates the command
center, Manager's restricted Today agenda and week ahead independently. Failed
reads retain a labelled last successful snapshot if available. Only the agenda
also refreshes every two minutes. Owner retains the separate executive layout.
The four workload cards link to the corresponding Room Rack and reservation views.
Manager priorities count affected areas. Each area shows its own workload. Inventory
uses the full shortage count before trimming the sample to three items and reports
missing estimates. Saved high-occupancy alerts require an estimated prediction.
Today's operations uses `GET /api/front-desk/today` to group flags and notes per stay,
separate due and overdue departures, open individual transfer legs and compare readiness
by room type. It falls back to the command center's limited booking preview. Individual
balances and desk payment actions stay off the Manager agenda. The operating-day snapshot
links to the internal night audit.
The Brief highlights a priority alongside the interactive week. Timeline
uses the hotel-day agenda, falling back to the limited room board when the
agenda is missing or from a different date. The Owner timeline uses only the
Owner board projection and opens read-only queues.

**Manager week ahead.** The seven-night planner uses
`GET /api/manager/outlook` (Manager only; every other role gets 403; errors return a short 503)
via `lib/manager-outlook.ts`. No migration; read only.
- Next 7 nights: booked occupancy per night (a fact, from the occupancy forecast's known nights)
  as a line, plus the pickup forecast as a dashed line only when the model has enough history.
  Table view included. Links to the Occupancy forecast tab.
- Cleaning vs staff on duty: expected cleaning hours per day from the housekeeping workload
  forecast (measured durations; hours stay "unknown" without at least 5 timed cleanings per type)
  against scheduled housekeeping hours from `staff_roster` (department housekeeping, status
  scheduled, clipped to the Manila hotel day). Each day reads Covered, Tight (85% or more of the
  scheduled hours), Short, No shifts, Hours unknown or No cleaning. Choosing a date
  updates both occupancy and housekeeping. The inline table compares scheduled cover
  across the week. Open handover goes to Operational Handover.
- Recent guest reviews: the 5 newest `stay_reviews` with masked names (`maskGuestName`), and the
  average rating for the last 30 days. Ratings of 2 or less have a Low rating label. Comments expand inline.
This replaces the earlier gap where the Manager home had no 7-day occupancy series.

**Owner home · Haven Executive (2S, local).** The Owner / Super Admin overview uses
`components/owner/owner-command-center.tsx` with a single Refresh for the staff command
center and Owner performance requests. Each keeps its last successful result on failure.
Only escalations requiring Owner authorization count as decisions. Operational watch
separates critical maintenance, current low stock with reorder points and saved occupancy
risks. Bookings alone cannot establish that forecast risk is clear. Department rows show
workload, overdue or critical counts when available, and update times. Financial position
uses the existing read-only audit preview. The overview does not execute department work.

**Owner exceptions · Owner decisions (2U, local).** The Owner data route reads
all Owner-scoped requests in stable pages, including recorded policy, proposed
changes and the related display names. The exceptions section returns items,
hotel timezone and snapshot timestamp. The shared Brief presents one case, its
referral reason and permitted actions. Its full queue pages the filtered
snapshot. Critical is a subset of pending. Awaiting execution is a subset of
history. Date filters use hotel-local escalation or review dates respectively.

The Owner uses the existing versioned review endpoint for one request at a
time. Approval can record guest coordination or create a pending refund
request. The one thing carried out here is an approved guest compensation credit: every credit that is
approved and waiting is listed under Awaiting execution, also one approved by a Manager, and the Owner can
apply it to the bill. The screen exposes no payment, refund or room execution controls.
Failed refreshes keep the prior snapshot read-only. A changed or uncertain
decision requires a refresh before retrying. Loss of access clears the data.

**Owner operations and departments · Haven Oversight (2T, local).** Executive Operations
and Departments share a read-only review surface. The Owner guard runs before either
section loads. The section loader reads active queues and the room-board window, and
only Departments requests the pending approval and accounting summaries. The existing
Hotel Operations panel remains accessible under the operations overview.

Both sections open in Floor map and switch to Watch. A link to a specific
review queue opens Watch at that scope. Floor groupings come from linked
room records. Missing floors stay unassigned. Departments groups the open
work by room and floor, with each room listed once and all linked items
available in details. Following a linked item keeps a path back to its room.

- The command center and Oversight use `lib/operating-workload.ts` for serviceable
  capacity, active statuses, critical severity or urgent priority and explicit request
  deadlines. Turnover age applies to open room care. A guest request falls back to
  elapsed time only when no due time was recorded.
- `countOpenRequests` there is the one rule for open guest requests on the command center, the
  Manager dashboard and the menu badges: everything a guest sent together (`batch_id`) is one request, and
  the command center also names the number of items. The Guest Requests page uses the same grouping
  and the same late limit (due time, else the policy's `guest_request_overdue_minutes`). Oversight lists
  single items and says so.
- The Rooms page counts and room badges use the same board state (`roomBoardStates` in `lib/room-rack.ts`, sent as
  `board_state`), so its "Ready to assign" equals "Rooms ready" on every dashboard. A stored `available` status alone is not ready.
  A room sent back for cleaning (`reclean_required`) counts as needing cleaning. It is out of service only when Maintenance also blocks it.
- "Awaiting inspection" counts completed tasks whose inspection is pending, the rule of the Tasks page. Rooms a guest still
  holds are named beside the count, because `housekeeping_inspect_task` refuses them until the room is vacant.
- A room pre-assigned to a guest who arrives 7 or more days from now still counts as ready (`HOLD_DAYS` in
  `lib/room-rack.ts`), so the Dashboard, Bookings and Room Management agree. The assignment checks still protect the later stay.
- A blocked room counts once. Orders remain distinct. Room impact groups by active
  room ID with a room-number fallback for orders and tasks without an ID. Stays use
  assigned IDs, and requests link through checked-in stays. No guest identity is needed.
- The review queue searches and pages the complete matching set. Refresh is manual
  with a hotel-local timestamp. A failed refresh retains the last successful snapshot
  with a warning. The Owner decision queue remains separate from operational work.

**Owner business performance.** Data comes from `GET /api/owner/performance` (Owner only; every other role gets 403;
errors return a short 503) via `lib/analytics/performance-data.ts` and the pure
`lib/analytics/performance.ts`. No migration; it reads `reservations` and `rooms` with the
service-role client.
- Room revenue per night uses the agreed nightly price (`agreedNightPrice` in
  `lib/analytics/revenue.ts`, shared with the Revenue Forecast), else the stay total spread
  evenly; it includes VAT and service charge. Nights up to tonight count confirmed, checked-in
  and checked-out stays; future nights count confirmed and checked-in only.
- KPI cards (occupancy, ADR, RevPAR, room revenue) for Tonight or This month, with change chips
  vs the same night last week / last month / last year, or the same days last month / last year.
  Rooms in service = rooms not administratively inactive. Periods before the first booking show
  "No data" (not enough history), never zero.
- Revenue trend (last 30 or 90 nights, ending last night) against the period before, with a
  shared selected date in Trend and Calendar and an accessible nightly table. Earlier
  nights without history leave gaps and partial periods show recorded night counts.
  Next 30 nights on the books (links to the Revenue Forecast tab); booking sources
  by revenue share for bookings made in the period (cancelled and pending left out; a missing
  source shows as "Not recorded"; OTA sources are not recorded today); cancellation and
  no-show rates for bookings due to arrive in the period vs the period before (links to the
  Occupancy tab, where the cancellation forecast card lives).
- Operations today shows current room occupancy among serviceable rooms, arrivals and
  departures remaining, and ready rooms. Booked occupancy uses active room nights.


### 7.13 Innovation layer — Predictive Analytics, Gemini AI assistance, QR operations

The capstone innovation layer. Full architecture and defense narrative:
`docs/innovation-architecture.md`. One data flow, three cooperating pieces:

```
hotel operational data → lib/analytics (HAVEN's own forecasts — the ONLY predictor)
  → structured predictions (FACT / PREDICTION labeled, data-quality graded)
  → Gemini (explanation, summary, recommendation — advisory, read-only, server-side)
  → authorized human (every decision and operation stays with HAVEN's existing workflows)
```

**Weekly Plan** (2026-12-26, merged, not deployed). The first view of Predictive Analytics joins the four forecasts into steps for the next seven days (`lib/analytics/week-plan.ts`):
a night with too many bookings, the busiest and quietest night, the most cleaning, supplies to order and repeat repairs. Fixed rules, no AI. Each step opens the view it comes from. "What changed" compares each night with the newest
forecast saved before today and counts the bookings made since then. A role gets steps only from forecasts it may read (`lib/analytics/role-insights.ts`, also used by `/api/analytics/insights`). Holidays, the
quietest night and the advice to order or add people are for the Manager and Owner. The System Administrator has no plan.

**Predictive analytics engine** (`lib/analytics/`, pure functions over plain arrays — dual-mode and
unit-testable). Four operational forecasts plus one governed pricing recommendation model:
**occupancy** (tonight and seven future dates; booked room counts from confirmed and checked-in
reservations, plus net pickup from historically saved booking counts and verified occupied nights
at the same lead time). Since `occupancy-v4` (branch `predictive-improvements`) Friday and Saturday learn from past Fridays and Saturdays,
and the other nights from each other, once 8 nights of that kind exist; before that all nights are pooled and the quality is limited.
The Data quality note says which nights were used. At least five pairs are required. Occupancy uses administratively active
rooms. Current sellable capacity accounts for maintenance blocks and is shown separately;
**housekeeping workload** (today's open work and expected additional jobs, with linked turnover
tasks deduplicated. Cleaning and guest-request labor is estimated by task type where timed
history supports each required category);
**inventory demand** (three full Manila dates, based on recorded usage within eligible closed
days. The forecast, projected shortage and reorder quantity retain the ledger's two-decimal
precision. Gaps stay unrecorded and stock at the reorder threshold is visible independently.
Since 2026-12-19 (branch `task-22-supplies-guests`, model `inventory-v5`) the forecast follows
guests: use per guest-night on the recorded days × guests already booked for the next 3 nights
(party size from `reservations.guests`, a missing size counts as one; past nights include
checked-out stays). An item whose recorded days covered fewer than 10 guest-nights keeps the
plain daily average, and the view says which basis each item uses. The Inventory view adds one
plain sentence comparing guests booked with the usual guests per night. The Manager home
"stock shortage forecast" count still uses the plain daily average);
**maintenance recurring-issue risk** (90-day history with cancelled orders removed, trend
compared across two completed 30-day periods, and named equipment when the order matches one
registered asset in the same room). `runner.ts` orchestrates the four,
persists snapshots to `analytics_model_runs` + `analytics_predictions` through the atomic
`persist_analytics_generation` RPC (serialized cooldown claim; failed prediction writes roll
back the generation and retain a failed-attempt record). Snapshots generate daily via a
Vercel cron (`vercel.json` → `/api/analytics/generate`, 02:35 Manila) or on-demand by an
authorized Manager (rate-limited ≥1 h between runs). `/api/analytics/insights` computes the outlook
from operational inputs and returns the latest saved snapshot timestamp separately.
Manager dashboard → **Predictive Analytics** has six dedicated views, plus Seasonal Outlook
and Forecast Accuracy. Occupancy, housekeeping, inventory and rates show previews of saved
accuracy comparisons where applicable. Pricing uses each room type's own occupancy (hotel-wide only for a type with no active rooms). A Manager can select stay dates and edit rates
within their bounds before submitting a pending proposal for Owner/Admin review. Maintenance
shows recurring patterns using recorded incident counts, priority and suggested actions.
The Occupancy Forecast chart includes up to 14 closed hotel nights from saved evaluation
evidence and the existing seven-day forward outlook. Inventory charts recorded daily usage
and the daily mean underlying its three-day forecast. The maintenance trend uses weekly
recorded work-order counts for flagged rooms and equipment. A compact forecast selector
supports smaller desktop workspaces. Managers also switch views from the sidebar, which lists only the views their
role may open. The Owner's sidebar has no such list, so the view tabs stay visible there.

**Compact screens (2026-12-23, branch `predictive-improvements`).** One title, one row of short tabs and one line of figures per view.
Repeated figures were removed and the long tables ("Daily cleaning breakdown", "Inventory forecast by item", "Demand by room type",
"Reviewed rate outcomes") open on request. Controls are 36px with a mouse and 44px on phones and touch screens. The "How to read
this" panels are no longer shown.

**Forecast Accuracy** (`/api/analytics/evaluation`, Manager/Owner/Admin API; Admin's only Predictive Analytics view)
compares saved predictions with recorded actuals and an issuance-time benchmark. Occupancy and
housekeeping compare the first saved forecast at 1, 3 or 7 days before each target date. Inventory uses
the next three full hotel dates, per item and unit. Atomic generation stores previous-day actuals
in model-run parameters and the baseline in prediction metadata using existing JSON fields.
Each new batch can fill recent missing actuals when the operational evidence is still available.
The earliest valid saved actual takes precedence.
Occupancy actuals use recorded presence at Manila midnight and the active room count captured on
the target date. Housekeeping actuals sum elapsed time for completed checkout cleans, stayover
cleans, and guest-request tasks. The baseline averages seven prior recorded closed dates, scaled
to three days for inventory. MAE uses identical matched rows for the model and baseline. MAPE
excludes zero actuals. The UI shows which forecast was closer and each method’s average
error. Technical scores, input history, data quality, exclusions, and a CSV remain available.
Head-to-head scores require seven rows with both forecasts and a verified actual. The model-actual
count is available separately. Legacy pre-evaluation snapshots lack the required evidence, and
legacy inventory zeros without a recorded basis are unavailable for scoring.

**Forecast check on past nights** (D-043, migration `20261213060000_analytics_backtests`, applied to the
hosted database on 13 December 2026). `lib/analytics/backtest.ts` runs the occupancy forecast again for each of the last 90
closed nights using only bookings known before each issue day began, then compares it with recorded
occupancy. Bookings are dated from their first verified deposit, or creation without one. A cancelled
or no-show booking counts until its audit-log date, and only when that entry shows it had been confirmed.
Nights before the hotel's first recorded arrival are left out. Limits: it uses today's active room count and
each booking's latest dates, so earlier room changes and date amendments are not rebuilt. It reports MAE in
occupancy points, MAPE (zero-occupancy nights excluded) and bias for 1–7, 1, 2–3, 4–7, 8–30, 31–60 and 61–90 days ahead, plus the seven-day-average
error, and needs 14 different nights. The daily job saves it through `save_analytics_backtest` (service role
only) after the forecast is saved; a failure leaves the forecast in place and returns `backtestSaved: false`.
`GET /api/analytics/backtest` (Manager/Owner) feeds the **Forecast accuracy** card in the Occupancy
Forecast view. Saved-forecast comparisons stay in the Forecast Accuracy view.
`scripts/sample-history.mjs` creates invented bookings for a local demo or test database. It refuses any host other
than this computer and any database name without demo, sample or test.

**30, 60 and 90-day outlook** (D-044, no migration of its own). `lib/analytics/long-range.ts`
(`occupancy-range-v2`) starts from current bookings and adds the mean change that similar nights had from
the same distance over the past 84 nights. Friday and Saturday are one group, the other days another, and
distances within three days are pooled. A group needs 8 nights. When at least three quarters of last year's matching 84 nights and
all 7 nights around the matching date are recorded, the change is scaled by last year's ratio, limited to
0.75–1.35. The range covers the 10th to 90th percentile of past changes and never narrows with distance. Nights
1–7 keep the standard forecast; 8–30 are labelled less certain and 31–90 a rough guide. Holidays and
cancellations are covered below. `GET /api/analytics/long-range?days=7|30|60|90` (Manager/Owner) works it out on
request from booking history, so the daily job does not save it. The daily accuracy check scores it, including the
share of nights inside the range. The AI explanation stays limited to the first seven days.

**Holidays and events** (D-045, migration `20261213070000_hotel_events`, applied to the hosted database on 15 December 2026).
`hotel_events` holds a name, type (national holiday, long weekend, local event), first and last day, an official-date
flag and a note. It is seeded with the 2026 and 2027 dates in Proclamations 1006, 1427, 1189 and 1264. The two Eid dates for 2027
are estimates marked to confirm. Managers and the Owner edit it in the Occupancy Forecast view through
`/api/analytics/events`, `save_hotel_event` and `delete_hotel_event`; each change is in `audit_logs`. The service role can only
read the table. Events are marked on the chart, the nightly table and the selected night.
`lib/analytics/events.ts` compares each past event night, and the night before it, with ordinary nights of the same
group in the 8 weeks before. The average extra rooms are added to a coming official event only after 8 such past nights
from 3 different events. Public holidays and long weekends learn together; local events learn alone. Otherwise the screen says demand
may be higher and the estimate does not change. Unofficial dates never change it. On an adjusted night, last year's ratio comes
from the weeks on either side, so the holiday is counted once. The first seven nights get the same adjustment.
If the table cannot be read, forecasts run without events.

**Cancellations and no-shows** (D-045). `lib/analytics/arrivals.ts` works out the share of held room-nights that did
not stay, from booking history, by distance and by Friday–Saturday or other nights. A rate needs 8 nights and an average of 20 held
room-nights. It gives "booked 12, expected to arrive about 11" with a range covering about 8 in 10 nights. Nights 8–90 take this share off the bookings
held now and add new bookings separately. Nights 1–7 use a net change that already contains cancellations, so
the share is shown but not applied again. Without enough history the estimate keeps the net change. Figures are hotel-wide:
no guest is scored, and a full night only gets a note that a room may open. HAVEN does not overbook.

**Revenue Forecast** (`/api/analytics/revenue`, Manager/Owner; D-045). `lib/analytics/revenue.ts` (`room-revenue-v1`) covers the next 7, 30, 60
and 90 nights. Booked nights use the frozen `nightly_rates`, then the stay total divided by its nights, then the current rate. The
expected amount keeps the bookings likely to stay at their agreed price and prices the other expected rooms at the active rate plans, averaged by
active rooms per type. Amounts include VAT and service charge, as rates do; no tax is calculated. Extra charges, refunds
and kept deposits are left out. The range adds each night's low and high, so it is wide. ADR divides by rooms sold and RevPAR by
serviceable rooms. A period shows bookings only unless every night has an estimate. The forecast is not saved.
Its accuracy is: `lib/analytics/revenue-backtest.ts` repeats it for past 7, 30, 60 and 90-night periods with only the bookings known then and compares it with
the agreed prices of the stays that happened. It needs 14 comparisons, is saved with the daily check (inside `scores`, no migration) and shows as
**Revenue accuracy**. Limits: base rates have no history, so today's are used, and the periods overlap.

**Past rate changes** (branch `predictive-improvements`). `lib/analytics/price-changes.ts` compares each approved predictive rate of the last 180 days with at least 8
similar nights of the same room type that kept their price (same kind of night, similar bookings when the rate was approved, no event). After 8 measured raises or cuts
that earned under 95% of the similar nights, `dynamic-pricing-v4` halves that kind of suggestion. It never enlarges one. The rates view shows
the result under "Did past rate changes help?". It is a comparison, not proof of cause.

**Explain with Gemini** covers all eight views for the Manager and Owner. The server gives Gemini only that view's figures, including holidays and past accuracy, and
`lib/ai/number-check.ts` rejects an answer with a number that is not in them. It retries once, then shows no explanation.

**Seasonal Occupancy** (`/api/analytics/seasonal-occupancy`, Manager/Owner API, Manager and Owner
workspace) adds planning by month or exact calendar date. The reference year defaults to the prior
year and can be changed. The reference matches either the same calendar date or the nearest
matching weekday in the chosen year, using recorded occupancy from closed-day evidence.
Night-audit booked occupancy appears separately where available. The estimate applies the old rate to today's active room
capacity and uses current booked rooms as its lower bound. Closed target dates display recorded
actuals alongside the reference. A month can show partial daily estimates. A whole-period figure
requires a usable value for every target date. Same-date matching leaves February 29 unmatched in a non-leap reference year. Cold-start bookings remain visible while daily analytics runs build historical coverage.
Seasonal estimates refresh with bookings. Forecast Accuracy scores the saved
short-term forecasts separately.

**Predictive Analytics access** (`lib/analytics/access.ts` — the single role map for views and actions, approved 2026-12-08).
Views: Occupancy (Manager, Owner, Front Desk — next seven nights only, no closed-night history);
Demand & Rate (Manager, Owner); Revenue (Manager, Owner); Housekeeping Workload (Manager, Owner, Housekeeping); Inventory
Consumption (Manager, Owner, Front Desk, Housekeeping, Maintenance); Recurring Maintenance Risk
(Manager, Owner, Maintenance); Seasonal Outlook (Manager, Owner); Forecast Accuracy (Manager, Owner,
Admin). Accounting and guests have no view. `/api/analytics/insights` returns every section in the same
shape, but a section the caller may not read is computed from empty inputs, so no figure from withheld
data is sent. Actions: only a Manager refreshes the shared snapshot (the daily cron is unchanged) or
proposes nightly rates; only the Owner approves predictive rate proposals. Admin keeps no rate authority over
predictive proposals at the route. Non-predictive room-rate plans keep the Owner/Admin rule.
The database RPC `admin_review_room_rate_plan` (migration `20261208010000_predictive_rate_review_owner_only.sql`,
applied to production 2026-12-08) rejects predictive proposals from anyone but the Owner
(`OWNER_AUTHORITY_REQUIRED`). Other rate plans keep Owner/Admin. The migration ledger does not yet record this file. Owner and Admin reach the module through their own dashboards (Owner: Predictive
Analytics; Admin: the Forecast Accuracy tab in System Health). Front Desk, Housekeeping and Maintenance reach it from the
staff sidebar. "Explain with Gemini" buttons appear only to Manager and Owner in this module; the
`/api/ai/explain` gate (`AI_ROLES`) still admits Admin, but Admin's module view has no explain button.

**Gemini AI assistance** (`lib/ai/`, server-side only, `@google/genai` 2.21.0). `gemini-client.ts`
is the single source of truth for the models: the main one (`GEMINI_MODEL_DEFAULT = "gemini-3.6-flash"`,
overridable with server-side `GEMINI_MODEL`; never `NEXT_PUBLIC_`) and the quick one (`gemini-3.5-flash-lite`, override
`GEMINI_FAST_MODEL`). Ask HAVEN uses the quick model first and starts again on the main one when it is slow, overloaded or used up.
The other features do the reverse. It
returns a discriminated `AiResult` and **never throws** — a Gemini outage (unconfigured,
unavailable, rate-limited, timeout, invalid, tool_context) only disables AI explanations; every HAVEN operation
keeps working (Ask HAVEN UI: "HAVEN AI couldn't complete that request right now. Please try again.";
other surfaces: "AI assistance is temporarily unavailable…"). Failure reasons map to sanitized
server-side categories (`AI_TOOL_CONTEXT_ERROR` for tool-context/signature problems); raw provider
bodies, signatures, and keys never reach the browser or the logs. Access is Manager/Owner/Admin
only, except Ask HAVEN, which every staff role may use with its own tools (`guardAiSession`, enforced server-side
before any data is fetched). Four features:
**daily brief** (`/api/ai/brief` — Gemini narrates the analytics output into summary, priority
actions, warnings and forecast notes; cached per hotel day, refresh rate-limited),
**Ask HAVEN**
(`/api/ai/ask` — tool-calling loop over an explicit read-only tool registry in `lib/ai/tools.ts`;
**no generic SQL tool**; each tool returns aggregated PII-minimized payloads — "3 arrivals
require accessibility preparation", never names/rooms; the loop preserves Gemini's full returned
model content — including Gemini 3 thought signatures — verbatim in history and fails safe with
`AI_TOOL_CONTEXT_ERROR` instead of reconstructing unsigned function calls when that content is
unrecoverable; `functionCalls` is used only to decide which tools to execute, and call ids are
echoed so parallel responses match their calls; the final answer is normalized server-side
(`normalizeAiAnswer` — context-aware unescaping of Markdown-syntax escapes and whitespace
entities only, assistant answers only) and rendered by a zero-dependency safe subset renderer
(`AiMarkdown`: ##/### headings, bullets, ordered lists, bold/italic/inline code, rules —
no raw HTML, no `dangerouslySetInnerHTML`; user questions stay plain text), **Explain with AI** (`/api/ai/explain` —
server rebuilds the forecast and its contributing factors; Gemini explains, never recomputes; the
client never supplies numbers), and **AI-assisted report summary** (`/api/ai/report-summary` —
summarizes `buildDailyReport` output; the original report data stays authoritative and untouched).
Every Gemini response is schema-guided **and** zod-validated before it reaches the UI, and every
interaction writes an `ai_interactions` audit row (user, role, feature, tool calls, status, model,
latency — no prompt/response bodies stored) which also serves as the durable rate-limit counter.
Every AI surface carries the disclosure line: *"AI-generated operational guidance. Verify important
decisions using authoritative HAVEN records."* Gemini never predicts, computes forecasts, or
executes any operation. 

**One HAVEN AI per role (2026-12-24).** Every staff role asks
HAVEN AI from a bar in the header (`components/ai/ask-bar.tsx`), so one assistant covers all of that role's
pages from any page. It replaces the header search button and the side drawer; the sidebar
search and Ctrl K stay.
- **Brief, Guide and Pulse (2026-12-30).** Brief leads with the most important shift item.
  Shift activity includes reminders that can be restored. Guide shows role-specific tasks,
  existing pages and review steps. Front Desk reviews an edited booking before confirming.
  Pulse reads one chart on demand via `GET /api/ai/pulse?chart=…`. The staff guard, role
  chart list and source tool's access check all apply. It returns just the graph and read time
  with private, no-store caching. No AI call is required. Chart choices follow forecast access
  for occupancy, cleaning and supplies. Income is Owner only. Admin sees aggregate integration
  message counts by delivery status.
- **Your list.** `GET /api/ai/attention` returns what needs this person today (`lib/ai/attention.ts`): cash shifts
  that do not match, rates and offers to decide, approvals, rooms not ready, late requests, repairs, cleaning and
  low supplies. The other roles have their own rules in `lib/ai/attention-staff.ts`. Front Desk: rooms to replace, late
  checkouts, guest alerts, arrivals without a ready room, rides, requests to review, balances, the cash shift. Housekeeping:
  own rooms with a guest today, rooms sent back, guest requests, rooms nobody has taken. Maintenance: repairs that affect
  guests today, urgent unclaimed repairs, own repairs, late equipment checks. Admin: stopped messages, accounts that need
  recovery, a failed forecast update, failed sign-ins. Guest names stay in the detail lines, which never go to Gemini. Fixed rules and a fixed order, no AI call. An item leaves only when its record changes. There is
  no "mark as done". Records that failed are named, never shown as clear.
- The list is read again after any saved change (`haven:saved`, sent by `fetchPublic`), on another page and when the person comes back to the
  window. The summary and the conversation close when the page changes, and a list that loads after the person moved on
  only shows the red dot.
- The summary opens once for each sign-in. Opened items turn lighter and stay. "Remind me later" hides an item
  for 3 hours on that device only.
- **Questions.** Each tool in `lib/ai/tools.ts` has an `allow(role)` rule that reuses the page's own access rule.
  The model is given only that role's tools, and running a tool checks the role again. Business results and system
  connections are Owner tools (Admin also has connections), staff workload is a Manager tool. `getFrontDeskDay`,
  `getMyCleaningWork`, `getMyRepairs` and `getAccountSummary` each belong to one role. Tools send totals without guest or staff names.
- Answers are in English, start with the main point, and show the records read, the time, and the page to open.
- **Steps to confirm (2026-12-24).** Under an item or an answer, HAVEN AI can show a button for a
  step this person may take (`lib/ai/actions.ts`). Housekeeping: take or start a room, start or finish an own request. Maintenance: claim, start
  or close a repair. Front Desk: approve or decline a guest request, start or finish an own one. Owner: approve or decline a room rate.
  Manager and Admin get page buttons only. The person reads what will change and confirms, then the browser calls the
  same route as the button on the real page, so its role, status and audit rules decide. The AI never sends anything. It only picks from
  the labels that `lib/ai/offers.ts` gives it, never a record id, and at most 3.
- **Problem reports.** Front Desk, Housekeeping and Maintenance can describe a problem in a room. HAVEN AI drafts a report
  that the person edits and sends. One idempotency key per draft, so a second press makes no second report.
  HAVEN shows the automatic priority, reason and any room hold before submission.
- Check-in, checkout, payments, refunds and Manager approvals stay on their own pages.
- **It is a chat (merged 2026-12-24, not deployed).** HAVEN AI answers in a card on the left, the person has a bubble on the right, and the text box is under the
  conversation. The header field moves there when it opens. Answers use `HAVEN_CHAT_PROMPT`: short sentences without headings or labels.
  Answers from Gemini carry a small "AI" label. Replies to a list item are fixed text with live records, so they have none.
  The first message (`FirstMessage`) is also the login pop-up: the count and the 3 most urgent items in one list, then "See more".
- **Speaking (2026-12-25).** The mic beside the send button uses the browser's own speech recognition (`components/ai/use-dictation.ts`), in Tagalog or
  English. It needs no key and makes no Gemini call. It listens until the person stops it, or after 2 minutes without words. Unsure words are grey until they are final. The words go in the text box, and the person always sends them. HAVEN never gets or keeps the sound,
  but the browser may send it to Google or Apple. Browsers without it, such as Firefox, show no mic. `Permissions-Policy` allows the microphone for HAVEN's own pages only.
- **Emergencies (2026-12-25).** `isEmergency` (`lib/ai/emergency.ts`) finds words about a person in danger, a fire or a weapon, in English and
  Tagalog. The person gets a fixed reply at once: call 911 and tell the Manager. It needs no AI and has no limit, and it never drafts a repair report.
- **One room, and unfinished rates (2026-12-26).** `getRoomStatus` (Owner, Manager, Front Desk) lists each room with its guest, cleaning and repair state. A room counts as occupied
  only when a stay is checked in. A waiting rate of zero, or for a room type that is not published, says "Review" and has no approve button there. On a phone the login message is one line that moves the page down.
- **Rooms that can be given now (2026-12-26).** `getRoomStatus` also says `canGiveToAGuestNow`, from `whyRoomNotReady` (`lib/room-readiness.ts`): active, clean, available, not blocked by a repair and not kept
  for a booking tonight. `getRoomTypes` (Owner, Manager) lists every room type by its exact name, with its standard rate, published state, active rooms and waiting rates. `getForecastUpdate` (Admin) opens System Health.
- **Booking by chat (2026-12-26, Front Desk).** "Book Juan Dela Cruz in room 203 tomorrow, 2 nights" opens a card in the conversation (`components/ai/booking-card.tsx`). `readBooking` (`lib/ai/booking-words.ts`) reads the
  message with fixed rules on the device, in English or Tagalog, so the guest's name never goes to Gemini, now or as an earlier message. Without dates it means one night from today, for one guest. The card finds the saved guest or asks for
  the email and phone of a new one, checks the room (`GET /api/front-desk/booking-room`) and shows the total. Nothing is saved before **Confirm booking**, which uses the same routes as New booking and then assigns the room. A room that is
  not ready is refused with up to three ready rooms of its type, or the room can be chosen later. A lost answer is looked up by its request ID, never sent twice. Payment, ID and check-in stay in Bookings. Other roles are told to ask Front Desk.
- **Steps for a guest in a room (2026-12-26, Front Desk).** The chat tool `offerStayStep` finds the stay by room number (`lib/ai/stay-step.ts`) and shows a filled card (`components/ai/stay-card.tsx`). Extending a stay, moving to another ready room of the
  same type and adding a guest request are confirmed in the card, through the same routes and rules as Bookings. The card shows the price of the added nights before Confirm. Check-in, checkout and payment only get a button that opens their own screen, because
  they need an ID or handle money. The guest's name goes to the card and never to Gemini. An unclear save is never sent again blindly.
- **Finishing a room and inspections (2026-12-26).** Housekeeping can finish a started cleaning task from the chat or the list. In HAVEN AI, staff check each item in the room checklist (`lib/room-checklist.ts`) before confirming completion without damage. The Manager can pass
  a room or send it back with a reason. Rooms with a guest or a serious repair are not offered.
- **Graphs in the chat (2026-12-26).** `showGraph` draws room income (Owner), how full the next 7 nights are, rooms to clean each day, or supplies left beside the next 3 days (`lib/ai/graph.ts`, `components/ai/graph-card.tsx`). HAVEN draws them from the record
  it just read, and whoever may read that record may see its graph. The occupancy graph and its explanation use tonight and the following six nights. The shared forecast keeps its eighth row for the seven-day lead. Gemini only picks the graph and writes a sentence. A night without a forecast shows its bookings only.
- **Rules and prices (2026-12-25).** `getHotelRules` (every role) reads the saved hotel policy and the published breakfast offers. `getRoomPrices`
  (Owner, Manager, Front Desk) gives the price per night for 7 nights by the booking page's rules. A failed read is an error, never a default rule.
- **Answers that are never shown.** A clock time that is in no record (`unknownTimes`), the name of a tool, or an answer without words is treated
  like a made-up room below. A dollar sign before an amount becomes a peso sign.
- **No made-up rooms.** `unknownRooms` (`lib/ai/answer-format.ts`) finds a room number that is in no record and that nobody typed. The model
  gets one more try, and such an answer is never shown.

- **Plan, outlook and shift catch-up (2026-12-26, merged, not deployed).** New tools in `lib/ai/outlook-records.ts`: `getWeekPlan` (every role with a forecast), `getLongOutlook`
  (90 nights with holidays) and `getLastYearComparison` (Owner and Manager), and `getRecentActivity` (last 12 hours, only the kinds of records the role may open, no written text). The question also carries the page on screen,
  and a name that is not one of the person's pages is ignored. After an answer the suggested questions follow from what it read (`FOLLOW_UPS` in `lib/ai/ask.ts`, no extra AI call). Any page can open the chat with a question
  through `askHavenAi`. `unknownFigures` treats a percentage or peso amount that is in no record like a made-up room.

**HAVEN AI page (3P, 2026-12-23), Manager only.** On the branch above it leaves the menu and stays for saved links. `components/haven-ai/haven-ai.tsx` shows the item to
act on first, then figures by day, AI suggestions, and Ask in a dialog.
- Figures come from `/api/staff/command-center` and `/api/analytics/insights`, so they show without AI.
  Rules are in `lib/ai/hotel-figures.ts`. The first item follows a fixed order, never an AI choice.
- A failed read shows "Could not be checked" and thin history shows "No forecast yet", never 0. Each
  figure opens its rule, source and read time. Buttons show only for sections the role can open.
- Suggestions show when they were written. A failed rewrite keeps the old ones.
- Ask accepts 8 earlier turns (questions 600 characters, answers 2,400) and sends the newest that fit
  in 6,000. It returns `failedToolCalls` and `readAt`, and the answer names records it could not read.
- `openRepairCount()` is the one open-repairs count for the brief and Ask.

**Role-aware module AI (local, migration pending):** `POST /api/ai/module/[module]`
is a provisional implementation of seven read-only module summaries. The user
clarified on 2026-11-22 that the capstone direction is **one Gemini assistant
available across all authorized hotel-management modules**. It supports both
general questions and module-context help: for example, a Bookings process
guide for Front Desk and a custody/claim checklist in Lost & Found. Neither
example defines the AI's overall scope. Each module needs a named purpose,
source-linked facts, and a next step that leaves decisions and operations with
authorized staff. The seven-staff-account analysis is
`docs/ai-placement-by-account.md`. Its 94 mapped staff account/module examples
informed a right-edge drawer. Staff use the header bar instead, and the drawer's code was removed on 2026-12-25.
Its routes and the background worker remain; no page calls the routes.
`GET /api/ai/placement` validates the
signed-in role and module, then returns the module purpose, supported
role-scoped aggregate HAVEN facts, and any saved recommendation. It compares a
stable fact fingerprint, prompt version, and expiry before labeling guidance
current; changed guidance is stale, and a missing safe source or failed read is
unavailable. The GET makes no Gemini call. `POST /api/ai/placement` handles deliberate
Ask submissions through Gemini with scope checks, an existing Ask rate limit
and audit path, and server validation of cited fact IDs and numbers. It cannot
change a hotel record. Some placements have no aggregate fact source yet and
show unavailability explicitly. `/prototypes/haven-ai-system-preview.html`
offers the live workspace and the original fictional sample for comparison.
The Guest portal keeps its separate concierge, and the Manager HAVEN AI page
keeps its dedicated workspace. The existing general
Ask route permits every staff role with its own tools; the placement route has its
own seven-role allowlist. A local background recommendation worker and
service-role-only result/queue SQL draft are staged, but not active in the
hosted system: the SQL is unnumbered pending a live migration-ledger check,
and the worker has no production scheduler. The worker selects only approved
fact/action IDs and rechecks the source before saving. Record-specific
analysis and automatic approvals are not implemented. The remote database
ledger is ahead of this checkout and lacks the pending module migration, so
that migration must be reconciled before its separate RPC-backed module route
can be used in Supabase mode.

The provisional local route currently
adds seven read-only operational summaries: Front Desk (`front_desk`, `manager`),
Housekeeping (`housekeeping`, `manager`), Maintenance (`maintenance`, `manager`),
Accounting (`accounting` only), Inventory (`front_desk`, `housekeeping`,
`maintenance`, `manager`), Guest Requests and Lost & Found (`front_desk`,
`housekeeping`, `manager`). Owner/Admin and guests cannot call these modules;
the existing general AI authority above remains separate. The route checks the
module role before reading data, accepts only a server-defined focus topic,
and sends aggregate facts without guest names, item descriptions, claimant
notes, or payment identifiers. Housekeeping's Guest Requests facts are scoped
to its department. Gemini selects fact and advisory action IDs; the server
resolves every ID and composes the displayed text and values. Unknown IDs fail
the response. Those provisional cards are no longer mounted in the staff
workspace; the shared placement drawer is the visible staff entry point.
The pending `20261118010000_ai_module_assistants.sql` migration extends the
audit schema and installs an atomic per-user/module reservation RPC for ten
calls per ten minutes. Denied requests create no row; reserved calls are
finalized with the provider outcome. Interaction metadata is retained, but
topic and response bodies are not. Supabase mode fails closed until the
migration is applied. This separate route has not undergone hosted migration
or browser acceptance testing; the placement route has had a Front Desk live
Gemini browser check.

**QR-based operations** (`lib/qr/tokens.ts`, `app/api/qr/**`, `/scan`, `/qr-placard/[roomId]`).

Haven issues a separate opaque random token per active reservation and per room.
The registry stores hashes. Protected reservation and room mirrors allow reprinting.
The symbols contain no guest, room or payment details. Resolution checks the signed-in
account, current state, revocation and expiry, and audits scans of known tokens.

- The same Express Pass works while confirmed or checked in, including after a move.
  Terminal stays are refused. A staff scan identifies the current stay for review.
  Guests show the pass from My Stay or My Reservations, or a downloaded image.
  Front Desk verifies the ID and completes the regular check-in after payment and
  room-readiness checks. Scanning alone never checks anyone in or issues a key.
  Old kiosk links redirect to My Stay. The previous self-service POST returns
  HTTP 410 without calling the historical database function.
- Room placards persist across stays. The room details action opens a printable sheet.
  Manager, Owner and Admin can replace the code, invalidating posted copies.
  A configured HTTPS `NEXTAUTH_URL` supplies the canonical origin for new prints.
  Native cameras open `/scan#room=…`. A sign-in round trip may keep a pending room
  scan in tab storage for up to ten minutes. Older bare codes and prints made without
  a public origin remain readable in Haven. A checked-in guest can start a request for
  the assigned stay. Housekeeping sees tasks, Maintenance sees orders and due assets,
  and Front Desk, Manager, Owner and Admin see the room summary.
- Camera frames and uploaded pictures are decoded locally with jsQR. A successful
  read stops capture before resolution. Manual entry and ordinary desk workflows remain.


### 7.14 Manager Staff & Duty (operational supervision)

The internal module name **Hotel Supplies & Team Operations** retains the official
Inventory & Staff Management alias. Its seven-area screen/source/role map is in
`docs/ENTERPRISE_BOUNDARIES.md` (Task 8). Supplies, operational workload and account
governance remain separate responsibilities, with existing navigation labels.

`GET /api/manager/staff-duty` (`canViewStaffDuty`, manager-only, enforced at the route — sidebar
visibility is never the gate) serves a **read-only** workforce snapshot derived by
`lib/staff-duty.ts` from the operational tables that already exist. It is supervision, not HR:

- **Manager ≠ Admin/Owner.** This view never touches employee lifecycle. Creating/deactivating
  accounts, role changes, password recovery, and account governance stay exclusively with the
  Admin/Owner portals (§7.10); `canViewStaffDuty` grants no write path of any kind. Department
  staff have no access to it at all — a hotel-wide workforce view is Manager supervision scope.
- **Operational activity definition.** Planned schedules (§7.16) are separate, and **login is never a
  duty signal** — authentication state is deliberately excluded. Duty is *derived*: **working** =
  an `in_progress` housekeeping task, an `in_progress` maintenance order, or an open cash shift;
  **assigned** = open (not-yet-started) task/order; **no active work** = neither. No shift times,
  break states or attendance are inferred. The planned roster never overrides these activity
  signals or proves that somebody is physically present.
- **Workload counts.** In-progress workload counts every active task/order, while
  Working now and department coverage count each person once. Multiple repairs
  assigned to one technician must not collapse into a single workload item.
- **Department metrics.** Housekeeping sees cleaning/inspection and technical-block
  coordination totals. Maintenance sees active/urgent repair and blocked-room totals.
  Financial metrics remain restricted. Maintenance queue blocked-room cards count
  distinct active room identities, including out-of-service diagnosis, and ended
  orders do not inflate active repair severity/block totals.
- **Data sources.** One batched parallel query set (no per-member queries): active `user_accounts`
  (name + role only — no contact, credential, or account-security columns), open + completed-today
  `housekeeping_tasks`, open + resolved-today `maintenance_orders`, and open `cash_shifts`.
  Completed-today counting uses the Asia/Manila hotel day (fixed UTC+8), matching
  `buildDailyReport`. Transportation is shown only insofar as it produces work — it assigns no
  staff FK today, so it does not appear in duty derivation.
- **Unassigned work.** The snapshot also returns `unassigned`: open or in-progress tasks and orders
  that no active operational account holds, including work still naming an inactive account.
  `summary.completedToday` counts all work finished in the hotel day, whoever finished it.
- **UI.** Staff & Duty opens on Team Board. Coverage plots shift windows in Manila
  time, with a filter for shifts ending in the next hour. Both share department, search
  and work filters. Needs attention highlights unassigned jobs, urgent waiting tasks and
  uneven workloads. Staff and job details open the authorized department queue for action.
  Shift updates shows read-only Workforce evidence. The view rechecks every minute while
  visible and expires stale shifts locally. A failed first workload check shows no counts.
  A failed refresh keeps the last board with a warning.
- **Demo mode.** Without Supabase env the snapshot is served from the demo store (assignee names
  matched by name; no cash shifts in demo data).

### 7.15 Hotel supplies and delivery receiving

Hotel Supplies covers operational counts, usage, stock movements and delivery
receiving. Supply Chain handles new procurement. The Hotel application retires
purchase-order creation, editing, submission and approval. Authorized staff can
close eligible existing orders and receive previously approved deliveries.
Manager, Owner and Admin can read purchase history. Housekeeping can see
approved and partially received orders with the quantities needed for receiving.
Forecast suggestions remain advisory. See `app/api/inventory/purchase-orders/`
and the SCM handoff gates in `docs/ENTERPRISE_BOUNDARIES.md`.

Local improvements (2026-11-03; remote deployment pending): explicit integer delivery quantities,
atomic cumulative receipts/stock movements, partial status, receipt history, and an approved-
deliveries-only Housekeeping queue. Omitted lines are not assumed delivered. Retry identity is
the PO/version plus actor and payload. Partially received orders cannot be cancelled or edited
into different orders. Completed orders remain immutable; historical quantities are not inferred.

The local Inventory workspace loads the PO queue alongside stock balances for eligible roles.
Receiving offers each line's outstanding quantity and refreshes both the order and stock views.
Migration `20261104030000` restores the partial receipt and replay behavior overwritten by
`20261104020000`, while retaining its stock-status update. The updated workspace requires the
matching PO schema and remains pending a coordinated release. See
`docs/qa/enterprise-architecture-acceptance-2026-11-04.md` for local verification.

**Hotel Supplies.** Stock opens in Shelves, grouped by category. Logbook shows a compact
inventory list. The switch keeps the current search and filters. Both layouts open the
same item detail. Activity shows movements. Owner oversight offers both layouts for its
existing read-only list of supplies at or below the reorder point.
The staff Inventory section renders `components/manager/supplies-panel.tsx`
(rules in `lib/supplies.ts`). Supplies are ranked by need within each shelf. Details show the minimum,
an expected number of days and any approved delivery still to arrive. Days use the existing three-day
forecast from `GET /api/analytics/insights`; missing history, a failed estimate or an unread delivery
list is named as such and never shown as zero or "no delivery". Housekeeping and Maintenance record
use or correct a count in a dialog; other roles read only. "Start a count" (`supply-count.tsx`) walks
through every supply and saves only the reviewed differences, one `hms_stock_movement` each, so one
refusal keeps the others. A count holds the balance version seen when typing began; if stock moved
since, it must be counted again. An unfinished count stays in memory for the same user until reload.
Roles with delivery access also get a Deliveries tab for check-in, cancellation and history.

### 7.16 Hotel operations implementation candidate (2026-11-03)

QA follow-up: the recovered remote history is present in migrations; hotel files
are `20261103130000_hotel_nightly_availability.sql`,
`20261103140000_hotel_operations.sql`, and `20261103150000_hotel_operating_day.sql`.
Both clean and hosted-upgrade-order replays pass locally. The hosted project now
has all of these applied and the matching build is deployed to production; the
maintenance cutover and verification are recorded in
`nano_bots/05 Memory/Sessions/OpenCode/2026-11-03 - Coordinated Production Cutover.md`.
Operating-day lookup failures are visible with retry and pause automatic polling.
App fonts are bundled with SIL licenses via `next/font/local`; builds require
no font download. Browsers get Latin WOFF2 subsets (`app/fonts/README.md`); the PDFs read the full TTFs. See `docs/qa/qa-fixes-2026-11-03.md` for verified local outcomes.

The migration drift recorded below was reconciled before the cutover: the
remote sources at `20261103010000` and `20261103030000` were recovered into the
local migration files, combined with the hotel files above, and pushed with
`supabase db push --linked` after a verified backup/restore rehearsal.
`docs/qa/staff-walkthrough-2026-11-03.md` remains the evidence for the local
staff walkthrough that preceded it.

- **Hotel Operations** opens on Brief for Front Desk, Manager, Owner, Housekeeping
  and Maintenance. The last two see only department follow-ups in Brief and their queue.
  The other roles can open the in-house register, room issues, day close and fee catalog.
  The main concern and Up next share the workload filter and link to the underlying work.
  The full queue loads identity candidates on demand for Manager and Owner. This agenda
  uses `/api/staff/handover`, separate from Operational Handover acknowledgements
  at `/api/staff/handovers`. Only Front Desk investigates and resolves room issues.
  Manager and Owner have identity review. Owner enters via Operations.
  Compare loads detailed guest fields on request and keeps the surviving record
  on the left through the merge preview, field selection and confirmation.
  Occupants opens on Floors using the room directory, with Register as the list
  view. The emergency register ignores filters and prints every checked-in stay.
  Front Desk and Manager can open the linked reservation. Front Desk confirms
  individual attendance changes separately from check-in and checkout.
  Handover records have
  department/person ownership, due time, scoped room/reservation/guest/task links,
  versioned edits and audit history. Resolving and archiving are separate actions;
  reopen/restore preserves history. Guest links stay with Front Desk/Management.
  Refresh is polling, with no new reminder-delivery promise.
- **Reservation readiness** names current identity, money, arrival-time, room and
  inspection blockers near the existing arrival flow. It is an assessment, with a
  timestamp/version; the existing final check-in RPC remains authoritative. Staff
  reads use `/api/staff/reservations/[id]/readiness` and accept a candidate room.
- **Staying guests** use `reservation_guests`, separate from booking/login ownership.
  The preceding deployment supports versioned parties and keeps companion history separate
  from booked stays and financial responsibility. The local unreleased extension adds
  named companions without mandatory CRM profiles, arrival/departure presence, ID-age evidence,
  an emergency occupancy list, and explicitly activated register/age rules; it preserves unknown
  historical age rather than inferring DOB. See §7.16.1.
- **Room diary** uses newly recorded effective assignment segments, half-open date
  boundaries and the same reservation reference through moves. In-house moves check
  remaining nights. Existing unknown assignment boundaries remain visibly unknown;
  they are never invented from the reservation's full stay. Ordinary early checkout
  ends the physical segment without silently changing contracted prices/stay dates.
- **Operating date** starts on the current hotel-local day when an assigned Manager or
  the Owner activates it. Booking expiry, security and calendar clocks stay real-time.
  New payments, charges, adjustments, refunds and invoices receive server-owned
  posting dates; previously posted history remains NULL/pre-cutover. Corrections use
  existing authorized ledger workflows on the current open day, with no backdating
  or editing an immutable closed snapshot.
- **Night audit.** Front Desk resolves operational blockers. Day close opens on Brief.
  Manager and Owner see the net receipts chart from the preview and recent closes.
  Historical selections open saved records. Only an authorized closer can enter
  guided review and confirm the open day. **Local change 2026-12-09
  (migration `20261209020000`):** the Owner may also start tracking and close
  the day; a closed drawer awaiting reconciliation is a warning (`UNRECONCILED_CASH_SHIFT`), not a
  blocker; `OPEN_CASH_SHIFT` blocks only drawers opened on or before the business date being
  closed (a 24-hour desk keeps its live drawer open); invoices whose amount differs from
  reservation total + non-extension charges − credit + debit adjustments (terminal settlements
  excluded) raise a `FOLIO_TOTAL_REVIEW` warning, not a blocker, because amendment, room-type and
  transport flows make that formula ambiguous. The duplicate `/api/accounting/night-audit/close`
  route was removed; the UI uses `/api/staff/night-audit/close`. Closing a day, closing a drawer
  and creating a refund request each write a `finance_handoffs` row (§7.4). The Owner can assign
  two active Managers as primary and backup in **Haven Money → Rules**.
  Each assignment change records the Owner, before/after IDs and reason. The staff
  preview `/api/staff/night-audit` returns whether the caller can close. The person
  executing `/api/staff/night-audit/close` must still be the Owner or an assigned Manager
  when PostgreSQL commits (migration `20261124010000`; the Accounting role was retired
  2026-12-12, see the note at the top). **Task 2 prep (2026-12-12, branch
  `task-2-night-audit-ready`):** the night-audit panel shows each close check in plain words
  with who fixes it (unknown codes fall back to the code) and an **Open booking** button, and
  tells an unassigned Manager to ask the Owner. Go-live checklist, daily routine and the
  defense demo: `docs/runbooks/night-audit-go-live.md`; end-to-end local rehearsal:
  `scripts/night-audit-rehearsal-db-test.mjs`. Closing today before its calendar day ends,
  unresolved arrivals/departures, unreconciled cash/ledger or missing frozen rates
  blocks close. Pending inspections and handover work carry forward as warnings;
  close never releases rooms or makes automatic no-show decisions. No force bypass.
  The transaction serializes financial postings through the policy-row lock, freezes
  operational assessment inputs with nonwaiting table locks, rechecks, records an
  immutable snapshot and advances one day exactly once. Busy operational writes
  return a refreshable conflict rather than a mixed snapshot or deadlock wait.
- **Nightly room charges (plan Task 30, local migration `20261223010000`, not applied to the
  hosted database).** Inserting the `hotel_night_audits` row posts one immutable
  `room_charge_postings` row per booked room-night of that day, in the same transaction
  (trigger `post_room_charges`). `hotel_room_nights(day)` is the single source of the nights and
  their price (frozen rate less the promo share), used by both `hotel_daily_metrics` and the
  posting; the close fails with `ROOM_CHARGES_MISMATCH` if the lines differ from `roomAccrual`.
  Each row splits the amount into net, service charge and VAT using the booking's policy snapshot.
  A posting dates revenue. It is **not** a debt: the invoice already owes the whole stay, so
  no invoice, payment, balance or refund changes and nothing is written to `folio_charges`.
  Early departures keep posting their contracted nights. Earlier closed days are not backfilled.
  The review lists the rooms and amounts to Manager and Owner (`roomCharges` in
  `/api/staff/night-audit`); the Manager folio, the reservation folio and the guest's
  Charges & payments tab list posted nights. **Apply the migration before deploying the app**: the
  Manager folio desk and the guest reservation page read the new table. DB test:
  `scripts/room-charge-posting-db-test.mjs`.
- **Front Office bookings.** `/api/staff/bookings` returns ten bookings per page,
  complete queue counts for the selected date scope, and the current/overdue work
  used in the sidebar. Search and closed outcomes apply before paging, and folio
  balances are read for the returned bookings and current work. Migration
  `20261124020000` enforces the existing Front Desk, Manager and Owner scope.
  Until that RPC is installed, a `PGRST202` response activates a guarded,
  read-only service-role compatibility path that loads complete reservation and
  invoice rows and reproduces the same counts, filters, daily work and ten-row
  pages. Other RPC failures still fail closed. This path is more expensive than
  the database function and does not replace the pending migration.
- **Reconciliation** keeps D-033 booked room nights separate from physical rack
  occupancy measured at assessment/close. Room accrual uses contracted frozen nightly
  rates; receipts/refunds use actual stamped paid events, charges and signed
  adjustments stay separate, outstanding is the closing invoice balance. Capacity is
  closing active inventory (serviceable capacity also shown), not reconstructed
  historical inventory. Pre-cutover payments are explicitly counted/excluded from
  stamped period receipts. Missing rates produce a blocker rather than an estimate.
  Reports can show live assessment and immutable recent closes; formal Front Desk
  daily report submissions remain independent.
- **Collections reporting** treats paid non-refund payments as gross collected and
  paid refunds as outflows. Owner and Accounting display signed net collections in
  centavos. Front Desk's Manila calendar-day report excludes refunds from its
  collection totals and preserves previously submitted snapshots. These operating
  totals use a separate basis from Finance-recognized revenue. The reporting and
  fiscal decisions pending approval are in `docs/integrations/ENTERPRISE_CONTRACTS.md`.
- **Closed-day Finance review downloads** are in Owner → Operations →
  Day close. Each saved close offers CSV, Excel and PDF from one
  stable batch reference and its immutable night-audit totals. The
  Owner-only `GET /api/accounting/exports` checks the date and format,
  serves a private attachment, and audits issuance. The CSV uses integer
  centavos. The review package excludes guest data and carries no confirmation
  of Finance import or journal posting.
- **Optional fee templates** are Owner-maintained with no seeded property fees.
  Front Desk obtains a server quote and posts its version/quantity through the
  existing reservation charge route. The existing `folio_charges` ledger freezes
  catalog code/name/price/quantity/tax evidence. Catalog changes cannot reprice old
  charges. Generic authorized charges remain; retries bind actor/reservation/payload.
- **Identity review at the preceding cutover** was Manager/Owner-only and read-only, with exact
  normalized email or shared-account evidence. The local unreleased extension adds exact-phone
  evidence and a reviewed merge workflow; names remain search evidence, never an automatic match.
  Login-linked and loyalty-bearing records remain ineligible for merge.

Future scheduled room moves, special shortened-stay repricing, borrowed-item tracking,
active-cleaning timers, security collateral, day-use and extra tax rules remain conditional
non-adoptions until a property need/policy exists. Existing extensions, DND, checkout,
requests and financial controls remain the applicable workflows.

### 7.16.1 Unreleased occupant, guest-control and housekeeping extensions (2026-11-03)

These are local source changes only. The linked ledger and dry run were checked on 2026-11-04;
the app/schema extension has not been deployed. Local additions are migrations `20261103170000`
through `20261103210000`, followed by compatibility fix `20261104010000`. Do not describe this
schema as deployed until release is complete.

- **Occupants and age evidence:** evolve `reservation_guests` in place with stable occupant IDs,
  nullable CRM links, names, type, DOB/nationality snapshots, ID-age evidence and presence history.
  A companion can be recorded without creating a permanent guest profile. Capacity and the
  primary-guest rule remain server enforced. DOB is captured only when Front Desk records that it
  was checked against official ID; an adult label is not age evidence. Register and age enforcement
  use separate audited effective dates and remain off until explicit Admin/Owner activation.
  Emergency occupancy reads are restricted to Front Desk and Management.
  Front Desk can edit and confirm an existing list, including a one-person stay,
  without adding a companion. Guest-ID-only update callers resolve an existing
  active occupant on that same stay; names never establish identity, and removed
  occupants are not silently revived (`20261104010000`).
  The local `20261122010000` migration ties the age check to the reservation's
  current primary guest and scheduled local check-in date, even if only age
  enforcement is active. Manual and Express QR arrivals share the database gate
  and readiness uses the same rule. Front Desk can replace stale evidence after
  confirming official ID in person. Party and audit views omit DOB and exact age.
- **Room discrepancies:** Housekeeping and Front Desk can report observed occupancy. The
  database records the system snapshot. Compare and Floors share the open issues.
  `GET /api/staff/room-discrepancies?scope=rooms` returns room identifiers, numbers,
  configured floors, types, status and active flags only to Front Desk, Manager and
  Owner. The directory is requested on opening Room issues, separate from the
  overview queue. Each issue has a trail of report and investigation times. The
  database opens a linked Front Desk handover. Front Desk investigates and resolves against a
  fresh room snapshot. An unresolved mismatch blocks a new arrival or assignment and never
  silently checks out a guest or changes room cleanliness.
- **Guest controls and profile merges:** Manager/Owner manage VIP, Do Not Rent, security,
  accessibility and special-handling flags; restricted notes are redacted for Front Desk.
  DNR overrides are reservation-, purpose-, flag-version- and expiry-bound and audited. Guest
  merge preview is read-only and fingerprints profiles, flags and linked records. Commit requires
  explicit survivor/field choices and a reason; it retains source rows and historical FKs, adds
  search-only aliases, preserves DNR across canonical aliases, and refuses login-linked or
  loyalty-bearing profiles. Aliases do not grant account access or reservation ownership.
- **Housekeeping service conditions:** DND is stay-scoped, follows room moves, and clears with
  checkout history. Declined and late service are structured task outcomes; existing task and room
  cleanliness states remain authoritative. Child/extra-person pricing, turndown and lost-property
  workflows remain deferred until property pricing, service and custody rules are approved.
- **Verification continuation (2026-11-04):** Node 22.22.2 full Vitest passed 204 files /
  2,217 tests; the obsolete cancellation/change-dialog assertion is corrected. The local
  chronological replay includes 120 migrations, and an isolated backup upgrade from 108
  to 120 migrations passed. Linked dry run lists eight pending migrations without applying
  them. Fresh gate results and personal browser journeys are recorded in
  `docs/qa/hotel-scope-integration-and-manual-acceptance-2026-11-04.md`. Hosted deployment
  and policy activation remain separate release steps.

### 7.17 Operational continuity additions (local; deployment pending)

User authorized implementation of role-improvement Phases 0–5 on 2026-11-03. Migrations
20261103010000–20261103070000 are locally implemented; this is not a statement that they are
applied remotely. See `docs/ROLE-IMPROVEMENT-IMPLEMENTATION.md` for deployment and QA state.

- **Shared cash drawer:** correct the deployed `hashtextended` typo to `hashtextextended`,
  serialize drawer transitions and payments, restore close UI and retire the cash bypass.
  New paid cash requires an open drawer. Only the opener or Accounting closes; Accounting
  reconciles. Sign-out does not close shared drawers. Historical unattributed cash has an
  Accounting-only investigation queue; notes never rewrite payments or assign arbitrary drawers.
- **Guest requests:** guests withdraw their own pending/unassigned individual lines using a
  version check and audit history. Withdrawal sets cancelled/withdrawn; batch review skips it.
  Existing department work prevents withdrawal; new work is serialized against it.
- **Reviews:** public testimonials come from real records, with an honest empty/unavailable
  state. Production fallback never supplies sample reviews.
- **Operational Handover** serves Manager, Front Desk, Housekeeping and
  Maintenance. An exact `HVN-…` number is accepted for a reservation and saved
  as its internal id (`handoverSourceId`). Manager can review all departments. Other staff see their own
  department. Queue counts use the latest 100 authorized records before filters.
  Brief shows one selected follow-up and a searchable queue. Within each
  group the oldest submissions appear first. The assignee or Manager
  acknowledges receipt before recording a resolution. Linked reservations open
  in the stay dialog. Linked cash shifts open only when the current role's ledger
  includes that shift. Other source links filter the authorized target queue.
  GET `/api/staff/handovers?source=…` supplies recent reference suggestions
  on demand within existing resource permissions. The submit RPC validates
  every link, including pasted IDs. Only Front Desk originates cash handovers.
  Staff can read their own legacy roster, and Manager can cancel
  existing assignments. Workforce owns new official schedules.
- **Linked maintenance:** staff can complete existing linked work orders.
  Service recording requires a completed order and an actual service date.
  New preventive scheduling belongs to Facilities.
- **Lost & Found:** Housekeeping records/secures; Front Desk records claims; Manager authorizes
  release or declines claims; Front Desk verifies identity before release. Custody changes are
  acknowledged and audited. Manager disposition requires explicit policy confirmation/reason;
  no retention period or automated disposal is invented. Claim notes are hidden from Housekeeping.

The Operations sidebar shows Lost & Found for Manager, Front Desk, and
Housekeeping. The workspace searches and filters the latest 100 reports from
`/api/staff/lost-found` and sorts the returned items by found time, newest first.
Desk and the optional paginated Gallery share selection, search and filters.
Category illustrations use the description, with a generic fallback. An optional
item type is part of the editable description. No new media or category fields
are stored.
Each item's detail shows release readiness, custody history, and the actions
available to the current role. Manager and Front Desk can see claim notes.
Release and disposition each require a note and explicit confirmation in the
same form. The workspace uses the existing tables and RPCs from migration
`20261103060000`.

OTA, corporate billing and room blocks, linen/laundry, formal night audit and full accounting remain separately
scoped evaluations under Phase 5; no integrations are claimed.

## 8. Business policies & configuration

**Central policy table** `hotel_operational_policies` — a single `default` row, versioned, editable
by Admin/Manager (timezone by Owner only, validated against `pg_timezone_names`). **Every booking
freezes a `operational_policy_snapshot`** (BEFORE-INSERT trigger) so a later policy edit cannot
retroactively change a booking's terms; reads use `coalesce(snapshot, live)`. The row also carries
the transfer endpoints (`transfer_hotel_lat/lon/label`) used by the transportation service (§7.11).

Provisional defaults (`docs/PROVISIONAL_BUSINESS_POLICIES.md`, `lib/hotel-policy.ts`):

| Policy | Default |
|---|---|
| Hotel timezone / business day | `Asia/Manila` (hotel day is policy data, never the server session's) |
| Check-in / check-out | 15:00 / 12:00; early check-in allowed only per rule or approval within the limits in §7.8 |
| No-show cutoff | 23:59 local on check-in day |
| Deposit (website) | 30% of total (`reservation_deposit_policies`, `percentage_basis_points = 3000`); hold 15 min; "At hotel / check-in" balance wording |
| Cancellation refunds | full within 14 days, 50% (5000 bp) 7–14 days, 0 after — computed on the hotel-local day |
| Self-service modification | allowed > 3 days before check-in; else manager approval |
| Identity | Valid ID is required by policy and verified in person at check-in. Express check-in requires Front Desk to have verified identity first. The unused pre-arrival ID upload/review queue (`guest_id_documents`, `/api/staff/reservations/[id]/verify-id`) was removed on 2026-12-09 (local migration `20261209060000`); the private `guest-ids` bucket is kept until any stored objects are reviewed. |
| Minimum booking age | 18 by default. The local implementation enforces the configured age at check-in after the audited age-policy effective date (§7.16.1, §15). |
| Email verification | required: **off** |
| VAT / service charge | **VAT-inclusive**: 12% VAT + 10% service charge (`vat_rate_bp` 1200, `service_charge_bp` 1000, basis points 0–10000, Owner/Admin-editable) — displayed prices are the full amount guests pay; documents derive the breakdown (net = gross ÷ ((1+sc)×(1+vat)), VAT line absorbs rounding). Rates freeze into `operational_policy_snapshot` per reservation; settled documents are never recomputed |
| Historical deposit verification SLA | Stored with prior policy snapshots and carried through policy updates. The application retired the review queue and its SLA controls on 2026-11-15. |

Percentages are **integer basis points 0–10000** in the DB; deposit/refund math is computed in
integer centavos in TS (`lib/booking.ts`) and `round(…,2)` pesos in SQL. Money is stored as
`numeric(12,2)` PHP throughout. The `reservation_deposit_policies` row mirrors the operational
pattern for money: read at hold creation, frozen into `deposit_policy_snapshot`.

## 9. Data model

64 migrations (`20260826125341_initial_hotel_schema.sql` … `20260934010000_ota_readiness.sql`)
define 50 tables historically; two legacy tables were later dropped, leaving about 48 current tables.
Grouped by domain:

| Domain | Tables | Notes |
|---|---|---|
| Identity & auth | `user_accounts`, `account_recovery_tokens`, `guests`, `staff` | `user_accounts` = app auth (role enum, `active`, `auth_version`, `recovery_required`); `guests` links guest users ↔ stay profiles; `staff` mirrors staff accounts |
| Rooms | `rooms`, `room_types`, `room_rate_plans`, `promo_codes`, `stay_rules`, `reservation_room_assignments` | Room statuses + housekeeping state + `administratively_active` (+ `deactivated_at`/`deactivation_reason`, `configuration_version`); `room_types` = sellable catalogue (rate, amenities, **`photo_urls`**, **`badge_color_key`** — semantic badge-color key, unique among active types); `room_rate_plans` = approved dated per-night rate overlays with a day-of-week bitmask (§6 rate plans); assignments ledger with a **GiST exclusion** (one active assignment per room per date-range) |
| Reservations | `reservations`, `booking_holds`, `reservation_change_requests` | `reservations` = the spine (statuses, money snapshot, policy snapshots, `request_options`, **`transportation_preferences`** (transport_lines is legacy/deprecated — superseded by `transportation_requests` + folio charges, kept read-only for history), source website/front desk, payment mirror, **`nightly_rates`** frozen per-night breakdown, **OTA-provenance columns** `external_channel`/`external_reference`/`external_synced_at` — nullable, unconsumed, §15); holds = 15-min carts keyed by `token uuid` (also carry the frozen `nightly_rates`) |
| Housekeeping | `housekeeping_tasks`, `housekeeping_task_assignments` | Typed tasks + history; one in-progress task per room invariant |
| Maintenance | `maintenance_orders`, `maintenance_order_events`, `maintenance_order_assignments`, **`maintenance_assets`** | Work orders + serviceability model + append-only event log; the asset registry (§7.6) has a derived `next_service_date` generated column, starts empty (real assets only, deactivated never deleted) |
| Guest requests | `guest_requests`, `guest_request_catalog` | Structured batched requests plus the Manager-maintained active type/department catalogue used by future guest forms and routing. **Haven Services** (`request-types-panel.tsx`, rules in `lib/guest-services.ts`) edits it as one draft in guest order and publishes after a before/after review: version check (409 when the list changed), at least one offered service, unique names, form keys that never change, Manager-only stock and booking settings, then one upsert so guests never see half a list. Deleted types are hidden in that same write before removal. Unread stock or request counts show as not checked, never zero; historical rows keep their text type even if a catalogue item is retired |
| Transportation | `transportation_requests`, `transport_vehicle_types` | Requests: service type, text locations, pickup/return date-time, passengers, status machine, driver, `fare_amount`/`fare_posted_at`, `version`; **one active request per reservation** (partial unique index) + stay-window trigger. Vehicle types: seats, base fare, per-km/per-minute, booking fee. (The earlier `transport_services` price-list table was **dropped** in favor of vehicle types.) |
| Money | `invoices`, `folio_charges`, `payments`, `financial_adjustments`, `refund_requests`, `refund_attempts`, `cash_shifts`, `cash_count_drafts`, `payment_reconciliations`, `financial_documents` | Folio truth is **derived** (`sync_invoice_financials`); settled payments are immutable; manual deposit payments retain private proof-storage metadata for Accounting review; documents are generated snapshots |
| Manager/owner | `manager_approval_requests`, `manager_notes`, **`front_desk_reports`** | Exception engine with `version`, `execution_status`, `authority_level` manager/owner; reports = immutable daily snapshots (`snapshot` jsonb, `supersedes` lineage, one live per date) |
| Hotel supplies | `inventory`, `vendors`, `purchase_orders` | Live stock grid, issue and count operations, existing delivery receiving and purchase-order history (§7.15) |
| Guest communication | `notifications`, `guest_reminder_deliveries` | Immutable guest-facing event content with per-user scope, timestamp, link, and optional `read_at`; the email copy is best-effort and not the source of truth. Deliveries: one row per reservation+reminder kind (`pre_arrival`/`pre_departure`, unique index = idempotency), status/error/sent-at for audit |
| Innovation layer | `analytics_model_runs`, `analytics_predictions`, `ai_interactions`, `inventory_movements`, `qr_tokens`, `qr_scan_events` | §7.13. Analytics run/prediction snapshots (predictions indexed by type+date); AI interaction audit rows (no prompt/response bodies — also the durable rate-limit counter); append-only consumption/restock/adjustment movements feeding the inventory forecast; hashed QR tokens (unique `token_hash`, active-per-resource partial index) + scan events. Same RLS/no-policies/service-role-only trust model as every other table |
| Audit | `audit_logs` | Append-only event trail (`protect_audit_history`), `before_data`/`after_data` jsonb |

**RLS.** Enabled on every table; **zero policies on public tables** — the app reaches them only from
its server with the service-role key. Workflow mutations use definer RPCs; narrow server-guarded
side channels/catalogue operations (notifications and guest-request catalogue maintenance) use the
service-role client directly. The sole RLS policy in the repo is `room_photos_public_read` on `storage.objects` so `<img>` tags can load room photos.

**IDs.** Human-visible entities use DB-generated text prefixes + 8 hex (`GST-`, `RM-`, `RSV-`,
`HKT-`, `MWO-`, `INV-`, `ITM-`, `STF-`); later tables are `uuid`; `booking_holds` keyed by `token`;
`audit_logs` is a bigint identity. Human numbers are generated in function bodies: confirmations
`HVN-YYMMDD-XXXXXX`, receipts `RCP-`, folio documents `FOL-`. Idempotency keys are caller-supplied
uuids behind partial unique indexes (some derived, e.g. `md5(reservation_id||'|'||option)::uuid` for
auto-filed requests/transport lines).

**Financial document issuance (2026-11-20, hosted).** Migration `20261120020000`
serializes staff issuance by payment or reservation. It returns the oldest issued
receipt for the payment and reuses a folio statement when its snapshot matches apart
from the document number and generation time. Tax and terminal-settlement fields
remain part of the snapshot comparison. A retry key stays bound to its first
document even when it reused an existing snapshot. Previously issued documents
and audit history are preserved.

**Indexes/invariants worth knowing:** GiST exclusion on active assignments; partial unique indexes
for one-pending manager approval per entity, one open cash shift per staff, one active maintenance
assignment, one in-progress housekeeping task per room, **one active transportation request per
reservation**, **one submitted daily report per hotel day**; confirmation/idempotency lookups.

## 10. Postgres functions by workflow

201 function definitions across the 63 migrations (118 distinct
public function names — many definitions replace an earlier version as columns/rules
evolve). All are **SECURITY DEFINER** (plus `set search_path = public`), **EXECUTE-granted to
`service_role` only**, re-check the actor role with the null-safe `actor is null or` guard,
row-lock everything they mutate (`for update` before validation), use `pg_advisory_xact_lock` around
availability/room-state counts, and write `audit_logs` rows. Grouped by workflow:

| Workflow | Functions (purpose) |
|---|---|
| Booking & availability | `room_nightly_rates` (**the one pricing resolver** — per-night winning rate for a type/window, §6), `create_booking_hold` (price + hold; validates request options + transportation preferences; `ROOM_TYPE_UNAVAILABLE`), `submit_reservation_deposit` (pending res + invoice + pending deposit + proof metadata; `PROOF_REQUIRED` for manual methods; idempotent by token; per-night `RATE_CHANGED` re-check), `verify_reservation_deposit` (historical manual workflow), `expire_booking_holds`, `front_desk_create_reservation`, `file_booking_guest_requests` (+ batch trigger), `file_booking_transportation_request` (+ confirmation trigger) |
| Front desk | `front_desk_room_is_eligible`, `front_desk_eligible_room_inventory`, `front_desk_assign_room`, `front_desk_check_in`, `front_desk_change_room`, `front_desk_extend_stay` (the one extension implementation — also performed by approved `stay_extension` execution), `front_desk_extend_stay_preview` (read-only dialog preview; nights/rate/totals/conflict), `front_desk_checkout`, `front_desk_update_guest` (stay phone, arrival note and guest notes; null keeps a value, empty text clears it), `verify_guest_identity`, `record_staff_payment`, `post_folio_charge`, `customer_submit_stay_payment` / `verify_customer_stay_payment` (historical manual workflow) |
| Guest requests | `customer_submit_guest_requests` (batch), `front_desk_review_guest_request_batch` (approve/reject whole batch; note required on reject), `guest_request_route` (single department-routing table), request/task-creation triggers, `link_housekeeping_tasks_to_assigned_room` |
| Housekeeping | `housekeeping_assign_task`, `housekeeping_start_task`, `housekeeping_complete_task`, `housekeeping_inspect_task`, `manager_send_room_back`, `housekeeping_defer_task`, `housekeeping_hand_over_task`, `housekeeping_report_maintenance`, task-creation triggers, assignment backfill |
| Maintenance | `maintenance_create_work_order`, `maintenance_assign_work_order`, `maintenance_start_work_order`, `maintenance_record_diagnosis`, `maintenance_defer_work_order`, `maintenance_add_progress`, `maintenance_resolve_work_order`, `maintenance_close_work_order`, `maintenance_cancel_work_order`, `maintenance_room_is_blocked`, `maintenance_restore_room_state` |
| Transportation | `customer_submit_transportation_request` (idempotent; hotel-side route from policy), `customer_cancel_transportation_request` (reason + version), `staff_transition_transportation_request` (one version-guarded RPC for review/schedule/assign/start/complete/cancel/reject; fare posting at assign), `enforce_transportation_stay_window` (trigger fn) |
| Cancellation/refunds | `cancel_reservation` (snapshot-timezone refund basis points; opens `refund_requests`), `process_refund` (idempotent `purpose='refund'` payment; refund attempts; `REFUND_EXCEEDS_RECEIVED`), `accounting_fail_refund`, `reverse_reservation_transport` (+ cancel trigger) |
| No-show | `mark_reservation_no_show` (local-time cutoff gate; explicit settled-deposit fee, idempotent terminal settlement) |
| Accounting | `sync_invoice_financials` (single folio recompute; internal-only, revoked even from service_role), `accounting_reject_deposit`, `accounting_reverse_charge`, `accounting_record_adjustment`, `accounting_open/close_cash_shift`, `accounting_reconcile_cash_shift`, `accounting_reconcile_payments`, `accounting_generate_document`; immutability triggers `protect_settled_payment` (economic fields **and status**), `protect_audit_history` |
| Manager & Owner | `request_manager_approval` (reason-code validation + server-stamped `financials` for room-type changes; `stayExtension` snapshot for stay extensions), `review_manager_approval` (feasibility re-check + version), `validate_room_type_exception_request`, `validate_room_type_exception_approval`, `validate_room_type_exception_check_in` (exact-ID validation triggers), `room_type_change_responsibility` (reason→payer helper; internal), `record_room_type_change_acceptance` (guest acceptance + idempotent folio posting), `front_desk_execute_manager_approval` (stay_extension branch performs `front_desk_extend_stay` after an optional validated same-type room move), `accounting_execute_manager_financial_approval`, `manager_prioritize_housekeeping`, `manager_escalate_maintenance`, `escalate_manager_approval_to_owner`, `review_owner_exception`, `protect_owner_exception_review`, `sync_manager_financial_execution` |
| Front-desk reports | `submit_front_desk_daily_snapshot` (staff-report submission; expected snapshot version; future-date + supersedes validation; one live per day), `review_front_desk_report` (manager-guarded; version-guarded; note required on return) |
| Customer | `register_guest_account`, `customer_request_reservation_change`, recovery RPCs (`admin_initiate_account_recovery`, `complete_account_recovery`), policy snapshot triggers |
| Governance/catalogue | `admin_create_staff`, `admin_change_account_status`, `admin_change_user_role`, `admin_update_user_metadata`, `admin_create_room`, `admin_update_room_metadata`, `admin_update_room_type` (incl. `photo_urls`), `admin_update_operational_policy`, `upsert_transport_vehicle_type`, `current_operational_policy_snapshot`, `hotel_today`, `manager_propose_room_rate_plan` / `admin_review_room_rate_plan` / `manager_retire_room_rate_plan` (rate-plan governance, §6) |

Known quirks the code comments carry: `resolve_maintenance_order` is deliberately a raising stub
after the maintenance rework (callers use `maintenance_resolve_work_order`). `room_is_sellable(...)`
is still defined only in the deployed database (no migration file creates it), but as of
`20260916010000` it is the shared predicate behind all seven SQL inventory counts rather than a
zero-caller helper — see §7.2 and §15.

## 11. API reference

104 route files under `app/api`. The **`resources`** CRUD below is the only generic surface;
most other handlers are named, role-guarded workflow endpoints. Workflow state transitions call
definer RPCs; storage, notification, and simple catalogue endpoints use narrowly scoped server-only
service-role operations.

**Generic resource CRUD** — `GET/PATCH/POST /api/resources/[resource]`
(resource ∈ reservations, rooms, guests, guest_requests, housekeeping_tasks, maintenance_orders,
invoices, payments, refunds, inventory, staff): GET is role-scoped (`listForRole`; a guest sees only
their own rows). POST/PATCH apply only to *administrative* resources — **protected workflow rows are
refused with 403**; housekeeping task completion on PATCH routes through
`complete_housekeeping_task`. The single generic route exists so the staff grid can create/advance
rows (e.g. walk-in reservation draft) without duplicating per-resource handlers, while every
real state change happens in the named endpoints below.

**Booking & guest.** `POST /booking/holds` (guest details + request options + transportation
preference validation → hold token); `POST /booking/promo-code` (check a code for a stay);
`POST /booking/holds/[token]/proof` (stage the payment-proof
image in the private `payment-proofs` bucket — multipart upload, magic-byte sniffed, hold-owner
guarded; DELETE removes a staged path for that hold); `POST /booking/holds/[token]/confirm`
(deposit submission — reference + staged proof path, re-validated and finalized server-side);
`GET /booking/payments/[id]/proof` (60-second signed URL — paying guest or
Accounting only); `POST /register`; `POST /recover/[token]`; `/api/auth/[...nextauth]` (NextAuth
handler).

**Customer self-service** (`/api/account`): `PATCH profile`, `PATCH password`, `GET/POST ai/concierge`,
`POST requests` (guest-request batch), `POST reservations/[id]/cancel`,
`POST reservations/[id]/change-request`, `POST reservations/[id]/payments` (submit stay-payment
proof), `GET receipts/[paymentId]` (the one authorized door to a customer receipt — 401/403/503
guards, `404` for a foreign, unsettled or refund id alike), `POST receipts/[paymentId]/email`
(emails the receipt PDF to `session.user.email`; `503 EMAIL_UNAVAILABLE` when no provider is
configured, `409 NO_ACCOUNT_EMAIL` when the account has none); **Transportation**:
`GET/POST /account/transportation` (list own / submit request),
`POST /account/transportation/[id]/cancel`.

**Front desk** (`/api/front-desk`): `GET availability`, `POST reservations`, `POST check-in`,
`GET reservations/[id]/eligible-rooms`, `POST reservations/[id]/assign`, `…/change-room`,
`…/charge`, `…/checkout`, `…/extend`, `GET …/extend-preview` (server-calculated extension figures
for the dialog), `PATCH …/guest`, `POST …/identity`, `POST …/payment`,
`POST …/requests`; `POST guest-requests/review`
(batch approve/reject); **Reports**: `GET /front-desk/reports?date=` (preview) / `?page=` (history),
`POST /front-desk/reports` (submit), `POST /front-desk/reports/[id]/review` (manager
acknowledge/return).

**Housekeeping** (`/api/housekeeping/tasks/[id]/`): `POST assign, start, complete, inspect, defer,
hand-over, maintenance`; **`GET /api/housekeeping/assignment-suggestions`** (housekeeping/manager/owner/admin —
advisory assignment plan, §7.5; applying still goes through the audited assign route);
`GET /api/housekeeping/arrivals` (Housekeeping only: rooms with a guest arriving today and the expected time).

**Maintenance** (`/api/maintenance`): `POST orders`, `POST orders/[id]/[action]`
(action ∈ assign, start, diagnose, defer, progress, resolve, close, cancel);
`GET/POST /api/maintenance/asset-work` (existing linked work and service completion
for Maintenance and Manager; `record_service` is the only action).

**Hotel supplies** (§7.15): `GET /api/inventory/purchase-orders` (existing
delivery records); `POST /api/inventory/purchase-orders/[id]/receive | cancel`
for eligible existing orders. Creating, submitting and approving purchase orders
belongs to Supply Chain: those Hotel routes and `submit_purchase_order` /
`review_purchase_order_approval` were removed on 2026-12-19 (migration
`20261219010000`, Task 37); a pending legacy approval is closed by cancelling the order.

**Transportation** (`/api/transportation`, staff): `GET /transportation` (workspace rows + vehicle
types), `POST /transportation/[id]/transition` (action ∈ review, schedule, assign, start, complete,
cancel, reject — optimistic version).

**Manager** (`/api/manager`): `GET/POST approvals`, `GET staff-duty`, `POST approvals/[id]/review | execute |
financial-execute | escalate-owner`, `POST housekeeping/[id]/prioritize`,
`POST maintenance/[id]/escalate`.

**Accounting** (`/api/accounting`, path kept; callers are now Manager/Owner/Front Desk per §6 — no
Accounting role): `GET ledger`;
`POST refunds/[id]/process | fail`; `POST cash-shifts` / `PATCH cash-shifts/[id]`;
`POST reconciliations`; `POST adjustments`; `POST charges/[id]/reverse`; `POST documents`.

**Admin** (`/api/admin`): `POST users`, `POST users/[id]/action`, `PATCH policy`,
`PATCH rooms/[id]`, `GET data`.

**Owner** (`/api/owner`): `GET data`, `POST exceptions/[id]/review`; `POST finance-handoffs/[id]/resend`; `GET|PUT stay-time` (Manager read-only; rule, limits and cleaning times saved apart); `GET|POST /api/stay-time` (past checkout list; Front Desk delays, Manager and Owner decisions and waivers); `GET|PUT correction-limit`
(GET for Owner or Manager, PUT Owner only; versioned, reason required, audited as
`manager_correction_limit_update`).

**Catalog** (`/api/catalog`): `GET/PUT request-types` (whole-list read and publish, replaces the former POST and `[id]` PATCH/DELETE), `GET/PATCH room-types[/id]`, `GET room-types/[id]/rate-plans` (list) + `POST room-types/[id]/rate-plans` (Manager proposes) + `POST rate-plans/[id]/review` (Owner/Admin approve/reject) + `POST rate-plans/[id]/retire` (any catalog role, §6 rate plans), `GET/POST promo-codes` + `POST promo-codes/[id]/review` + `POST promo-codes/[id]/retire` (same roles, §6 promo codes),
`GET/POST stay-rules` + `POST stay-rules/[id]/review` + `POST stay-rules/[id]/retire` (same roles, §6 stay rules), `POST photos`,
`GET/POST rooms` + `PATCH rooms/[id]` (physical-room roster and configuration, §6 — same RPCs as
Governance's `PATCH /api/admin/rooms/[id]`, so authority lives in PL/pgSQL and the two routes cannot
diverge),
`GET/PATCH/POST transport-vehicle-types[/id]` (vehicle-type catalogue — replaced the old
`transport-services` price list); **Staff dossiers** (`/api/staff`): `GET/PATCH reservations/[id]` (reservation detail +
closeReservation), `GET rooms/[id]` (room dossier), `GET guests/[id]` (consolidated guest profile,
§7.9 — guest-contact roles only, GET only); **dashboard** `GET /api/manager_dashboard`.

**Front office booking list (2E)**. `GET /api/staff/bookings` serves Front
Desk, Manager and Owner. Window, history and board reads use the existing
booking page RPC with its compatibility fallback. Optional payment, room
type, assignment, source, folio balance and arrival readiness filters apply
before pagination. The guarded server read retains the unfiltered daily
summary. Arrival readiness is Front Desk only and uses the existing checks
in batches of up to 20. A missing invoice has an unknown balance. Opening
a booking, arrival, folio or checkout review does not change stay status.

**Analytics** (`/api/analytics`, §7.13; manager/owner/admin — front desk gets a reduced subset on
insights): `GET /insights` (live forecast plus saved-run metadata); `GET /backtest` (Manager/Owner, latest forecast check on past nights); `GET /long-range?days=30|60|90` (Manager/Owner); `GET /seasonal-occupancy`
(`view=month|date`, `target=YYYY-MM|YYYY-MM-DD`, `referenceYear`); `GET /evaluation`
(saved comparisons, `metric=occupancy|housekeeping|inventory`, `days=14|30|90`);
`POST /generate` (run the analytics engine and persist the snapshot and evaluation evidence — Vercel cron bearer
`CRON_SECRET` or authorized session, ≥1 h between runs); `GET /pricing-recommendations`
(Manager/Owner/Admin) and `POST /pricing-recommendations/propose` (Manager only; governed pending
rate-plan proposals, never direct pricing writes).

**Guest reminders** (`/api/guest-reminders`, §7.13): `GET/POST` run one reminder pass — the same
`CRON_SECRET` bearer or manager/owner/admin session guard as analytics generate. The Vercel cron
fires daily at 01:05 UTC (≈09:05 Manila). Delivery uses event keys in guest_email_deliveries
and also checks the legacy guest_reminder_deliveries records. Failed-only POST
retries require an existing eligible failed delivery. Failures leave the reservation unchanged.

**Ride notices** (`lib/ride-notices.ts`): after a Fleet callback or first acceptance, the guest is told
when a leg is booked, assigned (again for a different assignment), waiting for a new driver, moved to another
pickup time, started, picked up, completed, declined or cancelled. Booked, assigned, waiting, moved, declined,
cancelled and reminder notices are also emailed; emails never
carry the plate number. The notification id is derived from the event, so repeats cannot duplicate.
Legs under review and closed stays stay quiet. **Pickup reminders** go out once per pickup time, within
40 minutes before it, for Fleet and hotel-run rides. They run from `GET /api/ride-reminders`
(`CRON_SECRET` bearer only) and from an open ride page. `.github/workflows/ride-reminders.yml` calls the
route every 10 minutes and does nothing until `HAVEN_RIDE_REMINDERS_URL` and `HAVEN_CRON_SECRET` are set.

**AI assistance** (`/api/ai`, §7.13; **manager/owner/admin only**, `guardAiSession`; `POST /ask` and
`GET /attention` admit every staff role, limited per tool): `GET /brief`
(daily cache, 20 generations per user per hour, 3 per 10 minutes for `?refresh=1`)
and `POST /ask` (question + short history → tool-loop
answer with tool provenance); `POST /explain` (type ∈ occupancy/housekeeping/inventory/maintenance
— server rebuilds the forecast context); `POST /report-summary` (AI-assisted summary of a hotel
day's report). These endpoints return tool-specific fallback responses when Gemini is down.

**Staff module assistance** uses separate authorization. No page calls these routes since the side
drawer was removed (2026-12-25).
`GET /api/ai/placement?module=...` returns the signed-in role's purpose and available
aggregate facts. This read makes no Gemini request. Each account can make 20 reads
per hour across modules, counted separately from questions. `POST /api/ai/placement`
runs only after staff choose Ask, validates the hotel question, and grounds
numeric claims in the permitted facts. The separate `POST /api/ai/module/[module]`
uses a server-owned topic and module-specific role check. It reserves usage
and audits through `20261118010000_ai_module_assistants.sql`. Both paths are
advisory. The dedicated Manager HAVEN AI page and Guest concierge are separate.
The concierge selects the signed-in guest’s earliest eligible stay by check-in date.
`GET /api/account/ai/concierge` builds the guest timeline from their own stay, the next usable
breakfast date and pass link, open requests and published hotel details without calling the AI.
The response excludes pass codes. Stay times reflect the booked policy and approved changes.
Only checked-in guests see the assigned room number in the timeline or AI context.
`POST` asks a question and keeps the hourly limit.
Only the server attaches a reservation ID to service drafts. Guests confirm separately.
See [AI placement](docs/ai-placement-by-account.md) for the design brief.

**QR operations** (`/api/qr`, §7.13) include `POST /resolve` for signed-in, role-aware
lookup, `GET /reservation/[id]` for the owner or authorized staff (stable while confirmed
or checked in, image only),
`GET /room/[roomId]` for staff and `POST /room/[roomId]/rotate` for Manager, Owner and Admin.
The dashboard scanner, `/scan` and `/qr-placard/[roomId]` share these routes.

Error conventions: RPC failures are mapped to friendly messages and status codes in the route-module
guards (`admin-route.ts` etc. — `PROTECTED_ROLE_FORBIDDEN`→403, `*_STALE`/version→409, etc.); raw
database error text is never echoed to the client.

**Error feedback repairs (2026-11-15, local; release pending).** Human-facing routes use
`lib/server-errors.ts` (`publicJson`) with the registered public copy and field-aware formatters in
`lib/errors.ts` / `lib/error-messages.ts`. Existing HTTP statuses, success bodies, machine error
discriminators and flattened field contracts remain compatible. Safe optional code/category/outcome
and full-path field metadata supplement them. Exception objects, SQL details/hints, stacks, parser
text and unknown provider messages do not become public error copy. Internal reference/version
validation prompts reopening the latest record rather than entering a UUID or retry key. Machine
Fleet/Workforce/webhook contracts retain their separate boundaries.

Browser callers use `lib/client-errors.ts` (`fetchPublic`, `readResponse`). Rejected fetches and
malformed responses become safe feedback; writes with an unknown result instruct the user to check
the authoritative record before submitting again. Explicit provider rejection remains distinct
from an unconfirmed payment. The walk-in and guest request/transport forms preserve retry identity
for unchanged details, and busy state is released on failure. Walk-in's optional arrival value is
empty, matching the current time-only API schema. A confirmed collection retains its receipt even
when refreshing the ledger fails. Guest checkout feedback does not assert an unconfirmed
reservation outcome. Guest reset/receipt delivery copy is separate from Admin SMTP setup guidance.

Existing field-error and dialog primitives provide input associations and focus. Dashboard
notification callers carry severity explicitly. Toast expiry promotes queued items, queued IDs are
deduplicated before sound, and toast children own their announcements without a nested live parent.
Catalog mutation errors stay visible inside their dialog. Payment-status polling stops after its
bounded attempts even when reads reject; it retains recovery guidance and a read-only status retry.
Guest cancellation submission errors appear in the review dialog footer above the action buttons,
outside the scrolling refund details and reason field.
Sensitive logging paths now use allowlisted codes and correlation references rather than raw
exception objects or database row details.

The approved audit and local verification are recorded in
`docs/qa/error-microcopy-audit-2026-11-15.md` and
`docs/qa/error-microcopy-implementation-2026-11-15.md`. The full suite passes 2,601 tests across 259
files on Node 22.22.2; typecheck/build and scoped lint (zero errors, 41 warnings) pass. Edge fixture
checks cover error feedback at desktop/tablet/mobile widths, not every hosted role/provider flow.
This repair adds no migration or dependency and has not been deployed.

## 12. Testing & verification

**Command gates (run 2026-09-09):** `npm run typecheck` and `npm run build` pass. `npm run lint`
passes with 72 warnings. `npm test` reports 52 passing / 2 failing files and 671 passing / 3
failing cases. The failures are stale UI expectations in `manager-reservations-panel.test.tsx` (two
ordering/label assertions) and `predictive-insights-panel.test.tsx` (one missing “Booked (fact)”
label assertion). `node scripts/system-test.mjs` was not run in this documentation-only audit because it
requires the configured live database; its design is described below.

**Receipt-surface gates (run 2026-09-18):** `npm run typecheck` passes and `npm run build`
succeeds. `npm run lint` reports 1 error / 146 warnings; the error is a pre-existing
`react-hooks/static-components` finding in `components/customer/customer-notification-row.tsx`
(the same code is present at HEAD and is untouched by this work). `npm test` reports 4 failing
cases, all inside the in-flight notification-history redesign
(`lib/notification-display.test.ts`, `components/customer/notification-history-modal.test.tsx`,
`components/customer/customer-shell-notifications.test.tsx`) — none of those files imports any
receipt module. Receipt coverage: `lib/receipt.test.ts` (eligibility matrix, row ordering and
emphasis, value identity between model and PDF, filename sanitisation, xref well-formedness),
`lib/receipt-route.test.ts` (404 for another guest's id, for unsettled money and for refunds;
email sent to the account address with the PDF attached; `EMAIL_UNAVAILABLE` never fakes a send),
plus `getCustomerReceipt` ownership cases in `lib/customer-ownership.test.ts`.

**Automated suite:** 54 files / 674 cases combine domain tests, migration/route contract tests, and
jsdom component tests. Domain coverage includes booking/availability, customer ownership and
workflows, Accounting, Admin/Owner governance, Front Desk operations/reports, Housekeeping,
Maintenance, transportation, guest-request batches/catalogue, physical rooms, room details,
manager attention/staff duty, approval display, durable notifications, auth/environment, theme,
analytics, advisory AI guards/tools/audit, and hashed QR tokens. Component coverage includes the
arrival and walk-in dialogs, Manager reservations/approvals/guest requests/staff duty/transportation,
predictive insights, HAVEN AI, booking expected-arrival and Pickup-time entry (both native
`<input type="time">`), QR scanning, breadcrumbs, and modal
focus behavior.

`lib/fake-supabase.ts` provides the in-memory query-builder subset used by domain tests.
Migration-content tests additionally assert SQL and route wiring (RBAC guards, immutability,
revoke/grant sets, and deliberately absent integrations). Gemini is mocked in the normal suite; no
real AI key or network call is used.

**Live system test** — `scripts/system-test.mjs` (results recorded in `SYSTEM-TEST-REPORT.md`):
a rollback-safe end-to-end run across all 8 access types. It opens one transaction, creates its own
fixtures (role actors + a private room type), runs **savepointed RPC assertions** (expected failures
inside SAVEPOINTs so the run continues), and **always rolls back** — no data is left behind
(attested at the end). RPC arguments are introspected from the **live schema** (identity argument
names, invoked positionally with parameter binding) so signature drift never breaks a call. Lanes:
Guest (far-out booking: Xendit payment → provider confirmation → requests → self-change → full-refund cancel), Front Desk +
Maintenance (interleaved: walk-in lifecycle on one room while the spare is maintenance-blocked,
proving availability math), Housekeeping (turnover lifecycle with the
required checklist and damage answer, **then the Manager inspection cycle**: policy turned on via the
Owner RPC — an ordinary cleaning is still Ready at once, the Manager sends that room back with a reason,
then a high-priority repair makes the cleaned room wait for the Manager, not assignable, every other
role refused, fail-with-reason → `reclean_required` + child reclean task, double-inspect refusal,
reclean pass → clean/available + `housekeeping_room_ready` audit), Accounting (settled-payment
immutability first, then the Owner processes the refund; the retired Accounting role is refused), Manager (escalation review on a
second paid stay), **Security** (real checkout, refund and booking-change calls by every role, a disabled Owner, an unknown user and nobody), **Front Desk daily
operations report** (submit → double-submit refused → manager returns → front desk resubmits →
manager acknowledges; RBAC + version guards exercised), **physical rooms** (front desk refused;
manager creates a room via `admin_create_room` — the fixture's own rooms come from the same RPC, so
no raw insert remains — rate copied from the type, operational state left to defaults, sellable count
rises; then `ROOM_NUMBER_TAKEN`, `ROOM_TYPE_NOT_FOUND`, `ROOM_HAS_FUTURE_COMMITMENT` on retype while
a confirmed reservation points at the room, `ROOM_HAS_ACTIVE_ASSIGNMENT` on deactivation,
`ROOM_CONFIGURATION_STALE`, retype succeeding after cancel, and deactivation dropping the room out of
`create_booking_hold`'s SQL gate — the §7.2 requalification's regression test), Admin/Owner
governance, an **innovation lane** (the DB contract behind §7.13: all six new tables exist with
RLS enabled and anon/authenticated denied; analytics model-run + prediction snapshot persist and
cascade; enum check constraints refuse bogus risk levels, AI features, movement directions and scan
results; inventory consumption movements aggregate for the forecast input; a QR token is stored as
a SHA-256 hash only, duplicate hashes are refused by the unique constraint, and every scan outcome
— authorized or ineligible — lands in `qr_scan_events`), a security cross-cut, and the rollback
attestation.

**Helper scripts** (§4): `verify-auth.mjs` (login probe against a configured environment),
`row-counts.mjs` (table census), `set-passwords.mjs` (activate + set real passwords on a fresh DB),
`ai-smoke.mjs` (opt-in live Gemini probe — one minimal call plus a model-listing check; never part
of CI/tests), `migrate.mjs` (legacy; **not** the supported migration path).

## 13. Security model

- **Server-only service role.** No `NEXT_PUBLIC`-exposed service key, no client-direct Supabase
  reads; the browser only reaches Next route handlers.
- **Deny by default.** RLS is on with zero public-table policies; EXECUTE on definer functions is
  revoked from `public`/`anon`/`authenticated` and granted to `service_role` only. Three migrations
  harden this, including `alter default privileges` (Supabase's defaults re-granted named-role
  EXECUTE on new functions — a PUBLIC revoke alone would miss it; memory:
  `supabase-anon-execute-grant-hole`). RLS policy caveat: the one `storage.objects` policy is the
  only data exposure, and it is intentional (public room photos).
- **Two-layer RBAC.** Route guard checks the JWT + a fresh `user_accounts` read; every definer RPC
  re-reads the actor's role with the null-safe `actor is null or` guard and refuses a deactivated
  account (`… and active`) even mid-session. Proof verification (deposits, stay payments) is
  Accounting's decision alone at both layers.
- **Stateless JWT re-validation** each request (`auth_version`/inactive → disabled).
- **Passwords** bcrypt (cost 12 at registration); seeded hashes neutralised in a migration; recovery
  tokens stored hashed, expiry + single-use, unauthenticated by design.
- **Immutability:** settled payments (economic fields **and status**) and the audit log are
  write-protected at the DB layer; money corrections are reversals/adjustments; financial documents
  and daily report snapshots are generated server-side and never updated.
- **Audit trail:** every privileged mutation appends to `audit_logs` (before/after jsonb).
- **Boot-time env validation**; demo mode is refused in production.
- **Client is untrusted:** request bodies zod-parsed; transportation preferences and request options
  re-validated server-side (the client never supplies the hotel side of a route or a report
  snapshot); RPC error text never echoed raw, friendly-path redirects only (`safeInternalPath`).
  Payment-proof images: browser MIME/filename never trusted (magic-byte sniffed server-side, at
  upload AND again at confirm), stored in the policy-less private `payment-proofs` bucket, served
  only via 60-second signed URLs to the paying guest or Accounting (§7.2), never sent to the AI
  layer, never public.
- **Private document reads**: payment-proof and uploaded guest ID routes record
  the actor and document reference before returning a non-cacheable signed link.
  The ID route is Front Desk only. Guest receipt access checks current ownership
  and settled payment eligibility, then uses issue-time stay details and tax
  when a stored receipt exists. See the private document register in
  `docs/ENTERPRISE_BOUNDARIES.md` for retention, hold and recovery decisions.
- **Server-only provider credentials.** Transportation uses local data by default, with
  explicit Fleet production and staging modes (§7.11). Fleet credentials are separate per
  direction and never public. No map service calculates charges. The
  **server-side Gemini client** (§7.13) also keeps `GEMINI_API_KEY` out of browser JavaScript
  (no `NEXT_PUBLIC_` variant exists), never logged, and never returned by any route; routes only
  report whether AI is configured.
- **AI is advisory and read-only** (§7.13). Server-side RBAC before any data
  fetch or Gemini call (manager/owner/admin; Ask HAVEN also other staff, each tool limited by role); no generic SQL tool — only an explicit registry of read-only functions
  returning aggregated, PII-minimized payloads; every response zod-validated before render; every
  interaction audited (`ai_interactions`) and rate-limited; Gemini cannot mutate any row, execute
  any RPC, or bypass any business rule — all operations still run through the existing role-guarded
  workflows. A step confirmed in HAVEN AI is sent by the person's browser to the page's own route, after they read and confirm it; a Gemini outage degrades to a message, never an error cascade.
- **QR codes carry no guest data and grant nothing on their own** (§7.13). Tokens are opaque
  crypto-random strings stored only as SHA-256 hashes; every scan re-validates session, role and
  current resource state (a cancelled or checked-out reservation can never initiate check-in);
  reservation tokens rotate on each fetch and expire; room tokens rotate only by explicit Manager
  action; every scan attempt writes an audit row; QR never bypasses check-in business rules.

## 14. Deployment & environments

Deployed to **Vercel** (project `haven-hotel-management`, see `HAVEN-FINAL-DEPLOYMENT-REPORT.md`
and `.vercel/project.json`; SSO-protected; Hobby-plan commit-attribution nuance noted in that report).
A fresh environment needs: Vercel env vars (`NEXTAUTH_URL`, `NEXTAUTH_SECRET`,
`NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `DIRECT_URL`, plus the innovation
layer's `GEMINI_API_KEY` / optional `GEMINI_MODEL` and `CRON_SECRET`), `supabase db push` for the
schema, then `set-passwords.mjs` on the empty database to create/activate the staff accounts.
`vercel.json` registers **two daily crons** (Hobby-plan Vercel allows daily only): 02:35 Manila
`/api/analytics/generate` and 09:05 Manila `/api/guest-reminders`, both with the `CRON_SECRET`
bearer (§7.13, §11); mid-day prediction refresh happens through the Manager's
[Refresh predictions] button. The local GitHub Actions CI workflow installs locked
dependencies, generates Next.js route types, and runs typecheck, lint, tests, and
build on push and pull request.

**Staff dashboard sections.** `components/manager/section-source.ts` names where each section's
records come from. The dashboard keeps the section that loaded the rows, ledger or error beside them and
shows loading until the open section's own answer arrives, so a page never receives another page's records.

**Error monitoring and uptime (Task 35, 2026-12-19).** `instrumentation.ts`
(`onRequestError`) sends every server request error, and the browser error boundaries
(`app/error.tsx`, `app/global-error.tsx`, the booking/account boundaries) send theirs through
`POST /api/monitoring/client-error`, to `lib/monitoring.reportError`. Each event is logged as
one `[haven-error]` JSON line (Vercel logs) with emails, phone numbers, tokens and ids masked,
repeats dropped for a minute, and posted to `ERROR_WEBHOOK_URL` (Slack/Discord/any JSON webhook)
when that variable is set. `GET /api/health` is public and returns only status, database
reachability and timing (200 or 503). `.github/workflows/uptime.yml` polls it every 10 minutes
once the repository variable `HAVEN_HEALTH_URL` is set; a failed run is the alert.
**Database backups (Task 36, 2026-12-19; owner decision pending).** The Supabase Free plan
takes no automatic backups; Pro keeps 7 days of daily backups and offers Point-in-Time Recovery as
a paid add-on (Supabase docs, checked 2026-12-19). Until the project owner turns those on, run
`node scripts/db-backup.mjs` (uses `DIRECT_URL`; needs Docker Desktop for the Supabase CLI dump) for roles, schema and data dumps in the
git-ignored `backups/` folder, and keep them encrypted and off the repository because they hold
guest data. Restore into a new project first, since a restore replaces the current database.
Storage objects (photos, proofs) are not in database backups.
**Schema snapshot (Task 40, 2026-12-19).** `supabase/schema.sql` is from 2026-09-06 and is
stale. `scripts/schema-snapshot.mjs` rebuilds it from the repository migrations on the disposable
CI database, and the CI database job uploads the result as the `schema-sql` artifact. The squash
into one baseline migration is planned in `docs/plans/2026-12-19-migration-squash.md` and waits for
the owner because it needs `supabase migration repair` on the production ledger.

The database CI job replays migrations on an empty database and on a legacy
Preview fixture with UUID room IDs. `20260826125340_normalize_legacy_room_ids.sql`
runs before the initial hotel schema so its foreign keys can target text room
IDs. It keeps existing IDs and relationships and skips databases that already
use text room IDs. For a future manual CLI rollout to a database with newer
versions in its ledger, review the dry-run output with `--include-all` because
this migration predates the initial schema.

## 15. Current gaps & deferred configuration

Honest inventory of what is **not** wired up yet (not prescriptions). Full split notes:
`docs/lacking-of-the-system/`.

- **Accounting is retired in production (2026-12-12).** Migration
  `20261212010000_retire_accounting_role` is applied to hosted Supabase and the one Accounting
  account is suspended. No day-close Manager is designated yet, so only the Owner can make money
  corrections. Static prototype HTML under `public/prototypes`
  and some historical copy still mention Accounting.

- **Guest online checkout uses Xendit sandbox (§7.2.2).** Guests can choose a deposit or full stay payment
  during booking. Front Desk collects later balances. Staff record refunds with the transaction reference.
  The guest-scoped payment status endpoint continues to support confirmation polling.
- **OTA/channel-manager integration is column-ready, nothing more (roadmap Phase 9B, 2026-09-30).**
  `reservations.external_channel` / `external_reference` / `external_synced_at` are nullable,
  start NULL on every row, and are read/written by **nothing** in the app (partial unique index on
  channel+reference when present). No sync code, cron, API route, or UI exists — a fake
  integration is never shown to users. A real channel manager is a future project: two-way
  availability/booking sync against the `room_is_sellable` predicate and rate plans.
- **Corporate and block bookings are a future project (roadmap Phase 9C).** One guest can book 2 to 4 rooms
  together (§6, "Several rooms in one booking"). There is no corporate billing entity, consolidated or split folio,
  room block, rooming list or attrition rule. A larger party needs more than one booking.
- **F&B / minibar need no new machinery (roadmap Phase 9D, 2026-09-30).** Posting arbitrary
  guest charges is exactly `post_folio_charge` (description + amount, audited, settles through
  `sync_invoice_financials`) — front desk posts restaurant/minibar charges the same way today.
  A dedicated F&B module (stock-linked menu, auto-posting) only becomes worthwhile with a real
  outlet operation.
- **Email is optional and SMS is not integrated.** When SMTP is configured, the server
  sends best-effort transactional copies for selected payment, request, and transportation events;
  durable in-app notifications remain authoritative. Email verification is off, and booking expiry
  still has no external reminder service.
- **Minimum-age enforcement is local.** Front Desk records DOB or exact age
  from official ID for the current primary guest's scheduled hotel check-in date.
  Production enforcement requires the matching migration/app release and explicit
  activation through the audited occupant policy.
- **Transportation stays usable without map services.** Locations can be entered
  as free text. Guest map pins assist address entry. The TomTom-priced variant
  was removed.
  `docs/TRANSPORTATION_FUTURE_ENHANCEMENTS.md` records the deliberately deferred work (route
  pricing and distance validation). Hosted Fleet connection acceptance remains pending
  (§7.11). Automatic status/fare authority,
  machine update/cancel and recovery lookup remain deferred.
- **`schema.sql` is a deployed-database snapshot, not a hand-maintained source of truth**
  (memory: `schema-sql-lags-behind-migrations`). It is regenerated with
  `npx supabase db dump -f supabase/schema.sql` when Docker and the linked database are available.
  At this audit it does **not** yet contain the local 20260918 request catalogue, 20260919 controlled
  room-exception inventory, 20260920 notifications, or 20260921 payment-proof changes. It also
  carries the
  btree_gist/Postgres builtin helper grants to `anon`/`authenticated` (harmless — those are not
  application RPCs; `lib/accounting.test.ts` asserts no application function is granted to
  them). Regenerate it after each feature block; `supabase/migrations/` stays the source of
  truth.
- **The formerly remote-only `room_is_sellable` helper is now captured in migration
  `20261102010000`**, after comparing the live body through the linked CLI. This closes the
  migration-only install gap once that migration is applied. Live RPC bodies can still drift
  (KI-003); read and compare the live definition before replacing an existing function.
- **Email login OTP is implemented but ships disabled (D-022, 2026-10-10).** The flow,
  policy columns, challenge table, RPCs, SMTP transport, and admin controls are live and
  migration-verified, but `login_otp_enabled` defaults off and delivery reports `Unknown`
  until SMTP (`SMTP_HOST/PORT/USER/PASSWORD/FROM`, `OTP_HASH_SECRET`) is configured and
  the admin connection test passes. Working SMTP on localhost does not guarantee delivery
  from Vercel — verify from the deployment environment before enabling. Enabling without
  delivery fails closed (nobody can sign in), which is the safe posture, not a defect.
- **Owner read-only security visibility is a follow-up.** The `security_policy_updated`
  audit trail already records every change, but the Owner dashboard has no security
  snapshot card yet. Owner mutation of low-level auth configuration is out of scope
  by design.
- **No per-session revocation control exists.** Sessions are stateless JWTs: changing
  timeout policy never corrupts or revokes existing sessions (grandfathered, then
  enforced at the next validation), and there is no "revoke all sessions" action —
  emergency invalidation remains `auth_version` rotation, which disables tokens at the
  next check.
- **`rooms.rate` and `rooms.amenities` are vestigial.** `rate` is read by no SQL function and only
  displayed in the staff room card / detail modal; `amenities` is already shadowed by the room
  type's. `admin_create_room` copies `base_rate` in only to satisfy the NOT NULL, so the copy goes
  stale once a type's rate is approved upward. Dropping both columns is a separate cleanup.
- Demo-mode portals and `DataTable.tsx` are partially scaffolded rather than fully surfaced. Hotel
  inventory usage tracking is movements-based (§7.13). Replenishment has a local draft,
  approval and receiving lifecycle (§7.15); supplier transmission and external procurement
  integration are absent. `vendors`/`purchase_orders` retain local history and potential future
  mappings; their presence does not establish a live SCM connection (the unused `reviews`
  table was dropped).
- **Innovation layer limitations (§7.13, honest by design).** The dataset is young (system created
  2026-08-26), so occupancy pickup estimates and labor-hour figures start at "Limited" data
  quality and are always labeled with their observation basis rather than faked confidence.
  `inventory_movements` starts empty at deploy — the inventory forecast is movements-based only
  once history accumulates; until then items are flagged "not yet predictable" rather than
  guessed. Maintenance risk is room-scoped and expressed as recurring-issue
  risk, never a failure probability (the §7.6 asset registry does not feed the
  risk model — due dates are calendar facts, not predictions). Hobby-plan
  Vercel allows daily crons only — the analytics
  snapshot refreshes once per night plus on-demand Manager refresh.
- Production observability remains pending. Guest-facing behaviour depends on the
  provisional policies in §8 until real ones are configured.

## 16. Further reading

- `docs/PROVISIONAL_BUSINESS_POLICIES.md`, `docs/FRONT_DESK_OPERATIONS.md`,
  `docs/MANAGER_OPERATIONS.md` — current operational specs the workflows implement.
- `docs/TRANSPORTATION_FUTURE_ENHANCEMENTS.md` — what the transportation service deliberately
  defers.
- `docs/innovation-architecture.md` — the innovation layer's architecture and defense narrative
  (predictive analytics vs Gemini assistance vs QR operations, methodologies, security, limits).
- `docs/DIAGRAMS.md` — BPA, ERD, use-case, and WBS diagrams of the system (Mermaid).
- `docs/lacking-of-the-system/` — the full split gap list.
- `HAVEN-FINAL-DEPLOYMENT-REPORT.md` — deployment detail, env wiring, SSO/Vercel notes.
- `SYSTEM-TEST-REPORT.md` — recorded results of the live system test (§12).
- `DESIGN-STATUS.md` / `DESIGN.md` / `design-system/haven-hotel/` — the UI design system and its
  current status. `docs/HAVEN_UI_STANDARDS.md` is the binding interaction contract for shared
  controls — including the system-wide search/filter layout (search → quick chips → advanced →
  results, transparent wrapper, one surface per control, results containers retained) recorded
  as D-026.
- `docs/ui-motion-guidelines.md` — area-based UI motion policy: intensity matrix, motion tokens,
  reduced-motion contract, and bundle rules (GSAP in landing + auth chunks only).
- `research-paper/` — an earlier snapshot of the design (07 chapters; older than the current tree).
- `nano_bots/` — a notes vault.
- Migration-by-migration walkthrough: the fresh notes captured for this document (id scheme, basis
  points, timezone policy data, hold expiry, advisory locks + GiST backstop) mirror the migration
  set; for code-level reference, start at `20260826125341_initial_hotel_schema.sql` and read the
  migrations in filename order.
- Project memory (this session's persistent notes) records the drift/tooling facts this doc relies
  on: `supabase db push` over `npm run migrate`, `schema.sql` lag, the null-role guard rule, the
  anon-EXECUTE grant hole, live-vs-migration definer drift, and migration-number collisions between
  parallel sessions.
