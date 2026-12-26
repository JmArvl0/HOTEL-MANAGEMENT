# Owner Predictive Analytics UI — 2026-12-26

The first pass changed the live Owner forecast workspace. The user then asked
for a prototype first, with particular attention to the small
`page-header band insights-title` area. The live edits to the shared forecast
component, its CSS/test, and `DESIGN.md` were withdrawn.

The development-only `/prototypes/predictive-analytics` route now contains a
synthetic Owner view. After the user approved a slimmer header mockup, the
prototype header became a compact white title band with an unboxed forecast
status, calculated and saved times, and a date chip. The prototype also has
seven working view tabs, a selectable occupancy night, and light/dark mode.
No analytics API or hotel record is loaded by the preview.

Verification: focused prototype Vitest (2), typecheck, scoped ESLint, and an
isolated production build passed. The production route calls `notFound()`.
`npm test` completed with 2,979 passes and three booking availability failures
in `components/booking/availability-state.test.tsx` (`rooms.reduce` on
undefined in `app/(booking)/booking/search/page.tsx:76`). A follow-up checked
every prototype button in Chromium at desktop, 393px Pixel 5, and 820px
tablet widths. The theme toggle, all seven tabs, and all seven hotel nights
responded; no horizontal page overflow or control target below 44px was
observed. The three Playwright cases reported success, but the test runner
hung while closing the Next dev server and required interruption, so its
process did not exit cleanly. The approved slim header was then reviewed in
the local browser at desktop and 393px mobile widths; both layouts rendered,
and the mobile document width stayed within its 393px viewport. Typecheck,
scoped ESLint, focused Vitest (2), and diff whitespace check passed after
the header change. Existing
`.obsidian` edits and the Manager preview configuration in `tsconfig.json`
were preserved.

## Approved local integration

The user approved the compact prototype and requested its seven-night bars in
the live Owner view. `PredictiveInsightsPanel` now renders the compact title
band with actual calculation/snapshot timestamps, Owner tabs, three occupancy
metrics, and seven selectable forecast bars using the existing insights API.
Booked fact and expected occupancy use separate colors on one fixed 0–100%
scale. Axis ticks and tracks share the same grid columns. A missing estimate
shows a dash, and selecting a night updates the connected detail. Recorded
occupancy remains in the daily figures disclosure; forecast quality, accuracy,
Gemini interpretation, and the other live forecast tabs remain connected.
Manager and other staff role layouts are unchanged.

Focused forecast and prototype Vitest: 17 passed. Scoped ESLint and whitespace
check passed. The isolated Next build compiled successfully but stopped in
TypeScript on an unrelated in-progress `hotel-operations.test.tsx` assertion
using an unsupported `exact` option; `npm run typecheck` reports the same error.
The broad suite was started and showed failures in booking availability and
several repository guard tests outside this change; the final total was not
captured after the command session ended. Browser verification of the signed-in
Owner page could not finish because browser access became unavailable in this
chat. The isolated build output was removed and generated config paths restored.

## Main integration

The approved UI was applied on top of main's newer forecast workspace without
removing its Weekly Plan, longer horizons, hotel events, or availability views.
The Owner's standard horizon uses the seven-night bars; longer horizons keep
the existing outlook chart. Focused forecast and prototype tests passed (39).
The unrelated Finance change on the feature branch was not included.
