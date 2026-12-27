# Haven login prototypes

## Walk implementation

The Owner selected the card-only Walk reveal (D-051). The login, registration and verification forms use `enterAccount`. It keeps the decorative scene during navigation and starts opening when the tap finishes and a visible account shell mounts. My Stay and staff dashboards still use server role checks. Reduced motion, unfinished verification and specific booking returns bypass the transition. The unnumbered door artwork is in `public/decor/haven-entrance.webp`.

Typecheck, scoped ESLint, the 30 auth tests and the production build passed. The build logged homepage cache refresh warnings. An unrelated Cash & Shifts prototype test disappeared during the first full pass. One reminder test timed out during a concurrent build and passed in isolation.

The final full run passed all 4,748 tests in 500 files with six workers, 15-second timeouts and other checkouts in `.worktrees` excluded.

Removed the local login studies, support files, review images and stale links. Edge checked the built login after cleanup at 320, 390, 768, 1024 and 1440 px. Simulated responses covered refusal and the full reveal. An isolated timing check used fast and slow shell mounts. The actual routing functions were checked with seven sample roles. No real credentials, production account sign-ins or deployment.

## Suite transition comparison

The comparison used an unnumbered door to explore Walk, Iris, Tide, Flip and Fade. The Owner chose Walk and clarified that the destination must be each role’s own home screen. The public homepage and bedroom ideas were dropped.

The Edge run checked all five transitions at 1440 and 390 px, booking controls, scrolling, switching during playback, slow and refused logins, replay, reduced motion and layouts from 320 to 1440 px. One run timed out during GIF encoding. The complete rerun passed with no console errors or external requests. Scoped ESLint passed. This is an offline study only. No production timing change, live login, reservation, full app test run or build in this round.

## Initial comparison

Typecheck passed, as did 13 targeted tests across the existing key card, guest login code and auth navigation suites. Scoped ESLint on the standalone JavaScript found no errors.

The Owner asked to compare designs before changing login. The initial offline study compared a Suite keycard and walnut door with Lift, Bell and Skyline.

In the original login, `enter()` queued the open state and pushed the route together. The door started moving after 550 ms and could disappear before it opened. The initial study used a simulated request and a demo welcome screen.

Edge via Playwright checked all four at widths 320, 375, 390, 768, 1024 and 1440. A simulated 60 ms success reached the welcome screen in 1.60–1.82 seconds with zero scene animations still running. Slow and refused outcomes, code preview, keyboard replay, switching during playback and reduced motion passed. No network requests or console errors. The design inspector timed out on Page.enable, so the layout and timing checks used Playwright directly. No live sign-in, deployment or full app suite/build for this isolated study.
