# Housekeeping Readiness Prototype

The user selected room readiness across teams as the first Housekeeping improvement. A development-only preview is available at `/prototypes/housekeeping`. It uses six synthetic rooms, a shared in-page state and account switcher for Housekeeping, Front Desk, Manager, Maintenance and Owner. Arrival watch, inspection, blocked and ready counts lead to a room queue and role-specific next step.

Housekeeping can claim, start, complete, pass inspection or fail with a required reclean reason. Manager can adjust priority, Maintenance can preview repair resolution into a cleanup task, and Front Desk/Owner view handoffs. Switching accounts preserves sample changes. Cleaning does not mark a turnover ready; passing inspection does. Repair resolution still requires Housekeeping cleanup and inspection. Do Not Disturb remains a hold. The preview makes no API, database, permission or live module change.

Verification: `npm run typecheck`, scoped ESLint, three focused component tests, all 2,897 repository tests, and an isolated webpack production build passed. The first sandboxed build hit Windows `EPERM` under `.tmp`; the approved elevated retry passed. The build's temporary `next-env.d.ts` and `tsconfig.json` edits were restored. Connected-browser checks covered 1,440 px desktop, 390 px phone, dark mode, inspection-to-Front-Desk and repair-to-Housekeeping handoffs, with no horizontal overflow or console errors. The phone room detail now scrolls into view. A separate Playwright launch could not start its missing bundled browser; browser review used the connected browser.

Await design review before connecting the preview to live staff data and the existing guarded workflows. Preserve the concurrent Staff Cash & Shifts prototype files.

## Detail panel refinement

The user pointed to the room details area for improvement. Readiness and next arrival now lead as separate cards, with a sample-time countdown and an arrival-watch label only while the room is not ready. Responsible team and task assignee sit in compact rows, and service notes have their own block. The layout stacks the cards on narrower screens and keeps names intact at 320 px. The content follows the same synthetic room state across role switches; no live workflow changed.

Focused tests, typecheck, scoped lint, all 2,900 repository tests and an isolated elevated webpack build passed. Connected-browser checks covered 1,440 px, 900 px, 390 px and 320 px, light/dark themes, with no horizontal overflow or console errors. The isolated build's temporary Next type-file edits were restored.

## Approved Room Handoff image applied to the prototype

After the user clarified prototype-first review, Room 205 became the initial
selection. Only the detail section was redesigned to match the supplied image:
inspection decision and arrival cards, a four-step turnover rail, team and
assignee facts, service notes, activity timeline, and larger action footer.
At intermediate and phone widths the detail is a full-width pane with Back to
rooms. All five account previews keep the same synthetic room state and their
existing role-specific actions. The premature live integration was reverted;
this preview still has no live API or database connection.

Verification during this update: three focused prototype tests, typecheck,
scoped ESLint, all 2,906 repository tests, and an isolated elevated build
passed. In-app browser review covered the default width, 390px phone, dark
mode and Front Desk's read-only handoff; phone horizontal overflow was zero.

## Typography calibration

The Room Handoff prototype now uses the staff workspace's compact type scale:
30px maximum room title, 16px decision heading, 12–14px supporting text and
12px action labels. Card padding and footer height were tightened to suit the
smaller text. The Room 205 preview was visually checked at the default browser
width with no horizontal overflow. Three prototype tests, typecheck, scoped
ESLint and `git diff --check` passed. The previous full suite and build predate
this CSS-only refinement.

## Approved for live integration

The user approved the refined handoff, including the 14px gap between the
team and assignee cards and the 16px separation above Service notes. The live
implementation and verification are recorded in
[[2026-12-05 - Housekeeping Handoff Live Integration]].
