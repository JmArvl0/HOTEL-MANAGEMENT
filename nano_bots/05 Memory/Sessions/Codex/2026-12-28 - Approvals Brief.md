# Approvals & Escalations · Brief

The selected Brief replaces the Inbox on `codex/haven-approvals-brief` in
`.worktrees/haven-approvals-brief` from `2868e282`. The parent checkout had
unrelated work and was left alone.

- One selected request, a comparison of saved terms and impact, the
  permitted actions, Case history, and a searchable full queue. Selection
  survives refresh while the record is still visible.
- Manager reviews and refers eligible cases. Owner decisions keep their
  existing scope and date filters. Credit application stays separate from
  approval. Housekeeping and Maintenance track their own reports.
- Front Desk reviews requests from reservations, arrival, extensions and
  checkout. Guest acceptance, fee handling, payment and execution retain
  their existing boundaries. Guest change requests use a quote comparison,
  review, edit, and request history. No server or schema changes.
- Offline Edge used the real components with sample data and network
  interception. Checked the five authorized views, mobile queue, decision
  sheets, history, conflict handoff, unpaid checkout, guest escalation,
  guest quotes and edit recovery. The sampled axe checks were clean after
  making scrollable evidence keyboard focusable. Verified Page Down on a
  narrow review sheet. No signed-in, live payment or concurrent-user checks.

Verified with typecheck, ESLint on the affected TS/TSX files, 4,945
passing tests across 514 files (20s test timeout), and a local Next.js
production build. The 67 focused checks and scoped lint passed again after
the keyboard adjustment. jsdom logged its existing canvas, scroll and
navigation limitations. Removed four study pages and temporary source,
review gallery, logs and 110 local captures. Preserved written study notes.
No live changes or deployment.
