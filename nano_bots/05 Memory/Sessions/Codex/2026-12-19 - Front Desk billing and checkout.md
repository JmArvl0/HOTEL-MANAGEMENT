# Front Desk billing and checkout

Phases 2A and 2B in the active workspace. Front Desk uses Billing & folio inside reservation details. Shared components in components/front-desk/desk-finance.tsx provide sheet, amounts, method icons, summary and departure review. Booking and staff reuse ReceiptPaper with separate eligibility checks. Review fetches the reservation, requires an explicit zero before confirmation, and retains checkout retry keys. An unsuccessful post-payment refresh clears the old invoice. Keeping payment and parent dialogs mutually exclusive avoids competing keyboard handlers. No permission, API, database or inactivity changes.

Local verification
- Typecheck, touched TSX lint and production build passed. Build started before the final compact tab spacing and early-return guard revision.
- Excluded 26 sibling checkouts under .worktrees from Vitest. 3382 of 3383 passed. The stale section guard source assertion failed, then all 79 focused tests passed after using an early return. Did not repeat the whole suite after that edit.
- Headless Edge fixture rendered actual checkout, payment and receipt components and isolated reservation markup with sample data at 1250, 390 and 320 pixels. Checked compact tab fit after layout settled. Ancillary panels were stubbed. No authenticated live transaction, room release, or production deployment.
