# Recommendation-first AI placement prototype — 2026-11-26

The user approved a UI-only prototype and asked for more interaction. The
standalone, no-sign-in preview at
`public/prototypes/haven-ai-placement-interactive.html` now lets reviewers
switch seven staff accounts and all 94 mapped entries. It provides a fictional
case for each of the 48 module labels, with role-specific guidance where
authority differs; Manager's dedicated HAVEN AI page remains separate. The
recommendation and suggested next step lead the panel, followed by HAVEN
facts, source explanation, sample Ask, collapsed module purpose, and a short
disclosure at the bottom. Reviewers can switch case/overview, current/stale/
absent/unavailable result states, simulate a relevant source event, search,
open the mobile drawer, and change theme. The launcher links to the preview.

The existing sample drawer in local staff layouts now also puts the
recommendation first, previews its guidance in the closed label, and moves
the disclosure below the other content. The live drawer and AI API were not
changed. In live use, `/api/ai/placement` still returns no stored recommendation;
this prototype's examples are explicitly fictional.

Follow-up: The user clarified that staff need to understand importance at a
glance, with brief recommendation copy. The default card now shows a labeled
operational priority (time-sensitive, review needed, or for awareness), the
affected sample case, a short recommended action, and a suggested next step.
Two HAVEN facts follow immediately. A current result's module-specific reason,
two review checks, and source note are available through View details, with
role-specific overrides where authority differs. Stale/absent/unavailable
states hide the priority and actionable checklist; sample Ask uses the same
explanation or steps. Smoke traversed all 94 entries and checks collapsed
details by default. Browser review checked the default desktop and 390px phone
card, plus expanded details on phone. No live AI behavior changed.

Panel-layout follow-up: The user approved the recommendation content and asked
for a more distinctive whole-panel layout. The standalone prototype now uses a
compact dark HAVEN identity header, a full-width recommendation brief, a paired
fact area, and a fixed Ask dock with the minimal disclosure. Existing sample
recommendations, facts, priorities, and result behavior were preserved. Browser
review checked desktop, 390px phone, 320px narrow phone, and the expanded Ask
form in dark mode. At 320px the panel fits the available width without page
overflow. The smoke check still covers all 94 account/module entries. Only the
standalone prototype HTML/CSS and its smoke assertion changed in this pass.
The final pass pinned the approved Bookings sample action, next step, and two
facts in the smoke check. Typecheck and PostCSS parsing passed. The Impeccable
detector found no remaining patterns, but ran with its documented regex fallback
because optional HTML parser modules are unavailable.

Verification: standalone jsdom smoke covered all 94 entries and interactions;
five focused sample-drawer tests passed; full Vitest passed (248 files / 2,551
tests with a 30s timeout); typecheck and touched TSX ESLint passed. Browser
review covered desktop, phone, and phone dark theme; the preview tab was left
open. Default Turbopack build failed on the known Windows junction permission
error. An isolated webpack build passed; its generated config edits and build
directory were removed. No deployment, migration, or hotel-record write.

## 2026-11-27 tabbed panel follow-up

The user selected the top-navbar design direction and requested a prototype
that uses the extra panel area. The standalone preview now separates
Recommendation, Evidence, and Ask AI into accessible tabs. Recommendation
remains first and retains the approved priority, concise action, next step,
and a preview of the two case facts. Evidence has the full facts, case reason,
two review checks, source note, and collapsed module-purpose note. Ask AI has
a full-height question area with sample prompts and answer. The minimal
disclosure remains pinned below the views. Tabs support click and arrow/Home/
End navigation; opening a view starts it at the top. The approved content and
role/module mapping did not change, and no live drawer or API was edited.

Verification: the standalone `.smoke.mjs` passed across all 94 placements,
including the locked Bookings action/facts, tab states and keyboard switching,
result states, and sample Ask. JavaScript and CSS parsed; forced ESLint passed.
Browser review confirmed the 390px and 320px phone layouts, light/dark theme,
Evidence and Ask tabs, no horizontal overflow, and scroll reset. The 3 tests
that failed during a concurrent full-suite/build run all passed when rerun
separately (42/42). The full run therefore ended 3 failed / 2,548 passed.
Typecheck was blocked by malformed generated `.next/dev/types` files from the
local Next environment. Default Turbopack build failed on its existing Windows
junction access denial. The preview tab was left visible for user review.
