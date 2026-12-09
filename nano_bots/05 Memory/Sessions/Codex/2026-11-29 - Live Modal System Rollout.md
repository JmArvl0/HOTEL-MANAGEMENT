# Live modal system rollout — 2026-11-29

## Scope and outcome

The user requested that the approved prototype refinement be applied to the
system. The shared `Modal` now defaults to the HAVEN ink header, as do the
confirm, prompt and select helpers. All shared helper families place action
buttons in the fixed modal footer; prompt, select and form submit buttons use
native form association so validation and submission still run in the body
form. The room dispatch dialog no longer nests a second footer.

The light modal panel now scopes ink/white action button variables in either
staff theme and retains the neutral inset shadow for reservation and other
grouped facts. Field focus and checked option colors use the system blue and
red semantic palette. Receipt and account modal skins remain their documented
exceptions. No hotel workflow, API, database, or operational record changed.

## Verification

- New focused modal tests failed before implementation, then passed after it.
- `npm run typecheck` passed; touched TSX ESLint had no errors (ten existing
  warnings in the shared modal files). PostCSS parsed `Modal.css`.
- Focused modal/reservation tests passed (3 files, 21 tests).
- Full `npm test` passed (255 files, 2,583 tests).
- `npm run build` hit the existing Windows Turbopack sharp junction permission
  error. Elevated `npx next build --webpack` compiled, typechecked and
  generated all 117 static pages successfully.
- Browser visual QA remains unverified under the local URL restriction from
  the previous modal session.
