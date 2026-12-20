# Haven Operations Hub 2P

Local UI changes on 2026-12-21. Department follow-ups retain their own records
and stay separate from 2J. Housekeeping and Maintenance keep the agenda only.
The overview uses existing authorized reads. The occupancy register distinguishes
recorded attendance from physical presence. Added comparison and confirmation
for discrepancies, day close and identity merge, plus a searchable fee catalog.
Existing server permissions, RPCs and database structure were unchanged.

Full suite passed 3,615 tests before final polish. The targeted suite passed
50 tests after adding shortcut and fee permission coverage. Production build
passed before the final callback dependency adjustment. Final typecheck and
changed-component lint passed. Offline Edge used synthetic records for manager
and Front Desk flows, including mobile navigation, investigation guard and
emergency mode. No live transactions. No 2P migration. Separate Fleet work
was not part of this task.

## Redesign and action buttons

Replaced fading banners and colored edges with a flat operating day, labeled
checks and visible staff action buttons. The brief offers Due first and Recent
without new requests. Refined the agenda, emergency roster, occupancy comparison,
audit checklist, fee editing and inline identity reviews. Preserved permissions.

Production build and 3,644 tests passed before the last button changes.
Final typecheck, component lint and 50 focused tests passed. Edge verified the
row target and dark mode with sample data. The preview inspection at 1440, 768
and 390px passed with the existing Haven workload icons retained. No live writes.
