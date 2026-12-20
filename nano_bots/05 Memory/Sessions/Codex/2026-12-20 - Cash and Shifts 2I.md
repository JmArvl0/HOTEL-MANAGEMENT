# Cash & Shifts 2I

The shared staff workspace uses exact amount cards, one permitted drawer action,
an explicit count review and the existing reconciliation, PDF and report paths.
Cash handovers use the staff Inbox and phone Focus with a distinct failed-read
state. History separates filtered variance from the full authorized ledger and
uses Manila opening dates. The cash styles now live in one file and scope the
portal override to cash dialogs. No migration, live mutations or deployment.

Typecheck, touched-file ESLint, diff check and the production build passed.
The first full run timed out on a QR source scan. All 3,489 tests passed in
369 files with six workers and a 20-second test timeout, excluding nested
worktrees. Offline Edge used the actual components with sample data at 320,
390, 768, 1024 and 1440 px. Production CSS checks included desktop Inbox,
dark mobile count, simulated save, resume and explicit close, failed handover,
read-only cashier and reduced motion. No live financial requests were sent.
