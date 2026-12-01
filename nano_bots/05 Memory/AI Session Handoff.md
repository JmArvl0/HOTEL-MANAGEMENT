# AI Session Handoff

## Teal HAVEN AI peek (2026-12-01, implemented locally)

The approved image's deep-teal header, matching tail, amber unavailable badge,
light message body, and full-width teal action are live in `HavenAiDrawer`.
Role/module moved into the header; real recommendation, fact count, and
analysis time remain data-driven. Long content scrolls within the card while
the drawer action stays visible. The toggle, drawer, GET and Gemini boundary
are unchanged. Targeted Vitest (14), full Vitest (256 files / 2,589 tests),
typecheck, touched ESLint, CSS parse, detector, and elevated webpack build
(117 static pages) passed. Default Turbopack still hits the Windows `sharp`
junction denial. The browser reached `/login`, so authenticated visual QA is
unverified. See [[2026-12-01 - Teal HAVEN AI Peek]].

## Bookings Staying guests panel (2026-11-30, implemented locally)

The user approved a compact register image for only the Bookings review
Staying guests section. It now has a saved-member tally, concise register
status, numbered primary and companion rows, and an on-demand companion form.
The primary guest must be saved before a companion can be added; draft members
show Pending save and do not change the registered tally. The shared arrival
dialog and guest/save rules remain. Authenticated empty and populated states
were checked on desktop and at 390px without saving. Typecheck, touched ESLint,
CSS parse, targeted Vitest (14), full Vitest (256 files / 2,588 tests), and
elevated webpack build (117 static pages) passed. Default Turbopack still hits
the Windows `sharp` junction denial. See
[[2026-11-30 - Bookings Staying Guests Panel]].

## Bookings readiness card alignment (2026-11-30, implemented locally)

The Bookings review readiness panel now matches the approved image's single
amber card, blocker count, checklist rows, and bottom assessment/Refresh line.
Removing its nested inset fixed the blank lower half next to Guest contact.
The same live readiness API and action routing remain. Authenticated desktop
and 390px browser checks passed, as did typecheck, touched ESLint, CSS parse,
targeted Vitest (18), and full Vitest (256 files / 2,586 tests).
The elevated webpack production build passed (117 static pages); standard
Turbopack still hits the Windows `sharp` junction access denial. See
[[2026-11-30 - Bookings Readiness Card Alignment]].

## Approved Bookings review design (2026-11-30, implemented locally)

The user approved the new Bookings review image. The live shared review modal
now has an ink/status header, real-data stay strip, Overview/Payments/Requests/
History tabs, paired fact cards, and a fixed footer with Reservation tools.
Existing role gates and actions are retained; no API or database change.
Focused tests (12), full Vitest (256 files / 2,586 tests), typecheck, touched
ESLint, CSS parse and elevated webpack build (117 static pages) passed. Default
Turbopack still hits the Windows sharp-junction denial. The authenticated
Bookings review was visually checked at desktop, 390px and 320px, including
all tabs, the tools menu and the compact footer. See
[[2026-11-30 - Bookings Review Modal Approved Design]].

## Bookings review modal refinement (2026-11-30, implemented locally)

The Bookings review dialog now puts readiness first, moves secondary tools
into a body disclosure, and limits its fixed footer to close, end-reservation,
and check-in/checkout actions. The record grid aligns at desktop and stacks on
phones. The AI peek/toggle hides while a shared modal owns focus, fixing the
overlap in the user's screenshot. Focused tests, typecheck, touched ESLint,
CSS parse, Impeccable detector, full Vitest (256 files / 2,585 tests), and
webpack build (117 static pages) passed. Browser visual QA remains unverified
under the local URL restriction. See
[[2026-11-30 - Bookings Review Modal Refinement]].

## All-account modal live integration (2026-11-29, implemented locally)

The user approved the 22-example Guest and seven-staff-role prototype for the
whole system. Shared `Modal` now anchors light panel/body tokens across themes,
and neutral shadows make reservation and other fact groups visible. Role-specific
guest, account, admin, catalog, front desk, manager, and accounting dialogs use
the stable footer for terminal actions, including external form submit buttons.
QR results and read-only previews also have reachable footer actions. Payment
receipt, account, photo lightbox, and session-expiry treatments remain scoped.

Typecheck, touched ESLint (no errors), CSS parse, focused tests, full Vitest
(256 files / 2,585 tests), and elevated webpack production build (117 static
pages) passed. Default Turbopack still hits the Windows junction permission
error. Browser visual QA remains unverified under the local URL restriction.
See [[2026-11-29 - All-Account Modal Live Integration]] and
[[2026-11-29 - All-Account Modal Prototype]].

## Shared modal kit rollout (2026-11-29, implemented locally)

The approved prototype's shared frame now reaches direct `Modal` callers by
default. Confirm, prompt, select, form, multi-step, room-select and checklist
helpers have stable footer actions; native form association preserves submit
behavior. Light modal panels scope ink/white buttons across staff themes,
system focus/selection colors, and visible neutral fact insets. A nested room
dispatch footer was removed. Receipt and account skins remain scoped.

New modal tests failed first and then passed. Typecheck, touched ESLint (no
errors), CSS parse, focused tests (21), full Vitest (255 files / 2,583 tests),
and elevated webpack production build (117 static pages) passed. Standard
Turbopack remains blocked by Windows junction permissions; browser visual QA
remains unverified under the local URL restriction. See
[[2026-11-29 - Live Modal System Rollout]].

## Modal alignment and palette refinement (2026-11-29, implemented locally)

The user approved the modal prototype and requested alignment, canonical
colors, clearer reservation fact boxes, and live integration. The prototype's
paired fields and fact grids are aligned; guest colors now use the documented
ink palette, while account dark/light and receipt exceptions remain. Shared
`Modal.css` now protects the white/ink panel from late staff-theme rules,
restores light semantic colors in arrival/settings content, and gives grouped
facts a visible neutral inset shadow across shared modal callers. The live
receipt/account skins, workflows, APIs, and database are unchanged.

Prototype interaction smoke, JS/CSS checks, touched ESLint, focused Modal tests
(8), typecheck, full Vitest (255 files / 2,580 tests), and an elevated webpack
build passed. Standard Turbopack still fails on Windows junction permissions;
ordinary webpack cannot write `.next` without elevated filesystem access.
Browser visual QA remains unverified because browser control could not open
local content under its URL policy. See
[[2026-11-29 - Modal Alignment and Palette Refinement]].

## Current-status HAVEN AI recommendations (2026-11-29, staging only)

The approved current-status plan now has local code for a read-only placement
GET, source fingerprints and stale detection, scoped fact/action ID selection,
a bounded background worker, source-family target mapping, and drawer polling
with supporting source evidence. The unnumbered SQL draft at
`supabase/pending/ai_placement_recommendations.sql` contains service-role-only
result/work tables, claims, a daily call budget, and source triggers. It is
**not applied**; no production scheduler is configured. The signed-in Supabase
account received HTTP 403 on the linked migration ledger, and Docker was not
running for local SQL replay. Do not number or push this draft until an
authorized project member verifies the ledger and live objects, including the
pending module-assistant migration. Then replay SQL, configure a supported
worker interval, run staging Gemini and authenticated browser QA.

Targeted tests, full Vitest (255 files / 2,579 tests), typecheck, and touched
ESLint passed. Default build remains blocked by the Windows Turbopack `sharp`
junction denial; webpack hit `.next/server/app/api/accounting/cash-shifts`
`EPERM`. See [[2026-11-29 - Current-Status AI Recommendations]] and
`docs/qa/current-status-ai-recommendations.md`.

## Modal system prototype (2026-11-29, original preview)

The standalone `public/prototypes/haven-modal-system.html` previews nine modal
patterns across staff and guest flows, using the current HAVEN shell, shared
ink-header frame, and scoped receipt/guest styling. It is sample-only: no live
modal or hotel workflow changed. Local interaction smoke, JS syntax, CSS parse,
touched ESLint, and shared Modal tests (8) passed. Full Vitest had one failure
in the pre-existing dirty AI drawer test (2,552 passed). Ordinary typecheck
fails in malformed `.next/dev/types`; default build hits the known Windows
Turbopack junction denial. Browser visual QA could not open localhost or a
file URL. Review the prototype before live integration. See
[[2026-11-29 - Modal System Prototype]].

