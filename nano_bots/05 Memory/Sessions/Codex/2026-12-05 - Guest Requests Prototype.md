# Guest Requests Prototype — 2026-12-05

The user asked to see an improved Guest Requests module before implementation. Added a development-only `/prototypes/guest-requests` preview using synthetic submissions and local-only state. The live panel, APIs, database and permissions were not changed.

The preview makes the staff workflow easier to scan: four queue counts, guest/room/request details in each queue row, a selected submission with a clear next step, item-level department ownership and completion, contextual stock hints, and a full-batch Front Desk approve/decline confirmation. A role switch previews Front Desk, Manager and Housekeeping; dark mode, narrow layout, and reset are included. The fixed sample shift is labelled 4 Dec 2026 at noon.

Browser review in Brave at `http://localhost:3017/prototypes/guest-requests` covered desktop, 390px mobile and dark mode. Sample approval moved a batch into service; Housekeeping completion advanced the count from 0/3 to 1/3. Typecheck and scoped ESLint passed. Full Vitest: 299 files, 2,889 tests passed. An isolated webpack production build passed. A first sandboxed build failed with EPERM creating its output; the elevated isolated retry succeeded. Generated `next-env.d.ts` and `tsconfig.json` edits and build output were cleaned up. The local preview server is left running for user review.

Await the user's design feedback before changing the live Guest Requests module. Other in-progress booking and staff changes in the shared working tree were preserved.

## Requestable inventory follow-up

The user asked for personnel to see inventory status for items offered for customer requests. The prototype now has a staff stock rail listing every sample active, stock-linked request type with its mapped inventory item, on-hand quantity, reorder threshold, and in-stock/low/out-of-stock status. The selected submission and queue show the relevant status; an approved out-of-stock item cannot be completed. A sample Housekeeping completion reduced pillows from 12 to 11 and advanced that submission from 0/3 to 1/3. The preview also includes Maintenance in the role switch. These values and transitions are synthetic and local to the prototype; no live catalog, inventory, or request data was changed.

The browser check covered the stock rail on desktop and 390px mobile, the out-of-stock disabled completion, the stock decrement, and sample reset. Typecheck, scoped ESLint, and `git diff --check` passed for this follow-up. The full test suite and isolated build results above were from the initial prototype checkpoint, before this stock follow-up.

## KPI and panel-height refinement

After review, the user specified that the four cards beneath the Guest requests heading are KPIs only. They are now non-interactive count cards; a separate queue filter selects Needs review, In service, Resolved, or All. The queue, detail, and stock panels are each 650px tall on wide desktop. The queue and detail panels are 580px tall on phones, and the stock panel grows naturally below them. Long queue/detail content scrolls within its panel; short views keep the same outer height.

Browser checks confirmed the desktop panels all measure 650px, the two-row Needs review queue stays 650px, and the six-row All queue scrolls within its 479px list area. At 390px, the page has no horizontal overflow, the list and selected detail each measure 580px, and the detail body scrolls while the footer stays visible. Typecheck, scoped ESLint, the layout detector, and `git diff --check` passed. The full suite/build above preceded this refinement. The live module remains unchanged.

## Filter badge placement follow-up

The user supplied a Guest Management screenshot as the style reference and requested filter buttons directly below the search bar. The prototype now reuses `HavenFilterBadges` with counts for All, Needs review, In service, and Resolved in the queue panel. The KPI cards remain read-only. On 390px screens the badges form two equal columns with 44px targets. Desktop browser review confirmed the filter follows the search field, clicking All shows all six sample submissions, and the 650px panel still scrolls internally. Phone review confirmed two badge rows, a 580px queue panel, and no horizontal overflow. Typecheck, scoped ESLint, the layout detector, and `git diff --check` passed. No live module change was made.
