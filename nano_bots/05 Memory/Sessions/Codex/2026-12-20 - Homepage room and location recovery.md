# Homepage room and location recovery

The original intermittent incident had no captured error. The live public page
returned four room types, directions and three highlights during investigation.
Previously a failed room query rendered the same empty state as zero published
types. The five-minute page cache could preserve that result.

- Homepage-only Next data caches now retain successful public rooms, website
  and guide reads independently. Cold failures retry once on the server.
  Rooms and guide also recheck via the public API and offer manual retry.
  Successful empty responses clear previous content. Booking reads are unchanged.
- Homepage images retry their original file. Working uploads take priority.
  Eight stock photos from the existing catalog now ship locally alongside
  Deluxe King's three samples. Location can use a featured area image.
- Node 22.22.2 passed typecheck, touched-file ESLint, 158 focused tests, 3,433
  tests in 366 files (sibling .worktrees excluded), production build and diff check.
- Isolated Next production copies with loopback fixtures confirmed that a stale
  refresh with three upstream errors kept all four rooms, the location and
  highlights. A valid empty publication cleared them. A cold outage kept retry
  available and recovered on mobile. Edge at 320, 390, 720 (doubled root font)
  and 1440px exercised normal and failed image optimization, distinct covers,
  thumbnails, the room viewer and directions. A separate local production visit
  confirmed the published Google map rendered. No real incident logs, booking
  changes, migration or deployment.

The Owner requested a commit and merge only and will deploy manually.
Homepage commit `d6897098` is based on GitHub main `02acdc8d`, which already
contained the Front Desk, guest portal and shared sidebar changes. Vercel
auto-deploy on main remains disabled. Live verification of this fix is pending.