## Live HAVEN AI peek card (2026-11-29, implemented locally)

The user approved the prototype and requested direct system integration.
`HavenAiDrawer` now renders a larger white `haven-ai-placement-peek` card with
an integrated white triangular tail that points toward the unchanged AI
toggle. It shows role/module, real guidance state, recommendation only when
the placement GET supplies one, actual fact count, analysis time when known,
and an action that opens the existing Recommendation drawer without a Gemini
POST. The current GET supplies no stored recommendation, so the default live
card states that absence. No API, database, or hotel record changed.

Focused drawer tests (15), full Vitest (248 files / 2,553 tests), touched ESLint,
PostCSS parse, and isolated component typecheck passed. Ordinary typecheck
is blocked by malformed `.next/dev/types`; default Turbopack build is blocked
by Windows junction access denial, and isolated webpack hit output-directory
`EPERM`. Browser reached `/login` from the staff
route, so authenticated visual QA remains. See
[[2026-11-29 - Live HAVEN AI Peek]].

## Expanded HAVEN AI peek prototype (2026-11-29, approved)

`public/prototypes/haven-ai-peek-prototype.html` implements the approved image
concept as a standalone fictional Front Desk Bookings screen. The closed peek
now shows module context, guidance state, a short next step, fact count,
freshness, and an Open recommendation action. Dismiss/reopen, drawer tabs,
four guidance states, theme, sample search/filter, and narrow layout are coded.
It reads no hotel data and makes no AI request. After two visual corrections,
the user supplied a sketch of a rounded card with a small integrated tail and
explicitly limited changes to the peek. A revised image was generated; the
prototype now gives its white card a same-surface tail aimed at the unchanged
AI tab. The mistaken shared live/sample peek and toggle styling was restored
to its prior state. Both focused drawer test files passed (14 tests).
JS syntax, touched ESLint, CSS parsing, HTML structure, and full Vitest
(248 files / 2,552 tests) passed. Ordinary typecheck still fails on malformed
`.next/dev/types`; standard build still fails on the Windows Turbopack junction
permission error. Browser visual QA could not open local content in that
session. The user approved the prototype and requested live integration,
completed above.
See [[2026-11-29 - Expanded HAVEN AI Peek Prototype]].

## Live tabbed AI placement drawer (2026-11-28, current)

The user approved integrating the tabbed panel while retaining the existing
staff shell colors and layout. `HavenAiDrawer` now has Recommendation, Why
this?, and Ask AI tabs; the first leads with the actual stored guidance state,
an action only when supplied, a facts-to-review path, and two real scoped fact
previews. Why this? shows all returned facts with source/time. Ask retains the
manual POST boundary; tab navigation and prompt chips make no request. The
disclosure is a small pinned footer. No API, DB, or workflow change. The live
GET currently supplies no stored recommendation/priority, so the panel shows
the honest empty state and no sample-only severity graphic. The staff shell
width, overlay breakpoint, toggle, and theme tokens remain in use.

Focused tests (14), full Vitest (248 files / 2,552 tests), touched ESLint,
isolated application typecheck, and isolated webpack production build passed.
Ordinary typecheck is blocked by malformed `.next/dev/types` output. Browser
opened `/manager_dashboard` but redirected to sign-in; authenticated visual QA
remains. Isolated build output and generated config edits were removed. See
[[2026-11-28 - Live Tabbed AI Placement Drawer]] and D-047.

## Informative AI panel prototype (2026-11-28, current)

The user approved renaming Evidence to **Why this?** and requested a more
informative, visual panel while keeping the recommendation content. The
standalone `public/prototypes/haven-ai-placement-interactive.html` now places
the approved action in a dark recommendation brief with an ordinal attention
scale based only on its existing priority category. The two HAVEN facts appear
as a current-situation signal path directly before the suggested next step.
Why this? shows facts, reason, and two checks; Ask AI now shows the active
case/guidance above its sample form. Non-current results hide the scale and
next step, and label stale copy as an older recommendation. No fabricated
numeric confidence or live hotel data was added. The live drawer and API
remain unchanged. The 94-entry smoke, forced JS ESLint, CSS parse, and 390/
320px light/dark browser review passed; desktop panel geometry had no overflow.
The Impeccable detector reported no findings using its regex fallback because
HTML parser modules are unavailable. Typecheck still fails on malformed
generated `.next/dev/types` files. Its approved layout is now reflected in
the live staff drawer where the live API supports it.
See [[2026-11-28 - Informative AI Panel Prototype]] and D-047.

## Recommendation-first AI placement prototype (2026-11-26, current)

The approved UI-only preview at
`public/prototypes/haven-ai-placement-interactive.html` is navigable without
sign-in across seven staff accounts and all 94 mapped entries. Its 48
module-label cases, role-specific variants, state/context controls, event
simulation, source explanation, sample Ask, search, and light/dark mobile
drawer are fictional. Recommendation and next step lead; source/facts follow;
the compact disclosure sits at the bottom. The embedded sample drawer now
uses the same priority order. Live AI/API behavior remains unchanged and
currently has no stored recommendations. Standalone smoke, five focused
tests, full Vitest (248 files / 2,551 tests), typecheck, touched ESLint, and
isolated webpack build passed. Browser review covered desktop, phone, and
dark phone. Default Turbopack hit the known Windows junction permission
error. No deployment or operational write. Await user review before live
integration. See [[2026-11-26 - Recommendation-First AI Placement Prototype]].

Follow-up on the same prototype: the user clarified that recommendations
should be brief and visually show importance. The default card now leads with
an illustrated priority label, short action, affected case, and next step;
two HAVEN facts follow. View details reveals the case-specific reason, two
checks, and source note only for current results. Stale/absent/unavailable
states hide actionable priority. Smoke covers all 94 entries; desktop and
390px phone layouts, including expanded details, were visually checked.
No live API or operational behavior changed.

The user then approved the recommendation content and requested a whole-panel
layout prototype. The standalone panel now has a compact dark identity header,
full-width recommendation brief, paired facts, and fixed Ask dock with the
minimal disclosure. Recommendation copy and facts are unchanged. Desktop,
390px phone, 320px phone, and dark expanded Ask were visually reviewed; 320px
has no horizontal overflow. The 94-placement smoke still passes. Live/sample
React drawers and the API were not changed in this layout pass.

2026-11-27 tabbed-panel follow-up: the user chose the top navigation concept.
The same standalone prototype now gives Recommendation, Evidence, and Ask AI
their own scrollable views below a fixed tab bar. The recommendation remains
the default, shows the approved action/priority/next step and two fact previews,
and links into Evidence; Ask has its own full-height form. The short disclosure
stays at the bottom. Tab selection supports arrow/Home/End keys and resets the
view to the top. The approved recommendation copy and facts did not change.
The 94-entry smoke, JS/CSS parse, forced ESLint, and 390/320px visual checks
passed; browser testing confirmed no horizontal overflow and tab scroll reset.
Three full-suite tests timed out while a build ran concurrently, then all 42
tests in those files passed alone. Default Turbopack build remains blocked by
Windows junction access; typecheck currently reads malformed generated
`.next/dev/types` files. Live drawers/API were not changed in this follow-up.

## Vertically movable staff AI toggle (2026-11-26, current)

The live and sample AI toggles can be dragged vertically with touch or mouse,
or moved with Arrow/Home/End keys. They remain on the same right edge, stay
12px below the visible header and above the viewport bottom or a visible shell
footer, and share a per-device saved position. A drag or horizontal swipe does
not open AI; a click still does. Resize temporarily clamps the toggle and
restores the preferred height when space returns. The sample applies the saved
position after its toggle loads. Focused tests (13), full Vitest (248 files /
2,551 tests using a 30s test timeout), typecheck, touched AI ESLint (0 errors
or warnings), design detector, and isolated webpack build passed. The default
5s encoding scan timed out twice; its targeted and full-suite runs passed with
the CLI timeout override. Authenticated browser visual QA remains pending.
No deployment or operational write. See [[2026-11-26 - Movable AI Toggle]].

