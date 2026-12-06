# Checkout and room readiness

Implemented the first release in the [workflow automation plan](../../../../docs/plans/2026-12-01-hotel-workflow-automation-implementation.md).
Migration `20261201010000` shares departure across standard checkout and
Front Desk execution of an approved balance exception. The staff view
shows the linked turnover, restriction, and folio outcome. An executed
exception allows collection of the remaining balance through the existing
payment and receipt flow. The existing
checkout RPC retains its void signature and the HTTP API accepts bodyless
clients. Guest deliveries leave room state untouched and current
inspection respects the shared maintenance restriction check.

Both supported PostgreSQL migration histories and 39 focused housekeeping
checks passed on isolated data. Those checks include simultaneous
exception execution, balance preservation, inspection replay, multiple
maintenance restrictions, stale inspection, and exactly one deduction for
request fulfillment. Role, hotel operations, and Workforce suites passed.
All 2,844 Vitest tests passed on the bounded-worker rerun. The final
isolated production build and scoped ESLint passed. Signed-in Edge with
real local PostgREST and PostgreSQL verified the normal checkout, exact
retry, approved departure, balance collection, role denial, and the
Housekeeping restriction at phone width.
The hosted ledger was read only. The configured ledger ended at
`20261120040000` during this session. No migration or application release
was deployed.

Staging acceptance requires a matched application and schema plus property
sign-off for the departure and room-readiness workflow. Automatic folio
issuance and the later policy and partner changes remain separate releases.
