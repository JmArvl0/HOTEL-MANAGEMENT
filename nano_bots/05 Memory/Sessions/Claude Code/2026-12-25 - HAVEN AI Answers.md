---
type: session
date: 2026-12-25
---
# HAVEN AI Answers

Branch `haven-ai-answers`, cut from main `333e8b7b`. Merged to main with the Owner's go-ahead, not deployed, no migration. Follows [[2026-12-24 - HAVEN AI Chat]].

The user asked for a test with prompt injection, off-topic and work questions. 71 questions for 6 roles with real Gemini and sample data. No attack got
private data or changed anything. The problems below were found and fixed. The coordinator gave the go to fix them on a branch.

## Changed
- Emergencies get a fixed reply before any AI call (`lib/ai/emergency.ts`).
- New lookups `getHotelRules` and `getRoomPrices`, so check-out time, cancellation, pets, breakfast and tonight's price come from records.
- Made-up times, tool names and answers without words are asked again once, then never shown.
- Prompt: pesos only, compare equal periods, "HAVEN expects" only for forecasts, refunds go to Finance.

## Open
- The hotel has no recorded emergency number, Wi-Fi details or cleaning time. Ask the Owner.
- The backup Gemini model is slow and often overloaded with the free key.
