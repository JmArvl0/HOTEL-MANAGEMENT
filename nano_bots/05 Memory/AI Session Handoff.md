# AI Session Handoff

## Public Booking Policy (2026-12-31)

[[2026-12-31 - Booking Policy My Dates]] on `codex/haven-booking-policy`
from `5fa7178a` covers My Dates, Answers search and the arrival guide.
Build, scoped lint, typecheck, five-width demo Edge QA and all 5,444 tests
passed on the final run. Policy previews and review images removed.
Homepage and Gallery choices remain pending in the root checkout.
All 47 policy, FAQ and public navigation checks passed again before
merge. No live record changes or deployment.

## Reservation history, reviews and pricing (2026-12-31)

[[2026-12-31 - Haven Insights]] on `codex/haven-insights` from `ccf04f67`.
Timeline with Desk search, Postcard with Spotlight and Gallery, Calendar
with Trends and a shared rate-plan desk. Typecheck, scoped lint, production
build, 5,437 tests and offline Edge checks passed. Removed the temporary
previews, archive, scripts and review images. All 169 post-cleanup tests passed.
Local changes only. No live writes or deployment.

## Group bookings, holds and reservation changes (2026-12-31)

[[2026-12-31 - Haven Journeys]] on `codex/haven-journeys` from `f9a42e83`.
Board with Floor plan and search, Ticket with Journey and payment Desk,
Compare with Calendar and timelines. Typecheck, scoped lint, all 5,419 tests,
production build, 125 offline Edge checks and six keyboard flows passed.
Temporary previews and review files removed. All 96 post-cleanup tests passed.
No live writes or deployment.

## Cancellation, refunds and folio corrections (2026-12-31)

[[2026-12-31 - Haven Resolutions]] on `codex/haven-resolutions` from f0acb705.
Desk, Settlement and Compare include Rooms, Timeline, Tracker, Ledger, Receipt
and Journal. Full suite passed before two final regressions were added. Final
focused tests, typecheck, lint, build and offline Edge passed. Review artifacts
removed. Local changes only. No deployment or live writes.

## Guest flags, room assignment and stay changes (2026-12-31)

[[2026-12-31 - Guest Flags Rooms and Stay Changes]] on
`codex/guest-flags-rooms-stay` from `b7d5a29f`. Desk, Floors with Compare
and Calendar are implemented. Typecheck, scoped lint, build and offline
Edge passed. The only full-suite failure was an outdated arrival source
assertion. Replaced it with rendered readiness coverage and verified 216
focused tests. Cleaned previews and reviews. No deployment or live writes.

## Occupants, identity review and fee posting (2026-12-30)

[[2026-12-30 - Occupants Identity and Fee Counter]] on
`codex/occupants-identity-fees` from `c9e2c0f2`. Floors with Register,
Compare and Counter with Receipt are implemented with existing role limits.
Typecheck, scoped lint, build, full suite checkpoint, 132 focused tests
after cleanup and offline Edge checks passed. The prototype lab and reviews
were removed. Verification preceded the requested merge to main. No live
transaction or deployment.

## Past checkout, room issues and day close (2026-12-30)

[[2026-12-30 - Checkout Room Issues and Day Close]] on `codex/checkout-issues-night-audit`
from `7aaefabd`. Desk and Clock, Compare and Floors with the issue trail,
and Day close Brief with receipts history and guided sign-off are implemented.
Typecheck, scoped lint, 5,324 tests, build and offline Edge passed.
Temporary previews and reviews removed. Authenticated live flows and physical
devices remain unverified. This checkpoint precedes the requested merge
and push to main. No database changes or deployment.

## Room QR and Express kiosk (2026-12-30)

[[2026-12-30 - Room QR and Express Kiosk]] on `codex/qr-placards-express` from
`5bf10506`. The user chose Front Desk check-in only. Guests present their QR.
No guest kiosk or key issuance. Old bookmarks return to My Stay. Room placards
and guest requests remain available. Restaurant POS gets the breakfast handoff.
Typecheck, scoped lint, 5,300 tests, build, local HTTP and offline Edge passed.
Temporary prototypes and reviews removed. Physical-device testing and restaurant
onboarding remain open. This checkpoint precedes the requested merge and push.
Keep deployment separate.

## Guest Timeline, staff AI and search (2026-12-30)

[[2026-12-30 - Guest Timeline Staff AI and Command Palette]] on
`codex/concierge-timeline-ai-brief-command` from `0c58e8d1`. Guest Timeline,
staff Brief / Guide / Pulse, and Split / Quick with per-account pins.
Typecheck, scoped lint, 5,255 tests, build and offline Edge checks passed.
Removed preview and review files, then 120 focused tests passed. No deployment.

## Account Index, Help Search and Stay guide Today (2026-12-30)

[[2026-12-30 - Account Index Help Search and Stay Guide Today]] on
`codex/account-index-help-search-today` from `1788168c`. Shared guest and
staff account Index, guest Help Search, stay-aware Today, reservation links
and dated breakfast tickets. Downloads hide rooms until check-in.
Typecheck, lint, production build, 5,227 tests and offline Edge checks
passed. Removed previews and review files, then passed 126 focused tests.
No live account checks or deployment.

## Guest Pass, Rewards Card and Notifications Brief (2026-12-30)

[[2026-12-30 - Guest Pass Rewards Card and Notifications Brief]] on
`codex/guest-pass-rewards-brief` from `6723f360`. Ride Pass with optional
Map, Rewards Card with interactive Ledger and Notifications Brief with
Inbox details. Includes stay links, redemption and staff bell surfaces.
Typecheck, ESLint, full suite, build and offline Edge checks passed.
Removed temporary prototypes and review files, then 193 focused tests
passed. Verification was local. No live authentication or deployment.

## Guest Pocket, Gallery with Tray and Wallet (2026-12-30)

[[2026-12-30 - Guest Pocket Gallery Tray and Wallet]] on
`codex/guest-pocket-gallery-wallet` from `ede1f2d1`. Guest My Stay uses
Pocket, My Requests combines Gallery and Tray, Payments & Folio uses Wallet.
Updated supporting details, sheets, receipts and links. Typecheck, ESLint,
5,181 tests, build and offline browser checks passed. Removed temporary
prototypes and review files. No live authenticated QA or deployment.

## Dashboard, Executive Operations and My Reservations (2026-12-29)

[[2026-12-29 - Dashboard Brief Executive Floor Map and Guest Stay Pass]]
on `codex/brief-floor-map-stay-pass` from `9014bda8`. Dashboard Brief and
Timeline, Owner Floor map and Watch, guest Stay pass and Calendar. Also
centered the bed symbols in Room Configuration. Typecheck, ESLint, 5,160
tests, build and offline browser checks passed. Removed study and review
artifacts and reran 228 tests. Authenticated QA remains. No deployment.

## Room Configuration, Haven Money and Security (2026-12-29)

[[2026-12-29 - Floor Studio Money Command and Security Journey]] on
`codex/room-studio-money-security` from `70fa4fd8`. Typecheck, lint, 5,143
tests, build and offline Edge checks passed. Removed studies and review
artifacts and reran 191 tests. Authenticated QA remains. No deployment.

## System Health, Integration Status, Policies and Payments (2026-12-29)

[[2026-12-29 - Health Command Policy Studio and Payment Diagnostics]] was developed
on `codex/health-command-policies-studio` from `640f3122`. Typecheck,
targeted lint, 5,133 tests, build and offline Edge checks passed. Removed
the study and screenshots, then reran 128 tests successfully. Authenticated
verification remains. Deployment remains on hold.

## Accounts, governance, Website Content and tabs (2026-12-29)

[[2026-12-29 - Accounts Roster Governance Desk and Website Studio]] was
integrated from `codex/roster-desk-studio-glide` at `e6ba1ba4`. Glide covers
all 11 menu groups. Typecheck, touched-file lint, 5,090 tests, build and offline
Edge checks passed. Removed the prototypes and review files and reran 84 tests.
Authenticated verification remains. No deployment.

## Fleet joint test preparation (2026-12-29)

[[2026-12-29 - Fleet Joint Test Preparation]] is on branch `fleet-joint-test`, not merged or deployed.
Adds Picked up, the driver's number for Front Desk, guest ride ratings and the lost-driver fix.
Apply `20261229010000_fleet_joint_test.sql` before deploying, then tell Fleet to switch on its side.

## Reports Trends and Audit Desk (2026-12-29)

[[2026-12-29 - Reports Trends and Audit Desk]] is implemented locally on
`codex/reports-trends-audit-desk` from `80966803`. Includes daily reports,
Audit Timeline, Security events and the Admin password reset audit.
Typecheck, changed-file lint, 5,069 tests, build and offline Edge checks passed.
Prototypes and review files removed. Authenticated checks remain. No deployment.

## Shorter staff menus (2026-12-29)

[[2026-12-29 - Shorter Staff Menus]] is merged from `claude/menu-97-to-71`.
Pages that belong together share one menu entry with tabs, 97 entries to 71.
No page, address, permission or database object changed. All 5,060 tests,
typecheck, lint, production build and sample-data screens passed. Signed-in
checks remain. Deployment remains on hold.

## Room Types & Photos and Promos & Stay Rules (2026-12-29)

[[2026-12-29 - Room Studio and Booking Rules Brief]] was developed on
`codex/catalog-studio-brief` in `.worktrees/haven-approvals-brief`. Manager,
Owner and Admin share Studio and Brief with Calendar. All 5,025 tests, 170
focused rechecks, typecheck, lint, production build and offline Edge passed.
Temporary prototypes and screenshots removed. Live accounts, storage and
database writes were not exercised. Deployment remains on hold.

## Hotel Operations and Staff & Duty (2026-12-28)

[[2026-12-28 - Operations Brief and Team Board]] is implemented on
`codex/operations-brief-duty` in `.worktrees/haven-approvals-brief`. Brief, Team
Board with Coverage and staff/guest Settings photos passed local checks.
5,003 full-suite tests, 54 final focused tests, build, typecheck, changed-file
lint and offline Edge passed. Prototype assets removed. Private storage and
live accounts were not exercised. Deployment remains on hold.

## Operational Handover and Lost & Found (2026-12-28)

[[2026-12-28 - Handover Brief and Lost and Found Desk]] is implemented alongside
Approvals in `.worktrees/haven-approvals-brief`. Brief replaces the old handover
queue. Desk and Gallery share items, search and role-scoped workflows. Cleaned
the studies and screenshots. Typecheck, app lint, 4,971 tests, 159 focused
rechecks, offline Edge and production build passed. Signed-in checks remain.
Vercel Git deployment is disabled for main. Deployment remains on hold.

## Approvals & Escalations (2026-12-28)

[[2026-12-28 - Approvals Brief]] replaces the earlier Inbox with Brief for
all authorized roles on `codex/haven-approvals-brief` in
`.worktrees/haven-approvals-brief`. Includes Front Desk exception filing,
Owner decisions and guest changes. Verified 4,945 tests, typecheck, scoped
ESLint, production build and offline Edge. Removed prototypes and captures.
Signed-in checks remain. No real records changed. Deployment remains on hold.

## Guest Requests and Hotel Supplies (2026-12-28)

[[2026-12-28 - Guest Requests Next up and Supplies]] covers the local work
on `codex/haven-service-shelves` in `.worktrees/haven-service-shelves`.
Next up, guest tracking, Shelves and Logbook share existing access rules.
Removed related previews and review captures. Typecheck, scoped lint,
production build, 4,927 tests and isolated Edge checks passed.
Signed-in workflows and live integrations remain unverified.
The parent checkout has separate changes. Deployment is on hold.
Vercel Git deployment is disabled for main.

## Maintenance Dispatch and service priority (2026-12-28)

[[2026-12-28 - Maintenance Prototype Study]] includes the implementation on
`codex/maintenance-dispatch-kit` in `.worktrees/haven-maintenance-dispatch`.
Dispatch, Floors, Route, 50 illustrations, private photo history and automatic
priority share the existing role permissions. Owner oversight stays read-only. Verified
VIP flags break routine guest-service ties for Front Desk and Manager.
Retired the Maintenance previews and review screenshots. Offline Edge used
sample data. Typecheck, scoped lint, all 4,927 tests (20s timeout) and the
production build passed. Live storage and signed-in end-to-end checks remain.
Vercel Git deployment is disabled for main. Deployment remains on hold.

## Housekeeping Split and icons (2026-12-28)

[[2026-12-28 - Housekeeping Prototype Study]] now includes implementation.
Split, Floors and phone Focus share task selection. The shift home, dialogs,
room history and read-only Owner reviews are updated. Reserve sparkles for AI
across Haven. Prototypes and temporary review screenshots removed.
Offline Edge and axe used sample data. The isolated branch based on main
passed typecheck, scoped lint, all 4,769 tests and production build.
Vercel Git deployment for main is disabled. No deployment requested.

