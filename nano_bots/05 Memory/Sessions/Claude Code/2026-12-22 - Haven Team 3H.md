# Haven Team 3H

The user approved `public/prototypes/staff-duty-team-v2-preview.html` for Staff & Duty.

## Work
- `lib/staff-duty.ts`: adds `unassigned`, `place`, `title` and `summary.completedToday`. No new query or database change.
- `components/manager/staff-duty-panel.tsx` and `staff-duty.css`: hero filters, Do next, team board, detail panel and phone sheet.
- `manager-dashboard-client.tsx`: opens the matching queue with the room or order already searched.
- `workforce-panel.tsx`: `currentStatus` exported. The panel now opens from "Shift updates".
- `lib/format.ts`: shared `initials()`, also used by Haven Governance. Governance chip tones accept `data-tone`.
- Unused `sd-` styles removed from `staff-theme.css`.

## Decisions
- Read-only. Assigning stays in the department queues.
- Work naming an inactive account counts as unassigned and the detail says who the record names.
- No recorded work never means off duty. Received shift status only appears when Workforce is connected.

## Verification
- Focused tests, typecheck and scoped lint. Real component rendered with sample data at 320, 390, 640, 900 and 1180 px across light and dark.
- Not run: full suite, production build, signed-in or live-data check.

## Next
- 3I Request Types: analyze, recommend, wait for the pick.
- 3G and 3H share `haven-governance.css`, `lib/format.ts` and the docs. Commit them together or 3G first, apart from Fleet and website edits.
