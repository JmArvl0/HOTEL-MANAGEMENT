# Booking Policy · My Dates

The user selected the public booking policy only. Work on
`codex/haven-booking-policy` starts from `5fa7178a`. The homepage and
gallery redesigns remain undecided.

- My Dates shares the public date editor and reads hotel-local days. The
  cancellation timeline can use a day or a tier. Passed periods are disabled.
- Payment and refund estimates use cached eligible base rates or a guest's
  own amounts. The verified deposit input is already paid. Room estimates
  exclude date-specific pricing and offers. The booking flow remains authoritative.
- Guide opens on arrival. Existing payment, cancellation, arrival and
  departure anchors work. Answers searches policy content and published FAQ
  entries. The header FAQ shortcut stays on the policy page. Homepage FAQ
  copy comes from the same helper and its interface remains unchanged.
- Edge exercised the demo route at 320, 390, 768, 1024 and 1366 pixels.
  Tested the shared calendar across December and January, stay updates,
  refund day selection, estimates, modal focus return, guides, topic filters
  and no results. No scoped axe violations or horizontal overflow were found
  in the final run. No live backend, physical device or transaction testing.
- Production build, typecheck and scoped lint passed. The 91 focused tests
  included the Transportation source scan that timed out during the first
  full run. All 5,444 tests in 552 files passed on the second run with
  a 15-second CLI timeout. No changes to the repository timeout settings.
- Removed the policy variants, review screenshots and temporary browser
  runner. Rebuilt the remaining six previews and ZIP in the root checkout.
  No live writes or deployment.
- 2027-01-01 pre-merge verification covered all 47 tests in four related
  files. The repository disables Vercel Git deployment on main.
