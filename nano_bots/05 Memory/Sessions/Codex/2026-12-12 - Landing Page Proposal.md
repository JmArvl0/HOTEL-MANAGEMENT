# Landing page proposal

## Integration and cleanup (2026-12-13)

Seven described commits on codex/haven-landing-20261212 integrate the header,
dining image fix, demo photo order, Shutters and Cinema, heading, type and
reference updates with 8a070974. The SYSTEM.md conflict was resolved to retain
phone page scrolling and the combined Amenities & dining link.

In the integration checkout, typecheck, scoped ESLint, 77 landing and gallery
tests, the full suite (3,021 tests across 317 files) and the production build
passed. The built homepage included Shutters and the dining wrapper without
the Rooms or Location fallback. No new browser run or deployment in this check.

Removed 163 untracked review captures. The local design studies and their
required assets remain available in the original checkout.

## Gallery heading

Centered Inside Haven with the Rooms typography and moved All photos below
the panels. The latest build on 3280 passed the seven Edge widths below,
16 gallery tests, scoped ESLint and typecheck. The nested Escape check
waits for Cinema to unmount before closing the collection.

## Shutters applied locally

The user chose Shutters after the hybrid review. The homepage and editor now
render expanding panels, with the public Cinema viewer and the existing filtered
collection. Only the untouched demo order and labels changed. Updated SYSTEM
and DESIGN. Typecheck, scoped ESLint, 77 targeted tests and production build
passed. The full checkout suite passed 2,997 of 3,000. The same three booking
fixtures still use December 10 as a future check-in. No booking changes.

Edge found the fixed Top button covering the next arrow on tablets. Centered
the controls above 680 px and reduced short-phone spacing. The final build
on 3280 passed navigation, panel selection, arrows, Cinema, Fit photo, Escape
and filtered grid checks at 320, 390, 700, 768, 1081, 1280 and 1440 px.
No room or location data fallback was visible.

## Gallery proposals

Added a standalone Shutters + Cinema study in `hybrid.html` for review. The header links back to the app on port 3280. Edge checked panel expansion, correct cinema photo, thumbnail navigation, keyboard navigation, fit/fill, returning to the selected photo and filtered Rooms at six widths. Reviewed full-frame crops at 390 and 1440 px. The live gallery remains unchanged.

Five standalone designs in `output/haven-gallery-studio/` use the same nine illustrative Haven assets. Local port 3281 supports #arches, #shutters, #mosaic, #postcards and #cinema. Edge checks covered all five at six widths from 320 to 1440 px, category filters, full-size photos, Escape, arrow keys and emulated touch swipes. The comparison tabs are for review only. No production gallery change.

The previous dining fix contains the zoomed image in its own clipped layer. Local port 3280 showed no extra scrolling during hover, with long copy still reachable via keyboard. Typecheck, scoped lint, 72 landing tests and isolated build passed.

## Approved header integrated

Committed `7b7ccff3` on `workflow-automation-phase1-2` with only the homepage navigation, styles, tests and SYSTEM.md. No push or deployment. Typecheck, scoped ESLint, 72 landing tests and isolated production build passed. Edge on port 3280 verified header fit at seven widths from 320 to 1809 px, drawer links, Escape and active sections. The local room catalog showed its unavailable fallback. Full suite excluding nested worktrees passed 2,996 of 2,999. All three failures in `components/booking/availability-state.test.tsx` used a past December 10 check-in. A temporary copy with future dates passed all three. No booking changes.

Local preview follow-up — the restricted build cached the unavailable room and location states on the homepage. The running server on port 3280 returned all four types through search and hotel data from the location endpoint. After the 300-second homepage revalidation, a stale response was followed by a cache hit with four cards and the map section. Verify public data after local builds before sharing the preview.

## Selected direction

The user liked only the proposed header and selected option 1, keeping the original homepage. `output/haven-header-preview/index.html` compares browser captures of the original and proposed header at six widths from 320 to 1809 px. The change was applied in a temporary Edge page only. Header geometry, menu open/Escape, Rooms navigation and comparison controls passed. Below the header, five widths matched exactly and the wide version had a maximum difference of 2/255 per color channel. No application change.

## Initial study

Reviewed the Vercel homepage at 1440, 768 and 390 px. Created an independent static design study under `output/haven-landing-proposal/` with `review.html`, `index.html`, browser previews and grouped desktop and phone SVGs. The ZIP is `output/Haven-Manila-Design.zip`. No live component, service or deployment changed.

The study shows the courtyard, a starting price, all four room rates together and an on-demand estimate. Prices are a public snapshot and breakfast is estimate-only. Browser checks at eight widths from 320 to 1920 px covered navigation, occupancy, dates, estimates, gallery, FAQs and intercepted search links. SVG proof renders were checked after removing overlapping answers. Figma import, real reservations and guest testing remain unverified.

Typecheck and prototype ESLint ran without diagnostics. The first targeted Vitest run included three nested worktrees with invalid React hook calls. The current checkout alone passed 23 tests. Full suite and app build were not run for this standalone design. The before and after inspection reports remain local.