## Check-in and Check-out Split (2026-12-27)

[[2026-12-27 - Check-in and Check-out Split]] covers the searchable queue,
role-specific review, payment, release, guest pass, kiosk and room handoffs.
Removed the study and review images. The isolated branch against main
preserves age verification and guest-list confirmation. Typecheck, scoped
lint, 4,753 tests and build passed. Edge and axe used sample data.

## Booking Gallery and Compare (2026-12-27, local)

[[2026-12-27 - Booking Gallery and Front Desk Compare]] covers guest search
through confirmation, group stays and the Front Desk New Booking and Walk-in
dialog. Prototypes and review images removed. Typecheck, scoped lint, 4,757
tests and build passed with homepage cache refresh warnings. Edge and axe
used isolated sample data. The isolated Booking branch passed 318 targeted
tests, scoped lint and typecheck against origin/main. No live checkout or deployment.

## Walk login (2026-12-27, local)

[[2026-12-27 - Haven Login Prototypes]] records the selected Walk transition.
The card taps while navigation starts. The unnumbered door opens directly
onto My Stay or the role dashboard. No hand or public landing page.
Typecheck, scoped ESLint, all 4,748 tests and build passed. Role checks used
sample sessions. Login prototypes and review files were removed. No deployment.

## Cash & Shifts (2026-12-27, local)

[[2026-12-27 - Cash and Shifts Split]] covers Split, the interactive Register
graph in Activity, count and follow-up flows, Manager review and Owner drawers.
The latter two summary feeds have no transaction links for a graph. Typecheck,
scoped ESLint, all 4,748 tests and build passed with homepage cache warnings
before cleanup. The isolated main merge passed 118 focused tests after the
cash-only ordering fix. Prototypes and review screenshots were removed per
AGENTS.md. No deployment.

## Billing Desk (2026-12-27, local)

[[2026-12-27 - Billing Desk]] covers the Desk with Ledger overview across
Front Desk, Manager, Owner and Guest. Typecheck, scoped ESLint and build passed
with homepage revalidation warnings. A fresh 253-test run covered both suites
that failed during the full run. Edge checks used isolated records. No deploy.

## Reservation Desk (2026-12-26, local)

[[2026-12-26 - Reservation Desk]] covers the shared Front Desk and Manager
workspace, inline Calendar, grouped queues, linked stay details and dialogs.
Edge used sample bookings with writes blocked. The combined runs cover 4,667
tests in 496 files. After keyboard and request handling fixes, 112 targeted
tests, typecheck, scoped ESLint and build passed. The build logged homepage
cache refresh warnings. No deployment.

## Room Board and Guest Concierge (2026-12-26, local)

[[2026-12-26 - Room Board and Guest Concierge]] covers the floor board,
inline calendar, guest directory, shared details and room configuration.
Existing access and actions remain role-specific. Edge checks used sample
records. Typecheck, scoped ESLint, build and 4,663 tests passed. No deployment.

## Owner Predictive Analytics UI (2026-12-26)

[[2026-12-26 - Owner Predictive Analytics UI]] records the approved compact
Owner header, development-only prototype, and seven-night occupancy bars.
The local integration preserves main's Weekly Plan and longer-range views.
No migration or deployment accompanies this change. Focused forecast and
prototype tests passed (39); signed-in Owner browser QA remains to be done.

## Staff dashboard branch reconciliation (2026-12-26)

[[2026-12-26 - Staff Dashboard Branch Merge]] records the merge of
`feature/staff-dashboards-2026-12-08` into main. Fourteen content conflicts were
resolved in favor of main's newer role workflows. The retained addition is a
development-only Housekeeping prototype and archived session notes; no migration
or deployment accompanies it. Typecheck, 49 focused tests, scoped lint, all
4,628 tests, and the production build passed. The full suite needed Node 26's
`--localstorage-file` option for its test workers. No signed-in browser QA was run.

## Admin sign-out and occupancy week (2026-12-26)

[[2026-12-26 - Admin history and occupancy week]] covers the two follow-ups to the seven-role production check. The Admin menu and command palette share the history fix. The graph and its prose use the same seven dates. No migration or setting changes.

## HAVEN AI booking release (2026-12-26)

[[2026-12-26 - HAVEN AI Production QA]] records the Owner-authorized release of `179d54e9` to main and Vercel production. All seven accounts signed in, and the three AI fixes passed on live. No migration. Older deployment notes below predate this release.

## Key Card login (merged, not deployed)

[[2026-12-26 - Key Card Login]]: branch `claude/project-thread-a1sxvt`, no migration, merged to main. Next: deploy with the Owner's go-ahead, then a real login of one guest and one staff account.

## HAVEN AI as a chat (merged, not deployed)

[[2026-12-24 - HAVEN AI Chat]]: branch `haven-ai-chat`, no migration. Fixes 5 problems from the live test. Next: deploy when the Owner says so (main also needs the waiting migrations first), then a signed-in check.

## HAVEN AI actions (main)

[[2026-12-24 - HAVEN AI Actions]]: branch `haven-ai-actions`, no migration, merged to main, not deployed. Next: the Owner deploys, then a signed-in check of one step for each role.

## HAVEN AI for every staff role (main)

[[2026-12-24 - HAVEN AI for All Roles]]: branch `haven-ai-all-roles`, no migration, merged to main, not deployed. Next: the Owner deploys, then a signed-in check of each role.

## Predictive Analytics improvements (main)

[[2026-12-23 - Predictive Analytics Improvements]]: branch `predictive-improvements`, on top of `haven-ai-per-role`, no migration, merged to main, live on 2026-12-24 (the Owner deployed main). Next: a signed-in check after one daily run.

## Serious room problems (main), live check fixes third round (merged)

[[2026-12-23 - Serious Problems Block Rooms]] and [[2026-12-23 - Manager Inspects After Repair]]: LIVE since 2026-12-24, both migrations applied. Next: a signed-in check.

[[2026-12-23 - Live Check Fixes 3]]: merged to main (`e58770e3`), not deployed. Migration `20261223030000_group_request_follows_booking` is applied. Next: the Owner deploys.

## One HAVEN AI per role (main)

[[2026-12-23 - HAVEN AI per Role]]: branch `haven-ai-per-role`, Owner and Manager, no migration, merged to main, live on 2026-12-24 (the Owner deployed main). Next: a signed-in check.

## Live check fixes, second round (main)

[[2026-12-23 - Live Check Fixes 2]]: branch `fix-live-check-2`, no migration, on main, not deployed. Next: deploy with the Owner's go-ahead, then check the signed-in pages and read the `[ai]` log lines for the HAVEN AI failure.

## Nightly room charges, Task 30 (pushed branch)

[[2026-12-23 - Task 30 Nightly Room Charges]]: branch `task-30-room-charge-posting`, one new migration, not merged or applied. Next: the owner's go-ahead to merge, apply the migration, then deploy, in that order.

## Haven Money and HAVEN AI

[[2026-12-23 - Haven Money 3O and HAVEN AI 3P]] finishes the 3G to 3P list. No database change. Next: check both in a signed-in session with real data before any deploy.

## Haven Cash Review

[[2026-12-23 - Haven Cash Review 3N]] replaces the Manager's Drawer & Refund Review tables with drawers by day, refunds by Finance step and a guided drawer review. No database change.

## Haven Folios (local commit)

[[2026-12-22 - Haven Folios 3M]] replaces the Manager's folio tables with departures, a List tab and a guided correction. No database change. Next screen is 3N Drawer and Refund Review, starting with recommendations.

## Haven Repairs (local commit)

[[2026-12-22 - Haven Repairs 3L]] replaces the Maintenance orders table with the floor map the user preferred, a ranked List tab and one next step per repair. No database or API change.

## Haven Supplies (local commit)

[[2026-12-22 - Haven Supplies 3K]] replaces the stock table and purchase-order cards with the approved Option A, including the guided count. No database or API change. Next screen is 3L Maintenance, starting with recommendations.

## Guest ride tracker (local commit)

[[2026-12-22 - Guest ride tracker]] replaces the guest ride cards with the approved map tracker and adds Fleet notices and pickup reminders. It takes the place of the dropped 3J redesign. Reminders need a scheduler to be set up. Next screen is 3K Hotel Supplies, starting with recommendations.

## Haven Services (local commit)

[[2026-12-22 - Haven Services 3I]] replaces the Request Types table with the approved guest-order list and one reviewed publish. 314 related tests, typecheck, scoped lint, a disposable PostgreSQL check and offline sample checks at 320–1180 px passed. Full suite, production build and signed-in checks remain open. Next screen is 3J Transfer Vehicles, starting with recommendations.

## Haven Team (local commit)

[[2026-12-22 - Haven Team 3H]] replaces the Staff & Duty screen with the approved team board. Focused tests, typecheck, scoped lint and offline sample checks at 320–1180 px passed. Full suite, production build and signed-in checks remain open.

## Haven Governance (local commit)

[[2026-12-22 - Haven Governance 3G]] replaces the Admin Reports section with the approved Option A. Focused tests, typecheck and scoped lint passed, plus offline sample checks at 320–1180 px. Full suite, production build and signed-in checks remain open.

## Early and late limits, Task 26 (2026-12-21, local)

Owner-set limits and fee rules, one Front Desk form for early check-in and late checkout, and server checks.
The approved policy (percentage fee, cleaning times, past checkout alerts, waivers) is built, with every setting empty.
Live since 2026-12-22 (`850e13fd`), with every setting empty. See [[2026-12-21 - Task 26 Early and Late Limits]].

## Haven main reconciliation

[[2026-12-22 - Haven main reconciliation]] combines local 6f585066 with GitHub e56fa48e. The shared compact booking calendar enforces stay rules. The three dashboards retain the authorized Promos & Stay Rules entry. The merged migration set matches the incoming main branch. No database changes or deployment.

## Haven Studio and Explore (local)

[[2026-12-22 - Haven Studio and Explore]] follows 3A–3B commit 0d1529ca. Website Content and Location & Places now include publication checks, section previews, map/list selection and pin impact review. Isolated sample verification only. Keep concurrent transportation changes out of any 3C–3D commit.

## Haven Command and Spaces (local)

[[2026-12-21 - Haven Command and Spaces]] follows local Pulse commit 2d18e383. Admin overview uses Pulse and the audit timeline. Physical rooms use the catalog editor with review and commitment restrictions. Gallery filters and photo ordering are shared across catalog roles. The 3A–3B changes are in the local Command and Spaces commit. Preserve unrelated Fleet work. No live writes or role sessions were tested.

## Haven Pulse (local)

[[2026-12-21 - Haven Pulse 2Z]] follows 2Y commit 0bc0e10f. Admin System Health and overview refresh, service explorer, ledger and reminder safeguards are in local commit 2d18e383. The checkpoint passed 3,725 tests. Final 151 focused tests, scoped lint, typecheck, production build and offline Edge passed. Reminder history and failed-only retry depend on the unapplied SQL draft in docs/plans/haven-pulse-reminders.sql. Check the live ledger before numbering. Preserve separate Fleet edits.

## Haven Security (local)

[[2026-12-21 - Haven Security 2Y]] adds the Admin sign-in workspace, current OTP activation check, policy review and paged recovery inbox. Included in the local 2Y commit. The checkpoint passed 3,732 tests. Final scoped changes passed typecheck, lint, 204 focused tests, offline Edge and production build. Live database and SMTP checks remain open. Preserve concurrent Fleet work.

## Haven Access (local commit)

[[2026-12-21 - Haven Access 2X]] follows the Custom range commit b988f1e6. Admin and Owner Access changes were committed as c2e8e881. The initial checkpoint passed 3,722 tests and production build. The follow-up profile and role redesign passed typecheck, scoped lint, 161 focused tests and offline Edge at 320–1350 px. Live RPC and device checks remain open. Isolate the 2X sections of shared notes from Fleet and other concurrent edits.

## Haven Activity (local)

[[2026-12-21 - Haven Activity 2W]] covers Owner and Admin activity at 72af9e2a. The follow-up Custom range simplification passed isolated focused tests, lint, typecheck and offline Edge. [[2026-12-21 - Compact date pickers]] adds the shared calendar to the app. The earlier 2W checkpoint passed the isolated full suite and production build. The calendar preview covered blank and populated fields in both themes across four screens. Physical mobile, authenticated and database performance checks remain open. Preserve concurrent Fleet and mobile-map work.

## Haven Reports (local)

[[2026-12-21 - Haven Reports 2V]] covers Manager and Owner comparisons, saved-day navigation, exports and checkout linkage. Isolated tests, build and offline Edge checks passed. Authenticated QA and deployed relationship verification remain open. Preserve concurrent Fleet and mobile-map work.

## Haven Decisions (local)

