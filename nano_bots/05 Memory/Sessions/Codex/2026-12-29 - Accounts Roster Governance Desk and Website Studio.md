# Accounts Roster, Governance Desk and Website Studio

Local branch `codex/roster-desk-studio-glide` from `cf0db259`.

- Users & Staff and Admin Governance use Accounts Roster. Sorting applies to
  the scoped query before pagination. Profiles include details, permissions
  and history. Account actions and Workforce links keep their existing guards.
- Roles & Permissions and Admin Reports use Desk. Role comparison is read-only.
  Reports remain Admin-only and can open the matching record in the roster.
- Admin and Owner use Website Content Studio with nine sections, mobile
  and desktop preview, draft comparison, media, recovery and publish review.
  Location and nearby places keep their separate save path.
- Glide replaces underlined menu tabs and unifies view switches. The 11 menu
  groups keep their role-specific destinations. See DESIGN.md and SYSTEM.md.

Typecheck, touched-file ESLint, 5,090 tests across 522 suites and the Next
production build passed on Node 24.21.0. The project targets Node 22.22.2
through 22.x. The full rerun used five workers and a 20-second test timeout.
After removing the studies and screenshots, 84 tests across 11 suites passed.

Offline Edge used real components with sample data and blocked external
requests. Checked 86 account and governance states, 68 Studio states and
22 location states with layout and automated accessibility checks. All 11
menu groups passed keyboard, marker position and reduced motion checks
across desktop and narrow mobile layouts. Mobile overflow arrows passed.

Authenticated flows and real uploads, account changes and publishing remain
unverified. No schema changes, live writes or deployment.
