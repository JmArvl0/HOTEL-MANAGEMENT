# Account Index, Help Search and Stay Guide Today

Implemented the three selected designs on `codex/account-index-help-search-today`
from `1788168c` in the guest worktree. Preserved unrelated root edits.

- Account Index shares navigation, profile photo, sign-in security and preferences
  across guest pages and staff settings. Personal details stay guest-only.
  Retired the old account dialogs, password expander and their styles.
- Guest Help searches nine linked questions with published contact details,
  facts from the operating policy, nested dialogs and offline recovery.
- Today combines hotel time and the guest's own stay with a date rail,
  approved arrival and departure times, facilities, directions and Front Desk.
  My Stay and active reservation details carry the selected booking. The dated
  breakfast ticket links to the guide and shows remaining meals. The downloaded
  PNG now hides the room before check-in as required on screen.

## Verification

Node 24.21.0. Typecheck, lint on all 36 changed TypeScript files, parsing of
12 stylesheets and the production build passed. Two tests initially hit the
five-second limit. The full rerun with 30-second limits and one retry allowed
passed 5,227 tests in 532 files. The final reservation link change passed
the build and 21 reservation checks. After removing the nine prototypes,
archive, temporary harness and review screenshots, 126 tests in 15 files
passed. jsdom logged unsupported browser APIs including navigation.

Offline Edge exercised the components with sample data and stubbed framework
and service boundaries at 320, 390, 768 and 1280 px, including both themes
at 390 and 1280. After adjusting narrow layouts and warning contrast, 162
layout checks and 108 automated axe scans passed. No live sign-in, physical
device checks, production transactions or full WCAG assessment. No changes
to permissions, database schema or deployment configuration.
