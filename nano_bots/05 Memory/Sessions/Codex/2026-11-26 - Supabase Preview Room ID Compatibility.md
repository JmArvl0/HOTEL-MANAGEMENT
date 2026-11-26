# 2026-11-26 — Supabase Preview room ID compatibility

- Reproduced SQLSTATE `42804` locally in the original migration. The legacy
  fixture already had UUID room IDs and the new maintenance foreign key used text.
- Added `20260826125340_normalize_legacy_room_ids.sql` before the initial schema.
  The migration converts UUIDs to their text representation, recreates foreign
  keys with their original actions, and restores the `RM-` default for new rooms.
  The retained hosted ledger snapshot has no entry for this version.
- All 169 migrations passed on PostgreSQL 18 with both an empty database and the
  legacy fixture. The fixture verified existing reservation and housekeeping
  links, a cascading and deferred foreign key, and new maintenance and room rows.
  Booking, exact-hold, and reservation-amendment SQL suites also passed.
- Added the legacy replay to the database CI job. Hosted Preview verification
  is pending. Work stayed local.