[[2026-12-21 - Haven Decisions 2U]] covers the Owner decision inbox, comparisons, confirmation and history. Isolated checks and sample Edge QA passed. Authenticated QA remains open. Preserve separate transportation and mobile-map work.

## Haven Oversight (local)

[[2026-12-21 - Haven Oversight 2T]] covers Owner operations, department queues and room impact. Local checks passed. Authenticated QA remains open. Keep concurrent Fleet and mobile-map edits separate.

## Haven Executive (local)

[[2026-12-21 - Haven Executive 2S]] covers the Owner dashboard. Isolated local tests, build and sample Edge checks passed. Authenticated end-to-end QA remains open. Preserve concurrent Fleet and mobile-map changes.

## Haven Brief (local)

[[2026-12-21 - Haven Brief 2R]] covers the Manager overview, agenda and weekly planner. Local checks passed with isolated sample data. Authenticated staff QA remains open. Keep concurrent Fleet and mobile-map changes separate.

## Mobile map QA (local)

[[2026-12-21 - Mobile map emulation]] documents the Edge iframe scale mismatch, mobile-chrome configuration fix and regression test. 126 targeted tests passed. No production changes. Physical phone check outstanding.

## Manual Fleet follow-ups (local)

[[2026-12-21 - Manual Fleet follow-ups]] adds Front Desk logging and monitoring. Live reads verified. [[2026-12-21 - Manual transportation browser QA]] covers the original findings. [[2026-12-21 - Transportation UI polish]] resolves all three in isolated Edge tests. [[2026-12-21 - Front Desk Supabase follow-up QA]] verified all four manual events after reload against Supabase. QA account disabled. Deployment pending.

## Transportation Phase 1 (local)

[[2026-12-21 - Transportation Phase 1]] monitoring remains local. [[2026-12-21 - Transportation ledger sync]] reconciled both migrations and verified the live follow-up log. All 200 versions match.

## Haven Operations Hub 2P (2026-12-21, local)

Role-scoped brief, follow-up agenda, emergency register, investigation comparison,
day-close safeguards, fee directory and merge review are implemented. The
redesign uses flat summaries, a sortable agenda and inline pair reviews. Browser
checks used offline samples only. No database work for 2P. Separate concurrent
Fleet work is outside this scope. See [[2026-12-21 - Haven Operations Hub 2P]].

## Transportation Phase 0 (2026-12-21)

[[2026-12-21 - Fleet Phase 0]] covers the partner brief and four past pickups awaiting reconciliation. No resend. Fleet and Accounting approval pending.

## Haven Dispatch 2O (2026-12-20, local)

Transportation uses shared workload cards, Inbox, mobile Focus and versioned
trip actions. Haven Today links to the exact leg, including later pages.
Return routes start at the outbound drop-off. Typecheck, changed-file lint,
3,609 tests, a final 119-test run and production build passed. Edge used
sample data only. No migration or live write. See [[2026-12-20 - Haven Dispatch 2O]].

## Haven Today 2N (2026-12-20, local)

Front Desk now has a unified priority list, four linked cards, hotel-time
schedule, room coverage, cash, follow-ups and stay search. Manager retains
its own view. Typecheck, changed-file ESLint, 3,536 tests and the production
build passed. Offline Edge used sample stays. No live writes or migrations.
The prior 2L changes are still local. See [[2026-12-20 - Haven Today 2N]].

## Approvals & Escalations 2L (2026-12-20, local)

Role-specific workload counts, Inbox and phone Focus, comparison details,
confirmation and activity history are implemented. Typecheck, ESLint, 3,527
tests and production build passed. Edge used isolated sample requests.
No live mutations or migrations. See [[2026-12-20 - Approvals and Escalations 2L]].

## Daily Operations Report 2K (2026-12-20, local)

Report history, date-safe previews, exact cash totals, Manager decisions
and revision history are implemented locally. Typecheck, ESLint, 3,524
tests and the production build passed. Edge used sample data. No live writes
or migration. See [[2026-12-20 - Daily Operations Report 2K]].

## Operational Handover 2J (2026-12-20, local)

Workload cards, Inbox and phone Focus, scoped source suggestions, Cash links
and the acknowledgement and resolution timeline are implemented locally.
Typecheck, ESLint, 3,506 tests and production build passed. Edge used sample
records. No live writes or migration. See [[2026-12-20 - Operational Handover 2J]].

## Cash & Shifts 2I (2026-12-20, local)

Shared drawer KPIs, final count review, Inbox and phone Focus for cash
handovers, activity and filtered shift history are implemented locally.
Typecheck, ESLint, all 3,489 workspace tests on rerun and production build
passed. Edge used sample data. No live writes or migration. See
[[2026-12-20 - Cash and Shifts 2I]].

## Staff Inbox and guest directory (2026-12-20, local)

Lost & Found and Housekeeping use Inbox and phone Focus. Guest Management
uses the compact directory and wider profile with Requests. All three have
workload KPI filters. Transportation is deferred. Checklist and inspection
choices prefill existing confirmation forms. ESLint, typecheck, 3,485
workspace tests and production build passed. Edge used sample records.
No live mutations. See [[2026-12-20 - Staff Inbox and guest directory]].

## Guest Requests Inbox, Focus and staff KPIs (2026-12-20, local)

2H now uses desktop Inbox and mobile Focus with one page scroll. Shared
workload cards replace the joined strips on requests, rooms, bookings,
approvals and four accounting ledgers. The four other queue/detail
screens were reviewed only. No migration, deployment or live mutations.
Typecheck, touched-file ESLint, 3,482 workspace tests and production
build passed. Edge used sample records. See [[2026-12-20 - Guest Requests Inbox and staff KPIs]].

## Front Desk Guest Requests 2H (2026-12-20, local)

Room-first queue, filtered counts, live stock context, guest notes and
role-scoped decisions now share the staff design. Approval refreshes
before switching queues. Typecheck, changed-file ESLint, 78 focused
tests, 3,477 workspace tests and the 168-page build passed. Edge used
sample data and simulated writes. Live sign-in, RPCs and stock movement
remain unverified. No migration or deployment.
See [[2026-12-20 - Guest Requests]].

## Front Desk Guest Management 2G (2026-12-20, local)

The directory and reservation dialog now share guest details, history,
flags and protected editing. Mobile waits for selection. Typecheck,
changed-file ESLint, 79 focused tests, 3,469 workspace tests and the
168-page build passed. Edge used sample data. Live sign-in and saves
remain unverified. No migration or deployment.
See [[2026-12-20 - Guest Management]].

## Front Desk booking creation 2F (2026-12-20, local)

Walk-in and New Booking share the guest, stay and review dialog. Checking
an uncertain request is read-only. A changed rate shows comparable totals.
Both confirmation views follow the staff theme. Task dialogs center above
700px and use mobile sheets below that breakpoint. Build, typecheck, lint,
103 focused and 3,459 total tests passed. Edge used sample data only.
No migration or deployment.
See [[2026-12-20 - Walk-in and new booking]].

## Front Desk booking list 2E (2026-12-20, local)

The shared list now shows daily priorities, stay and payment details,
arrival checks and role-specific next actions. Six optional filters apply
before pagination. Checkout opens review. Build, typecheck, changed-file
lint, 3,453 tests and a 116-test focused run passed. Edge used sample
responses. Signed-in QA with a real hotel dataset remains unverified.
No migration or deployment. See [[2026-12-20 - Booking list and reservations]].

## Front Desk room planning 2D (2026-12-20, local)

Calendar and Rack now share room states, search and quick navigation.
Compact and Detailed cards, the mobile agenda and sheet actions are local.
The rack query retains checked-in guests and balances on departure day
without adding a calendar night. Both approved Option A designs are local.
Attention buttons show status dots and reasons. Inset room actions emphasize
ready check-in and due checkout in both themes and densities.
Production build, typecheck, touched-file ESLint and 3,443 tests passed.
Edge exercised the components with sample responses. Authenticated staff
QA and real device performance remain unverified. No migration or deployment.
See [[2026-12-20 - Room calendar and room rack]].

## Homepage rooms and location (2026-12-20, deployment pending)

The homepage keeps each section's last good public data during failed refreshes.
Rooms and location recover on cold reads. Sample room photos ship locally.
Build, typecheck, touched-file lint, 3,433 tests and Edge outage checks passed.
Homepage commit `d6897098` needs no migration. The Owner will deploy manually.
See [[2026-12-20 - Homepage room and location recovery]].

## Shared account navigation (2026-12-20, local)

All seven roles now use AccountSidebar with three desktop layouts, a mobile
drawer, per-account shortcuts and shared ink-fade theme feedback. The
production build, typecheck, lint and 3,423 tests passed. Edge used sample
data in a temporary harness. No migration or deployment. See [[2026-12-20 - Shared account navigation]].

## Guest portal 1A–1E (2026-12-20, local)

Checked-in guests go straight to Request service for their stay. Billing,
services, account and rewards now share the guest layout and status rules.
Password match feedback now sits below confirmation, separate from the checklist.
Incorrect current passwords get a focused inline error. The local preview only
checks sample inputs. Typecheck, lint, 3,418 tests and production build passed.
Edge used sample data. This local checkpoint follows Front Desk `03ceeb96`.
See [[2026-12-20 - Guest portal 1A to 1E]].

## Front Desk refinement (2026-12-19, local)

2A–2C now share a guest-first header, compact folio and explicit checkout review.
Payment drafts are per method. Receipt balances use the issued snapshot, and
settlement uses the refreshed balance. Check-in preserves guest edits between
steps and prioritizes ready rooms. Build, typecheck, targeted ESLint, 3,391
tests and the final 75 focused checks passed. See [[2026-12-19 - Front Desk refinement]].

## Front Desk check-in (2026-12-19, local)

Phase 2C reuses the shared guest register, folio and payment surfaces. The arrival
checklist separates room selection from readiness and guides final review.
Typecheck, touched-file lint, production build and all 3386 tests passed.
Browser coverage and limits in [[2026-12-19 - Front Desk check-in]].

## Front Desk billing and checkout (2026-12-19, local)

2A and 2B implemented in the reservation workspace. Shared payment sheet and receipt,
balance-aware review and explicit departure confirmation. No database changes.
Build, lint and typecheck passed. One suite failure cleared on focused rerun.
Browser fixture scope and verification in [[2026-12-19 - Front Desk billing and checkout]].

## Guest experience (2026-12-19, local)

Five guest workspaces polished. Shared Password options disclosure in guest and staff settings.
Build, lint and typecheck passed. Full suite failures cleared on targeted reruns.
Guest account now uses page navigation. Guest countdown hidden, expiry enforced.
Profile reuses the sign-up phone picker. Theme icons fixed. New passwords now
require 12 characters, both letter cases, a number and a special character.
Login unchanged. Guest task forms use bottom sheets at both widths, quantity
popovers for towels and pillows, and a separate centered cancellation confirmation.
Build and 3,341 tests passed. Prototype and review screenshots removed.
Rewards, folio and guest dialogs updated. Browser coverage and gaps in [[2026-12-19 - Guest experience]].

## Maintenance home and request-to-work-order fix (2026-12-15, branch `maintenance-dashboard`)

Maintenance Dashboard (and the top of the Manager's Maintenance section) shows "What to fix
first": open work orders with arriving-guest and in-room flags first, KPI cards (open, arriving,
critical/urgent, oldest open), preventive service due from the existing equipment register (read
only; no schedule model added because schedule creation was retired on 2026-11-23) and repeat
problems (same room and category, 2+ in 90 days). Migration `20261215100000` makes completing a
maintenance guest request close its linked work order with a required repair note
(`scripts/guest-request-work-order-db-test.mjs`, also in CI). Checks: tsc 0, lint 0 errors,
3,321 tests, build, audit 0, DB 35 pass with the known 10 failures, browser 72/72.
Findings: Maintenance has no Guest Requests screen today, so the old bug was reachable only
through the API; approving a maintenance request fails when its reservation has a room id but
no room number. Fixed the same day by `20261215110000` (room number from the room record,
null-only backfill with an audit row; `scripts/maintenance-request-room-db-test.mjs`). Still open:
a booking with no room at all cannot open a maintenance work order. Live since 2026-12-19: merged
in `2eef7250`, migrations applied, `31ca7927` deployed (see Current Status).

## Owner business performance (2026-12-15, branch `owner-dashboard`)

The Owner home now opens with "How the business is doing": KPI cards (occupancy, ADR,
RevPAR, room revenue; tonight or this month vs last week/month/year), a 30/90-night revenue
trend, the next 30 nights on the books, booking sources and cancellation/no-show rates. It
uses the Owner-only `GET /api/owner/performance`; no migration. Checks: tsc 0, lint 0 errors,
3,294 tests, build, audit 0, DB 34 pass with the known 10 failures, browser 41/41.
Not merged or deployed. Gaps: no OTA source is recorded; Revenue/Occupancy Forecast pages are
shared with the Manager, so they were not restyled.
Release: merged into main on 2026-12-15 at the Owner's request (re-checked: 3,294 tests, build,
audit 0, DB 34 pass with the known 10 failures). Deployed with `31ca7927` on 2026-12-19. That
deploy also carried the Front Desk Today panel, the dev audit fix and the booking flow polish.

