---
type: session
date: 2026-12-26
---
# Key Card Login

Branch `claude/project-thread-a1sxvt`, cut from main `d4b0ce0e`. Merged to main with the Owner's go-ahead, not deployed, no migration.

The Owner asked for a modern login, saw two rounds of five options, and picked "Key Card"
(https://claude.ai/artifact/Ab5vVmbAWbqqN4iugChrBc). They asked for email and password first, the email code below it,
one page for everyone, and no wording about staff.

## Changed
- One frame for log in, email code, create account, forgot password, verification and `/recover/[token]`. Rules: `DESIGN.md` section 26.
- Create account has two steps in one form and still saves once.
- `EmailCodeStep` is now the only code screen. Password reset gained the expiry and resend timer; its request route returns the same times for every address.
- `/verify` offers "Try again" when the connection fails.
- The booking summary beside the login became a small stay card. The photo viewer there is gone; the room page still has it.
- Removed `auth-motion.tsx`, `booking-auth.css` and `booking-account-photos.tsx`.

## Unchanged
Login rules, roles, redirects, code limits and the database.

## Verified
- Typecheck, lint on touched files, full tests and build. The full run is slow on this PC: 19 tests failed while three shards, a dev server and a browser ran together, and all passed when run again alone.
- Sample-data screens at 1440, 1024, 390 and 320 wide, with a real room for the booking view. An accessibility scan of login, booking login, create account and forgot password found nothing.

## Open
- Not checked with a real login or a real emailed code.
- Next: deploy with the Owner's go-ahead, then a real login of one guest and one staff account.
