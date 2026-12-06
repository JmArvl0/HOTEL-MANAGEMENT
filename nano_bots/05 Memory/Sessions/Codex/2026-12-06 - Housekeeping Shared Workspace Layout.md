# Housekeeping shared workspace layout

The user showed the signed-in Front Desk Housekeeping screen and asked for the
rest of the live module to match the approved room-handoff direction. The large
Workforce panel, heading, cards and search toolbar pushed the queue below the
fold; the two-column queue cards packed status, metadata and buttons together.

The live Housekeeping component now has a compact heading and five-count strip,
with search and disclosed filters inside the room queue. Queue cards separate
the room/status, arrival and assignee, recorded state, and role-scoped actions.
The selected handoff stays beside the queue on wide screens. Narrow screens
switch between the queue and handoff and scroll the active pane into view.
Workforce availability remains accessible in a disclosure below the workspace.
Queue counts exclude older completed history that is not displayed in the
active work groups.
Housekeeping workers retain the task-first layout and their existing actions;
Front Desk stays read-only. No API, migration, or permission change was made.

Verification: 22 focused queue tests, typecheck, and scoped ESLint passed after
the count correction. The full suite passed (303 files, 2,908 tests) at the
layout checkpoint. An isolated webpack production build
passed after a sandboxed attempt hit Windows `EPERM`; its temporary output and
type paths were removed. Signed-in Front Desk review in Brave covered desktop
and 390px layouts, room selection, return navigation, and no horizontal overflow.
The final CSS specificity fix for hiding the queue on narrow detail view passed
typecheck/tests but a browser tab change prevented a second signed-in visual
confirmation of that exact rule.

The Housekeeping commit uses the existing feature branch. Preserve concurrent
Staff Cash & Shifts edits and generated Next type references in the shared
checkout.
