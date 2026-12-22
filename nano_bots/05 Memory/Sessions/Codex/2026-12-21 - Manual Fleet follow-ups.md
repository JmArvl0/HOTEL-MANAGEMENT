# Manual Fleet follow-ups
Transportation requests now has per-leg staff-only history, Front Desk logging, escalation, PHT due times and resolution. Manager and Owner read only. The feed loads latest summaries and fetches history on demand. No Fleet calls or ride transitions from logging. Latest-entry check catches stale edits but is not an atomic database lock.
Read-only live joins passed. Typecheck, ESLint, 85 targeted tests, 3639 tests across 391 files excluding nested worktrees and production build passed. No deployment, live insert or browser QA.
