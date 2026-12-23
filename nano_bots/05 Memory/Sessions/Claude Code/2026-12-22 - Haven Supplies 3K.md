# Haven Supplies (3K)

The user approved Option A of `public/prototypes/hotel-supplies-preview.html`, with Option B behind "Start a count".

## Work
- `components/manager/supplies-panel.tsx` replaces `stock-integrity-panel.tsx`. `supply-count.tsx` is the guided count.
- `lib/supplies.ts` (client-safe rules), `use-stock-movement.ts` (one save with a reusable retry key), `quantity-stepper.tsx`, `supply-icon.tsx`, `haven-supplies.css`.
- `inventory-replenishment-panel.tsx` is now the Deliveries list and check-in dialog. The dashboard passes orders into the panel; `InventoryReplenishment` is removed.

## Decisions
- No database or API change. Creating, editing and approving purchase orders stays retired.
- Days left come from the existing three-day forecast. Missing history or a failed read is named, never shown as zero.
- A count keeps the balance version seen when typing began. Moved stock must be counted again.
- Supplies that match are not written to history. Only differences are.
- Recent changes per supply come from the hotel's latest 100 movements, the limit of the existing endpoint.

## Not done
- Signed-in or live-data check and real phone. Not pushed or deployed.

## Verification
- Full suite: 3,828 of 3,830 passed. Two Haven Activity tests timed out while the computer was at full load and passed on a separate rerun. Scoped lint, typecheck and production build passed.
- Real component with sample data at 320, 390, 640, 900 and 1180 px, light and dark: use, delivery check-in, guided count and failed reads.
