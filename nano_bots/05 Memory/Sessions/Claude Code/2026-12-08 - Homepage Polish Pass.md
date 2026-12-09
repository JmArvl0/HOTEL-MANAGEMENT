# Homepage polish pass

Reviewed the public homepage with the Impeccable, Emil Kowalski design-engineering and UI UX Pro Max skills. Then I applied every proposed fix except two that the user excluded: the hero ("Manila" repeated, booking action) and the gallery's three navigation controls. The before/after comparison and screenshots are outside the repo at `C:\Users\Mark Rowell\HAVEN-landing-review\`.

## Changes

- **New `components/landing/landing-polish.css`**, imported last by `hotel-home.tsx`. It holds the room label positions, the button family, heading sizes and subheads, small-text font, map placeholder, closing list, press and hover-gating rules, and the phone overrides.
- **Room cards** (`booking-intent.tsx`): the photo action reads "View N photos". The Illustrative photo label sits top-left and no longer covers the action. Desktop windows 851–1000px tall show one row of amenity chips. The caption no longer says "Choose a room to see its amenities".
- **Location** (`location-sections.tsx`, `location-showcase.tsx`): the default title is "Getting here", with the eyebrow "Location". The buttons read "Get directions" (ivory pill) and "Explore nearby places" (outline pill). The map card shows a pin, the place name and an "Open in Google Maps" link until the embed loads.
- **FAQ heading** (`hotel-home.tsx`): "Before you arrive" has no full stop, the ornament sits above it, and the subhead is in Inter.
- **Closing card**: three reassurance lines (live availability, deposit hold, Front Desk help) and an arrow on Check availability.
- **Dining action default**: "Add breakfast when you book". Updated both the public card and the admin placeholder. The guest details form offers breakfast.
- **Scroll reveals** (`hotel-scroll-reveal.tsx`): 650ms instead of 900ms. Room and review cards are staggered 0–140ms.
- **Phones (≤680px)**: amenities follow the page flow instead of scrolling inside a fixed frame. The Top button is hidden. The brand subtitle is 11px.
- `SYSTEM.md` §7.1 has a new "Homepage polish (2026-12-08)" paragraph, and its scroll-reveal timing is updated.

## Follow-up: image motion

At the user's request, added slow hover zoom on room, nearby, location and dining photos, a photo settle on first scroll-in (`hotel-scroll-reveal.tsx`), and smaller hover transitions (button arrows, thumbnails, amenity icons, FAQ rows) in `landing-polish.css`. Verified in Edge: room photo scale 1.07 and nearby 1.09 on hover, no page errors; typecheck and landing tests pass.

Two bolder redesign directions (Tropical Luxe, Modern Bento) were mocked up outside the repo and not chosen. Only their animation idea was adopted.

## Verification (2026-12-08)

- `npm run typecheck`: clean. ESLint on the touched TSX files: clean.
- `npm test`: 291 files, 2,862 tests passed. The location tests were updated for the new button labels.
- `npm run build`: succeeded.
- Edge at 1440×900 and 390×844 against `next dev`: checked the rooms, location, FAQ, closing and mobile amenities. Checked the map placeholder with the Google embed request held open.

## Not changed on purpose

- Hero and gallery navigation (the user excluded them).
- The footer "Privacy" link. `booking-policy-page.test.tsx` asserts that it exists, so I left it as is rather than remove it.
- Nothing was committed. The working tree already held other uncommitted work (AGENTS.md, workflow automation files), which I did not touch.
