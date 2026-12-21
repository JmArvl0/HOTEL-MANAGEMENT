# Haven Activity 2W

Committed Haven Reports (2V) locally as b829faea. Haven Activity and [[2026-12-21 - Compact date pickers]] share the local 2W checkpoint. Owner and Admin share a read-only desktop Inbox and mobile Focus view. The server restricts Admin actions, uses hotel-local dates and paged metadata, and reads displayable changes only for the current five events. Comparisons return counts only. The selected period stays separate from the preceding period. A partial last day uses a matching hotel clock cutoff. No migration or permission changes.

The initial isolated build on b829faea plus 14 activity files passed typecheck, scoped ESLint, 115 focused tests, 3,702 tests in 399 suites and production build (169 static pages, nested lockfile warning). Edge offline samples passed light and dark at 320, 390, 768, 1024 and 1340 px. Checked Compare, keyboard selection, compact date picker, one-day and empty series, modal positioning, filters, pagination, role switch and Admin IP omission.

Synthetic 30-day search and comparison took 87–97 ms for 10k rows and 439–463 ms for 50k across six in-memory runs during QA. Each API request still scans compact metadata for the relevant periods. Database latency, real authorization sessions and load remain unverified. No live DB, Finance connection, push or deployment. Keep concurrent Fleet, migration and mobile-map changes separate.

## Timeline and dates revision

Default Breakdown uses permitted category counts computed in the existing server pass. Total activity and legend changes are local. Compare reads the preceding period on demand. A transparent hit area and a thin guide preserve the curve at hover and focus. Shared points expose the interval before drilling into one category. Custom uses a non-modal date strip with editable endpoints, Cancel, Escape and Apply.

The isolated copy with 15 source and test files passed strict scoped ESLint, typecheck, 119 focused tests, 3,706 tests in 399 suites and the production build (169 static pages, nested lockfile warning). Offline Edge checked both themes, date controls and charts at 320, 390, 768, 1024 and 1340 px. No live data or authenticated checks. The app-wide date review counted 48 TSX declarations in 29 files. Five separate offline calendar proposals were exercised at 320, 390, 768 and 1280 px. Other calendars are pending review and unchanged. Project design guidance updated. External skill write was blocked by automatic approval review.

## Custom range follow-up

Local commit 72af9e2a includes 2W and the shared compact fields. The subsequent local Custom revision replaces the full-width strip with one anchored month, one-day or reverse-order selection, optional keyboard date entry and explicit Apply. The view keeps the existing 31-day hotel limit. The popover aligns away from the scrollbar.

Root test discovery picked up unrelated nested worktrees (104 failures in those copies). Isolated 72af9e2a plus the five changed source and test files passed 76 tests in 8 suites, scoped lint and typecheck. Offline Edge passed light and dark at 320, 390, 720 and 1280 px. No new full build, live or authenticated QA for this follow-up. Suggested 2X account access remains analysis only.
