# Maintenance study and implementation

## Implementation on 2026-12-28

Selected Dispatch with switchable Floors and Route, including on phones.
Implemented in the isolated `codex/maintenance-dispatch-kit` worktree based
on main at `eb299e6a`. Manager and Maintenance share the workspace. Owner
reads the existing oversight snapshot. Reporting, review, assignment,
linked room details, shift and preventive service use existing permissions.
Front Desk, Housekeeping and guest screens share illustrated intake where
applicable. All three prototype layouts, the old standalone preview and local
review screenshots were removed from the implementation and study after QA.

The picker includes 50 original symbols, three shortcuts per item, free
text and a fallback. The authenticated evidence routes return only permitted
history. A technician can add progress photos for assigned active work.
The private bucket is created on first upload. A recording failure after
order creation shows a warning. No schema change or historical backfill.

The classifier checks symptoms and observable impact at the server.
Immediate risks outrank routine arrivals. Manager escalation requires a reason
and cannot offer a lower priority. Technical diagnosis remains a technician
decision. Guest requests, Housekeeping and AI-assisted requests also use
automatic priority. Verified active VIP status breaks ties only in Front Desk
and Manager queues for routine, undated guest service.

## Verification

Offline Edge at 320, 360, 760 and 1360 px used isolated fixtures. Verified
keyboard navigation, view changes, selection, quantity of rendered drawings,
custom reports, photo validation/removal and simulated WebP submission.
Axe reported no violations in sampled screens. Tests include 450 combinations
of equipment shortcut and staff role, English and Taglish reports, explicit
negations, concurrent updates and VIP ordering. Typecheck, scoped lint
and 201 targeted tests passed. Replaying 150 shortcuts per role produced
97 Normal, 44 High and 9 Urgent cases per role. These counts describe only the
sample shortcuts. Additional impact or free
text can raise a report beyond its default shortcut rating.

The final production build passed. All 4,927 tests across 513 files passed
with seven workers and a 20-second per-test timeout. The initial 5-second
limit timed out once in the project-wide toolbar CSS scan during a parallel
build. Its standalone 21 tests passed. No assertions were disabled.
Fontconfig cache and jsdom navigation, scrolling and canvas warnings remained.

Free text can miss an unusual symptom. Review the impact flags and the
calculated room hold. Photo provisioning, signed-in storage access and the
full hosted flow remain unverified. No production records or schema were changed.

## Integration checks

The requested scope includes Maintenance and automatic service priority together.
All 201 focused tests passed again before integration, including the Front Desk
and Manager VIP tie-break and the precedence of hazards and overdue work.
Vercel Git deployment is disabled for main. The user asked to keep deployment on hold.

## Original offline prototype review

The three layouts used one mock hotel. Dispatch kept a repair beside the queue, Floors mapped room holds and shared areas, and Route showed one stop at a time. The prototype review contained 84 screens. These notes refer to the retired sample, before implementation.

Maintenance and Manager have work queues with different actions. Owner
has read-only oversight. Front Desk, Housekeeping and Guest have related
flows. See SYSTEM.md §7.6 and the current dashboards for permissions.

Offline Edge checks covered the three layouts from 320 to 1360 px, six
role previews, holds, transfer, priority, room changes, stock, preventive
service, shift notes, guest approval through completion, repair through
cleaning and inspection, damage reporting during cleanup, keyboard dialogs
and 39 gallery destinations. Sampled axe checks reported no violations.
Camera, updates and roles are simulated. No live records or deployment.

### Reporting iterations

The user wants illustrations across repair types, a searchable equipment
picker, custom problems with imagery and automatic priority. The prototype
has 50 illustrated items, 150 presets and a toolbox fallback. The original
equipment key, issue, optional local photo and intake rating stay in memory
through handoffs. Reset or reload clears them. No upload or permanent history.

Proposed intake rules use the symptom, text and optional impact flags.
Priority has no manual selector. Staff outside Maintenance stay within
Normal to Urgent. Guest work orders still need Front Desk approval.
High or above blocks a room in the sample. Thresholds are illustrative
and need validation before implementation. Historic samples retain their
original priority. Checked 450 preset and staff role combinations for
valid results and role limits, plus custom cases, photo history, guest
approval and automated room holds in offline Edge.
