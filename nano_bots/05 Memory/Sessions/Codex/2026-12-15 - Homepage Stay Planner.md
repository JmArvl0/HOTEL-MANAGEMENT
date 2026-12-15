# Homepage Stay Planner

The guest homepage keeps the existing hero and sections. The desktop links
are centered. Book your stay on the right opens the requested calendar.
The mobile menu retains account access. Secondary pages keep their headers.

Dates start blank unless the guest already chose dates in the hero. Selecting
a new arrival clears departure. The planner shares the calendar grid, hotel
time zone and guest limit. Check availability requires both dates and passes
the selection to the existing room search. Closing discards the draft.

The production build, typecheck, scoped ESLint and 87 targeted tests passed.
Edge verified the header at 12 widths from 320 to 1440 px. The planner
opened blank, required both dates, restored focus on Escape and passed a
three-night, three-guest stay to the search URL. The full suite run
before the empty-date adjustment passed 2,999 of 3,002 tests. Three failures
in `availability-state.test.tsx` use a December 10–12 stay that had already
passed. No deployment or database changes.

## Merge verification

Integrated `306232de` with GitHub main `3fe68c52`. Resolved eight conflicts,
retaining main's checkout errors, phone scrolling and earlier release notes.
The component and design documentation patch matches the planner commit.
All 194 migration files are unchanged from main. No database action was needed.

After retiring stale generated route types, typecheck, targeted ESLint, 32
focused tests, all 3,260 tests in this checkout and the production build passed.
Main already had the availability test clock fix. Edge repeated the 12-width
header check and verified the blank planner and room search handoff.
