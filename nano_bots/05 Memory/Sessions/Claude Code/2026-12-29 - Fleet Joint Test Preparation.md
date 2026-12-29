# 2026-12-29 - Fleet Joint Test Preparation

Branch `fleet-joint-test` from main `1a161ef5`. The Owner chose four items after Fleet's Dec 29 reply.
Nothing is merged, deployed or applied.

## Done
- `PICKED_UP` accepted and shown to guests and staff.
- A ride that loses its driver before pickup keeps updating. Before this, one `SCHEDULED` after `ASSIGNED` held every later update.
- Found while testing: check-in and checkout also held a ride's updates. Fixed in the same migration.
- `driver.phone` accepted; only Front Desk receives it.
- Guest rating (1-5 stars, tags, comment), saved first, then sent to Fleet.
- Extra notices: waiting for a new driver, and a moved pickup time.

## Before release
1. Apply `20261229010000_fleet_joint_test.sql`, then deploy, then tell Fleet to switch on pickup reporting and `driver.phone`.
2. Never the other way round: the old app refuses both.

## Checks
Typecheck, lint, production build, unit tests and all CI database scripts (new: `scripts/fleet-joint-test-db-test.mjs`).
Tracker and rating checked with sample data on phone (light) and desktop (dark). Not checked signed in or against Fleet.

## Open
- Fleet fare on the folio: Fleet says bill only with a settlement record. HAVEN has none; do not confirm Fleet fares until Fleet answers.
- Legs already held for review before the migration stay held.
