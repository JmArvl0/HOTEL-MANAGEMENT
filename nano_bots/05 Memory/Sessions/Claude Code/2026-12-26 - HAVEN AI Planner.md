---
type: session
date: 2026-12-26
---
# HAVEN AI Planner

Branch `haven-ai-planner`. Merged to main with the Owner's go-ahead, not deployed, no migration. Follows [[2026-12-26 - HAVEN AI Mic]].

## Asked by the Owner
- Improve the AI in Predictive Analytics and everywhere else: a plan for the week, what changed and why, and better chat answers.

## Changed
- `lib/analytics/week-plan.ts` builds the plan and the changes with fixed rules. `role-insights.ts` limits both to the forecasts a role may read.
- `components/manager/week-plan-view.tsx` is the new first view of Predictive Analytics.
- New chat tools in `lib/ai/outlook-records.ts`. Follow-up questions and `askHavenAi` in `lib/ai/ask.ts`.
- The chat knows which page is open, and never shows a percentage or amount that is in no record.

## Decided
- Gemini only explains. It does not write the plan or guess what a price change does to bookings.
- Staff who cannot order supplies are told to tell the Manager.

## Open
- "What if" questions, after the Owner has tried this.
- When the free Gemini limit is reached, the backup model is slow and may time out.
- Checked with sample data, not signed in on the live site.
