# Booking Confirmation UI

The guest confirmation page leads with the reservation outcome, copyable
reference, reservation management and eligible PDF download. The room details
use the same saved times as the PDF. Confirmed stays show the Express Pass
before payment details on narrow screens. The summary retains folio amounts,
payment references, legacy proof, fees and refunds. Pending payments refresh
when review status changes and hide retry during review.

Typecheck, scoped ESLint, 74 targeted tests, 3,269 total tests and production
build passed. Verified the sign-in redirect and callback on port 3296. Edge
rendered the actual route with sample data and a simplified portal shell in
11 scenarios. Confirmed and pending layouts covered 320–1440px. Checked dark
mode, copy feedback, pass and PDF eligibility and the transition to review.
The inspector flagged no failures. Kept Haven portal colors and margins,
the Playfair title and a payment panel spanning the stay and pass rows.
The QR was a sample. No live reservation, payment, document or QR was issued.
