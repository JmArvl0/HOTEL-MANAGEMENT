# Guest Timeline, staff AI and the command palette

Local branch `codex/concierge-timeline-ai-brief-command` from `0c58e8d1` in
`.worktrees/haven-approvals-brief`. Preserved the unrelated root workspace.

- Guest Timeline uses booked stay times, eligible breakfast links, open requests
  and published hotel details. Assigned room numbers remain hidden
  until check-in. Drafts, review, send and withdrawal reuse existing safeguards.
- Staff Brief, Guide, Pulse and Shift activity share one conversation. Guide
  uses role-specific tasks. Booking review and housekeeping checklist steps
  precede confirmation. Pulse reads one authorized chart without an AI call.
- Desktop Split, phone Quick and up to seven local pins share current menu
  permissions across seven roles. Only static command IDs are stored. Front
  Desk booking matches still require the overview and a typed query.

Local Edge with isolated sample data covered 44 screen states at 320, 390, 768
and 1280px. Fixed Guide wrapping and dark preview contrast. No WCAG A/AA
issues reported in the scoped axe checks on rerun. Checked task navigation and
chart keys across six staff roles at 375 and 1024px. Tested storage per role,
sign-out cancellation, focus restoration and switching to one-tap search.
No live sign-in, external AI, physical-device checks or real record changes.

Typecheck, ESLint for the 31 changed TS/TSX files, 5,255 tests in 534 files
and the production build passed on Node 24.21.0 (repo targets Node 22).
Removed the nine temporary options, ZIP, offline harness and review images.
All 120 focused tests passed again after cleanup. Seven active stylesheets
parsed. The unimported `components/ui/app-shell.css` has a pre-existing parse
error at line 118, reproduced at HEAD. Only stale palette selectors were
removed from that file. No push, migration or deployment.
