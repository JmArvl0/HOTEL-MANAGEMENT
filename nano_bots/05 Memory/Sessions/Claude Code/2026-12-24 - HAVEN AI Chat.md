# HAVEN AI as a chat

Branch `haven-ai-chat`, cut from main `46d9f693`. Merged to main with the Owner's go-ahead, not deployed, no migration. Follows [[2026-12-24 - HAVEN AI Actions]].

## Live test before this work (Front Desk, main `0624e222`)
The list, answers and report card worked with real records. Nothing was saved. Five problems:
1. An answer named room 203. The guest was in room 401, and 203 does not exist. The prompt used 203 in its examples.
2. The AI chose "Unsafe or unusable" for a broken aircon, which would block the room.
3. Requests of guests without a room had buttons with the same name.
4. "###" showed in titles.
5. The report stayed in Tagalog.

## Work
- `components/ai/ask-bar.tsx` and `.css`: a chat with a card for each HAVEN AI reply (the user rejected plain text without a card) and a bubble for the person, the 3 most urgent items in one list, the text box under the conversation, a typing bubble, one note about AI mistakes.
- Login pop-up: the user asked for the notifications as the first chat message, so the list card is now `FirstMessage`, shared with the chat. It is fixed text, not Gemini.
- `lib/ai/prompts.ts`: `HAVEN_CHAT_PROMPT`, the same rules without FACT and RECOMMENDATION labels. Other AI features keep the labels.
- `app/api/ai/ask/route.ts`: checks room numbers and asks again once. No room numbers in the prompt examples.
- `lib/ai/actions.ts`: `shown`, a button text for the screen only, because it can hold what a guest asked for.
- The report has no urgency until the person chooses one.

## Checked
- Real Gemini with sample data for Front Desk, Housekeeping and Owner. Real dashboards with sample data at 390 and 1360 px, light and dark.
- Combined with main `1646760f`: 4,492 tests, types, lint and the GitHub build passed.

## Not checked
- The new version on the live site, a real phone.