## Exclusive staff navigation and AI panel (2026-11-25, prior)

The user dropped the 2026-11-23 bubble sample and changed the live staff
panel behavior. On desktop, opening AI collapses left navigation and the AI
panel becomes a flex column that reflows module content. Expanding navigation
closes AI; closing AI leaves navigation collapsed. At 1000px and below, the
existing fixed panels remain mutually exclusive. The shared Manager/staff,
Owner, and Admin shells use controlled AI open state; the sample drawer follows
the same layout. The dedicated Manager HAVEN AI page clears an open drawer.
The bubble CSS and component changes were removed; its historical session
record is retained as superseded. Focused tests, full Vitest (248 files / 2,547
tests), typecheck, touched ESLint (0 errors, 6 existing warnings), design
detector, and isolated webpack build passed. The browser reached sign-in for
`/manager_dashboard`, so authenticated desktop/phone visual QA remains. No
deployment, database change, or operational write. See
[[2026-11-25 - Exclusive Staff AI Panel]].

## Approved HAVEN AI placement integration (2026-11-22, layout superseded)

The overlay layout described here was superseded by the 2026-11-25 panel
behavior above. The user approved the existing-layout right-edge overlay and selected live
Gemini guidance. A permanent role-scoped drawer is now mounted for the 94
mapped staff module entries. Opening it reads approved purposes and supported
HAVEN aggregates without a provider call; manual Ask calls Gemini with scope
and fact validation. Guest keeps its concierge and Manager's HAVEN AI page has
no nested drawer. The prototype launcher offers both the live workspace and
fictional sample. Authenticated Front Desk browser QA observed the overlay,
facts, and a live answer. Focused tests (40), full suite (248 files / 2,545
tests), typecheck, touched ESLint, and isolated elevated webpack build pass.
No remote migration, deployment, or operational write occurred. Stored
event-driven recommendations and selected-record analysis remain pending;
the remote Supabase migration ledger is ahead of this checkout and lacks the
pending module migration. Automatic approvals need an exact reviewed policy.
Other roles, mobile, and themes still need live visual QA. See
[[2026-11-22 - Approved HAVEN AI Placement Integration]].

## Local-layout AI placement prototype (2026-11-22, layout superseded)

User rejected the standalone prototype's invented module contents and asked
to preserve local module layouts with minimal changes. The launcher at
`public/prototypes/haven-ai-system-preview.html` now opens the real staff
workspace. A preview-only right-edge toggle and fixed overlay drawer are
mounted in the shared staff shell and separate Owner/Admin shells; Guest keeps
the existing concierge. Sample wording is generated from the 94-entry
placement report as static JSON. No Gemini, operational API, approval, or DB
action was added. The launcher, drawer tests, full suite, typecheck, and
isolated webpack build passed. Earlier authenticated Front Desk Room Management
browser QA verified the drawer begins below the 60px header and the toggle
stayed at 90px open and closed without changing workspace width. Other roles
and phone widths still need visual review. On the Front Desk dashboard, the
collapsed label now sits 31px below the action row, closes independently, and
returns after leaving and reopening the module; browser QA and four targeted
drawer tests passed. The later alignment tweak puts both the toggle and label
at 160px on the Front Desk dashboard, with the toggle fixed there while the
drawer opens and closes. At 390px phone width, the pair clears the stacked
Shift briefing button by 11px. Other roles and phone modules still need visual
review. The normal
Turbopack build failed on a Windows junction permission error. D-046 and
`SYSTEM.md` record the current prototype scope. See
[[2026-11-22 - Local Layout AI Placement Prototype]].

## Right-edge AI drawer prototype (2026-11-22, awaiting visual review)

The user requested the AI toggle at the right edge marked in their screenshot, with a pinned-summary-style overlay that never moves module content. The standalone prototype now shows an immediate status/one-line guidance dock; opening it reveals a fixed drawer with stored facts and recommendation. The toggle makes no Gemini call. The placement report, root spec, and supplementary plan were updated as proposed placement guidance. Local smoke and CSS parse checks passed; browser visual QA remains blocked by the local URL restriction. No live app or approval change. Next: user reviews the new placement and responsive behavior before implementation. See [[2026-11-22 - Right Edge AI Drawer Prototype]].

## System-wide AI placement prototype (2026-11-22, awaiting user review)

`public/prototypes/haven-ai-system-preview.html` is a standalone scripted preview for all seven staff accounts (94 navigable entries generated from the canonical placement report) and the separate Guest account/concierge. It demonstrates module placement, stored AI states, event refresh, manual Ask, Guest → Front Desk request flow, Manager catalog controls, approval attribution/races, exceptions, and role-specific examples. The placement report and supplementary plan now explicitly include the Guest preview. Local smoke checks passed; browser visual QA was blocked by browser control's local URL restriction. No live Gemini, UI workflow, DB, approval, or Stripe change was made. Next: user reviews layout/wording and requests changes before implementation. See [[2026-11-22 - System-wide AI Placement Prototype]].

## Canonical AI placement and prototype brief (2026-11-22, current)

The user clarified that Manager-visible request catalog items and AI
auto-approval eligibility must be separate; AI should refresh only for
relevant new/changed hotel information, never on module open or record
selection. Guest Request approval analysis is per submitted customer batch,
with staff/AI races resolved by one guarded pending-state decision. The user
also wants Manager exception automation explored. The canonical prototype
brief and critical conditions now live in `docs/ai-placement-by-account.md`:
scripted sample data, event-driven assistance, separate Guest Request policy,
per-batch races, exception briefs, and later narrow automation only after an
observation-only trial. Root `AI_ASSISTANT_SPEC.md` holds operating boundaries;
`docs/plans/2026-11-22-system-wide-ai-prototype-first.md` is a supplementary
engineering task breakdown. The old Phase 1–2 plan was discarded after its
applicable safeguards moved into the report. D-045 records the direction. No
prototype, runtime AI, migration, or Stripe work happened in this turn. Next:
user reviews the placement report, then the prototype before live
implementation. Current `SYSTEM.md` remains the runtime authority.

## Proactive AI assistance specification (2026-11-22, current)

The user wants system-wide module AI help visible immediately when staff open
an authorized module, with background refresh for changed context. Keep a
manual Ask HAVEN AI path for complex cases. Proposed routine Guest Request
auto-approval runs at batch submission, independently of page navigation.
`docs/ai-placement-by-account.md` now describes these triggers and decision
attribution; root `AI_ASSISTANT_SPEC.md` is the reviewable operating contract
for AI purpose, conditions, permissions, audit, and failure behavior. D-044
records the user direction. Current code and `SYSTEM.md` remain advisory and
read-only; no new runtime AI, approval, database, or Stripe integration was
implemented. The earlier Phase 1–2 plan is superseded. Next: user reviews
both proposed documents before implementation planning. See
[[2026-11-22 - Proactive AI Assistance Specification]].

## Contextual AI placement report (2026-11-22, current)

The user clarified that the capstone AI must cover the hotel-management system
as a whole. One shared Gemini assistant should be available in every module
authorized to a staff account, support general Q&A, and adapt to the open
module or selected record. Front Desk Bookings and Lost & Found are examples,
not the scope limit. `docs/ai-placement-by-account.md` maps 94 visible entries
across the seven staff accounts, each with a purpose. The Guest concierge is
a separate existing surface. The user requested analysis and suggestions only;
the extra contextual prototype built in the previous turn was removed, and
its redirects were restored to the older prototype. No live AI/API/DB
integration occurred. Existing module summaries are partial and the hosted
migration remains unapplied. D-043 records the current direction. Next: review
the full-coverage report before any UI or API work.

## General Gemini assistant concept (2026-11-21, superseded)

