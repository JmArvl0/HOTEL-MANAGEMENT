# Bookings review modal refinement — 2026-11-30

The Bookings review dialog now leads with a compact, neutral readiness inset.
Secondary guest, room, folio, and stay tools expand in the scrolling body. The
fixed footer contains Close, reservation-ending actions, and the primary
check-in or checkout decision. Record fact rows use a stable two-column layout
that becomes one column on phones. When a shared modal opens, the fixed HAVEN
AI peek and toggle hide so they cannot cover the review; their state returns
when the modal closes. Existing handlers and reservation data are unchanged.

The focused modal tests passed (2 files, 11 tests), including a new assertion
that the folio tool is outside the footer. Typecheck, touched-file ESLint, CSS
parse, the Impeccable detector, full Vitest (256 files, 2,585 tests), and the
webpack production build (117 static pages) passed. Browser visual QA remains
unverified under the local browser URL restriction; the user-provided screenshot
was the visual reference.
