# Housekeeping prototype study

The user reviewed three options before selecting Split with Floors and mobile Focus.
Split pairs a queue with room work. Floors groups tasks by actual floor.
Focus brings the active task forward and offers a short next-room list.

The prototype and review images were removed after verification.

The study’s staff selector covered Housekeeping, Front Desk, Manager and read-only
Owner oversight. Guest service and Maintenance are related previews.
Owner follows the mounted Owner dashboard. Do not infer assignment rights
from the shared task panel alone. Role changes retain the same sample
state until reset or reload.

Prototype verification used offline Edge with mock data. Checked all three layouts, four
roles and widths from 320 to 1440, keyboard switching, modal navigation,
filters, draft checks, cleaning, reclean, DND, guest approval and repair
handoffs. Exercised 17 linked gallery destinations and sampled axe scans.
The scan preview uses a room number. No live camera, persisted records,
server integration, application changes or deployment in the study.

## Implementation and verification

The live component defaults to Split on desktop and Focus at 760 px or below.
All three views share task selection. Staff checklist drafts stay with the task
through view changes and confirmation. Floors uses the recorded floor, including
an explicit group when missing. Updated the shift home, inspection and work
dialogs, Room Details history and read-only Owner reviews. Existing permissions,
service APIs and maintenance holds remain in place.

The user reserved sparkles for AI across Haven. Cleaning, turnover, booking,
arrival, staff and role controls use task-specific icons. Updated DESIGN.md and
the Premium UI/UX preference. The installed validator lacked PyYAML. Checked
skill metadata with the existing js-yaml package and checked local links.

Typecheck and scoped ESLint passed. The full suite passed 4,786 tests.
After icon and contrast changes, 407 targeted tests and the production build
passed. An initial build found stale generated declarations for the retired
preview route. Cleared those references and rebuilt. The old preview route,
static preview, obsolete styles, temporary study and 89 local review images
are gone. Historical audit evidence was preserved.

Offline Edge used production components, sample rows and blocked external
requests. Exercised four roles, keyboard switching, stacked dialogs, filters
and checklist retention from 320 to 1,200 px. Fixed dark inspection labels
and checklist contrast. The final sampled axe checks were clear. No signed-in
end-to-end run, live data writes or deployment.

## Main integration (2026-12-28)

Prepared the scoped changes on `codex/housekeeping-split-icons` from
`8eb12a90`. Preserved main’s existing reports component in the queue test,
removed the extra retired dashboard preview and left unrelated Hotel
Operations work in the original checkout. The first suite inherited build
environment settings and had timeouts. The normal test environment passed
4,769 tests across 505 files. Scoped ESLint, typecheck and the isolated
production build passed. Git deployment for main is disabled.
