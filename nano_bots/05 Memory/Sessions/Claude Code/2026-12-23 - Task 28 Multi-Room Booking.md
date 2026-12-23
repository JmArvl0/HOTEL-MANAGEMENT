# 2026-12-23 - Task 28 Multi-Room Booking

Branch `task-28-multi-room-booking`, with main `16cbe0ac` merged in. Not merged to main, not deployed. Migration
`20261223020000_multi_room_booking` is NOT applied to the hosted database.

## Done
- Guests choose 2 to 4 rooms by floor, or take a ready-made choice, and pay once.
- Front Desk books several rooms for a walk-in or phone guest, collects once and cancels chosen rooms.
- Every room keeps its own reservation, pass, bill and refund.

## Decisions
- D-046 in [[Decisions]]. The full rules are in `SYSTEM.md` section 6, "Several rooms in one booking".
- Front Desk picks how many rooms of each type, not room numbers. Numbers are assigned later, as for one room.

## Checked
- On the code with main merged in: typecheck, lint (0 errors), production build.
- Unit tests: 4160 of 4165 passed in the full run. The 5 others hit the 5-second limit while the laptop was busy, in
  files this task does not touch. They passed when run again in smaller groups.
- Database: 23 of 23 multi-room tests, and 17 neighbouring scripts, including promo, stay rules, Xendit and the outbox.
- Guest and staff screens in Edge at 320, 390, 1280 and 1440 px, light and dark, with sample data.

## Not checked
- No signed-in run against a real database, and no real Xendit sandbox payment.
- `cancellation-folio-db-test.mjs` fails the same way on unmodified main (old setup and roles). It is not part of CI.

## Next
1. The Owner reviews the screens.
2. Apply the migration with the Owner's go-ahead, then merge and deploy.
3. Make one sandbox booking of 2 rooms and cancel one of them.

## Release
- 2026-12-23: the migration was applied to the hosted database and the code merged to main, with the Owner's go-ahead. Earlier lines in this note that say it is not applied or not merged describe the time before that. Not deployed.