## Verified payment receipt (2026-12-15)

Booking confirmation shows the approved receipt after Xendit settlement.
The existing guest payment read also returns checkout amount and wallet.
Motion is CSS-only and respects reduced motion. No migration or live charge.
See [[2026-12-15 - Verified payment receipt]].

## Footer and social links (2026-12-15)

The homepage closing card and shared footer now use the approved navy
and gold design. Website Content → Footer & social links supports ordered
profile links through the existing publish workflow. Unconfigured demos
start with four editable platform homepage links. Client profiles exclude
those defaults. No live links were published during testing.
See [[2026-12-15 - Footer and social links]].

## Homepage location recovery (2026-12-15)

Failed homepage guide snapshots recheck the public API once. A persistent
outage keeps a compact retry section, with Front Desk only when contact
details are present. See [[2026-12-15 - Homepage location recovery]].

## Manage reservation (2026-12-15)

Manage reservation now prioritizes stay dates, room photos and the pass.
Charges & payments separates deposits, balance terms and final settlements.
Build, typecheck, touched-file ESLint and 3,277 tests passed. Edge checks
used sample bookings and a signed-out local production visit.
See [[2026-12-15 - Manage Reservation UI]].

## Booking confirmation (2026-12-15)

Confirmation shows the booking reference, scheduled times, eligible Express
Pass and payment summary. A pending review hides retry and refreshes the
available actions. Build and 3,269 tests passed. Browser previews use sample
reservation data. See [[2026-12-15 - Booking Confirmation UI]].

## Reservation deposit (2026-12-15)

Review and Payment share a visible countdown and a responsive stay summary.
Guests see the amount due and balance when choosing a deposit or full payment.
Browser QA used a sample hold and blocked payment requests.
See [[2026-12-15 - Reservation Deposit UI]].

## Room selection and visitor details (2026-12-15)

Local room selection now shows shared rates once above each room's status
and booking options. Visitor details keep the stay summary alongside the form
with jump links on mobile. All 3,265 tests passed. No change to reservation
or payment rules. See [[2026-12-15 - Room Selection and Guest Details]].

## Public room search (2026-12-15)

The local search page keeps Edit stay or Add dates visible while scrolling.
Dates start blank in browse mode. The room list sorts by stay total, starting
nightly price or capacity. See [[2026-12-15 - Guest Room Search]].

## Homepage stay planner (2026-12-15)

The homepage centers desktop links and places Book your stay on the right.
The planner requires two guest-selected dates and picks up any dates chosen
in the hero. The merge keeps main's phone scrolling and checkout handling.
No migration changes. See [[2026-12-15 - Homepage Stay Planner]].

## Production release: holidays, cancellations and revenue forecast (2026-12-15, Task 10)

Live at `haven-hotel-management-ten.vercel.app`, deployed by the Owner from `main` `f7bf5e6c`. The new forecast
routes answer on the live site (sign-in required), so Task 10 is live. The commit shown in Vercel was not checked.
The release also has the HTTP security headers (CSP report-only), the staff reset safeguards and the lint cleanup.

- Hosted migration `20261213070000_hotel_events` was applied at 08:16 PHT on 15 December without errors. All 190
  migrations match the repo. 40 holidays are seeded, 2 marked to confirm. Only the app server can read the table.
  Account, reservation, payment, room, audit and saved accuracy counts did not change.
- Checked live, signed out, at 375px and 1440px: home, login and room search load without console errors
  (report-only CSP messages left aside).
- Not checked yet: the forecast screens while signed in. Saved accuracy results start again with the new model
  versions at the next daily job, about 02:35 PHT.
See D-045 and [[2026-12-13 - Holidays Cancellations Revenue Forecast]].

## Release batch: Front Desk Today, dev audit, Preview fix (2026-12-15)

Merged into `main` with the Owner's approval: `front-desk-dashboard`, `fix-dev-audit` and
`fix-supabase-preview-reviews`. **No database update is needed; deploy any time.**

- Front Desk "Today" panel on the Front Desk and Manager home (`GET /api/front-desk/today`,
  `lib/front-desk-today.ts`): late arrivals, payment due, VIP flags and notes, transfers, ready rooms
  per room type with a shortage warning, stays still to check out. Manager sees no amounts. No migration.
- Dev audit: `fix-dev-audit`'s lockfile conflicted with main's own audit, so the lockfile was rebuilt from
  main's with `npm audit fix` (no `--force`). `npm audit` reports 0.
- Supabase Preview: the pre-step `20260826125340_normalize_legacy_room_ids` now also converts legacy uuid
  guest and reservation IDs to text. Production already has this version in its ledger and uses text IDs,
  so nothing runs or changes there. CI replays the case with `--legacy-guest-ids`.
- Not checked yet: the Today panel on the live site while signed in.

## Security integration (2026-12-15)

All 194 migration versions matched the hosted database after the maintenance procedure fix.
The live read-only report returned no unexpected grants, missing search paths or tables with RLS disabled.
See [integration and migration verification](Sessions/Codex/2026-12-15%20-%20Security%20Integration.md).

## Cron and AI security (2026-12-15)

Local branch `codex/haven-security-cleanups` has the cron, concierge, rate limit and error handling changes.
See [verified results](Sessions/Codex/2026-12-15%20-%20Cron%20and%20AI%20Security.md). No migration or deployment.

## Database security check (2026-12-15)

`codex/haven-security-check` adds a SELECT-only report and a CI check on a local migration replay.
Apply `20261215010000_restrict_public_function_execute.sql` to remove ten historical PUBLIC grants before expecting an empty permissions report. No hosted checks or changes.
See [[2026-12-15 - Database Security Check]] and `docs/runbooks/security-check.md`.

## Development dependency audit (2026-12-14)

`codex/haven-dependency-audit` starts at `c0cf8c74` separately from Tasks 3 and 4. Production audit stayed clean.
All high and critical development findings were resolved. Nine moderate findings remain. CI reports production findings after installation without blocking. See [[2026-12-14 - Dependency Audit]].

## Guest hold cap and identity retention (2026-12-14)

Local branch `codex/haven-holds-identity-retention` from main at `c0cf8c74`. Before deploying this branch apply
`20261214010000_guest_hold_limit` and `20261214020000_identity_media_retention` in order. No live changes.
The Admin/Owner cleanup defaults to preview. Guest ID files without verified historical reservation links stay untouched.
See [[2026-12-14 - Hold Limit and Identity Retention]] for checks, paths and the private bucket inventory.

## Lint cleanup (2026-12-14)

Local branch `codex/haven-lint-cleanup` starts at the Task 1 and 2 merge `1480b73b`. All 3,152 tests and the production build passed.
ESLint found only six unused names in the two protected files. Leave those files untouched.
See [[2026-12-14 - Lint Cleanup]] for the changed files, checks and separate Supabase Preview failure.

## HTTP security headers (2026-12-13, Task 1)

Global CSP is report-only on `codex/haven-security-headers`. Local Edge and image API checks passed.
Review a week of preview console results before enforcing. Preserve both image APIs' stricter policies.
See [[2026-12-13 - HTTP Security Headers]] for checks and the unrelated test timeout.

## Staff reset safeguards (2026-12-13, Task 2)

`codex/haven-staff-reset` requires an HTTPS `NEXTAUTH_URL` for production staff reset emails.
Pre-bcrypt checks and post-reset alerts passed the local production test with a loopback mail server.
No new migration. See [[2026-12-13 - Staff Reset Safeguards]].

## Production release: forecast check and 30/60/90-day outlook (2026-12-13)

Live at `haven-hotel-management-ten.vercel.app`, deployed by the Owner (`65a6d585` was the commit to deploy).
The two new forecast routes answer on the live site, so Tasks 8 and 9 are live. The commit shown in Vercel
was not checked. The release also has the `ws` update and two HAVEN AI card display fixes.

- Hosted migration `20261213060000_analytics_backtests` was applied at 17:22 PHT without errors. All 189
  migrations match the repo. Account, reservation, payment, room and audit counts did not change.
- Checked live, signed out, at 375px and 1440px: home, login and room search load without console errors.
- Not checked yet: the forecast screens and the AI card fixes while signed in, and the first saved accuracy
  check. The daily job runs about 02:35 PHT.

See [[2026-12-13 - Forecast Check and Longer Outlook]] and [[2026-12-13 - Combined Test and AI Card Fixes]].

## Production release: email-code sign-in and password recovery (2026-12-13)

Live at `haven-hotel-management-ten.vercel.app`, deployed by the Owner from `main` (`ba5c95b5` was the
commit to deploy; the live login page shows the new form, the commit shown in Vercel was not checked).

- The five hosted migrations `20261213010000` to `20261213050000` were applied at 10:59 PHT without
  errors. All 188 migrations match the repo. Account counts did not change.
- No fresh data backup: the full dump needs Docker, which the release laptop does not have. The last
  good dump is 9 December. `HAVEN-db-backups\rollback-functions-before-20261213.sql` restores the old
  functions only, not data.
- Every guest account from before this release must enter an emailed code once at password sign-in, so
  test guests with made-up email addresses can no longer sign in.
- Not checked yet: a real login code, staff sign-in and Forgot password on the live site.

## Staff recovery without a selfie (2026-12-13, live)

No password reset needs a selfie. Every reset is still logged and old selfies are kept.
See [[2026-12-13 - Recovery Without Selfie]].

## Guest password recovery (2026-12-13, live)

Active guests can use their emailed reset code to
set a first or replacement password in the same browser. Staff and administrator
recovery use an emailed or issued one-time link.
See [[2026-12-13 - Guest Password Recovery]] for local checks.

## Production release: Tasks 1, 2, 5 and 6 (2026-12-12)

Live at `haven-hotel-management-ten.vercel.app` from `main` `8a070974`, deployed by the Owner in Vercel
(the new build was confirmed live; the commit shown in Vercel was not checked).

- Hosted migrations `20261212010000` and `20261212020000` applied at 22:29 PHT; all 183 match the repo.
- The one Accounting account is suspended, not deleted. At the Owner's request the suspension was
  recorded under a temporary System Admin with no usable password, disabled in the same transaction.
  It cannot be deleted because audit history is immutable. Leave it inactive.
- No fresh data backup: `pg_dump` failed and the project has no managed backups. The last good dump is
  9 December. `HAVEN-db-backups\rollback-functions-before-20261212.sql` on the release laptop restores
  the old functions only, not data.
- Checked live: home, room search, included-tax text, cancellation deadline. Not checked: signed-in
  Owner, Manager and Housekeeping screens.

Open items: reset the exposed database password; designate a day-close Manager (until then only the
Owner can make money corrections); operating-day
tracking stays off until go-live (`docs/runbooks/night-audit-go-live.md`).

## Homepage design (2026-12-13)

The approved header retains the bedroom hero and booking bar. Amenities & dining
shares one navigation link. The dining image zoom stays inside the card.
Inside Haven uses expanding Shutters, a Cinema viewer and a filtered All photos
dialog. Its heading and photo labels match the Rooms typography. The integration
retains the mobile scrolling rules from main. See [[2026-12-12 - Landing Page Proposal]].

## Guest sign-in by email code (2026-12-13, live)

"Send login code" on the login page, for guests only. Accounts made by booking have no password;
guests can create one after booking or from the profile. Staff sign-in is
unchanged. See [[2026-12-13 - Guest Email Code Sign-in]].

## Booking without an account (2026-12-13, live)

Visitors go from a room straight to guest details, confirm an emailed code, and get the normal room
hold. The code finds or creates the guest account. New sign-ups, and guests whose email was never confirmed, must also enter a
code to sign in. See [[2026-12-13 - Book Without Account]].

## Room card buttons (2026-12-13, live)

Book and detail buttons no longer get cut off on narrow room cards. CSS only.

## Housekeeper Home (2026-12-12, live)

Home now explains every priority card and adds re-cleans, my guest requests, Do Not Disturb rooms
and low supplies, each hidden when empty. Completing a guest request
now also completes its room task (migration `20261212020000`). See [[2026-12-12 - Housekeeper Home]].

## Room card price clarity (2026-12-12, live)

Guest room cards show the included taxes and service charge and the cancellation deadline for the
chosen dates, both from the operational policy. Card total = reservation total = invoice amount,
and receipts split VAT out of it. The Owner decided against a senior/PWD discount in online
booking; a Front Desk version is undecided. Not yet viewed live: the signed-in Find a Room page.

## Night audit go-live prep (2026-12-12, live)

