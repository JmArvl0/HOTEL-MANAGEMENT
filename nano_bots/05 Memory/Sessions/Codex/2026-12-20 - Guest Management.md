# Guest Management 2G

Front Desk and Manager share one directory and profile. Search recognizes
local and international PH mobile numbers. Queue counts follow search and
loyalty filters. A selected guest stays identified across page changes.
The reservation profile uses the same details and metallic loyalty badge.
Stays groups upcoming, current, past and accompanying records. Service
activity is expandable and ordered by time. Role checks retain financial,
approval and flag restrictions.

The editor shares the booking phone field and responsive staff dialog.
It preserves untouched legacy numbers, validates changes, confirms discard
and keeps the existing stale-write check. Only the top dialog handles
Tab and Escape. No schema or API changes.

Typecheck, changed-file ESLint, 79 focused tests and production build
(168 pages) passed. The initial broad test selection included unrelated
worktrees with separate React installations. The main suite identified a
legacy loyalty class assertion. Replaced it with checks for the shared
badge and rendered tiers. The final suite excluding sibling worktrees
passed 3,469 tests in 369 files.

Edge exercised local components with intercepted sample data at 320–1440px
in both themes. Checked phone and desktop dialogs, nested dismissal, mobile
focus restoration, activity, flag controls and draft retention. Four searches
over 2,000 sample guests triggered no extra profile requests or observed
long tasks at 390px and 1440px. Real-device speed, live authentication and
production record changes were outside this check.
