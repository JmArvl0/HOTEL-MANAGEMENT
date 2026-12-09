# Informative AI panel prototype — 2026-11-28

The user approved the **Why this?** label in place of Evidence and asked for
more visual, immediately understandable status in the existing tabbed panel.
Only the standalone fictional prototype changed. Recommendation now contains
the approved short action, an attention scale that uses the existing three
priority categories, two HAVEN case signals, and the suggested next step in
one reading path. The scale is ordinal; it claims no numeric AI confidence or
calculated severity. Why this? shows source facts, reason, checks, and source
scope in order. Ask AI places the active module, case, and guidance before the
sample question form. A stale result hides the scale and next step and calls
its old action an **Older recommendation**. Approved action wording, sample
facts, roles, and module mapping remain intact. No live AI drawer, API,
database, or operational workflow changed. See D-047.

Verification: the standalone smoke passed all 94 role/module placements and
checked Bookings content, tab labels, priority visualization, non-current
states, keyboard tabs, and Ask. Forced ESLint for prototype JS and smoke,
JavaScript syntax, and PostCSS parse passed. Browser review covered the default
390px phone recommendation, Why this?, Ask, stale state, 320px dark phone, and
1440px desktop geometry; no horizontal overflow was observed. The Impeccable
detector returned no findings under its documented regex fallback because
optional HTML parser modules are unavailable. `npm run typecheck` remains
blocked by malformed generated `.next/dev/types` files unrelated to the
standalone prototype. The user-facing preview tab was left open.
