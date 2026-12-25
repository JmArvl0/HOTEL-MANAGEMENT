---
type: session
date: 2026-12-26
---
# HAVEN AI Mic

Branch `haven-ai-mic`. Merged to main with the Owner's go-ahead, not deployed, no migration. Follows [[2026-12-25 - HAVEN AI Answers]].

## Changed
- A mic beside the send button (`components/ai/use-dictation.ts`) uses the browser's own speech recognition: no key, no Gemini call.
- `Permissions-Policy` now allows the microphone for HAVEN's own pages.
- The text box in the conversation grows to about five lines. Enter sends, Shift and Enter starts a new line.

## Decided by the Owner
- The mic stays on until the person taps stop. Words are grey until they are final. A safety stop turns it off after 2 minutes without words.
- Keep the Tagalog and English buttons. The browser cannot detect the language. Gemini live transcription can, but the Owner chose not to switch.

## Open
- The mic was not tried on a real phone.
