# HAVEN AI actions

Branch `haven-ai-actions`, cut from main `fc8f4b4d`. Not merged, not deployed, no migration, no live data changed. Follows [[2026-12-24 - HAVEN AI for All Roles]].

## Work
- `lib/ai/actions.ts`: the steps a role can confirm and the existing route each one calls.
- `lib/ai/offers.ts`: lets the model offer steps, a page or a report draft. It sees labels, never record ids.
- `components/ai/confirm-action.tsx`: the confirm card and the report the person edits before sending.
- `lib/ai/gemini-client.ts`: a quick model for Ask HAVEN, and a second model when the first cannot answer.

## Why Gemini answers failed
With the local key, `gemini-3.6-flash` took 10 to 20 seconds a call, often answered 503, and its free limit is 20 calls a day.
`gemini-3.5-flash-lite` took about 1 second, with a free limit of 15 calls a minute. One question uses 2 or 3 calls.
This fits the live failures, but the live key and its limits were not checked.

## Decisions
- [[Decisions]] D-049.

## Checked
- 4,357 tests and the production build. After that only the number of buttons shown changed (4 to 2): AI tests, typecheck and lint ran again.
- Eight real Gemini questions with sample data, some in Taglish: the right button, report or page in 2 to 4 seconds.
- The real dashboards with sample data for Front Desk, Housekeeping and Owner at 390 and 1360 px, dark at 390.

## Not checked
- A signed-in session, a real saved step, a real phone.

## Next
- Merge with the Owner's go-ahead, deploy, then confirm one step for each role.
