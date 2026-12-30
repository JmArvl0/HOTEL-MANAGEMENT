# Room QR and Express Kiosk

Local work on `codex/qr-placards-express` from `5bf10506` in
`.worktrees/haven-approvals-brief`. Verified before the requested merge and push.
No deployment or live data changes.

- Staff scanner uses the Lens camera and Desk results. Room details open Print.
  The room token stays with the room and the Express Pass stays with the booking.
  New placards can link through the configured HTTPS origin to `/scan`. Guests
  get their own checked-in request flow. Staff get their existing role actions.
- The user replaced the initial guest kiosk design with Front Desk scanning.
  Guests show or download their pass. Front Desk can open the existing arrival
  review for a confirmed reservation. A scan never finalizes a check-in.
  Retired the guest kiosk screen and its self-service API, including plaintext
  pass retrieval. The service-only SQL function and historical migrations remain.
  My Stay now links to Directions in place of the kiosk.
- Restaurant POS owns meal scanning. Updated the handoff and OpenAPI contract
  for a single deliberate redemption and retries. Existing hotel access unchanged.
  Restaurant onboarding and sandbox testing remain open.

Before the change to desk-only arrivals, typecheck, scoped ESLint, production
build and 5,311 tests passed. A legacy print
color and two unrelated timeouts surfaced on the initial run. Used white paper
and repeated the complete suite with 30-second test and hook timeouts.
Offline Edge checked 36 layouts with axe and 15 simulated camera reads using real
QR pixels in angled dim video. Also decoded a rendered print sheet. Browser API
responses were synthetic. A separate disposable PostgreSQL instance passed the
migration, occupant and breakfast suites including verified Express check-in and
wrong-owner, expired and revoked passes. Removed previews, ZIP, review shots and
the temporary database. Physical cameras, printer, locks and live sign-in untested.

After the change, 119 focused tests, the full 5,300 tests, scoped lint,
typecheck and build passed.
The local production server redirected the legacy kiosk to My Stay (307)
and returned 410 for the old POST. Offline Edge at 320, 390 and 1280 px
decoded the guest QR screenshot in the staff scanner using synthetic API
responses. Keyboard activation opened only the requested review action.
