# Guest Room Search

Updated the local public search page. Header links are centered on desktop.
The persistent stay action opens the existing editor, including from the
mobile drawer. The summary includes nights and undated searches start blank.
Photo, room facts and rates share one row on wide screens. Help follows the
list. Client sorting uses existing server-rendered room cards, with unavailable
types last. The signed-in portal keeps its original order.

The selected design skill's Achromatic ledger direction (seed 1742740135)
uses Haven's serif headings and navy actions. Each rate column answers what
the whole stay would cost, with the nightly rate, deposit and policies below.

Typecheck, scoped ESLint, 76 targeted tests and all 3,264 tests passed.
Local Edge verified price and capacity sorting, room details, the lightbox,
retained selection parameters, date and guest edits, the mobile drawer and
empty date fields in browse mode. No reservation or database changes.

The production build passed and served the updated search on port 3296.
Checked seven widths from 320 to 1440px. The final visual inspection had
zero failures. Kept larger brand headings and scrolling results so guests
can see comparable room photos, totals and terms without compressing them.
