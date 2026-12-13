# 2026-12-13 - Book Without Account

Branch `task-7-book-without-account`, cut from `main` at `8a070974`. Not merged, not deployed.

## Work completed

- Guest details opens without a login. Steps: Select room, Guest details, Verify email, Deposit.
- New routes `/api/booking/email-code` and `/api/booking/email-code/verify`. The hold route is unchanged.
- Migration `20261213010000_booking_email_verification`: `booking` challenge purpose, its request
  budget, `booking_email_code_issue` and `booking_email_code_verify`. Not applied to the hosted database.
- Signed-in guests keep the prefilled form with no code step. Staff are still redirected away.

## Register email gap (same branch)

- Migration `20261213020000_guest_email_verified`: `user_accounts.email_verified_at`. New sign-ups and
  all unverified guests must enter an emailed code to sign in, even with login OTP off.
- A booking code on an unverified account removes its password, ends its sessions, writes an
  `unverified_account_claimed` audit row and emails the owner. Verified accounts are untouched.

## Files

`app/(booking)/booking/details/page.tsx`, `components/booking/guest-details-form.tsx`,
`components/booking/email-code-step.tsx`, `components/booking/booking-progress.tsx`,
`app/api/booking/email-code/`, `lib/otp-email.ts`, `lib/auth-request-budget.ts`.

## Verification

- `scripts/booking-email-verification-db-test.mjs`: 16 of 16 on local PostgreSQL 18 after a clean replay.
- Local DB suite: 28 of 38 scripts pass. The ten failures match the recorded `main` baseline;
  `refund-drawer-db-test` fails before about 8:00 AM Manila time, on `main` too, and passed later.
- Typecheck clean, lint 0 errors, 3,046 unit tests pass. With the default 5 s limit, one or two
  file-scanning tests time out on this machine under load; all pass with a 30 s limit.
- `booking-review.test.tsx` now reuses one mock router; a new one per render restarted the timer effect.
- Viewed at 375px and 1280px with sample data, with the code request stubbed in the browser.
- Not checked: a real booking code email, and the flow against the hosted database.

## Open

- Sign-in pages have no "email me a code" option. A guest without a password whose session ends must
  use Forgot password (which asks for a selfie), or confirm a code again through a new booking.
- After the migration, every existing guest must enter an emailed code at the next sign-in. Guests who
  book with a code before doing that lose their old password (they get an email about it). Test guest
  accounts with made-up addresses can no longer sign in.

## Next

Apply both migrations, deploy, then test one booking up to the payment page with a real mailbox.
