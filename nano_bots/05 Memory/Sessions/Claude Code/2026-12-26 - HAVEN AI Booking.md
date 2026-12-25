---
type: session
date: 2026-12-26
---
# HAVEN AI Booking

Branch `haven-ai-booking`. Not merged, not deployed, no migration. Follows [[2026-12-26 - HAVEN AI Planner]].

## Asked by the Owner
- Fix what the QA retest found. 12 of 15 checks passed, and the 3 left (MG-01, OW-01, AD-01) were HAVEN AI answers.
- Say the guest's name and the room to HAVEN AI, and only confirm the booking.

## Changed
- `lib/room-readiness.ts` gives one reason why a room cannot be given to a guest. The room answers and the booking card share it.
- `getRoomTypes` and `getForecastUpdate` are new chat tools.
- `components/ai/booking-card.tsx`, `lib/ai/booking-words.ts` and `GET /api/front-desk/booking-room` make the booking card.
- `lib/staff-booking-client.ts` holds the save and "was it saved?" steps that New booking and the card share.

## Decided
- The message is read by fixed rules, not by Gemini, so guest names stay in HAVEN.
- Front Desk only. No payment, ID or check-in from the chat.
- A room number is kept only when the room is ready now, the same rule as in Bookings. Otherwise the person picks another room or chooses later.

## Open
- Checked with sample data, not signed in on the live site.
- When a name is spoken, the browser may send the voice to Google or Apple. The mic note says so.