The user clarified that the capstone calls for one general Gemini assistant
across authorized hotel accounts, not a separate AI function per module.
`public/prototypes/haven-general-ai-preview.html` is the sample-only concept:
one freeform assistant, account switching, role-scoped example context, and
clear HAVEN facts/predictions/QR/Gemini boundaries. Its responses are scripted;
no API, database, or Gemini call is made. Existing `/api/ai/ask` remains
Manager/Owner/Admin-only. Local module cards, route, and pending migration are
provisional and should not be deployed as the final AI design. D-042 supersedes
D-041. Next: review the concept, then design and implement role-aware general
assistant access and tool policy; verify against live permissions and data.

## AI module account prototype (2026-11-21, review)

Standalone sample-only preview:
`public/prototypes/ai-modules-preview.html`. It switches between Front Desk,
Housekeeping, Maintenance, Accounting and Manager, showing only each role's
operational AI modules. Simulated Generate, focus choices, facts/actions, and
light/dark responsive layouts were checked in jsdom and Brave at desktop,
375px and 320px. This did not change live UI/API/DB or satisfy the live browser
and Gemini acceptance gate below. Await user design feedback. See
[[2026-11-21 - AI Module Account Prototype]].

## Role-aware AI modules (2026-11-21, local)

Phase 1 Front Desk grounding/readiness fixes and Phase 2 Housekeeping,
Maintenance, Accounting, Inventory, Guest Requests, and Lost & Found summaries
are implemented locally. The user kept Reports permissions out of scope. The
model selects IDs only; server-owned facts/actions form the displayed text.
The reservation RPC and audit statuses are in migration `20261118010000`,
still pending on the hosted database. Full Vitest passed (244 files / 2,526
tests); scoped lint had zero errors, and an isolated sandbox-exempt Webpack
build passed. Available Node 26 is outside the declared Node 22 range. Local
PostgreSQL 18 migration replay and an 11-call concurrency check passed (ten
admitted, one limited); hosted ledger/backup, real Gemini, and
browser QA remain. Do not push the database from this checkout before
reconciling its migration history. See
[[2026-11-21 - Role-Aware AI Modules Phases 1 and 2]].

## Lost & Found dashboard (2026-11-18, local)

The hidden Lost & Found module is now visible to Manager, Front Desk and
Housekeeping and rebuilt as a custody dashboard: four counted metric filters, a
newest-first searchable register, selected-item facts, release readiness,
chain of custody, role-gated actions, and a mobile queue/detail switch. Pure
helpers and panel tests were added; no DB, API or migration changes. Typecheck,
scoped lint, targeted 51 tests, full Vitest (237 files / 2,469 tests) and the
production build passed. Browser QA was not run. See
[[2026-11-18 - Lost and Found Dashboard]].

## Front Desk QA fixes (2026-11-16)

KI-033 source fix aligns the Dashboard's ready-room count with the room rack's
reservation window. KI-035 Bookings and Transactions now route existing receipts
to Financial Documents; `getStaffReservation` includes document `payment_id`.
KI-034 `RSV-1046` was confirmed demo data and removed from the local seed. The
owner chose an archive plus loyalty reversal: linked migration `20261116020000`
passed 151-migration local replay and was applied through an `origin/main`
worktree because this checkout's migration ledger is behind. Linked readback
showed cancelled/retired reservation, no checkout timestamp, guest points 0,
lifetime spend 0, original +174 and compensating -174 ledger rows, and audit.
Gold tier remains under the no-downgrade rule; no evidence tied its origin to
the demo award. Signed-in local browser retest: Dashboard, Room Management and
Bookings each showed 8 ready rooms; Bookings and Transactions opened the same
issued ₱8,960 receipt. The retired booking detail initially showed a phantom
balance; its no-invoice fallback was corrected to “No folio recorded for this
booking” and verified after refresh. Typecheck, scoped lint, full Vitest (2,458
tests), and isolated production build passed. The app source is not deployed to
a hosted environment. See
[[2026-11-16 - Front Desk QA Fixes]] and the QA report follow-up.

## Front Desk cross-module QA (2026-11-16)

Read-only Front Desk browser QA covered all 16 visible modules, with linked
reservation/guest/request/folio/payment/receipt and cash-shift checks against
the configured responses. It found KI-033 (Dashboard ready-room count
6 versus Room Management/Bookings 8), KI-034 (checked-out `RSV-1046` had no
folio), and KI-035 (“View receipt” called issuance); all three have the
follow-up corrections above. Existing duplicate
documents remain KI-013; two drawer-less demo cash rows remain KI-032. No
hosted business write or application code change. Typecheck, full Vitest
(2,452), and lint (0 errors, 77 warnings) passed. Live write flows remain
untested. Elevated isolated Webpack build passed after filesystem `EPERM` in
ordinary attempts. See `docs/qa/front-desk-cross-module-qa-2026-11-16.md` and
[[2026-11-16 - Front Desk Cross-Module QA]].

## Transactions exception remediation (2026-11-16)

Owner confirmed KI-029's three paid totals and KI-032's two cash receipts are
demo records. A guarded `20261116010000` migration recomputes the invoice
totals and audits before/after state; local PostgreSQL replay passed. Transactions
now labels drawer-less paid cash and offers Accounting's investigation queue;
Front Desk browser warning passed. Component 8/8, full Vitest 2,452/2,452,
typecheck, scoped lint (zero errors), and isolated Webpack build passed.
The latest `origin/main` supplied the 17 missing migration files. A separate
worktree replayed 150 migrations and dry-ran only `20261116010000`, then applied
it to the linked database. Live readback: all three invoices ₱0 paid with
balances ₱26,700 / ₱23,200 / ₱12,800 and three before/after audit entries.
Migration source is pushed as `codex/transactions-demo-correction` (`b013e43`).
This checkout still has conflicting migration history and must not run db push.
The immutable cash rows remain for a full fixture cleanup; neither was changed.
See [[2026-11-16 - Transactions Exceptions Remediation]].

## Transactions data-flow QA (2026-11-15)

Read-only configured-ledger and Front Desk browser tracing covered Transactions,
Deposit Verification, Billing, Cash & Shifts and Financial Documents. The
specific-payment navigation and verified-date daily grouping defects were fixed
in source; the former passed live browser retest and both passed focused tests.
KI-029 was resolved on 2026-11-16, and KI-032 tracks two historical paid cash rows without
drawer links. Typecheck, scoped lint (zero errors), 14 focused tests, full
Vitest (2,451), and isolated Webpack build passed. No financial write or
deployment. See
`docs/qa/transactions-data-flow-qa-2026-11-15.md` and
[[2026-11-15 - Transactions Data Flow QA]].

## Transactions UI integration (2026-11-15)

The approved Transactions prototype is live in the shared Front Desk and
Accounting dashboard, backed by real ledger rows. It pairs Manila-date
settled totals with a searchable/filterable ledger and recorded detail, with
role-scoped deposit and receipt actions and a mobile detail view. Front Desk
desktop/phone browser QA passed; Accounting live actions were not exercised.
Typecheck, touched lint (0 errors), 12 focused tests, full Vitest (2,449),
and an isolated Webpack production build passed. No hosted write or deployment.
The Transactions palette was then aligned with shared staff tokens in both
themes; desktop/phone browser review, typecheck, focused tests and lint passed.
See [[2026-11-15 - Transactions UI Integration]].

## Cash & Shifts remediation continuation (2026-11-15)

The approved plan was implemented: new daily snapshots separate collections,
refunds and net receipts; report money shows centavos and mixed immutable old
snapshots carry an honest legacy label; Current Drawer follows the newest
ledger while count context refreshes, with Save/Close gated on the matching
activity fingerprint. Two unsupported route exports were removed, and the
isolated Webpack production build exited 0. Final isolated app/database QA
passed 10/10 across Front Desk and Accounting at 1440/390/320px; the original
refund example returned ₱2,000 / ₱350.25 / ₱1,649.75. SQL acceptance 12/12,
full Vitest 2,451/2,451. Configured ledger read-only: cash migration applied,
proposed Billing correction migration then pending (later removed; see below).
A concurrent session committed and
pushed shared source as `386cd49`. This pass found and locally repaired the
then-pending Billing migration's undeclared loop variable and missed audit rows;
131-migration replay passed afterward. No further push or hosted business
write. See `docs/qa/cash-shifts-pre-push-qa-2026-11-15.md` and
[[2026-11-15 - Cash Shifts Remediation]].

