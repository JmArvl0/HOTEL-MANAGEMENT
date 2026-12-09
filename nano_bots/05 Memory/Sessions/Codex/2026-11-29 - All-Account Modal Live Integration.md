# All-account modal live integration — 2026-11-29

## Outcome

Applied the approved 22-example prototype's shared frame and role-specific
refinements to live guest and staff dialogs. The `Modal` light panel now fixes
surface, text, border, and semantic foreground tokens locally, so dark staff
shell colors cannot leak into form bodies. Neutral inset shadows are more
visible for reservation facts and corresponding guest, cash, owner, room,
rate-plan, staff-duty, and QR fact groups.

Final actions now use the non-scrolling footer in guest request and
transportation forms, account profile, admin location editing and evidence
previews, catalog and room editors, cash count/reconciliation/detail, handover,
payment collection and refund payout, QR results, staff duty, and room choice
dialogs. External submit buttons use native `form` association; request,
payment, cash, and reconciliation workflows retain their original handlers.
Purpose-specific payment receipt, account, photo lightbox, and session-expiry
skins remain in their existing palette and layout.

## Verification

- Focused modal tests passed (5 files, 21 tests); cash workspace tests passed
  (14 tests) after updating them for footer form association.
- `npm run typecheck` passed; ESLint on touched TSX/test files had no errors.
  PostCSS parsed touched CSS; `git diff --check` passed.
- Full `npm test -- --reporter=dot` passed (256 files, 2,585 tests).
- `npx next build --webpack` passed, including TypeScript and 117 static pages.
  Default `npm run build` still hit the known Windows Turbopack `sharp`
  junction permission error before compilation.
- Browser visual QA remains unverified because the local browser URL policy
  blocked opening the prototype and local system in the earlier modal session.

No API, database, or live hotel record was changed for this rollout.
