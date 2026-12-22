# Haven Services 3I

The user approved `public/prototypes/request-types-services-v3-preview.html` for Request Types. The three-column and card-grid versions were rejected.

## Work
- `lib/guest-services.ts`: draft rules, change list and `planPublish`. Pure and tested.
- `lib/guest-services-data.ts`: snapshot (30-day request counts, stock, version) and publish.
- `app/api/catalog/request-types/route.ts`: GET and PUT. The old POST and `[id]` PATCH/DELETE routes are removed; this panel was their only caller.
- `components/catalog/request-types-panel.tsx` and `haven-services.css`: list, edit dialog, review dialog, guest view.
- `lib/error-messages.ts`: new public messages added, unused ones removed. Unregistered messages are replaced by a generic text, so a test checks them.
- `lib/pre-arrival-governance.test.ts` now follows the new route. Unused `.rt-actions` styles removed.

## Decisions
- One multi-row upsert, no database change. Deleted services are hidden in that write, then removed.
- Swapping stock items between two linked services in one publish is refused by the unique index. The message explains to unlink first.
- Hiding a service keeps its stock link and booking choice.
- Unpublished edits survive moving to another section, not a reload. The browser asks first.

## Verification
- 314 related tests in 33 files, typecheck without the stale `.next` route types, scoped lint.
- Disposable PostgreSQL 18: order, add, stock handover, delete, and two rejected writes that changed nothing.
- Real component rendered with sample data at 320, 390, 640, 900 and 1180 px across light and dark.
- Not run: full suite, production build, signed-in or live-data check.
- `.next/types` still names the removed route, so plain `npm run typecheck` reports it until the next build or dev run.

## Next
- 3J Transfer Vehicles: analyze, recommend, wait for the pick. Fleet files have separate unfinished edits.
- 3G, 3H and 3I share `haven-governance.css`, `staff-theme.css` and the docs. Commit them together, apart from Fleet and website edits.
