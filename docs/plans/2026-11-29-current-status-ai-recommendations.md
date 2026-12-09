# Current-Status HAVEN AI Recommendations Implementation Plan

> Implement one task at a time under the one-agent rule in `AGENTS.md`. Check the latest working tree before each edit; this plan does not authorize a deployment or database push.

**Goal:** Show staff a short, source-grounded recommendation based on the latest permitted HAVEN facts for the module they are viewing.

**Architecture:** Hotel record changes queue the affected role/module analyses. A server worker builds fresh role-scoped facts, asks Gemini to select from server-approved fact and action IDs, validates the selection, and saves a small result with its source fingerprint. The existing placement GET reads those facts and saved results without invoking Gemini; the peek and drawer show current, stale, absent, or unavailable status.

**Tech stack:** Next.js 16.3 App Router, TypeScript, Zod, Vitest, Gemini via `@google/genai`, Supabase/PostgreSQL migrations and service-role server code, existing HAVEN AI components.

---

## Decisions and scope

- Follow [D-045](../../nano_bots/05%20Memory/Decisions.md) and [the AI specification](../../AI_ASSISTANT_SPEC.md): module opening and drawer toggling read saved guidance and make zero Gemini calls. Relevant source changes and a controlled initial baseline trigger generation. Manual Ask remains separate.
- Prefer a persisted, event-driven result over generating on GET or generating on first open. The latter two approaches are easier but repeat provider calls during navigation and contradict the approved behavior.
- This plan covers **module-level** recommendations. Selected-record analysis is a later stage described in `docs/ai-placement-by-account.md` and must use its own record authorization and version checks.
- No model response may approve, change, or create a hotel record. Recommendation text must resolve to a server-approved action; evidence must resolve to current authorized fact IDs. HAVEN analytics owns predictions.
- Coverage is currently incomplete: of 94 staff account/module placements, 37 map to an authorized fact context, 52 have no context mapping, and 5 map to a context denied for that role. The final coverage gate below must account for every placement without broadening a role's access implicitly.

## Result contract

For a signed-in staff placement, `GET /api/ai/placement?module=...` should return the existing purpose and fresh scoped facts plus:

| Field | Meaning |
|---|---|
| `state` | `current`, `stale`, `absent`, or `unavailable` |
| `recommendation` | One concise server-composed next step, or `null` |
| `factIds` | Current HAVEN facts supporting that step |
| `analyzedAt` | Time the model selection was validated and saved |
| `sourceVersion` | Stable fingerprint of the source facts, used only by the server |

The fingerprint must be derived from canonical fact ID, value, basis, source, and relevant note, sorted consistently. Exclude `asOf` and `generatedAt` when those fields merely reflect read time. A changed fingerprint makes the old result `stale` immediately; a late worker result must never overwrite a newer version. An unavailable source must not be presented as zero or current. Give stored results an expiry so advice cannot remain current indefinitely when an expected event is missed.

## Task 1 — Inventory and authorize current facts

**Files:** `lib/ai/placement-policy.ts`, `lib/ai/module-context.ts`, `lib/ai/module-context-phase2.ts`, `lib/ai/modules.server.ts`, `lib/ai/module-metadata.ts`, `public/prototypes/haven-ai-system-preview-data.json`, `docs/ai-placement-by-account.md`; create `lib/ai/placement-context.server.ts` and its test.

1. Write a table-driven failing test that requires an explicit authorized context outcome for all 94 placements. Confirm that its first run reports the current 52 unmapped and 5 role-denied gaps.
2. Inventory the authoritative read path and allowed aggregate fields for each missing module family, including Owner/Admin. Define role-specific fact sets; avoid personal, payment-proof, identity, secret, and cross-role data.
3. Add one server-side context registry keyed by role and module. Reuse existing seven fact builders where permitted; add grouped, minimal builders for remaining module families rather than 94 separate implementations.
4. Test permitted and forbidden roles, missing/unavailable records, time-sensitive facts, and source/basis labels. The completion gate is 94 explicit outcomes: an authorized fact contract or a documented lack of safe source. Do not manufacture a recommendation for the latter.

## Task 2 — Persist a small result and queued work

**Files:** add one additive `supabase/migrations/<ledger-verified-next-version>_ai_placement_results.sql`; create `lib/ai/placement-results.server.ts` and its test; extend `lib/fake-supabase.ts` only if needed by repository tests.

1. Check the live migration ledger and actual objects before choosing the migration number. Reconcile the pending `20261118010000_ai_module_assistants.sql` ledger drift first; never use `npm run migrate`.
2. Add service-role-only result and work tables. Key results by the existing authorized role/module scope; store one approved action ID, supporting fact IDs, source fingerprint, prompt/model version, analyzed time, expiry, and state. Store work metadata and outcome codes, not raw prompts, guest details, or freeform model replies.
3. Add an atomic claim/deduplication operation for one role/module/source version, with a bounded retry and hotel-wide call budget. Keep background-job audit separate from the existing per-user Ask counter; do not attribute a worker call to a staff member.
4. Test duplicate events, concurrent claims, older-result overwrite rejection, service-role access, storage outage, and retention/expiry. Demo mode may use its existing local store but must label its nonpersistent behavior.

## Task 3 — Generate a grounded recommendation in the worker

