# 2026-12-13 - Guest Email Code Sign-in

Branch `task-7b-guest-email-code-login` from `bd4f4a86`. Not merged, not deployed, nothing applied to
the hosted database. The Owner asked for "book first, manage your account later". See D-041.

## Done

- Login page: email, Send login code, or Sign in with password. Codes work for guests only and the
  answer never shows whether an email has an account or which role it has.
- Booking-made accounts have no password. Create password appears on the confirmed booking and in the
  profile; a sign-in older than 15 minutes needs a new emailed code first.
- Migration `20261213030000_guest_login_code`, after `20261213010000` and `20261213020000`. It replaces
  `booking_email_code_issue` and changes `booking_email_code_verify`, so apply it with this code's deploy.

## Verification

- Typecheck clean, lint 0 errors, full npm test passes with `--testTimeout=30000`.
- `scripts/booking-email-verification-db-test.mjs`: 22 of 22. Local database suite: 28 of 38, the same ten
  failures as before this change.
- Headless Chrome at 375px and 1280px with a sample database and a local mail catcher: real code sent
  and checked by the routes, staff email got none, password created and then used to sign in.
- Not tested: real SMTP delivery, the hosted database.

## Other work to merge with this

Codex has an uncommitted Forgot password change (guests skip the selfie, staff keep it) in its
`codex/guest-password-reset` worktree, with migration `20261213040000_guest_password_reset`. No shared
code files, and a trial merge of SYSTEM.md and these notes had no conflicts.

## Merged to main

The Owner approved merging this branch and `codex/guest-password-reset` together. After a reset, Sign
in now opens the password form. Merged result: typecheck clean, lint 0 errors, 3,087 tests and the
production build pass. All migrations replay with 0 failures; the database suite passes 29 of 39, with
the same ten failures as before. Not deployed; no hosted database change.
