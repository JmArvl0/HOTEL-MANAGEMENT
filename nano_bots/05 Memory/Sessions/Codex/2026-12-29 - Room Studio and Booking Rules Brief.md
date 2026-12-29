# Room Studio and Booking Rules Brief

On `codex/catalog-studio-brief` from main `28b6c7f3`, Manager, Owner and Admin
share Studio and Brief with the same server-enforced permissions as before.

- Studio puts photos, publication state, facts and pending pricing on the grid.
  Details connect the roster, listing and photo editors, dated plans, guest
  preview, history and guarded archival. Breakfast sits beside Rooms.
- Brief prioritizes pending offers and restrictions. The inline calendar keeps
  the day across tabs and separates booking days from eligible nights. Test stay
  checks online terms and nightly rates without creating a hold or reservation.
- The protected reads include pending plan status, decision dates and the room
  data used by the previews. Detailed prices load on demand. No migration.
- The first full run caught missing roster counts and edit guidance as well as
  timing failures. Restored the counts and guidance. All 5,025 tests passed
  with four workers and a 20s timeout. The final focused run passed 170 tests.
  Typecheck, lint on 35 TS/TSX files, diff check and production build passed
  locally on Node 24.21.0. The repository targets Node 22.
- Offline Edge with intercepted sample responses
  covered 32 views and dialogs from 320 to 1220 px, both themes and keyboard
  date navigation. Scoped axe checks detected no violations in those states.
  Removed these modules' temporary prototypes, browser harnesses and review
  screenshots. All 17 post-cleanup checks passed. No live login, uploads,
  database changes or deployment. Verified that Vercel Git deployments for
  `main` are disabled in `vercel.json`.
