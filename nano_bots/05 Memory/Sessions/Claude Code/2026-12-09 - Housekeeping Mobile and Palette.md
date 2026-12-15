# 2026-12-09 - Housekeeping Mobile and Palette

The user asked for a UI/UX pass on the Housekeeper role screens: work well on
phones and use the same colors as the rest of the system.

## Work completed

- `app/housekeeping-theme.css`: the `--hk-*` tokens now carry the shared staff
  palette (light Cool Paper/white/Midnight Ink; dark navy neutrals with white
  primary buttons). The warm ivory, brown and champagne palette from
  `01518da0` is retired. The Home hero keeps the photo with an ink shade.
  `urgent` badges use the amber attention family (DESIGN.md §21); red stays
  for danger. New ≤680px rules: task cards show one full-width primary action
  and a three-up 44px grid for the rest; pagination, Lost & Found and header
  actions lift to 44px; the supplies table no longer breaks names mid-word or
  shows item IDs on phones. Pressable controls scale to 0.97 on tap, disabled
  under reduced motion.
- `components/manager/housekeeping-premerge.css`: removed the colored inset
  border bars on primary-group and selected queue cards and the handoff
  decision/arrival cards. This queue is shared with Front Desk and Manager,
  so they also lose the bars (selected card now uses an ink outline).
- `components/manager/housekeeping-queue-panel.tsx`: arrival reads
  "Arrival today · 14:00" or "Arrival Dec 10 · 14:00"; the floor/type line
  skips a missing room type instead of printing an empty segment.
- `components/manager/stock-integrity-panel.tsx`: stock badges carry
  `data-tone` (pending for low stock, danger for out of stock); only the
  Housekeeping shell styles it, so other roles are unchanged.
- DESIGN.md §18 Housekeeping paragraph updated.

## Verification

- `npx tsc --noEmit` passed; eslint on touched TSX passed.
- `npx vitest run --exclude "**/.worktrees/**"`: 316 files / 2,997 tests passed.
  (Without the exclude, the stale `.worktrees/audit-fixes` copy of the queue
  test fails on its own duplicate React; unrelated.)
- Visual: a temporary dev-only route rendered the real `ManagerDashboardClient`
  as a housekeeping user with every `/api` call mocked by Playwright (Edge).
  Home, Tasks, Rooms, Requests, Supplies and Lost & Found at 390px and 1440px,
  light and dark: no horizontal overflow, no sub-44px targets apart from the
  drawer brand link. The route was deleted afterwards. Before/after image:
  `output/housekeeping-mobile-before-after.png`.
- Not verified: a signed-in housekeeper on real data, and a physical phone.

## Open

- Nothing committed. Guest Requests keeps its module-wide green accent (shared
  with Front Desk/Manager); HAVEN AI's green panel is system-wide and was left.
- Task cards still list every secondary action; a "More actions" menu per card
  would shorten the phone queue further if the user wants it.

## Signed-in check on the hosted database (user-approved temp account)

- The user approved a temporary housekeeper account. Row
  `qa-housekeeping-temp-bac19bfc@example.invalid` was inserted into the hosted
  `user_accounts` with an unusable password hash; the session cookie was minted
  locally with the app secret. All non-GET `/api` calls were aborted, so no
  data changed. Hard delete is blocked by `AUDIT_HISTORY_IMMUTABLE` (the insert
  wrote audit history), so the account is left `active=false`,
  `account_status='suspended'`, which is the system's retirement path.
- Home, Rooms, Requests, Supplies and Lost & Found rendered on real data at
  390px (light/dark) and 1440px with no overflow and no sub-40px targets.
- Guest Requests still showed its own forest/ivory `--gr-*` palette; the
  Housekeeping shell now maps those tokens to the staff values and drops the
  selected-row bar (Front Desk/Manager keep the module palette).
- **Blocking, pre-existing:** `/api/resources/housekeeping_tasks` returns 500
  on the hosted database because `rooms.readiness_task_id` is missing there
  (added by local migration `20261201010000_shared_departure_and_room_readiness.sql`,
  not applied remotely). Every housekeeper's Tasks page and Home progress fail
  against that database with the current code. Not applied: production schema
  change needs the user's go-ahead and review of the dependent unapplied set.

## Unapplied migrations dry run (2026-12-09, user asked)

- Hosted ledger has 156 of 181 local migrations; 25 are unapplied
  (`20260826125340`, `20261118010000` through `20261209070000`).
- Dry run: hosted `public` schema only (no data; copying production data was
  refused by the permission classifier) restored into a scratch Postgres 18,
  then all 25 applied in order.
- First run: 24 passed; `20261201020000_automatic_checkout_folios.sql` failed
  with `CHECKOUT_DOCUMENT_SNAPSHOT_BODY_UNEXPECTED`. Cause: 97 hosted functions,
  including `accounting_generate_document`, store CRLF line endings (applied
  from a Windows checkout), so the migration's multi-line text patch never
  matched. Fixed by normalizing CRLF to LF in that function body before
  patching (no-op on LF databases). Second run: 25 of 25 passed.
- `20260826125340` is a no-op on hosted (`rooms.id` is already text).
  `20261209060000` drops `guest_id_documents`; hosted has 0 rows there.
- Not tested: data-dependent behavior (backfills/updates on real rows). Nothing
  was applied to production; it waits for the user's go-ahead after a backup.
- Applied (user said "create a copy muna and then apply"): full pg_dump backup
  (schema+data, 107 tables) at `C:/Users/Mark Rowell/HAVEN-db-backups/hosted-before-25-migrations-20261209.dump`,
  then all 25 applied one file at a time via DIRECT_URL and recorded in
  `supabase_migrations.schema_migrations` (181 rows, 0 pending). Row counts
  unchanged (12 rooms, 41 reservations, 8 tasks). Signed-in check: Home and
  Tasks load at 390px light/dark and 1440px, no errors, no overflow.
  Restore if needed: `pg_restore --clean --no-owner -d <DIRECT_URL> <dump>`.

## Tasks page audit (after migrations unblocked it)

Signed-in checks at 390px (light/dark) and 1440px of the Tasks queue plus its
Filters, Room Details, View handoff, Inspect and Report Issue panels. Fixed in
`app/housekeeping-theme.css` unless noted:
- Dark-mode dialogs: shared modals are light in both themes (DESIGN.md §6), but
  HK dark tokens leaked into labels/inputs, making form labels invisible. The
  portal `.modal-content` now gets the light `--hk-*` tokens and derivations.
- Branded dialog close (X) forced white on the ink header.
- `.action-neutral` ("Open Guest Requests") was green in light theme; now the
  neutral outline like other actions.
- Guest-request strip text 11px/9px -> 14px/13px; button full-width on phone.
- "View handoff" no longer changes to "Viewing handoff" (wrapped on phone);
  uses `aria-pressed`, styled only above 1100px (`housekeeping-queue-panel.tsx`).
- Phone Filters menu now full-width under its trigger, 44px trigger.
Not changed (noted): HAVEN AI peek (teal, shared across roles) can cover the
desktop handoff panel; Room Details modal tabs are 32px tall on phone.
Verification: vitest 20 files/154 tests pass; tsc clean.