## Billing QA remediation (2026-11-15)

Pending deposits, role wording, cancelled context and the missing-payment-
history alert passed Front Desk desktop/390px browser QA. KI-030/031 are fixed
in source. KI-029 remains open: no external payment evidence supports changing
three live balances. The unapplied `20261115020000` invoice-reset migration
was removed; no configured-database financial write was made.

Configured ledger read-only: the already-applied `20261115010000` document
migration had a five-total shortcut, no concurrency lock and lost terminal-
settlement fields. Additive repair `20261115030000` is **pending deployment**.
Local PostgreSQL replay plus unchanged/changed-content, receipt and concurrent
request checks passed. Typecheck, scoped lint (zero errors), 2,443/2,443
Vitest tests and isolated Webpack production build passed. Accounting live
write paths remain untested. See `docs/qa/billing-qa-2026-11-15.md` and
[[2026-11-15 - Billing QA Remediation]].

## Cash & Shifts pre-push QA (2026-11-15)

Isolated real-app browser/database flow passed Open, cash collection and refund,
durable count draft, Close, Accounting reconciliation and post-close links.
Current SQL harness passed 12/12; focused tests passed 68/68; full Vitest
passed 2,428/2,428. The 320px popover focus scroll jump was fixed and retested.
Acceptance remains open for KI-022 (refunds counted as report collections),
KI-028 (brief stale Current Drawer headline after refund), and a production
build blocked at two unrelated Next route exports after Webpack compilation.
No push or hosted business write. See
`docs/qa/cash-shifts-pre-push-qa-2026-11-15.md`.

## Billing folio prototype integration (2026-11-14)

The approved folio-detail prototype is now integrated into the live Front Desk
and Accounting Billing workspace. Existing Billing summaries, queues,
collection, and deposit review remain. Detailed charges, corrections, and
payment history appear with invoice totals; statement and Accounting correction
actions are available in the selected detail. Guest Folios is no longer a
separate staff menu item. Front Desk desktop and 390px phone browser QA,
typecheck, touched lint, and targeted tests (15) passed. Full Vitest passed
before a concurrent untracked cash-report refund test was added; the latest
run has that one unrelated failure (2,428 passed, 1 failed). Default build hit
the known Windows sharp junction permission error. No hosted write or
deployment. See [[2026-11-14 - Billing Folio Prototype Integration]].

## Cash post-close popover integration (2026-11-14)

The approved post-close actions preview is integrated into the shared live
Front Desk and Accounting Cash & Shifts workspace. The anchored popover keeps
the Current Drawer and Recent cash activity fixed and retains live follow-up
and report actions. Typecheck, touched lint, 14 targeted tests, and both-role
desktop/mobile browser checks passed. Full Vitest had two unrelated
Billing/navigation failures; the build stopped on the known Windows sharp
junction permission error. See [[2026-11-14 - Cash Post-Close Popover Integration]].

## Billing with folio detail prototype (2026-11-14)

Standalone sample-data preview is in `public/prototypes/guest-folios-preview.html`.
After review of the existing Billing workspace, the prototype was revised to
place detailed folio activity inside Billing and remove the separate Guest
Folios menu from the proposed layout. It keeps Billing's checkout/deposit/
settled queues, role-aware actions, and mobile queue/detail views. Typecheck,
syntax, CSS parsing, and jsdom interaction checks passed. Browser visual QA was blocked by the
computer-use policy for local `file:` URLs. The live modules and navigation
remain unchanged; review the revised preview before integration. See
[[2026-11-14 - Guest Folios UI Prototype]].

## Deposit Verification prototype integration (2026-11-14)

The approved prototype now drives the live Accounting/Front Desk Deposit
Verification section. It has a queue, inline payment and proof review, history,
role-scoped decisions, provider state, and mobile queue/detail views. Existing
server routes and Billing's payment dialog remain in place. Typecheck, touched
lint, targeted tests and full Vitest (2,423) passed. Webpack compiled but Next
route type generation failed on two unrelated route exports; the default build
hit a Windows junction permission error. Browser QA could not connect to the
local dev server. See [[2026-11-14 - Deposit Verification Prototype Integration]].

## Cash & Shifts prototype integration (2026-11-14)

Ported the Cash & Shifts preview to the shared Front Desk and Accounting page.
The drawer card contains the inline count editor and a separate final-close
confirmation. Readiness, handover, activity search and history details use
system data and role permissions. Typecheck, touched-file ESLint, and 43
targeted tests passed. Both roles were checked in Chrome on desktop and at
390px. The open drawer interaction used a browser-only fixture with zero
financial writes. See
[[2026-11-14 - Cash & Shifts Prototype Integration]].

## Reports role QA (2026-11-14)

Fixed the local Playwright path: reports QA now uses an isolated port/build
directory and aligns `NEXTAUTH_URL` with the test origin. Added the missing
auth-state setup command and role filtering; expired sessions had been saved
on Oct 26. Front Desk, Manager, Admin and Owner Reports browser checks passed
on desktop and 390px mobile, including their role-specific actions. Manager's
night-audit loading state settled without an error. Accounting could not sign
in with the configured test credential, so its browser view is unverified. No
password reset, report submission, or night-audit action was made. Typecheck,
touched-file ESLint and `git diff --check` passed. See
[[2026-11-14 - Reports Role QA]].

## Front Desk Reports prototype parity (2026-11-14)

Compared the user's live DOM with `/prototypes/reports`. The earlier integration
had kept the old boxed heading, icon metric cards, line chart/oversized empty
state, and status KPI cards. The live Front Desk page now follows the prototype
structure and visual language: editorial title with report actions, joined
four-metric band, grouped vertical bar trend, compact `Shift activity` preview,
and a single history panel with inline filters. Zero activity shows all seven
days explicitly and never invents bars. The top module label is `Reports` to
avoid repeating the page title. Existing role checks, live data, API calls,
submission, resubmission, and print/export behavior remain. Reports use shared
Haven brand/gold tokens, and the export regression assertion uses the current
`Export preview` label. Typecheck and ESLint passed; targeted Reports/RBAC
coverage passed (158 tests) and full Vitest passed (2,420 tests). The layout
detector and `git diff --check` passed. Live browser review remains Front Desk
only: Playwright could not start a second Next server and no Chromium binary was
installed. No production build was run. See [[2026-11-14 - Reports Prototype Visual Parity]].

## Reports prototype integration (2026-11-13)

The approved prototype now informs the five live role-specific Reports views.
Manager has one Operations & review page with Daily report review and
Performance views, removing the stacked duplicate frontends; the review view
pairs the report queue with a selected snapshot. Accounting has a ledger-backed
financial summary, seven-day collection/refund chart, and method breakdown,
with read-only Night Audit. Front Desk keeps its live daily snapshot and
immutable submit/review flow. Four daily figures lead the page, followed by
the activity trend beside a compact snapshot; full details remain available in
a disclosure and print. Admin and Owner retain their scoped aggregate reports
and gain print exports. Existing API and role guards remain in place;
`/prototypes/reports` remains dev-only with sample data. Typecheck and
touched-file ESLint passed; localhost browser review confirmed the updated
Front Desk layout. No tests, production build, deployment or hosted write.
Manager/Accounting/Admin/Owner live sessions were not available for browser
review. See
[[2026-11-13 - Reports RBAC Prototype]].

## Front Desk report visibility follow-up (2026-11-13)

The Front Desk Reports page now loads the selected-day snapshot on entry and
shows a seven-day arrivals/departures trend from recorded timestamps. Browser
review showed the first integration still stacked the old full preview below
the trend, so the layout was corrected: daily headline metrics lead, then the
trend and compact snapshot sit side by side. Submission-status metrics stay
with history; all-zero trends show each day's counts. Typecheck, touched lint
and localhost browser review passed. No tests or production build were run.
See [[2026-11-13 - Front Desk Reports Visibility Fix]].

