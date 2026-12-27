# Booking Gallery and Front Desk Compare

27 December 2026 · Local implementation on `codex/guest-requests-next-up`.

The user selected Gallery for guest booking and Compare for staff creation. No deployment, production edits, migration, purchase or real reservation was made.

- Public room search and signed-in Find a Room share a photo-led selection, price and availability, keyboard room chooser, two-room comparison, date editing, amenities and photo viewer. Exact room selection retains stay rules and breakfast options. Multi-room stays use floor groups and live guest allocation.
- Guest contact, optional services, promo, email code, draft exit and held-stay review share a single estimate per screen. On narrow layouts the amount opens a breakdown. The Xendit sandbox shows deposit or full payment, wallet, remaining balance, verification and recovery. Confirmation preserves receipt, group pass and pending-state eligibility.
- New Booking and Walk-in share the Front Desk Compare dialog. Guest lookup and dated availability sit together. Photo details return focus to their trigger. A separate editable review precedes creation. Switching profiles clears stay contact overrides. Editing guest details retains the current quote and conflicts still require a new selection. Permissions and server pricing rules stay unchanged.
- Removed the previous booking-focus stylesheet and replaced the old room card, floor window and sequential staff layouts. Removed the standalone Booking Studio, its temporary build and review files, the earlier guest and staff preview and the temporary search capture. Kept the unrelated Reservation Calendar prototype.

## Verification

Used real client components with sample inventory, stubbed navigation and blocked outbound requests in headless Edge. Checked phone, tablet and laptop widths from 320 to 1366px, reduced motion, light and dark views, keyboard interaction, date editing, photo and comparison dialogs, new guest entry, review and edit, pricing choices and group passes. Automated axe checks covered 18 rendered states. Two warning-label contrast failures were corrected and checked again. This was isolated UI coverage. No live sign-in, OTP delivery, hold, staff write, provider checkout or settlement was attempted.

Typecheck, scoped ESLint, diff check and production build passed. The build emitted homepage cache refresh warnings. The full active checkout passed 4,757 tests across 501 files with `.worktrees/**` excluded to avoid running other checkouts. A separate 76-test booking run passed after prototype cleanup. The working tree already had unrelated edits.

## Integration

Isolated the Booking paths and relevant documentation in `codex/booking-gallery-compare` on `origin/main` at `39465fb9`. The isolated branch passed typecheck, scoped ESLint and 318 targeted tests across 37 files. Vercel Git deployments for main are disabled in `vercel.json`.
