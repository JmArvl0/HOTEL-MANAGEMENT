# Front Desk check-in

Phase 2C updates the existing FrontDeskArrivalDialog and adds front-desk-arrival.css. The guest register uses the reservation review variant. Payment reuses FolioSummary, the collection sheet and receipt from 2A/2B. An unsuccessful follow-up read keeps the paid receipt visible and removes the old amount. Assignment and cleaning are independent labels. Review routes staff to unresolved tasks and enables confirmation after the candidate assessment clears. The existing check-in operation remains authoritative. No API or DB edits.

Added tests for preassigned rooms awaiting cleaning, a failed refresh after payment and early-arrival approval. Typecheck, lint on touched TSX, production build and 3386 tests across 363 files passed. Vitest excluded sibling worktrees with --exclude ".worktrees/**".

Headless Edge ran the component with in-memory data and intercepted API calls at 320, 390, 768, 844 landscape, 1024, 1300, 1366 and 1440 CSS pixels across iterations. Verified ID, payment and receipt, room readiness, final review and simulated check-in. Included long names, editing and cancelling a guest draft, GCash and reduced motion. No real payment, check-in or authenticated integration test. No preview files saved.
