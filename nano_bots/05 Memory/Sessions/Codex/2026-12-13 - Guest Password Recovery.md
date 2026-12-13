# Guest password recovery

2026-12-13 · `codex/guest-password-reset` from `bd4f4a86`

- The guest flow now goes from email to six-digit code, password confirmation
  and sign-in. Booking return links are preserved. Staff and admin-issued links
  keep the existing recovery and selfie checks.
- A ten-minute HttpOnly cookie and a consumed reset challenge authorize the
  service-only completion RPC. It verifies account status, role, email and
  session version under lock, consumes the grant and rotates the session version.
- Local migration `20261213040000_guest_password_reset` leaves version
  `20261213030000` for the separate guest login branch. The read-only hosted
  ledger check showed the December 13 changes were pending. Recheck before release.
- Typecheck, scoped ESLint, 47 targeted tests, 3,056 tests across 320 files and
  the production build passed. Local PostgreSQL replay and the guest reset
  database tests passed, including concurrent single use and role restrictions.
  An isolated PostgREST run with both guest changes proved password persistence,
  rejection of missing or reused proof, and staff routing. Mail was intercepted
  in memory. The temporary test servers were stopped.
- Headless Edge with simulated reset responses completed the guest flow at
  1366x768, 390x844 and 320x568 with and without booking context.
  No live mail, hosted database edits, push or deployment.
