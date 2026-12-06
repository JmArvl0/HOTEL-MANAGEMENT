# Local checkout rehearsal and arrival checklist

Reused the disposable loopback PostgreSQL, PostgREST, and Edge setup as
requested. The migration replay and 47 focused database checks passed.
Signed-in Edge verified normal checkout, checkout retries, active
maintenance restrictions, matching staff and guest folio downloads, and
final folio issuance when an approved outstanding balance was paid.

The existing guided arrival dialog now exposes guest, payment, room, and
check-in readiness as a checklist. Staff can open the relevant section,
see saved stay notes and room details, and collect the prefilled amount
through the existing confirmation. Guest and payment changes update
readiness. Missing balances require a refresh or review. The existing
check-in RPC continues to enforce eligibility.

Typecheck, scoped ESLint, and the isolated production build passed. The
full Vitest run passed 2,847 tests. The final scoped suite passed 31
tests. Signed-in Edge verified the arriving guest, assigned room, and
prefilled payment amount. At phone width the footer stayed in view and
the AI shortcut stayed behind the task. No arrival migration, staging
project, hosted database write, or deployment was made.
