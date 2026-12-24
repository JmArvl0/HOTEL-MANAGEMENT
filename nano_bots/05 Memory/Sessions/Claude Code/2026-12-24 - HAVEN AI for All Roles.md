# HAVEN AI for all roles

Branch `haven-ai-all-roles`, cut from main `29ed4b65`. Merged to main with the Owner's go-ahead, not deployed, no migration, no live data changed. Follows [[2026-12-23 - HAVEN AI per Role]].

## Work
- `lib/ai/attention-staff.ts`: the daily list for Front Desk, Housekeeping, Maintenance and Admin. It reuses the rules of
  their home pages (`front-desk-today`, `housekeeping-home`, `maintenance-home`, `admin-overview`).
- `lib/ai/attention-data.ts`: reads for each role. A source that fails is named, never shown as clear.
- `lib/ai/tools.ts`: four new tools, one role each, and role rules for the shared ones. Housekeeping gets only its own requests.
- `guardAiSession(roles)`: Ask HAVEN admits every staff role. Brief, explanations and report summaries stay Owner/Manager/Admin.
- The header bar is in the staff and Admin dashboards. The old side drawer is no longer opened by any page.

- The summary and conversation close on every page change (the user reported it stayed open). `AskBar` takes `page`.
  It is combined with the same fix from `fix-manager-small-findings`, which also reads the list again after a save.

## Decisions
- [[Decisions]] D-047 now covers every staff role.

## Checked
- With main `2d192e76` merged in: 4,336 tests, typecheck, lint on touched files, production build.
- The real dashboards with sample data for four roles at 390, 1024 and 1360 px, light and dark at 390 and 1360.

## Not checked
- A signed-in session, real hotel records, a real Gemini answer, a real phone.

## Next
- Deploy, then a signed-in check. Later remove the old drawer, its routes and its worker, if the Owner agrees.