## Financial Documents implementation (2026-11-13)

The Financial Documents section now pairs a searchable, filtered register
with the selected receipt or folio snapshot. Phones open it separately and
return focus to the current register page. Typecheck passed; targeted lint
reported three existing hook warnings. The production build stopped on a
Windows access-denied error creating Turbopack's sharp junction. See
[[2026-11-13 - Financial Documents Implementation]].

## Financial Documents design prototype (2026-11-12)

The standalone sample-data preview pairs a searchable register with the
selected receipt or folio. Phones open the document separately and retain the
filtered list position on return. Chromium checked both themes from 320 to
1,440 px. The prototype informed the implementation; see [[2026-11-13 - Financial Documents Implementation]].
See [[2026-11-12 - Financial Documents Design Prototype]].

## Reports design implementation (2026-11-12)

User approved Choice A, Executive brief. The live Reports pages now lead with
summary information and key visual data across the shared Manager/Accounting,
Front Desk, Admin, and Owner surfaces. Admin role counts are visualized with
bars; exact counts remain in an expandable table. Front Desk status cards
distinguish current-page counts from the server total. Existing role rules and
workflow actions are unchanged. Typecheck passed; lint reports four hook
warnings in pre-existing effects, with no errors. Browser QA remains pending.
See [[2026-11-12 - Reports Choice A Implementation]].

## All account dashboards (2026-11-12)

The seven staff roles at `/manager_dashboard` and Guest at `/account` now
share the approved overview layout. The same eye control masks authorized
dashboard amounts. Chrome verified the eight role sessions and data scopes
against local PostgreSQL. See [[2026-11-12 - All Account Dashboards]].

## Manager dashboard implementation (2026-11-11)

The Manager overview uses live room and booking metrics, linked exception
queues, two booked-occupancy periods, and four masked finance aggregates.
Chrome verified the workflow with a fresh local PostgreSQL database. See
[[2026-11-11 - Manager Dashboard Implementation]].

## Manager dashboard design prototype (2026-11-11)

The standalone Manager preview brings priority queues and room readiness
together above booked occupancy and today's finances. An eye button reveals
the masked peso amounts until toggled off or reloaded. Chrome verified the
interactions and both themes. See [[2026-11-11 - Manager Dashboard Design Prototype]].

## Housekeeping redesign (2026-11-11)

The staff module uses the approved room queue and selected task layout across
Housekeeping, Manager, and Front Desk. The shared header carries the clock.
Chrome verified each role against an isolated PostgreSQL database. See
[[2026-11-11 - Housekeeping Redesign Implementation]].

## Housekeeping design prototype (2026-11-11)

The standalone sample-data preview shares a room queue across Housekeeping,
Manager, and Front Desk, with role-specific actions and filters. The sample
clock appears in the header. Chrome verified all three views. See
[[2026-11-11 - Housekeeping Design Prototype]].

## Housekeeping load fix (2026-11-11)

The queue supports the configured database before service-instruction fields
are deployed. Exact missing-field and missing-table errors use the core task
read and disable the optional controls. Read-only verification loaded six
configured tasks. See [[2026-11-11 - Housekeeping Load Fix]].

## Staff redesign data QA (2026-11-11)

Chrome and the actual API verified 14 workflows with committed readback in
local PostgreSQL. Fixed portal supply links, the open-day close response,
partial purchase receipts, and Billing toolbar spacing. All 2,419 tests,
production build, and typecheck passed. The two migrations are local.
See [[2026-11-11 - Staff Redesign Data QA]].

## Approvals & Escalations implementation (2026-11-11)

The staff page uses four stages and shows the selected case inline. Review,
escalation, and execution use the existing role checks and action dialogs.
Room-type exceptions continue through Front Desk check-in. Accounting applies
credits from the case and settles refunds in Refunds.
See [[2026-11-11 - Approvals and Escalations Implementation]].

## Hotel Operations implementation (2026-11-11)

Hotel Operations opens on a shift briefing and full-width department sheet.
Handover details expand inline. Staff roles see their authorized tabs and
controls. The layout uses Haven’s staff palette in both themes.
See [[2026-11-11 - Hotel Operations Implementation]].

## Transportation implementation (2026-11-10)

The staff Transportation panel opens on Manila Today and includes return
legs due that day. The full-height itinerary shows progress, notes and
posted fare. Phone return preserves the queue context. Existing transition
permissions and folio posting govern the actions.
See [[2026-11-10 - Transportation Implementation]].

## Guest Requests implementation (2026-11-10)

Guest Requests now opens a compact queue beside the selected submission. The
existing Front Desk and department actions carry over. Phone return preserves
the queue context. Build, typecheck, 58 focused tests and demo browser checks
passed. Full suite 2,411 passed with two existing assertions.
See [[2026-11-10 - Guest Requests Implementation]].

## Guest Management implementation (2026-11-10)

Guest Management now uses the approved directory and full-height profile.
Narrow layouts preserve directory context on return. The local production
build and 73 focused tests passed. Full suite 2,409 passed with two unrelated
purchase-order and Billing toolbar assertions. Browser layout and demo
endpoint checks are recorded in [[2026-11-10 - Guest Management Implementation]].

## Staff Billing prototype (2026-11-10)

Delivered a sample-data Billing preview with checkout balances, a searchable
folio list, inline collection, and Accounting deposit review. Edge checks
passed at 320–1,056 px in both themes. See [[2026-11-10 - Staff Billing Prototype]].

## Front Office reference implementation (2026-11-09)

Room Management now follows the card and focus reference. Front Desk Bookings
follows the calendar and attention reference, with the ledger available even
when the calendar read fails. Existing actions remain protected. Node 22 build,
typecheck, touched lint and 64 focused tests pass. Full suite 2,402 pass with one
known purchase-order assertion. Sample-data layout checks passed from 320 to
1,672 px. See [[2026-11-09 - Front Office Reference Implementation]].
Follow-up fixed both desktop rail frames and headings, enlarged their text,
and matched the Bookings header panel. Typecheck, touched lint, 62 focused
tests, and browser scrolling checks passed.
The shared staff header now shows live Manila date and time. The Bookings
subtitle contains only the description.
Booking List now has a full-width view and independent search and dates. Room
Management hides its inner scrollbars and expands the focus content into available
height. Typecheck, touched lint, 62 focused tests, and sample-data browser checks
at 320–1,920 px passed.

## Booking search efficiency prototype (2026-11-09)

Inspected public browse and dated search in the local browser. The first
mobile Select room began around 1,436 px down. The preview puts estimated
stay totals and selection above the fold, with one editable stay summary,
stale quote protection and accurate hold timing. Browser checks passed at
1056, 390 and 320 px. See [[2026-11-09 - Booking Search Efficiency Prototype]].

## Room Management calendar prototype (2026-11-09)

Delivered a sample-data preview of one seven-day calendar with current room
condition, date and filter controls, room/stay details, pinned mobile room
column, and a demo assignment queue above the grid. Ten Edge checks passed.
Prototype review only. See [[2026-11-09 - Single Room Calendar Prototype]].

## Current - Location, nearby places and directions implementation (2026-11-06)

User approved implementation after premium photo/map review. Haven remains a
fictional placeholder: all location/copy/nearby/routes/media are configurable.
Added How to Go/Nearby after reviews and kept existing landing/contact/FAQ/footer.
Shared Admin Configuration / Owner Catalog editor, guarded audited CRUD,
publication/order/featured, location-revision re-review, private validated images.
Live Google iframe with native gestures; no custom arrow overlay or paid API.
Seed is explicitly labeled Rizal Park/AI-photo/manual-distance demo, not a hotel.

Migration20261106010000 **applied** via isolated Supabase CLI push after a one-file
dry run; hosted ledger112 →113, all17 unrelated pending files excluded. No hosted application
deployment. Local production3008 now renders published demo/map/cards; API200,
21 HTTP assertions, private bucket and9 Maps links verified. Clean replay130
and SQL15, isolated applied-baseline upgrade113 and SQL15 pass. Full2425/227,
typecheck/build, feature lint0 and HTTP22 pass. Owner shell's4 old lint warnings
remain. Browser control still reports disabled despite user's intent to enable;
final integrated responsive/authenticated Storage/admin QA pending. Earlier
preview screenshots are not implementation QA. Next: finish browser/authenticated
Storage QA and supported-Node release checks before hosted application release. See
[[2026-11-06 - Location Content Implementation]] and
`docs/qa/location-content-implementation-2026-11-06.md`.