**Files:** create `lib/ai/placement-recommendation.server.ts`, `lib/ai/placement-recommendation.test.ts`, and `app/api/ai/recommendations/worker/route.ts`; reuse `lib/ai/gemini-client.ts`, `lib/ai/schemas.ts`, `lib/ai/modules.server.ts`, and `lib/ai/audit.ts` where their contracts fit.

1. Write failing tests for one changed Bookings context, one no-action context, an unknown fact ID, an unknown action ID, forbidden role data, provider failure, and a source change during generation.
2. Build fresh HAVEN facts in server code and send only the authorized aggregate facts, module purpose, and approved action choices to Gemini. Request IDs and an `unanswered` flag rather than unrestricted operational prose.
3. Resolve IDs on the server, compose one short recommendation, attach the selected source facts, and save only if its source fingerprint is still the latest. If the model cannot ground a useful action, save an `absent` or `unavailable` outcome with a reason code.
4. Protect the worker route with the existing cron-secret pattern, bounded batch size and concurrency, provider budget, and outcome logging. Test that no model output reaches an operational write path.

## Task 4 — Refresh only affected guidance

**Files:** create `lib/ai/placement-events.server.ts` and its test; add source-table triggers/queue mapping in the ledger-verified migration; update `vercel.json` only after confirming a supported worker interval.

1. Define a change-family to placement map for reservations, room/readiness, housekeeping, maintenance, requests, inventory, accounting, policy, and other fact families found in Task 1. Derive exact table/column triggers from migrations, not guessed route names. Add triggers in a separate additive migration if the result-store migration has already been applied.
2. Make each relevant data change enqueue only affected role/module scopes. Coalesce bursts and skip enqueue when the canonical facts are unchanged. Keep triggers limited to queue writes; never call Gemini inside a hotel-record transaction.
3. Add a controlled baseline job for existing data and an operating-day boundary event for date-sensitive facts. Run the baseline once on the server, not on first page open.
4. Add a bounded reconciliation pass that compares current fact fingerprints to stored versions and queues work for missed events; GET may label a mismatch stale but must not launch Gemini. Test unrelated changes causing zero jobs, duplicate changes causing one job, a date rollover, a missed event, and a provider outage leaving hotel work unaffected.

## Task 5 — Read and display the result

**Files:** `app/api/ai/placement/route.ts`, `app/api/ai/placement/route.test.ts`, `components/ai/haven-ai-drawer.tsx`, `components/ai/haven-ai-drawer.test.tsx`; change `components/ai/placement-preview-drawer.css` only for any new status copy or evidence details.

1. Write failing API tests that GET returns fresh facts and matching stored guidance with no Gemini call; source changes return `stale`; no result returns `absent`; source/storage failure returns `unavailable` without invented zeros.
2. Replace the GET route's hard-coded `state: "absent", recommendation: null` with the authorized result read. Compare the saved fingerprint to current facts before labeling it `current`.
3. Keep the approved peek shape and AI toggle. Show the concise step, analyzed time, and supporting HAVEN fact/source in the peek and Why this? tab. Stale advice must be plainly labeled and require staff to check the current record.
4. Refresh GET while an authorized module remains visible (and on focus) at a modest interval so background results appear without reload. Abort or discard late responses after role/module changes. GET polling must make zero Gemini calls.
5. Test open/close/drag behavior, current/stale/absent/unavailable states, evidence and source labels, role changes, and no provider POST on navigation.

## Task 6 — Verify coverage and release readiness

**Files:** tests above, `SYSTEM.md`, `DESIGN.md`, `AI_ASSISTANT_SPEC.md`, `docs/ai-placement-by-account.md`, and a focused `docs/qa/` acceptance note after verified implementation.

1. Run source-coverage tests for all 94 placements and a synthetic operational case set: changing a room, booking, request, stock item, and accounting item; unchanged facts; date rollover; source outage; rate limit; delayed old worker result; forbidden role.
2. Verify the migration with a fresh local replay and the live ledger before any `supabase db push`. Check that result tables and worker claims are service-role only and that stored content excludes raw prompts and sensitive records.
3. Run targeted Vitest, `npm run typecheck`, ESLint on touched files, full `npm test`, and `npm run build`. Diagnose the known malformed `.next/dev/types` and Windows junction failures rather than reporting those gates as passed.
4. Perform authenticated browser QA in Front Desk Bookings, one Housekeeping module, one Owner/Admin module, and a narrow screen. Confirm the stored advice changes after a relevant record update and remains stale/absent during outages. Keep the approved peek/toggle geometry.
5. Run a bounded staging Gemini pass, review output quality and cost, then update `SYSTEM.md` and memory with verified behavior. Production release waits for migration, worker, role, budget, and browser evidence.

## Acceptance criteria

- A relevant HAVEN status change leads to one grounded, stored recommendation or an explicit no-action state for the affected authorized placement; an unrelated change makes no model call.
- Opening a module, opening the drawer, and polling GET make no Gemini call.
- A recommendation names a staff next step, points to current HAVEN facts, and displays when it was analyzed. No unsupported action, invented number, or cross-role fact can appear.
- Changed or unavailable facts cannot leave old advice labeled current. Gemini or storage failure never blocks normal hotel operations.
- Every one of the 94 placements has an explicit safe-source outcome; no sample recommendation is passed off as live guidance.