Task 2 is prepared on a branch cut from Task 1: a local end-to-end rehearsal script, a
plain-English runbook with a defense demo, and clearer close messages. No production change.
See [[2026-12-12 - Night Audit Go-Live Prep]].

## Accounting role retired (2026-12-12, live)

Accounting is removed from the product; its duties move to the designated day-close
Manager (within an Owner-set correction limit) and the Owner. One new migration,
`20261212010000_retire_accounting_role`, is applied to the hosted database. Typecheck is clean, 2,996 tests
pass, and the new DB test passes 12/12 with no DB test regressions.
See [[2026-12-12 - Retire Accounting Role]].

## SMTP guest email (2026-12-12)

The server now sends guest and account email through the same SMTP service.
The bell imports only display helpers. Admin health checks the same settings.
Local checks passed, including all 2,998 tests and a production build. See
[[2026-12-12 - SMTP Guest Delivery]].
Production confirmation and receipt delivery were verified separately.
See [[2026-12-12 - SMTP Production Verification]].

## Homepage review (2026-12-12)

Homepage polish was reviewed separately on top of the guest email change.
Phone amenities follow the page scroll. Browser checks passed at 1440, 768
and 390px. The public availability tests now use a fixed clock. All 2,997 tests
and the production build passed. See [[2026-12-12 - Homepage Polish Integration]].

## Guest booking confirmation and checkout receipt (2026-12-10)

The email-only change adds a booking confirmation after Xendit settlement and
a checkout receipt for a settled folio. Both use stable delivery keys and run
after the route response. A disposable PostgreSQL and PostgREST fixture exercised
both routes and captured one email each in a local test inbox, including request
replays. External Resend delivery was outside that test. See
[[2026-12-10 - Guest Stay Email Integration]].

## Workflow and Housekeeping integration (2026-12-10)

The release checkout combines the published workflow branch, Housekeeping mobile and
palette changes, and the checkout-folio migration line-ending fix. PostgreSQL 18
replayed the corrected migration with LF and CRLF files and passed 75 targeted
workflow checks. Guest stay emails remain on the original local workflow checkout.
See [[2026-12-10 - Workflow and Housekeeping Main Integration]].
For the hosted checks and folio reconciliation see [[2026-12-10 - Production Workflow Release]].

## Audit fixes and Finance handoff (2026-12-09, branch `audit-fixes-finance-handoff`)

Audit items A-J implemented on a separate worktree branch from `origin/main`: Finance-ready
handoff records with an Owner stand-in and a disabled-by-default Finance inbound route, day close
without Accounting, extension inventory lock, after-midnight check-in, same-day sellable rooms,
folio total review warning, pre-arrival ID review removal, windowed reads, hotel-local today and
dead code cleanup. Six new migrations (`20261209010000`-`20261209060000`) are NOT applied
anywhere and need review on a preview database. See
[[2026-12-09 - Audit Fixes and Finance Handoff]].

## Admin dashboard integrated locally (2026-12-08)

The user approved [[2026-12-08 - Admin Dashboard Prototype]] and its compact
header. The live System Administrator overview now uses a filterable governance
queue, selected evidence, technical posture, and audit activity. Account flags,
24-hour failed-auth events, and independently fetched System Health drive the
signals; unknown probes stay unknown. The Admin landing screen suppresses the
large AI preview while retaining its launcher. The separate Owner, Manager, and
Guest dashboards remain role-routed. The current checkout passed typecheck,
2,924 tests, touched-file lint (zero errors), an isolated production build, and
signed-in fixture browser checks for Admin, Owner, Manager, and Guest; Admin
desktop and 390px captures had no horizontal overflow. No hosted deployment or
live database validation. See [[2026-12-08 - Admin Dashboard Integration]].
The development-only prototype remains synthetic for comparison.

## System evidence package (2026-12-08)

The user chose a repository evidence package for five capstone evidence areas.
`docs/evidence/2026-12-08/README.md` now links 11 dated screenshots, local check
logs, infrastructure references, and Git history with fixture/hosted limits.
The browser smoke script can capture screenshots on request and its Room Rack
contrast check now targets the visible status badge. Typecheck, 2,917 tests,
an isolated build, four-role fixture browser smoke, live Gemini API and UI checks,
and standard lint passed. ESLint now ignores generated `.next-*` output;
the lint run reported 0 errors and 69 warnings. No current Vercel production,
live DB, physical QR, or scored forecast was verified. See
[[2026-12-08 - System Evidence Package]]. Keep the concurrent UI work separate
when staging.

## Staff Cash & Shifts prototype layout correction (2026-12-06)

The prior full-width live drawer layout did not match the approved prototype.
The live Front Desk/Accounting component now places its drawer beside a narrow
Shift Readiness and Handover rail, with activity and history below. The
closed-drawer follow-up/report panel is a collapsed disclosure; its actions
remain available. Signed-in Front Desk desktop, 390px, and dark review passed,
including real reconciled values and follow-up expansion. Focused 24 tests,
typecheck, scoped lint, all 2,911 tests, and an isolated build passed. The
prototype's open drawer is sample data; the live account has no open drawer.
See [[2026-12-06 - Staff Cash Layout Correction]]. Preserve concurrent module
edits when staging.

## Staff Cash & Shifts live visual alignment (2026-12-06)

The approved preview layout now appears in the shared live Front Desk/Accounting
Cash & Shifts workspace with real ledger and handover data: drawer and handover
tabs, full-width cash summary, readiness and follow-up cards, activity rows,
and inset shift history details. Existing role gates, count and reconciliation
flows remain. Signed-in Front Desk desktop and 390px review passed; Accounting
and Owner accounts were not visually checked. Focused 23 tests, typecheck,
scoped lint, all 2,910 tests, and an isolated production build passed. The
build's generated config edits were restored. See
[[2026-12-06 - Staff Cash Shifts Live Prototype Alignment]]. Preserve concurrent
Housekeeping and Guest Requests work when staging this change.

## Housekeeping shared workspace layout (2026-12-06)

The user reviewed the live Front Desk module and requested the entire
Housekeeping layout follow the approved handoff direction. The shared room
queue now leads the workspace, with compact counters and search/filter controls,
readable queue cards, and the selected handoff beside it. Counts exclude older
completed history that is not listed. Workforce availability
is disclosed below. Phone queue/handoff navigation scrolls the active pane into
view. The same component serves the authorized staff roles; actions and role
gates are unchanged. Focused 22 tests, typecheck, and scoped lint passed after
the count fix; all 2,908 tests and an isolated build passed at the layout
checkpoint. Signed-in Front Desk desktop/390px review
passed before the final narrow CSS precedence fix; that exact rule awaits another
browser look. See [[2026-12-06 - Housekeeping Shared Workspace Layout]].
Keep concurrent Cash & Shifts changes out of the Housekeeping branch.

## Housekeeping Room Handoff live integration (2026-12-05)

The user approved the refined prototype for live integration and requested a
commit and push. The live Housekeeping queue now selects a real task into a
Room Handoff pane with readiness, arrival date, team/assignee, service notes,
recorded activity, and inspection controls. Pass/Fail preselects the existing
guarded inspection form; no role grant, DB migration, or live API change was
added. The two fact cards have 14px between them and the next boxed row has
16px. Typecheck, 36 focused tests, all 2,906 tests, scoped lint (zero errors),
and an isolated elevated production build passed. The staff browser redirected
to sign-in, so live visual QA is still pending. See
[[2026-12-05 - Housekeeping Handoff Live Integration]]. Preserve concurrent
Staff Cash & Shifts work and its generated build files.
The verified Housekeeping files were committed as `9927ced` and pushed to
`origin/codex/housekeeping-room-handoff-20261206` using a separate Git index;
the shared `main` checkout was left intact.

## Staff Cash & Shifts integrated locally (2026-12-05)

Latest dropdown behavior follow-up: prototype, Front Desk/Accounting and Owner
Shift history now slide details open and closed beneath a single selected row.
Escape closes the active trigger; stable `aria-controls`, inert collapsed panels
and reduced-motion handling preserve accessibility. Existing palette and role
permissions remain intact. Focused 20 tests, typecheck, scoped lint, all 2,903
tests, isolated build and prototype desktop/390px browser review passed. Live
real-record browser QA remains pending. See the integration session note.
The final repeat typecheck later failed only in concurrent Housekeeping queue
edits at lines 289/301; the earlier typecheck and isolated build passed.

The latest Shift history refinement visually separates the clickable row from
its contents across prototype, Front Desk/Accounting, and Owner: explicit
View details/Hide details cues and an inset labeled detail card use the existing
light/dark tokens. Focused 20 tests, typecheck, scoped lint, all 2,903 tests,
isolated build, and prototype desktop/phone/dark browser review passed. Live
real-record visual QA remains pending. See the integration session note below.

The user approved integrating the Staff Cash & Shifts prototype while keeping
the system palette. Front Desk and Accounting now expand real shift history
records inline; the full record, movements, existing count safeguards, and
Accounting reconciliation remain available. Search, status and page changes
close the expansion. Operational Handover highlights an authorized unresolved
follow-up from its existing API for the five operational roles. Owner Financial
Overview adds read-only open/pending shift metrics and a filterable shift history
from its existing ledger. Admin gains no cash access. No API, database or role
grant changed. Focused 16 tests, typecheck, scoped ESLint (0 errors, three
pre-existing Owner warnings), full 2,906-test suite (4 workers), and isolated
production build passed. One unrelated gallery focus test failed under the
first parallel full run, passed alone, then passed in the clean full rerun.
Signed-in browser access reached Front Desk, but the ledger was unavailable and
handover records stayed loading, so real-row browser QA is pending. See
[[2026-12-05 - Staff Cash and Shifts Integration]]. Preserve concurrent
Housekeeping work.

## Housekeeping Room Handoff prototype review (2026-12-05)

The user clarified that the approved Room Handoff image must appear in the
prototype before any live integration. The retired preview opened
Room 205's redesigned detail: inspection decision, sample arrival watch,
four-step turnover progress, team and assignee, notes, activity timeline, and
inspection actions. It stays a local sample across the five account previews.
The premature live Housekeeping edits were removed by targeted patches; the
live queue and permissions are back to their prior state. Focused tests,
typecheck, lint, all 2,906 tests and an isolated build passed during the
prototype work. Browser review covered the default width, 390px, dark mode,
Front Desk read-only view and zero phone overflow. See
[[2026-12-05 - Housekeeping Readiness Prototype]] and
[[2026-12-05 - Housekeeping Room Handoff Integration]] for the corrected
sequence. Preserve concurrent Staff Cash & Shifts changes.

## Staff Cash & Shifts design preview (2026-12-05)

The user requested a prototype before improving cash and shift modules across
staff accounts, using the designated palette. `/prototypes/staff-cash-shifts`
now has local-only role switching for all seven staff roles, light/dark themes,
sample count/reconciliation/history, and role-scoped shift handover context.
The user-reported Shift history dropdown issue is fixed: detail appears directly
under the selected row, and filtering/search closes the detail.
It follows current cash permissions; no live module, route, database, or role
grant changed. Typecheck, scoped lint, 4 focused tests, all 2,901 tests, and
an isolated elevated build passed. Brave checked desktop, 390px and 320px,
dark mode and role switching; no page overflow or console errors. The preview
tab remains open. The user later approved live integration above. See
[[2026-12-05 - Staff Cash and Shifts Prototype]]. Preserve concurrent
Housekeeping prototype work.

## Housekeeping readiness preview (2026-12-05)

The user chose cross-team room readiness as the Housekeeping prototype focus.
The retired development preview demonstrated one sample
room state across Housekeeping, Front Desk, Manager, Maintenance and Owner,
with role-specific actions and handoff guidance. The user-requested detail
refinement makes readiness, arrival timing, ownership and service notes easier
to scan at desktop and phone widths. No live API, DB, permission or module
change. Typecheck, scoped lint, three focused tests, all 2,900 tests,
an isolated build and connected-browser desktop/phone/dark review passed.
Await design feedback before integration. See
[[2026-12-05 - Housekeeping Readiness Prototype]]. Preserve concurrent Staff
Cash & Shifts prototype files.

## Hotel Operations design preview (2026-12-05)

The user asked for a role-aware, efficient Hotel Operations prototype before
live changes. The development-only `/prototypes/hotel-operations` route shows
a synthetic shift queue, search, filters, decision brief, and source-module
preview across six staff accounts. Existing permission functions and the SQL
handover visibility rule informed its sample scopes. No live module, API, or DB
change. Typecheck, scoped lint, 32 focused tests, and an isolated build passed;
the full suite had one load-related QR scan timeout that passed alone. Browser
review covered desktop, 390px phone, dark mode, role switching and source
preview with no horizontal overflow or console errors. Await user review before
integration. See [[2026-12-05 - Hotel Operations Prototype]].

## Booking calendar design preview (2026-12-05)

