# All-account modal prototype — 2026-11-29

## Scope and outcome

The user clarified that the modal improvement must reach every account role,
then directed that a prototype come first. The earlier live pass covered the
shared `Modal` kit but missed several role-specific modal bodies and actions.
Partial live edits started during this correction were removed; the prior
shared-kit work remains in the working tree.

`public/prototypes/haven-modal-system.html` is now a sample-only review surface
with 22 interactive dialog previews, filters for Guest plus all seven staff
roles, and eight coverage maps naming the live flows each pattern represents.
Maintenance was added after verifying the role list in `SYSTEM.md`. Guest mode
uses the public light palette; staff modes preserve the dark/light shell
toggle. Forms, checklists, and wizard steps demonstrate validation; sample
actions do not write hotel data.

The proposal keeps the HAVEN ink header, white panel, cool-paper footer,
aligned 44px controls, semantic status colors, and visible neutral fact-box
shadow. Receipt and account utility examples retain their documented scoped
identities.

## Verification and next step

- JavaScript syntax, ESLint, and PostCSS parse passed.
- `haven-modal-system.smoke.mjs` passed all nine account filters, 22 previews,
  eight role maps and their mapped flows, Escape, guest validation, check-in
  wizard, and housekeeping checklist checks.
- Browser visual QA remains unverified because local browser access was
  blocked under the previous session's URL policy.
- Review the prototype before the remaining role-specific live modal rollout.
