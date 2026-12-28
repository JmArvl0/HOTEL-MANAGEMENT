# Hotel Operations Brief, Staff & Duty and profile photos

Implemented in `.worktrees/haven-approvals-brief` on `codex/operations-brief-duty`, based on origin/main at 1e3dd328. The unrelated parent checkout was left alone.

- Hotel Operations now presents one prioritized concern, a short queue and role-scoped search. Housekeeping and Maintenance see only department work. Connected details include follow-up links, history and changes, occupant register, emergency view, discrepancy investigation, day close, fees, identity checks and exports.
- Manager Staff & Duty defaults to Team Board. Coverage shares filters and exposes shifts ending soon. Work records and Workforce evidence remain distinct. Assignments still go through the relevant authorized module.
- Staff and guest Settings manage their own optional photo. Server validation and re-encoding use Sharp. The service checks or creates private Storage on first upload. Short-lived signed links are batched. A static profile icon covers missing and ambiguous links.
- Local headless Edge used actual components, offline fixtures and simulated API responses. Tested desktop and narrow layouts, role visibility, keyboard, light/dark themes and dialogs. Fixed mobile tab overlap and a false photo discard prompt. No live account, bucket, or production data was used. No deployment.

Verification passed for the production build, npm run typecheck, touched-file ESLint, git diff --check, the 5,003-test full run and a 54-test focused recheck that included an additional linked-occupant test. The first full run flagged several source contracts and a transient unrelated cash test. The final full run passed. Font cache and jsdom warnings remained non-fatal.

Removed the legacy Hotel Operations prototype route and related assets, both Staff & Duty HTML previews, the temporary comparison, test fixtures and review images. The study's written decisions and application regression tests remain. Real signed-in uploads, the first private bucket creation and multi-user permissions still need a staging check.
