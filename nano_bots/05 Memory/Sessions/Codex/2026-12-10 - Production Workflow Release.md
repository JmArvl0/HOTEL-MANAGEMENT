# 2026-12-10 - Production Workflow Release

Production Supabase matched all 181 migration versions from GitHub main
`0b9383c42c47acff55bfabb9489e05fabeee8048`, with zero missing or extra.
Vercel deployed that commit through the manual Production action and reported
Ready at 20:47 Manila time. Its `haven-hotel-management-ten.vercel.app` alias
served the app. `hotel-management-system.horecaos.net` returned a HostForge 503
even though the domain was listed on the Vercel deployment.

- Owner day close preview confirmed the Owner can manage the day. Production
  operating-day tracking was inactive, so no day was closed.
- Production had zero open refund handoffs. No payout was recorded.
- Three extension previews for the one eligible in-house stay returned quotes.
  A sold-out refusal was not reproduced in live inventory.
- The hosted check-in window accepted a simulated 00:30 arrival while the prior
  operating day was open and rejected it after the date advanced. No guest was
  checked in.
- The live December 10–11 search returned 10 rooms across 4 room types.
  Exact-room selection preserved the stay through guest sign-in. No reservation
  was created.

The initial deployment and smoke checks did not change migrations, bookings,
financial records or operating-day settings.

## Authorized synthetic follow-up

Temporary Owner and Front Desk accounts signed in through the live app. Front Desk
created a confirmed same-day booking. The sold-out extension returned HTTP 409
with `EXTENSION_INVENTORY_UNAVAILABLE` and kept the original checkout date.
The Owner marked a synthetic refund paid through the live Finance endpoint.
The QA payment from the first attempt was balanced through the refund ledger.
No money moved. QA sign-ins were suspended, test room types and rooms retired,
and open test reservations cancelled. The synthetic audit and ledger remain.

Hosted PostgreSQL rollback-only transactions exercised the actual Front Desk
check-in for a stay whose checkout date matched the hotel calendar while the
prior operating day was still open. The Owner close first refused because
seven existing invoice balances did not reconcile to posted payments. With
the test transaction's invoice totals aligned, the Owner closed the day
while an unreconciled drawer remained a warning. Both transactions rolled back,
leaving the live operating date and the seven existing invoices unchanged.

## Legacy cancelled folio repair

Production's seven mismatches came from legacy test cancellations that zeroed
the balance while retaining the original lodging amount. Five had no payments.
The two with GCash deposits had documented zero-refund cancellation outcomes
of PHP 1,740 and PHP 3,480. The existing terminal-settlement function released
the old lodging obligations and retained those two fees. All seven corrections
committed together after a successful rehearsal. The payment and document
fingerprints were identical, cancellation labels were preserved, and seven
before-and-after invoice audits were written. A fresh connection found zero
ledger mismatches.

Operating-day tracking remains inactive. The December 9 readiness preview
found nine overdue arrivals and one overdue departure. A rollback-only
rehearsal resolved them through the standard reservation actions and let the
Owner close December 9. The rehearsal generated three test refund requests
that rolled back with the reservation and day-close changes.
