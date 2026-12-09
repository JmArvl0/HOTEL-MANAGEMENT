# Booking Calendar Prototype

December 5, 2026. Development-only design preview requested before changing
the live Bookings calendar.

## Direction

The current calendar already uses a full-width timeline, but Needs attention
appears as a separate section after it. The prototype keeps operational room
and stay semantics and compares two placements: an integrated strip above the
timeline (default) and a compact side panel. Staff can compare the width tradeoff
directly. The strip keeps every attention item visible on phones.

## Implementation

- `/prototypes/booking-calendar` is development-only and uses synthetic rooms
  and reservations. It reuses `RoomCalendar`, `RoomBoardOps`, and existing
  reservation preview rules; it does not call hotel APIs.
- Sample controls change week, 7/14-day window, floor, room search, layout and
  light/dark theme. Room and stay clicks open local sample details.
- Production Bookings components, data flow and database behavior were not
  changed. `DESIGN.md` remains the live design reference pending approval.

## Verification

- `npm run typecheck`, scoped ESLint and the Impeccable detector passed after
  the final copy/CSS adjustment. Targeted room-calendar Vitest passed 4/4.
- The full suite passed 2,889/2,889 tests. An isolated production build passed
  and listed the development prototype route. The temporary TypeScript build
  include paths were removed; concurrent Guest Requests paths were preserved.
- Installed Edge at 1440px and 390px showed no document overflow or runtime
  errors. The focused calendar frame measured 1,107px, versus 847px in side
  layout at 1440px. Date navigation and sample detail selection worked; all
  three attention items remained visible at phone width.
- Screenshots: `.tmp/booking-calendar-focus-desktop.png`,
  `.tmp/booking-calendar-split-desktop.png`, and
  `.tmp/booking-calendar-focus-mobile.png` (ignored local review artifacts).
