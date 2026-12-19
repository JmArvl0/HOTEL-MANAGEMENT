# Guest experience

Removed prior review screenshots and PDF. Updated My Stay, My Reservations,
Payments & Folio, My Requests and Transportation. Reused booking reference copy
and hotel date helpers. Guest and staff settings defer optional password forms.
Typecheck, touched TSX lint and production build passed. Initial suite had 17
failures in 3330 tests. Retried all failed files with fewer workers, then restored
the folio explanation and passed all 16 navigation tests. Build started before
the copy restoration. No browser QA for these changes.

## Guest follow-up

My account links to full-page profile and security. Hidden guest timer retains
expiry enforcement. Added folio state indicator, metallic tiers and expandable guide.
Full suite passed (3328 tests). Edge demo checks covered guest account pages,
folio, tier selection, guide, requests, transportation, pin picker, reservation
change and cancellation dialogs, notifications, search and concierge. Mobile
checks covered tiers and request forms. No transactions submitted. Receipt,
refund and existing ride actions were unavailable in this fixture.

## Account fields and theme

Profile reuses MobileNumberField with required disabled. Nationality stays manual.
Guest create/change share length and confirmation feedback with optional uppercase
and symbol hints. Theme SVG has geometry even without staff CSS. Build, ESLint
and 36 focused tests passed. Edge verified country search, both themes, mobile
layout and matching feedback using demo inputs without saving. Modal alternatives
were discussion only.

## Password policy and interaction demo

Supersedes the optional hints above. Shared server validation and live checklist
apply to all new passwords, including registration, create, change and recovery.
Login and current credentials unchanged. Edge verified registration and change
feedback and no login checklist. Build, lint, typecheck and 3,340 tests passed.
The isolated Haven-Interactions.html demo compares seven patterns. Exercised
request and undo on desktop and mobile. No prototype pattern promoted.

## Guest sheets and password feedback

Desktop now uses a centered bottom sheet, replacing the initial drawer direction.
Mobile uses a full-width sheet. Counts for extra towels and pillows travel in
the shared note. Password feedback shows completed requirements and match status.
Edge demo covered requests at 320, 390, 768 and 1440px, Escape, combined quantities
with an intercepted submission, transportation, reservation changes, cancellation
and password checks. Existing pickup editing was not available in the demo data.
Removed interaction prototype and screenshots. Lint, build and 3,341 tests passed.