The user asked to review a Bookings calendar layout prototype before any live
change. The development-only `/prototypes/booking-calendar` page uses sample
stays and compares a full-width timeline with an integrated Needs attention
strip against a side panel. Dates, filters, layout switch, theme and sample
record selection work locally. Desktop and 390px Edge checks found no page
overflow or runtime errors; the focused calendar is 1,107px wide versus 847px
with the side panel at 1440px. Typecheck, scoped lint, the design detector,
2,889 tests and an isolated build passed. No live booking screen or database
was changed. Await feedback before integration. See
[[2026-12-05 - Booking Calendar Prototype]]. Preserve concurrent Guest Requests
prototype work.

## Guest Requests integrated locally (2026-12-05)

The approved prototype now drives the live staff Guest Requests panel. KPI
cards are read-only; Guest Management-style count badges below search filter
the queue, with All selected initially in both the live panel and prototype.
Queue/detail/stock panels have fixed heights and internal scrolling.
The permission-gated stock route lists all active inventory-linked request
types with quantity-derived availability, and the saved request inventory link
supports item context and zero-stock completion guarding. Housekeeping sees
approved work only. No migration or permission expansion. Focused 39 tests,
typecheck, lint, isolated build, and diff check passed. Full suite: 2,893/2,894;
one unrelated gallery focus test passed in isolation. Live browser QA stopped
at sign-in; no deployment. See [[2026-12-05 - Guest Requests Integration]] and
the synthetic [[2026-12-05 - Guest Requests Prototype]].

## Guest Requests inline detail prototype (2026-12-06)

After user feedback, the development-only `/prototypes/guest-requests` has a
staff-style queue/detail swap in one left slot and a redesigned stock reference
panel that stays mounted. Queue rows, detail hierarchy, role actions, grouped
stock states, light/dark themes and mobile layout were reviewed in the browser.
Inventory was widened to 380px on desktop and 300px on compact layouts;
panels stack at 760px. Browser review at those widths showed no overflow.
The Request Queue now has four-row pagination with range and page controls;
search/filter resets the page, while detail/back preserves it. Focused tests,
typecheck, scoped lint, desktop/phone browser review and the full 2,914-test
suite passed. The isolated pagination build failed with Windows `EPERM`
creating a dynamic route chunk directory; no build success is claimed.
Back restores selected-row focus. The live `grp-main` is unchanged pending user
review. Typecheck, scoped lint, diff check, UI detector and the full 2,909-test
suite passed. An isolated build failed with Windows `EPERM` creating a route
output directory. See
[[2026-12-06 - Guest Requests Inline Detail Prototype]].

## Booking list repair (2026-12-04)

The local manager/Front Desk Bookings list failed because the configured
database lacks `hotel_front_office_booking_page` (`PGRST202`), while 41
reservations remain present. The route now falls back only for that missing
RPC, using complete service-role reads and equivalent queue, search, count,
daily, folio-balance and page behavior. A read-only live test passed; the
pictured December 4–10 window contains one stay. Typecheck, scoped lint,
all 2,889 tests and an isolated production build passed. No signed-in browser
QA, hosted migration or app deployment was performed. Supabase CLI linked
ledger access returned 403, so the pending migration was not pushed. See
[[2026-12-04 - Booking List Repair]]. Preserve unrelated concurrent staff UI
changes in the working tree.

## Guest profile rebooking removed (2026-12-04)

Removed Book again from the Guest Management inline profile and the legacy
guest profile modal. Customers choose new stays through the guest booking flow;
the separate staff Reservations workflow remains. Typecheck, 2,886 tests, and
an isolated production build passed. Scoped lint had zero errors and three
existing dashboard warnings. No signed-in browser QA was run.

## Transportation integrated locally (2026-12-04)

The user approved the pre-merge Transportation prototype, and its queue/detail
layout is now connected to the staff module. Current ride data, role-gated
transitions, Pickup & Fleet, planning count, itinerary, progress, and next-step
guidance are in place. The prototype remains separate with synthetic trips.
Typecheck, scoped lint, 2,885 full-suite tests, design detection, and an
isolated elevated webpack build passed. Live staff browser QA stopped at
sign-in; the prototype had desktop and phone visual checks. See
[[2026-12-04 - Transportation Integration]].

## Transportation prototype reviewed (2026-12-03)

A development-only `/prototypes/transportation` screen adapts the archived
pre-merge dispatch queue/detail design with a planning count and clearer
next-step block. It has synthetic trips and local sample actions only; the live
module was not changed. Typecheck, scoped lint, the design detector, desktop
and phone browser checks, and 10 focused Vitest tests passed. Full-suite load
reported three failures that passed in the focused rerun. Three isolated
webpack builds hit Windows `EPERM` creating generated route folders, so build
status was unverified for that prototype session. The user then approved the
design. See
[[2026-12-03 - Transportation Prototype]].

## Guest Management integrated locally (2026-12-03)

The user approved the pre-merge Guest Management prototype for live integration.
The staff guest section now uses its directory and inline profile, backed by a
role-gated `/api/staff/guests` read. Entire rows are clickable, and the guest
button remains keyboard accessible. Profile edit, flags, booking links, and
Front Desk Book again remain connected. Typecheck, scoped lint, all 2,882
Vitest tests, an isolated production build, and signed-in Front Desk browser
selection passed. The synthetic prototype remains available for comparison.
See [[2026-12-03 - Guest Management Integration]] and
[[2026-12-03 - Guest Management Prototype]].

## Archived module preview on localhost (2026-12-02)

The exact pre-merge ZIP remains intact in `design-archive/`. Its ignored
extraction at `.tmp/pre-merge-design-preview` is running at `127.0.0.1:3000`
with demo roles and synthetic read-only fixtures for old API gaps. Manager and
Front Desk module layouts were checked in the browser; typecheck, scoped lint,
all 2,551 archive tests, and an isolated webpack build passed. The current
`main` checkout was not replaced. Restart and role links are in
`design-archive/README.md`; see [[2026-12-02 - Pre-Merge Local Design Preview]].
The preview-only session activity handler now accepts authenticated demo
sessions; the Front Desk tab was refreshed and no expiry dialog reappeared.
The 2026-12-03 follow-up populated the remaining catalog, inventory,
maintenance, hotel operations, analytics, and finance queues with synthetic
records in the ignored preview. Manager, Front Desk, Accounting, Housekeeping,
and Maintenance screens were checked in the browser. The isolated build and
2,551 tests passed; final approval queue actor fields passed typecheck, lint,
13 focused tests, and browser review. See the same session note for scope.
HAVEN AI now shows static sample indicators, a brief, and suggested-question
answers; browser rendering, typecheck, and scoped lint passed. No model is
called in the preview.

## Pre-merge staff design recovery (2026-12-02)

Exact redesign commit `5d42340` is preserved locally in
`design-archive/pre-merge-58-conflicts-5d42340.zip` (1,958 entries). Live
Front Office room cards, Guest Requests and Transportation queue/detail,
Cash & Shifts, Housekeeping, Manager Overview, Approvals, Accounting/guest
tables and profile, and Manager Reports have pre-merge presentation adapted
to current contracts. Lost & Found already retained most of its design.
Typecheck, 113 focused tests, all 2,881 tests, scoped lint (0 errors), and an
isolated webpack build (145 pages) passed after the final room-card width
adjustment. Local browser checks covered Room Management, Guest Requests, and
Transportation. See [[2026-12-02 - Pre-Merge Staff Design Recovery]] and
`DESIGN.md` section 23.

## React 19 upgrade (2026-12-01)

React, React DOM and both React type packages now resolve to 19.3.0. The
React 19 type updates cover nullable refs, form events and element cloning;
the gallery focus assertion waits for effect cleanup. Node 22 typecheck,
all 2,879 tests, scoped lint (0 errors) and an isolated webpack build (145
pages) passed. Dev started without the React 18 warning. Local HTTP smoke
timed out; no browser page flow was checked. See [[2026-12-01 - React 19 Upgrade]].

## Next.js local startup recovery (2026-12-01)

Next 16.4.6 Turbopack fails before app code on this Windows host because its
native `projectNew` call returns `undefined`. A minimal app reproduced it on
Node 22.22.2, 24.22.3 and 26.6.0; fresh output did not help. The `dev` and
`build` scripts now use Next's `--webpack` option. Dev stayed running, and an
elevated isolated webpack build generated 145 pages. Typecheck, lint (0 errors,
83 warnings) and all 2,879 tests passed. Sandboxed webpack builds hit `EPERM`
creating output directories. See [[2026-12-01 - Next.js Startup Recovery]].

## Modal and AI placement rollout (2026-12-01)

The approved all-account modal refinement, Bookings review layout and staying-guest register, and deep-teal HAVEN AI peek were merged with current `main` booking and validation behavior. Local typecheck, the full 2,879-test Vitest run, and an isolated webpack production build passed. The recommendation worker and SQL remain local-only pending deployment setup. See [[2026-12-01 - Modal and AI Merge to Main]] and `DESIGN.md`.

## Phase 2 arrival room planning (2026-12-06)

