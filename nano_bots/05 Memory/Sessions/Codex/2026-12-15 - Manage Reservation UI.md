# Manage reservation UI

## Guest experience polish

Manage reservation now prioritizes the stay, room photo, Express Pass and
payment summary. The shortcut opens Charges & payments. Confirmed guests
see when the room number is finalized, checked-in guests keep their pass
without a kiosk prompt and unresolved changes have one notice. Pending
bookings highlight the deposit, with a deadline for Xendit when available.
For closed stays, the page avoids estimating a balance from the original
stay. It uses the recorded settlement and shows unavailable values explicitly.

All 100 focused tests passed, including cancellation messaging and the
encoding guard. Edge verified reduced motion, payment focus, image failure,
keyboard controls and sample bookings from 320px to 1440px. The design
inspection reported no failures. The cream palette, heading size and
two-column composition follow Haven's booking screens.

The final production build, post-build typecheck, touched-file ESLint and
3,277 tests in 350 files passed. Edge confirmed the signed-out redirect on
the rebuilt local server. No live reservation was modified.

## Initial layout

The guest detail page shares the reference, room and stay layout with booking
confirmation. It groups eligible actions by the booking status, shows the
Express Pass near the dates and moves focus to Folio & activity from the
payment summary. Pending bookings link to their payment status. Policy text
uses the reservation snapshot. No API or database changes.

Typecheck, touched-file ESLint, 81 focused tests, all 3,271 tests in the
current checkout and the production build passed. Edge verified the local
signed-out redirect. Isolated sample data covered eight reservation states,
320–1440px layouts, dark mode, keyboard tabs, dialog dismissal, reference
copy feedback and the confirmation page. The design inspector flagged the
sample email. The guest page uses the reservation's own email. No live
booking, payment or cancellation was submitted.
