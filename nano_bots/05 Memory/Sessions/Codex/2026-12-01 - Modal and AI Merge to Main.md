# Modal and AI merge to main — 2026-12-01

The user requested merging the pushed `codex/modal-ai-rollout-20261201` branch into `main`. Local `main` first fast-forwarded to `origin/main` (`833ef4e`), then the feature branch was merged with `--no-ff --no-commit` for review.

The conflict resolution kept current `main` booking, validation, cash, and role-gating behavior while incorporating the approved shared modal styling, Bookings review tabs and staying-guest register, teal HAVEN AI peek, and pending recommendation worker. The handover editor and cash count actions use the fixed modal footer. Two obsolete files already deleted on `main` were left deleted. The AI worker SQL remains under `supabase/pending/`; it is not an applied migration or a scheduled production job.

Verification before the merge commit: `npm run typecheck` passed; ESLint on changed TypeScript files completed with zero errors; 73 focused tests passed. The first full Vitest run had two failures caused by an external form button test assumption and an outdated static AI placement assumption; both affected tests passed after corrections. The final full Vitest run passed all 297 files and 2,879 tests. The final isolated webpack production build compiled, typechecked, and generated 145 pages after the handover and cash footer edits. The standard Turbopack build failed with an internal `project` error on this Windows host, and the first sandboxed webpack attempt hit a directory permission error.

No browser QA or hosted migration was performed in this merge session.
