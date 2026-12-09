# Housekeeping Handoff Live Integration

The user approved the refined Room Handoff prototype for the live system. The
Housekeeping queue now selects a real task into a Room Handoff pane beside its
existing work groups. The pane shows the recorded readiness, arrival date,
team, assignee, service notes, turnover progress and timestamped activity.
The fact cards have a 14px gap and Service notes has 16px of separation. The
staff font scale follows the existing Housekeeping workspace.

Housekeeping inspection Pass/Fail opens the existing guarded form with the
chosen result preselected. Failure still requires a reason and creates reclean
work through the existing server workflow. Front Desk remains view-only;
Manager retains coordination without cleaning execution. Maintenance and DND
holds prevent a ready claim. The live task feed has only an arrival date, so no
sample countdown or invented check-in time appears. The task query adds its
existing `inspected_at` column for activity. No migration or role grant changed.

Verification: `npm run typecheck` passed; 36 focused Housekeeping tests and all
2,906 repository tests passed; scoped ESLint had zero errors and three existing
warnings in the large dashboard file. The isolated webpack build passed after
the sandboxed attempt was blocked by Windows `EPERM`. Its temporary Next type
paths were removed. The staff route redirected to sign-in in the connected
browser, so signed-in visual QA remains pending.

The working tree also contains concurrent Staff Cash & Shifts work. The
Housekeeping commit must include only Housekeeping code, prototype and its
documentation.
