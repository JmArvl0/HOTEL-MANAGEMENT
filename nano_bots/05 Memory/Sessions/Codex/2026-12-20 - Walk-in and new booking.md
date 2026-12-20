# Front Desk 2F · Walk-in and New Booking

Walk-in, advance Front Desk and phone bookings share DeskSheet, guest
lookup, MobileNumberField, stay selection and an editable review. A room
type quote does not assign a physical room. Dates, selected room and
contact drafts survive review edits. On a rate or inventory conflict the
sheet clears the selection and requests a fresh quote.

An uncertain submission locks edits. Check booking status only reads the
original request. If no booking is found, staff can retry explicitly with
the same key for the unchanged payload. Only confirmed results trigger the
success cue in arrival or reservation details. No route or SQL changes.

The shared Modal now resolves the host theme before paint. The booking
portal avoids taking a second screen of space. Body scroll stays inside
the sheet and the main button stays put while the room list changes.

Edge exercised real components with simulated data at 320–1440 px in
light and dark themes, including keyboard country selection, inline
validation, guest edits, multi-night quotes and the two success views.
Under throttling the Walk-in button held at y=838 on 1440×900 and y=786
on 390×844 across five samples. The old desktop button spanned 124 px.
The final measurement used a smaller sample page. Real signed-in booking
writes and production performance were not tested.

Typecheck, changed-file ESLint, build (168 pages) and 88 focused tests
passed, including the shared modal focus and global behavior suites.
The full workspace run passed 3,458 tests in 369 files, excluding sibling worktrees.

## Follow-up — pricing, theme and dialog placement

Registered the public price-change message at both error boundaries. The
dialog compares server quotes only for matching room type, dates and party
size and requires selection again. Edge exercised the simulated rate change,
new selection, both verified handoffs and status recovery.

The arrival and reservation panels now use staff theme colors. Guest tasks,
desk forms, room dossiers and arrival share centered desktop placement with
bottom sheets through 700px. Edge checked the shared layouts using sample
fixtures from 320 to 1440px, including 700 and 701px. No real bookings.
Typecheck, lint, 3,459 tests and build passed. After the final CSS refinements,
the production build and 103 focused tests passed again.