User requested a location-only commit. Reviewed47 files with partial shared-file
staging;107 unrelated dirty files unchanged. Isolated staged snapshot full2366/222,
typecheck/default Turbopack build and touched lint0 errors/4 old Owner warnings pass. No push.

Historical audit/previews: [[2026-11-06 - Location Nearby Directions UI Proposal]],
[[2026-11-06 - Location UI Premium Comparison]],
[[2026-11-06 - Location Demo Photos and Map]]. Original live-map design remains
at loopback8769. Local-view follow-up: production app now running3008
(session69166, temporary NEXTAUTH_URL set to that origin); actual-source component
preview running3009 (session42930, temporary in-memory sample data, not DB writes).
Port3000 is an older Documents/Codex project copy started by “Test localhost checkout
flow”; its /api/location is404. Use current workspace3008/#how-to-go or /#nearby.
Browser control in this chat still denies access despite enabled plugin/user-reported
Browse permission; a disabled user toggle is not an established diagnosis. No setting
changed by agent.3009 remains a temporary component preview, not the integrated app.


## Current - Guest loading fix and combined publication (2026-11-06)

User requested commit/push of all current changes, including cash implementation,
QA evidence, shared room-count/footer UI changes and the guest-loading fix.
Guest read failure came from undeployed merge/removal schema; shared list/dossier
now support deployed and upgraded schemas, with specific error guards. New5tests
and targeted59pass; latest full2348pass/2recorded PO/room-rack failures.
Browser check stopped by Computer Use URL-confidence guard; visual confirmation
is unverified. No hosted business write, migration push or manual deployment.
Cash QA findings KI-022–026 remain open. Source publication does not resolve the
pending cash migration/release requirements. Final combined checks are in
[[2026-11-06 - Guest Loading Fix and Publication]]; guest evidence in
`docs/qa/guest-management-load-fix-2026-11-06.md`.

## Current - Cash delivery and frontend QA (2026-11-06)

User requested data-destination and frontend QA. Added a real local app browser
runner with seeded NextAuth sessions, PostgREST and fresh PostgreSQL fixtures.
Final25checks:23pass/2fail (report adds refunds into collections; shared header
clips controls). Core draft/refund/drawer/close/review/handover/report destinations
pass; separate explained shortage retained through reconciliation. Added KI-022–026
for report classification, header, centavos, caption and touch targets; no fixes
bundled. Fresh SQL12/targeted156pass, full2343pass/2recorded baseline failures;
lint0errors/6existing warnings; final Node22 typecheck/build pass. Hosted ledger
112/126, cash migration absent. Owned test cluster stopped; fixtures retained.
No hosted business writes, migration push, deployment or commit. Local actual-app
financial-write E2E now verified in scope; password/OTP and hosted E2E unverified.
Read `docs/qa/cash-delivery-ui-qa-2026-11-06.md` and
[[2026-11-06 - Cash Delivery and UI QA]] for final build/typecheck and evidence.
Preserve concurrent room-rack/data-control work and pre-existing next-env changes.

## Previous - Approved cash findings implemented locally (2026-11-05)

User approved the recommendation and implementation. Explicit refund methods and
atomic cash-drawer payouts, server-saved versioned count drafts/retry recovery,
and guided source-linked handover/report actions are implemented. Accounting
authority, manual submissions and original historical records are retained.
Migration `20261105010000` is local only; linked ledger read before numbering.
Fresh replay126 / SQL12 / scoped179 pass; Node22 typecheck/build pass; touched
lint0errors/6existing warnings. Full suite2343pass/2recorded baseline failures.
Sample-component Chrome QA passes light/dark at320/390/1280px; authenticated
application financial-write browser E2E remains unverified. No hosted business
write, migration push, deployment or commit. Preserve unrelated concurrent
room-rack/data-control edits and pre-existing next-env paths. Release must review
pending cancellation-settlement prerequisite and remaining ledger gaps.
See `docs/qa/cash-findings-implementation-2026-11-05.md` and
[[2026-11-05 - Cash Findings Implementation]].

## Current - Cash & Shifts commit/push verification (2026-11-04)

User authorized committing/pushing all26 cash implementation/QA files. Rebased
onto origin/main `d707824`, preserving incoming room-rack refresh and both status
notes. Combined typecheck/build pass; dashboard lint0errors/5existing warnings.
Full suite2,313pass/2fail. Both failures (PO surface contract, reservation-history
refresh after folio mutation) reproduce on pristine `d707824` (41pass/2fail).
No baseline fixes or DB push bundled. Temporary checkout removed; generated
build-type paths restored. Prior cash QA counts below are pre-sync checkpoints;
KI-021 remains open. Details in cash data-flow QA report, Publish sync paragraph.

## Current - enterprise architecture implementation plan (2026-11-04)

Created `docs/plans/2026-11-04-enterprise-architecture-10-of-10.md`: 25 tasks,
7 phases, 18 business acceptance scenarios and explicit partner/release gates.
Planning only; no task executed, runtime change, DB push, policy activation or
deployment. Prior audit remains `docs/audits/ENTERPRISE-MODULE-AUDIT-2026-11-04.md`
(69 module/group rows, 146 features). Proposed ownership is not approved cutover.

Audit's earlier Node22 checks (not rerun for planning): typecheck/build pass; lint
0 errors/88 warnings. Full Vitest 2,281 pass/3 fail; isolated 50 pass/2 fail.
PO surface-contract and room-rack history assertions reproduce; clipboard passes
alone. Gateway envelope issue remains unpatched; partner sandbox unverified.
See [[2026-11-04 - Enterprise Architecture Implementation Plan]] and
[[2026-11-04 - Enterprise Module Architecture Audit]].

## Previous context - merge conflict resolution (2026-11-04)

Reconciled local `main` with incoming `b9619c3` at the user's request. Kept the
incoming hotel workflow, cash-shift, payment-details, room-calendar, and staff-theme
changes alongside the local cancellation/no-show settlement, occupant and guest
controls, purchase-order consistency fixes, and scope records.

The four local commits included in this merge are `6ef667c` (cancellation/no-show
folios), `b207aa0` (occupant and guest operations), `1fffa82` (purchase-order and
stock consistency), and `a90a5a4` (scope and release boundaries). The pre-merge
local handoff is preserved in `Archive/2026-11-04 - Handoff before HMS merge.md`.

Conflict-marker scan is clean; `npm run typecheck` passed; targeted ESLint on the resolved TS/TSX files exited with 0 errors and 5 warnings. No test suite was run after merging. No database push or deployment was performed as part of conflict resolution.

## Pre-merge - cross-change audit complete (2026-11-04)

Reviewed all local changes present at audit start, including the Front Office,
payment details, staff light-theme, Cash & Shifts proposal, and memory updates.
Fixed Windows line-ending-sensitive source assertions, the checkout-exclusive
reservation window filter and its regression coverage, the shared Modal initial
focus fallback, and lint scope for generated/reference files. Removed unused
sidebar primitives, obsolete room-rack styles, and an unreachable reservation
queue branch.

Read-only Chrome review covered Room Management, Reservations, Guest Management,
Guest Requests, Hotel Operations / Shift handover, Operational Handover, and Cash
& Shifts in light mode. Fields, filters, navigation, calendar, and ledger surfaces
were legible. No database writes or deployment.

Final verification: 211 test files / 2,272 tests pass; typecheck and production
build pass; full lint reports 0 errors and 86 warnings. The seven lint warnings
on touched TSX files match the pre-existing baseline. `git diff --check` passes.
Per-feature test counts below are earlier checkpoints; this full run supersedes
their recorded Windows assertion failures.