Unassigned confirmed stays now get room suggestions from full-date
sellability (`20261201040000`, route `arrival-rooms`), with "Ready by
arrival" for rooms cleaned before arrival. Check-in still rechecks physical
readiness. Verified: arrival SQL suite 9 checks, housekeeping 55, operations
13, full Vitest 2,851. Not verified: QR and booking-entry paths, and a browser
pass of the dialog. Browser check of the dialog then passed 4 of 4 (run 8,
real PostgREST and Edge on a disposable database), and a 390 px phone check
passed (run 9, 5 of 5). Booking-entry path covered; QR path reaches the same
dialog, camera decoding not browser-tested. Housekeeping SQL suite now 56
checks (stale approval added). Still open: checklist validation (needs the
property's policy), Phase 0 ledger comparison (no staging access), Phases 2–4.
PostgREST still needs retries on startup (exit 3, no output). See
[[2026-12-06 - Workflow Plan Gap Closure]].

## Workflow plan gap closure (2026-12-06)

Automatic checkout folios now sit behind `hotel_automation_settings`
(default off), so enabling them waits for the owner decision. The turnover
records the authorizing approval (`checkout_approval_id`). Replay of all
migrations plus the housekeeping, RBAC and hotel-operations SQL suites
passed on a disposable cluster. Lock order is documented (no SQL change).
Front Desk can create the missing turnover for a legacy departure
(`20261201030000`, route and booking button); 55 housekeeping checks, the
RBAC and operations suites, tsc, ESLint and 268 manager component tests pass.
Browser QA of the new button passed 6 of 6 checks (run 16, real PostgREST
and Edge against a disposable database). The turnover shows the active
restriction live from room work orders. Housekeeping SQL suite now 55 real
checks (placeholders removed; added rejected-departure, ordinary-restriction
and concurrent-departure cases); overpayment message fixed after departure;
full Vitest 289 files / 2,847 tests pass. Open: checklist validation (needs
the property's required-checklist policy), stale-approval rejection test,
Phase 0 ledger comparison (no staging access), Phases 2–4 (no acceptance
evidence; several need owner decisions), and the hosted rollout decision.
See [[2026-12-06 - Workflow Plan Gap Closure]].

## Local checkout rehearsal and arrival checklist (2026-12-01)

The user requested a local rehearsal without creating staging. Checkout,
retry, restricted turnover, and final folio settlement passed with
synthetic stays on loopback. Front Desk now has an arrival checklist
backed by the existing readiness endpoint, and payment opens with the
recorded balance. No hosted changes were made. See
[[2026-12-01 - Local Checkout Rehearsal and Arrival Checklist]].

## Automatic checkout folios (2026-12-01)

Settled departures and final approved post-departure payments issue the
checkout folio once. Interim statements retain their numbers and do not
replace the final download. A failed issue leaves the operation committed
and the existing manual issuance path available. Both SQL replay histories
and 47 focused checks passed. Signed-in Edge verified staff and guest
downloads from the local stack. Staging acceptance remains open. See
[[2026-12-01 - Automatic Checkout Folios]].

## Checkout and room readiness (2026-12-01)

The first automation slice is implemented locally. Ordinary checkout and
approved balance exceptions write the same reservation-linked turnover and
recover the committed result on retry. Staff can settle the approved balance
through the existing payment and receipt flow. Guest deliveries leave cleaning
evidence alone. Inspection rejects superseded work and preserves active
maintenance restrictions. Both PostgreSQL replay histories, 39 focused
database checks, and a signed-in local Edge smoke passed. Match the app and
migration in staging before use.
See [[2026-12-01 - Checkout and Room Readiness]].

## Housekeeping design system (2026-11-27)

Housekeeping uses role-scoped ivory and ink in light mode and charcoal,
slate, and champagne in dark mode. Home starts assigned work through the
existing task handler. Rooms uses the shared matrix with a compact filter,
pagination, and read-only operational history. Edge verified real task
start, completion, inspection, and a single stock deduction for fulfillment.
Physical phones, staging, and property acceptance remain open. See
[[2026-11-27 - Housekeeping Design System]].

## Housekeeping post-audit implementation (2026-11-27)

The Housekeeping queue pages current work by task ID, keeping older assigned
tasks and pending inspections visible at the API row cap. Local Edge verified
mobile navigation, room-search restoration, blocked-room details, explicit
inspection, a lost Maintenance acknowledgement with one saved order, and
guest-request fulfillment. No role or migration changed. Property inspection
policy, devices and staging remain open. See
[[2026-11-27 - Housekeeping Post-Audit Implementation]].

## Supabase Preview room IDs (2026-11-26)

The local Preview fixture reproduced SQLSTATE `42804` when the initial schema
tried to reference UUID room IDs from a text column. An additive migration now
converts legacy room IDs and their references before the initial schema runs.
All 169 migrations passed on both local fixtures under PostgreSQL 18. The fix
is local and hosted Preview verification is pending. See
[[2026-11-26 - Supabase Preview Room ID Compatibility]].

## Staff redesign and AI reconciliation (2026-11-26)

PR #1 reconciles the 17 feature commits with the current main branch. The
live AI drawer and movable toggle are wired to the current staff shells.
Current Front Office, Accounting, guest, and Lost & Found workflows stay
authoritative. Four older migration identities were already superseded by
verified migrations on main. See [[2026-11-26 - Staff Redesign PR Reconciliation]].

## Working tree review — 2026-11-26

The local review reconnected Housekeeping service controls, removed an unused
Room Rack callback, and corrected the exact-hold and amendment regression
fixtures. Typecheck, the full Vitest run, the isolated production build,
PostgreSQL replay, and the signed-in Edge smoke passed. See
[[2026-11-26 - Working Tree Review and Commit Inventory]].

## Front Desk exact holds — 2026-11-26

FD-API-003 is verified locally. The assignment list excludes live exact guest
holds, and a stale room selection returns `ROOM_HELD_FOR_GUEST`. Edge and
PostgreSQL confirmed the room returns after the deadline and accepts assignment
before cleanup runs. Hosted replay remains pending. See
[[2026-11-26 - Front Desk Exact Room Holds]].

FD-API-004 extends the specific conflict to guided check-in and room changes.
Edge verified that both pickers can refresh and complete the original room
selection after expiry. See [[2026-11-26 - Front Desk Hold Conflict Feedback]].

FD-API-005 restores the server role's acceptance RPC grant. Edge recorded
guest acceptance, replay kept one upgrade charge, and check-in succeeded
after hold expiry. See [[2026-11-26 - Front Desk Upgrade Acceptance Permission]].

FD-API-006 and FD-UX-005 are verified locally. Front Desk records consent in
the mid-stay approval dialog. Edge moved the guest after hold expiry and
verified one upgrade charge after retry. See [[2026-11-26 - Front Desk Mid-Stay Upgrade]].

FD-API-007 is verified locally. Same-room extension previews identify exact
holds on added nights, and stale submits show the hold with a refresh action.
Edge verified expiry and one extension charge after a lost-response retry.
Hosted replay remains pending. See [[2026-11-26 - Front Desk Same-Room Extension Holds]].

FD-UX-006 is verified locally. The approved in-place extension alert tells
Front Desk to retry after the hold expires. Edge verified the same approval
and one folio charge after retry, plus the replacement-room path. See
[[2026-11-26 - Front Desk Approved Extension Hold Guidance]].

FD-API-008 and FD-API-009 are verified locally. Approved guest amendments
appear in the Front Desk execution queue. Edge verified the inline hold
conflict, room move after expiry and identical folio after retry. See
[[2026-11-26 - Front Desk Approved Guest Amendments]].

## Front Desk sold-out feedback — 2026-11-24

FD-API-002 uses the approved availability message. Local Edge verification
filled the quoted type with eight competing synthetic bookings, then confirmed
the form refreshed the same dates and the rejected attempt created no
reservation or invoice. [Audit evidence](../../docs/audits/front-desk/FRONT-DESK-CONCURRENCY-TEST-REPORT.md#confirmed-follow-up)

## Front Desk post-audit implementation — 2026-11-24

Local migration `20261124030000` and the dialog recover a committed stay
extension. Daily dashboard queues, departure balances, duplicate tender copy,
sidebar contrast, alert placement and compact workstation controls were verified
with synthetic data. Hosted load, property approvals, device and partner
acceptance remain open. See [[2026-11-24 - Front Desk Post-Audit Implementation]].

## Guest draft history — 2026-11-24

Reproduced pre-hold input loss in both browser-history directions and fixed
restoration within the original signed-in booking entry. Edge verified the
restored contact, booking and ride fields, explicit discard and a successful
test hold. The draft stays in document memory. Other browser engines and
tab-termination behavior remain open. See [[2026-11-24 - Guest Draft History]].

## Guest audit follow-up — 2026-11-24

Guest history stays complete beyond the REST response cap. My Stay uses a
bounded snapshot, and folio and request pages render one page of detail.
The local browser verified unsaved navigation, configured and failed photos,
and simulated payout and waiver records. The register records 16 verified
fixes, two partial resolutions and blocked live checkout. See
[[2026-11-24 - Guest Audit Follow-up]] for measurements and open acceptance.

## Guest post-audit implementation — 2026-11-24

Local guest checkout fixes covered bodyless actions, cancellation and refund
copy, search recovery, the mobile pass and a dedicated privacy route. The
isolated browser verified payment replay, release and Front Desk lifecycle.
Live provider and property acceptance remain open. See
[[2026-11-24 - Guest Post-Audit Implementation]].

## Guest experience audit — 2026-11-24

The local guest audit verified mobile registration, a simulated paid booking,
the populated account, services and cancellation. Direct booking is gated by
payment mode and documented defects. Reports and evidence are indexed in the
[[2026-11-24 - Guest Experience Audit]] session. No application code changed.

## Hotel audit remediation — 2026-11-24

Local dependency advisories are clear, the operating day supports audited
primary and backup Manager assignment, and Front Office booking history is
paginated. Close Day access and booking pages were tested with the two new
migrations on disposable PostgreSQL. The built app passed scoped reads over
real local PostgREST and the Finance review batch can be checked offline.
Hosted release and partner acceptance are pending. See [[2026-11-24 - Hotel Audit Remediation]].

## Product audit and first repairs — 2026-11-23

The full product audit covers 25 module groups and ranks readiness gates.
Next.js, Sharp and the existing source-map dependency were patched locally.
Manager bookings distinguish missing folio data from settlement, the landing
page tolerates invalid location data, and lint excludes generated guest preview
output. The remaining registry findings were addressed in the follow-up above.
See [[2026-11-23 - Hotel Product Audit]].

## Hotel PDF downloads — 2026-11-23

Branded local downloads are connected to booking confirmation, issued checkout
folio, closed cash shifts and saved daily operations reports. The route checks
roles, ownership and source state. Checkout folios use the existing staff
issuance action. See [[2026-11-23 - Hotel PDF Downloads]].

## Hotel subsystem scope — 2026-11-23

Local Hotel screens and routes retire new purchase orders, staff schedules,
equipment registration, and preventive scheduling. Historical work, stock
receiving, and room readiness stay operational. Front Desk finance reads are
scoped to its drawer and selected stay. Accounting role assignment is retired,
and existing Accounting operators can download a Finance JSON review batch.
Partner acceptance and retirement of current Accounting access remain pending.
See [[2026-11-23 - Hotel Subsystem Scope]].

## RBAC audit and enforcement — 2026-11-23

All eight roles retained. Local app and migration `20261123020000` enforce
approval type and source, restrict departmental fields, and send Room Rack
reclean through an audited command. Edge and PostgreSQL checked the eight
roles. Hosted verification was read-only. See [[2026-11-23 - RBAC Audit and Enforcement]].

## Room Management cards — 2026-11-23

Room Management uses the supplied curved-photo card for one search result or
when Large cards is selected. The default multi-room grid stays compact. Live
stay details and catalog photos feed both layouts, and the ellipsis opens the
existing role-scoped actions. See [[2026-11-23 - Room Management Cards]].

## Front Office workflow — 2026-11-23

The shared staff booking form, Book again, arrival actions, room triage, profile
edits and cancellation presets are implemented locally. Migration
`20261123010000` belongs with the matching app release. See [[2026-11-23 - Front Office Workflow]].
The follow-up adds local Front Office navigation, an explicit Bookings view
switch, mobile record layouts and editable steps in the booking form.

## Predictive Analytics improvements — 2026-11-23

The local workspace implements audited corrections in Occupancy, Demand & Rate,
Housekeeping, Inventory, Maintenance, Seasonal Outlook, and Forecast Accuracy.
Recent actuals can be recovered from verified records through the existing
snapshot fields. Inventory v4 preserves fractional stock quantities in
forecasts, shortage alerts, and reorder suggestions. See
[[2026-11-23 - Predictive Analytics Improvements]].

## Desktop forecast workspace — 2026-11-22

Predictive Analytics adapts to six verified desktop sizes with the
sidebar open and collapsed. Pricing has a stay-date filter and a
shortcut from the featured recommendation. Housekeeping highlights
its busiest date. See [[2026-11-22 - Desktop Forecast Workspace]].

## Predictive dashboard charts — 2026-11-22

The Manager Predictive Analytics workspace has five forecast views matching
the reference chart types and hierarchy, plus Seasonal Outlook and Forecast
Accuracy. Live computations supply the values and saved evidence supplies
the comparisons. The staff sidebar keeps its standard background.
See [[2026-11-22 - Predictive Dashboard Charts]].

## Plain-language forecasts — 2026-11-22

Predictive Insights leads each tab with one answer for the selected task.
Forecast Accuracy explains which comparison was closer and keeps calculations
in a disclosure. Seasonal Outlook gives a room count for an exact date.
Desktop and mobile QA passed on the local build. See [[2026-11-22 - Plain-Language Forecasts]].

## Defense release candidate — 2026-11-22

`codex/defense-release-2026-11-22` freezes commit `91e910b` with the defense
features and CI. GitHub Actions passed and Vercel built the matching Preview.
The user elected to skip staging. The configured hosted ledger and dry-run
agree on two pending migrations. See [release evidence](../../docs/qa/defense-release-2026-11-22.md).

## Age enforcement and defense QA — 2026-11-22

The local age check binds official-ID evidence to the current primary guest
and scheduled check-in date for both manual and Express QR arrivals. Front
Desk can repeat verification after changes. CI is defined locally. The hosted
ledger is unlinked in this checkout and the age policy remains unactivated.
See [[2026-11-22 - Age Enforcement and Defense QA]].

## Analytical Reports and Command Center — 2026-11-22

Manager and Owner have a live Command Center and separate Operational and
Analytical report views. Historical ratios use closed night audits. Dated room
type capacity is still unavailable. Owner can read saved operational reports
with Manager retaining review authority. Local implementation only.
See [[2026-11-22 - Analytical Reports and Command Center]].

## Seasonal Occupancy — 2026-11-22

Predictive Insights now offers month and exact-date comparisons with a selected
earlier year. Bookings remain visible as the daily analytics job builds recorded
occupancy history. Local production build, tests, and Edge/PostgreSQL QA passed.
See [[2026-11-22 - Seasonal Occupancy]].

## Forecast Evaluation Phase 1 — 2026-11-22

Manager Predictive Insights compares occupancy, timed housekeeping hours, and
item-level inventory usage against actuals and a seven-closed-day baseline.
The existing daily job stores evidence prospectively in existing JSON fields.
The UI includes MAE, MAPE, coverage, and CSV. Local implementation only.
See [[2026-11-22 - Forecast Evaluation Phase 1]].

## Booking authentication reference — 2026-11-22

Booking sign-in and registration show the selected room photo, inline arrows,
and a compact summary with dates and guests on one row. The header shows the
Haven logo and Front Desk support. Edge verified 320–1448px, photo browsing,
and both account paths returning to the selected stay with breakfast.
See [[2026-11-22 - Booking Authentication Reference]].

## Room search and Express check-in — 2026-11-21

Public search, numbered-room selection and portal Find a Room share a compact
stay editor. Room results lead with photos and estimated totals. The branded
kiosk has camera retry, manual Express Pass code entry and Front Desk help.
Local Edge verified both flows at 320–1440px. Preview runs on port 3261.
See [[2026-11-21 - Room Search and Express Check-In]].

## Booking account summary — 2026-11-21

Booking sign-in and registration use a room card beside the form at wide
widths and one compact summary above the form on narrow screens. Local Edge
verified both views, the edit link and sign-in return to checkout. The preview
on port 3241 uses the existing guest login and a sample room. See
[[2026-11-21 - Booking Account Summary]].

## Guest ride form follow-up — 2026-11-21

Both guest flows reveal a required bag count with luggage assistance, offer
map-pin autofill with editable pickup and destination fields, and use the
shared ride date and time controls. Local browser and PostgreSQL QA passed.
Updated preview uses port 3218 and the same synthetic guest credentials.
Migration `20261121010000` is local only. See [[2026-11-21 - Guest Ride Form Follow-up]].

## Guest vehicle preference — 2026-11-21

My Stay now hides valid saved passenger details and prompts for missing
contact only. Both guest forms offer 4-, 6-, and 10-seat preferences or no
preference. Fleet receives the selection through existing special requests.
The verified build runs on localhost with a fictional guest and a confirmed
test stay. Fleet delivery is off for the preview. No production deployment.
See [[2026-11-21 - Guest Vehicle Preference]].

## Automatic Fleet dispatch — 2026-11-20

My Stay sends after guest submission. Website checkout saves the contact,
preferences and consent, then queues delivery on reservation confirmation.
Front Desk can search a guest account and arrange a walk-up ride on its stay.
All three paths use the same Fleet delivery records and confirmed-fare posting.
Automatic rides bypass the local approval sequence. Local PostgreSQL and Edge
verified all three paths and one folio charge across repeated callback and
confirmation. Supabase recorded migration `20261120040000` and Vercel deployed
`c7c7166`. Live Fleet acknowledged checkout `611`, My Stay `612`, and Front Desk
`613` on the same fictional reservation. Readback found three first-attempt
deliveries and zero transportation charges. Fleet must supply its final test
fare for `612` before the live replay and folio confirmation can be verified.
See [[2026-11-20 - Automatic Fleet Dispatch]].

## Fleet production mode — 2026-11-20

Commit `5e51dd6` is deployed and accepts `HAVEN_FLEET_MODE=production`.
Authenticated local Edge QA with a synthetic HTTPS partner verified dispatch,
trip completion, and one PHP 321.23 fare after duplicate callback and
confirmation. Haven's hosted callback still returns 503 and has no applied
partner fares. Next joint step requires credential provisioning and an open
QA pickup reservation. See [[2026-11-20 - Fleet Production Mode]].

## Transportation booking and folio — 2026-11-20

Ride preferences remain optional and file only after verified payment.
Confirmation reads the saved ride and links to the exact stay. Hotel-operated
fares post when Front Desk assigns the vehicle. For Fleet rides, Front Desk
reviews all current leg fares before posting one charge to the existing folio.
Uncommitted requests close when the stay is cancelled.

Migration `20261120030000` was numbered after a read-only hosted ledger check
and replayed locally. The 2,662-test suite, Xendit SQL, Fleet SQL and local
authenticated Edge flow passed.
The migration is applied and app commit `0571c25` is live in production.
Hosted SQL verified one fare charge across retries in a rolled-back test.
Haven's live Fleet staging endpoints report unavailable. See
[[2026-11-20 - Transportation Production Rollout]] for release evidence and
[[2026-11-20 - Transportation Booking and Folio]] for the implementation.

## Lost & Found and migration production release — 2026-11-20

The hosted dry-run listed only `20261120010000` and `20261120020000`. Both were
applied and the 153 hosted entries match the release files. GitHub `main` and
Vercel production reached `69d16de`. The production login and signed-out
access checks passed, and the live site serves the Lost & Found stylesheet.
See [[2026-11-20 - Staff Production Release]] for the staff smoke test status.

## Staff migration conflict reconciliation — 2026-11-20

The read-only hosted ledger has 151 entries. The five colliding versions keep
their hosted identities. Restored two exact, already-applied demo-data files.
Only `20261120010000` (portal request stock link) and `20261120020000` (document
deduplication) are pending in the local-to-hosted comparison. Clean 153-file
replay, 151-to-153 upgrade, and 11 real PostgreSQL scenarios passed. Hosted
application and Git push were excluded. See [[2026-11-20 - Staff Migration Conflict Reconciliation]].

## Lost & Found port — 2026-11-20

Local `main` exposes the custody dashboard to Manager, Front Desk, and
Housekeeping. Release and disposition use one form with a required confirmation
and note. Eight authenticated Edge scenarios passed through the production build
and disposable PostgreSQL. Typecheck, scoped ESLint, 47 focused tests, and the
2,660-test full suite passed. The port uses the existing custody API and schema.
See [[2026-11-20 - Lost and Found Main Port]].

## Worktree test recovery and cleanup — 2026-11-16

Recovered the old isolated PO/room-rack repairs as `2fec9b8`, adapted to the
current Booking UI and confirmed delivery dialog. Node 22.22.2 focused tests
pass 46/46; typecheck, scoped ESLint (zero findings), and isolated production
build pass. Full suite: 2,640 passed / 9 failed (eight timeouts and one arrival
query failure); all five affected files then pass serially, 67/67, with unchanged
assertions/deadlines. This is not a clean full-suite pass.

Removed `.tmp/po-room-rack-fix` and `.tmp/xendit/release-stage`; retained both
branches, original PO recovery files under `.tmp/worktree-cleanup-20261116/`,
and the original November 6 session record. The five other worktrees are clean.
Concurrent OpenCode CSS/session/handoff edits remain untouched and uncommitted;
only this handoff addition belongs to this cleanup. No push or deployment.
See [[2026-11-16 - Worktree Test Recovery and Cleanup]].

## QA residue cleanup + landing Top button — 2026-11-16

Removed the public "QA Turnover 856c3b5d" card by deactivating the catalog type
and retiring its synthetic physical room through the governance RPCs (audit rows
written; nothing deleted). The floating "Top" button is now a transparent ghost
style in `app/(landing-page)/landing.css`. Verified: typecheck, targeted tests,
44/44 isolated re-runs of the flaky trio. A concurrent Codex session on
`codex/preserve-worktree-tests-20261116` was editing PO/room-rack tests mid-run —
do not touch; re-check `git status` first. See
[[2026-11-16 - QA Catalog Residue and Landing Top Button]].

## Remaining port reviewed for release — 2026-11-15

The user authorized reviewing GLM's continuation and merging/pushing when it
passes. `codex/remaining-backup-items-20261115` contains the ten missing old
commits and missing parts of the two partial commits, on `794eca8`.
Review fixed two genericized breakfast messages, added permission mapping and
regression coverage, corrected the 320px policy tab, and removed duplicate system
documentation. Node 22 verification passes 2,647 tests across 266 files,
typecheck, scoped lint (zero errors), the final production build, 41 real local
SQL checks and Edge desktop/mobile-emulation QA at 1440/768/390/320px. The
homepage reveals ten elements once. Restaurant/POS acceptance remains pending.
No migration or dependency change is needed. Breakfast flags default off.
See [[2026-11-15 - Remaining Port Review and Release]] for evidence and limits.

## Scoped Git reconciliation — 2026-11-15

The prior 38-change series was pushed as `794eca8` using `ro-mee`. Its eight
migrations were applied and verified in hosted Supabase, with 149 ledger
entries. Hosted readiness and push evidence are in ignored
`.tmp/commit-batches-20261115/approved-rollout-*.json`. The runbook is
`docs/runbooks/reconciliation-release-2026-11-15.md`. The older sections below
record the implementation-time state before that completed rollout.

## Latest work — error microcopy repairs (2026-11-15)

The mobile browser retest found that guests had to scroll to see the cancellation error. The follow-up moved it above the action buttons in the dialog footer. A simulated connection drop in Edge mobile emulation showed the full message and both buttons at 320 × 568 and 390 × 844, including dark mode. The cancellation reason was retained. Full suite: 2,602 passed. See [[2026-11-15 - Cancellation Error Visibility]] and [[2026-11-15 - Error Microcopy Browser Retest]].

The user reviewed the application-wide audit, received its plain-English explanation, and authorized implementation. The repairs are local. See [[2026-11-15 - Error Microcopy Repairs]] and `docs/qa/error-microcopy-implementation-2026-11-15.md`; the original 82-row audit is preserved in `docs/qa/error-microcopy-audit-2026-11-15.md`.

Shared public messages/validation and server/browser boundaries now suppress arbitrary exceptions, parser/provider text and raw field diagnostics while retaining useful domain distinctions and existing status/success/machine contracts. Field feedback, busy recovery, stable retry identities, truthful payment/booking/cancellation uncertainty, explicit notification severity, queue delivery, bounded polling and redacted logging are implemented. Confirmed payment receipts survive refresh failures. Guest delivery/provider guidance is separate from Admin setup messages. Existing payment authority, permissions and database guards are preserved.

Verified: **2,601 tests across 259 files**, typecheck, isolated Next.js production build and scoped ESLint (**0 errors, 41 warnings**) on Node 22.22.2. Edge fixture checks pass at 1440/768/390/320 px with dark/zoom and polling cases. These are real components with synthetic local HTTP responses, not hosted provider or physical-device/screen-reader verification. Evidence is in ignored `.tmp/error-ux-implementation/` and the report directory. No dependency/migration, hosted query/write, real email/payment, commit/push or deployment was performed. The dirty checkout still includes substantial earlier work; preserve it and review a coordinated release rather than deploying the entire tree.

## Earlier work — remaining validation audit repairs (2026-11-15)

The user requested fixes for all 20 remaining findings and a modern UI. All 20 repairs are implemented locally. No production deployment, hosted database write, new wallet payment or live email was performed in this work. Production remains at guest-payment retirement release `d95d14b7a68dd305fc3fa9b6cb7bf9de332039a9`.

See [[2026-11-15 - Remaining Validation Audit Repairs]] for the implementation, verification and release state. `SYSTEM.md` documents the verified behavior; source and migrations are the implementation authority. The external audit's `payment-retirement-follow-up.md` maps every finding to its fix. Evidence is in ignored `.tmp/audit20/`.

Implemented areas include actor-bound booking/retry recovery; consistent dates, numbers, phones and passwords; anti-abuse and OTP identity controls; capacity and photo/reference integrity; SQL daily reports with preview-version enforcement; asset/stock boundaries; per-device idle authority and browser write guards; durable email outcomes and bounded retries; recoverable forms with field-specific errors and mobile layouts.

Normal Xendit provider confirmation stays automatic. Missing callbacks can be recovered with independently verified sessions. Uncertain creations and late captures enter a separate Accounting reconciliation queue with evidence and audit history. Released inventory is never revived. PayMongo, manual guest-payment submission, and Accounting manual Verify/Reject remain retired.

New explicit defaults are a maximum 365-night stay and check-in within 730 days. Zero-deposit online checkout is unavailable. Existing contacts were not rewritten; four pre-existing digit collisions were found read-only. Existing password sign-in remains compatible.

## Verified checkpoints

- User-requested retest passes all 2,581 tests across 256 files on Node 22.22.2 with four workers. Fresh build/typecheck, lint and all 118 SQL checks pass again. Another 27 real localhost HTTP checks and 13 Edge fixture checks pass; 1,045 source/config/migration fingerprints stayed unchanged. No application edits were needed. See [[2026-11-15 - Validation Audit Retest]]. Evidence is in `.tmp/audit20/retest-20261115/`.
- Exact final migration replay applied all 148 files in isolated PostgreSQL; all 103 public tables have RLS. Six new files run from `20261115020000` through `20261115070000`. The hosted ledger was checked read-only before numbering.
- 118 real SQL checks pass across audit, Xendit, availability, F01/F02 amendments, hotel operations and enterprise boundaries. The final Node 22.22.2 production build/typecheck passes. Scoped ESLint has zero errors and seven warnings.
- Installed Edge fixture checks pass at 1440, 390 and 320 px for booking, registration and reconciliation, with no runtime errors. Screenshots were inspected after mobile fixes. These are synthetic local checks, not hosted provider verification.

## Production and release boundary

F01/F02 and migration `20261115010000` were deployed first. PayMongo/manual guest payments and Accounting Verify/Reject were then retired at `d95d14b`. Hosted sandbox GCash deposit, Maya full payment, safe retries and webhook checks passed for that prior release. See [[2026-11-15 - F01 and F02 Critical Audit Fixes]] and [[2026-11-15 - Guest Payment Retirement]].

The remaining repairs require a coordinated application and six-migration rollout, followed by hosted Xendit verification. The root checkout has extensive pre-existing unrelated changes. Preserve them; do not deploy the entire dirty checkout indiscriminately. The prior production checkout `.tmp/my-stay/release` remains at `d95d14b`.

## Earlier and unrelated execution state

All previous handoff content, including My Stay, Workforce, Fleet, architecture, cash, inventory and other unfinished/deferred work, is preserved verbatim in [[2026-11-15 - Handoff before Remaining Audit Closeout]]. Read its relevant section and linked session when resuming that scope. Current Status and Known Issues retain their project summaries. No unrelated implementation or session record was replaced.
