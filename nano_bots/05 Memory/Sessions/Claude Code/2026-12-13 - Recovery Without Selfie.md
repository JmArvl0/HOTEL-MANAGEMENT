# 2026-12-13 - Recovery Without Selfie

Branch `remove-staff-reset-selfie` from `main` `a6eb09b8`, merged to `main` with the Owner's approval. Not deployed, nothing applied to
the hosted database. The Owner asked to remove the selfie for staff too. See D-042.

## Done

- `/recover/[token]` asks only for the new password. The selfie upload route is removed.
- Migration `20261213050000_recovery_without_selfie` replaces `complete_account_recovery` and drops
  `stage_recovery_selfie`. Every completion writes an audit row with IP address and device, and a reset
  log row, also for administrator-issued links. Apply it last, then deploy immediately: older code
  calls the dropped functions.
- The Admin reset screen keeps "Inspect selfie" only for images already on file. No image, log or
  audit row is deleted. Any cleanup of the `recovery-selfies` bucket is the Owner's decision.

## Verification

- Typecheck clean, lint 0 errors, 3,083 tests and the production build pass.
- All migrations replay with 0 failures. Database suite: 30 of 40, the same ten failures as before.
- Viewed the password page at 375px in the production build, with the save request simulated.
- Not tested: a real email, the hosted database.
