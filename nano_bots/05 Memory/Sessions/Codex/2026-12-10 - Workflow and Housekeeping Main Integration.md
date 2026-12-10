# 2026-12-10 - Workflow and Housekeeping Main Integration

The release starts at the published workflow tip b6950f46, which contains GitHub
main at 57f10381. Housekeeping mobile and palette changes are in eb5f6b2c.
The checkout-folio SQL line-ending fix is in 49b86e53. On PostgreSQL 18, a
migration file using CRLF reproduced CHECKOUT_DOCUMENT_SNAPSHOT_BODY_UNEXPECTED
after the stored function was normalized. The migration now normalizes the
stored function, multiline search strings and final patched definition.

Typecheck, scoped ESLint, all 2,986 Vitest tests and the production build passed.
Disposable PostgreSQL replay passed with LF
and CRLF migration files and a stored CRLF function body. The audit-fixes,
arrival-room-suggestions and housekeeping-workflow suites passed 75 checks.

The comparison with JmArvl0’s separate Housekeeping branch found conflicts in
SYSTEM.md, housekeeping-premerge.css, housekeeping-queue-panel.tsx,
manager-dashboard-client.tsx and lib/staff-data.ts. The release keeps the
Housekeeping branch separate and excludes the guest stay email WIP.

No hosted migrations or app deployment were performed during this integration.