Committed as separate groups: `feat(front-office): add room calendar and
reservation workspace`; `fix(ui): correct light staff controls and ledger
layout`; `test: normalize source fixtures on Windows`; `chore(lint): exclude
generated and reference files`; `docs: add Cash and Shifts UI proposal`; and
`docs: record cross-change audit outcome`.

## Pre-merge - staff light-theme contrast audit (2026-11-04)

Fixed the shared light-theme surface and border tokens that made staff controls
dark with dark text; corrected component-local toolbar tokens, active navigation,
pagination states, system-health surfaces, and dark-only selector scoping. Audited
the shared `--ds2` / `--dl` consumers. Live browser review covered all Manager
navigation modules. Guest Management pagination is visibly legible, as are the
Guest Requests filters/navigation and Operational Handover fields. The audit also
found a cramped Cash & Shifts ledger; the drawer now stays beside the header while
the ledger spans the full width. Guest Management and Cash & Shifts populated
pagers were visually checked in Chrome. `git diff --check` and `npm run typecheck`
pass. No tests, DB, or deployment changes. See [[2026-11-04 - Staff Light Theme Contrast Audit]].

## Earlier merge reconciliation (2026-11-03)

Reconciling local `74ebf4d` with remote `8581472` at the user's request.
Preserve local approved shared sidebar, stock/count/cash/ID/request workflows and
QA-01-03 fixes alongside remote Hotel Operations, readiness/party/fees/night audit,
mobile navigation, profile popovers, bundled fonts and backend remediation.
No database changes or deployment authorized by this merge task.

Remote production cutover/112-migration claims and local scoped-release evidence
come from independent sessions, not a new verification. Both full handoffs are
preserved under Memory/Archive in `2026-11-03 - Local HMS handoff before merge.md`
and `2026-11-03 - Remote rollout handoff before merge.md`. Consult relevant source
and ledger before any future migration. Conflict resolution completed: typecheck
and production build pass; 139 targeted tests pass; full suite 2,239 pass / two
Windows exact-text assertion failures. Resolved-file lint has no errors (existing
hook warnings). No browser/combined database replay claimed. See
`docs/MERGE-RECONCILIATION-2026-11-03.md` and [[2026-11-03 - Merge Reconciliation]].

Local six-form regression checks passed previously, including fixed stock refresh
baseline and drawer-ID reset. Remote current-state source includes later hotel
operations and backend changes. Prior test counts describe separate checkouts.

Known Issues collision reconciled: local QA KI-014-016 are now KI-018-020;
remote KI-014-017 retain their original IDs. Historical notes keep old labels.

## Dashboard label rename (2026-11-03)

Overview now displays as Dashboard across all roles, including guest mobile and
search navigation. Typecheck/build pass; 52 targeted tests pass. Two previously
recorded full-suite failures remain. No browser QA or deployment.
See [[2026-11-03 - Dashboard Label Rename]].

## Front Desk dashboard spacing (2026-11-03)

Approved metric cards and horizontal-only panel-heading padding correction applied.
Typecheck / 10 dashboard tests pass. Build blocked by Windows EPERM during
_not-found prerender (default and isolated output); no browser QA or deployment.
See [[2026-11-03 - Front Desk Dashboard Spacing]].

Shared-divider follow-up: edge-to-edge line now covers matching padded staff
panels across roles, with per-panel/responsive insets; existing flush table
headers retained. Typecheck / 26 targeted tests pass; full suite 2239 pass /
2 previously recorded failures. DESIGN.md and spacing session updated.

## Room Reservations prototype (2026-11-04)

Six hierarchy/workflow recommendations prototyped in the conversation using
sample data; no application integration, database changes or deployment.
Interaction assertions pass; Edge screenshot launch failed, so visual QA is
incomplete at that prototype checkpoint. User subsequently approved integration. See
[[2026-11-04 - Room Reservations Prototype]].

## Room Reservations integration (2026-11-04)

Approved six-part hierarchy/workflow update implemented locally: Board/List,
actionable summaries, attention rail, richer rows, explicit date/history scope
and retry, reservation-specific room-history disclosure. Front Desk history
reads all pages; protected operational and financial rules remain intact.
75 targeted tests/typecheck pass; full suite 2246 pass / 2 recorded text failures;
lint 0 errors / 4 existing warnings. Isolated outside-sandbox build passes after
sandbox Windows EPERM. Light/dark desktop/mobile component fixtures inspected;
authenticated live E2E remains unverified (browser signed out). No deployment,
migration or hosted data write. See [[2026-11-04 - Room Reservations Workflow Integration]].

## Room calendar and separate modules (2026-11-04)

User-approved seven-day guest calendar is Room Management's default (Cards kept).
Room Management / Reservations / Guest Management now have separate staff entries;
existing role-specific workflows/permissions retained. Recorded allocation segments,
checkout-exclusive nights, overlaps and unassigned stays have explicit presentation.
66 focused tests pass; touched-file lint has 0 errors / 4 existing hook warnings.
Full suite 2252 pass / 2 recorded failures; typecheck and isolated production build
pass. Light/dark desktop/mobile component fixtures inspected; live E2E unverified.
No deployment, schema change or hosted data write. See D-035 and
[[2026-11-04 - Room Calendar and Front Office Modules]].

## Shared Payment Details (2026-11-04)

Deposit/stay-payment details and pending reviews now share `PaymentDetailsDialog`
and its receipt UI/rows. HAVEN name/canonical logo; Garden Twin remains room type.
Responsive 560px desktop/laptop, 520px tablet cap, 12px mobile margins, readable
fluid type, scrolling record, persistent header/X; no duplicate bottom Close.
Deposits preserve expected/over-under fields. Only pending Accounting-capable
records get the existing review callbacks; actions stay visible in a footer.
PayMongo cannot be manually confirmed. Proof access/endpoints remain unchanged.
69 focused tests, typecheck and isolated build pass; lint zero errors / three
existing dashboard warnings. Full suite 2268 pass / two known text failures.
Chrome sample component fixtures inspect deposit/stay/read-only/review, mobile
long proof, provider restriction and dark/busy states; live E2E and physical
touch/Safari remain unverified. Generated build type paths removed; no deployment
or DB write. See [[2026-11-04 - Shared Payment Details]]; earlier reference/sizing
sessions retain the implementation history.

## Cash & Shifts implementation (2026-11-04 — latest local)

User approved implementation. Dedicated current-drawer/count comparison,
shared Modal review, complete movement/history/details, existing-role
reconciliation and plural source-linked handover summary/focus are integrated.
Name retained. Same-drawer drafts/retry keys survive refresh/filter/cancel;
identity changes reset. Failed refresh labels cached values; balanced
reconciliation Cancel no longer submits. No schema, hosted write or deployment.

Follow-up data-flow QA: 17 actual PostgreSQL checks pass, including committed
second-connection read-back and forced receipt failure rollback. New current
checks: 159 targeted tests, 214 files / 2,303 full-suite tests, typecheck and QA
file lint pass. Earlier implementation build passed; no runtime changes in QA.
Confirmed KI-021: normal refunds persist as manual_refund without drawer link;
physical drawer cash payout cannot yet be expressed and may look like shortage.
Drafts persist only while mounted, not through leaving/reload (new test proves).
User requested QA/report; gap documented, financial behavior not changed.
Local test cluster stopped; no hosted write/deploy. Live Accounting/write browser
E2E, zoom/touch/Safari remain unverified. See
`docs/qa/cash-shifts-data-flow-qa-2026-11-04.md` and
[[2026-11-04 - Cash Shifts Data Flow QA]]; implementation screenshot report stays
in `docs/qa/cash-shifts-ui-implementation-2026-11-04.md`. Earlier counts above are
prior-checkout checkpoints.

## Deposit Verification prototype (2026-11-14)

Standalone sample-data preview and desktop/mobile captures are in
`public/prototypes/deposit-verification-*`. Accounting decision and Front Desk
read-only views, provider restriction, aging, proof comparison, and sample
decision dialogs were checked in Chrome Playwright. Independent UI review
findings were resolved. No application integration or live-data write.
Awaiting user feedback; see [[2026-11-14 - Deposit Verification Prototype]].
