# HAVEN AI per role

Branch `haven-ai-per-role`, cut from main `6099c793`. Merged to main with the Owner's go-ahead, not deployed, no migration, no live data changed.
The design was approved in a clickable preview first.

## Work
- Header bar for Owner and Manager: `components/ai/ask-bar.tsx`, `ask-bar.css`, `use-attention.ts`.
- What needs the person today: `lib/ai/attention.ts` (rules), `lib/ai/attention-data.ts` (reads), `GET /api/ai/attention`.
- `lib/ai/tools.ts`: every tool has a role rule, and 8 tools are new (daily list, cash review, business results, revenue
  forecast, rate suggestions, forecast accuracy, staff workload, system connections).
- `/api/ai/ask` tells the model whom it helps and gives it only that role's tools. English answers, main point first.
- `lib/command-center.ts`: arrivals whose room is not ready, and the first arrival time.
- The Manager's HAVEN AI page left the menu. Saved links still open it.

## Decisions
- [[Decisions]] D-047. Rates are approved on the real page, not inside the AI.

## Checked
- Full suite 4,236 tests, typecheck, lint on touched files, production build.
- The real dashboards with sample data at 375, 768, 1024 and 1360 px, light and dark at 375 and 1360.

## Not checked
- A signed-in session, real hotel records, and a real Gemini answer. The live AI failure noted in
  [[2026-12-23 - Live Check Fixes 2]] is still open, so questions may fail live until it is found. The list does not use AI.
- A real phone.

## Next
- Go-ahead to merge, then the signed-in check. Later: the other roles, voice.
- Offered, not approved: the 7-night room forecast should separate weekends from weekdays.
