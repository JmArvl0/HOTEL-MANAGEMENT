# 2026-12-12 - Homepage Polish Integration

Reviewed the homepage separately from the guest emails in b50052f9. On phones
the amenities now scroll with the page. Moving that rule into hotel-information.css
fixed the cascade issue found in a browser. Photo labels and photo controls
occupy separate corners. The map offers directions while the embed loads.

Local browser checks used published hotel content at 1440, 768 and 390px.
The calendar, room photos, nearby guide and booking link worked. The dining
action was reachable at all three widths. No horizontal page overflow, room
label collisions or page errors were observed. The visual inspector flagged
9 failures and 12 warnings compared with 11 and 11 before. The remaining
failure categories were present before the change, including tablet clipping
in the scrolling amenities area and small mobile text.

The public search tests failed on the unchanged email commit once the fixture
check-in was in the past. A separate test-only commit sets the date before
check-in and restores it after each case. The combined code passed typecheck,
scoped ESLint, 2,997 tests across 316 files and a production build. No deployment
or database change was part of this review.
