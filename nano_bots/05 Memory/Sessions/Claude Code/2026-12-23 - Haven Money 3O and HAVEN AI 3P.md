# Haven Money (3O) and HAVEN AI (3P)

The user approved Option A of both previews (`owner-finance-preview.html`, `haven-ai-preview.html`) and asked for subagents, so one built each screen and the main session reviewed both.

## Work
- 3O: `components/owner-money/`, `lib/owner-money.ts`, `lib/owner-money-read.ts`, `GET /api/owner/money`. It replaces Financial Overview and the old `owner-cash-shift-history` files.
- 3P: `components/haven-ai/`, `lib/ai/hotel-figures.ts`, `lib/ai/ask.ts`. It replaces `haven-ai-panel`. The brief no longer returns `indicators`.
- Follow-up questions work after long answers, failed lookups are named, and open repairs use one count.

## Decisions
- No database change. Sending a returned refund to Finance again would need one.
- HAVEN AI stays Manager only. The AI routes also allow Owner and Admin; adding the page there is the user's decision.
- Accepted drawers and day totals are view only in Haven Money. The Day close panel can still return them.
- Cash with no drawer stays in the Manager's Cash Review.

## Not done
- Signed-in or live-data check, a real AI answer, and a real phone. Not deployed.
- `GET /api/owner/money` reads every payment and reservation. Measure it with real data; add paging if it is slow.
- The `financial` branch of `/api/owner/data` and old `.haven-ai-*`, `.ai-brief` and `.ai-turn` styles may be unused now.
- The AI's guest request count ignores approval status, so it can be higher than the figure on the page.

## Verification
- All 4,043 tests in 438 files, typecheck and lint of the changed files passed.
- The real components were checked with sample data from 320 to 1440 px in light, and at two or three of those sizes in dark, including empty, failed and long content.
- Production build passed.
