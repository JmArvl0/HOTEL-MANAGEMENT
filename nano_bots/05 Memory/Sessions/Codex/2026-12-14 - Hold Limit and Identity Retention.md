# Hold limit and identity retention

Branch `codex/haven-holds-identity-retention` from `c0cf8c74`. Local checks only. No hosted database, storage cleanup, deployment or live payment calls.

## Behavior

- The existing online policy defaults to 15 minutes. The shared hold creator now serializes the count per account across room types and raises `HOLD_LIMIT_REACHED` for a fourth active, unconverted, unexpired hold. Attempt replays and same-room token replacements still work.
- `POST /api/admin/identity-media/purge` uses guardAdmin and previews paths by default. Only boolean `confirm: true` starts a batch of up to 100 items. It clears source references, adds immutable queue audit entries and retries failed storage removals. Successful deletion removes the queued path. No schedule was added.
- Eligibility requires 30 days from completion or, for unfinished recovery, token expiry. IDs require a checked-out reservation and 30 days since actual checkout. The December 9 migration dropped the guest document table. Only insert links into `legacy_guest_id_media` from reviewed historical evidence. No link means no deletion.

## Bucket inventory from migrations and application code

| Private bucket | Content | Reference |
| --- | --- | --- |
| `recovery-selfies` | Previous staff recovery photos | `password_reset_logs.selfie_url`. Old immutable `audit_logs.after_data.selfiePath` may also contain a path. |
| `guest-ids` | Retired document uploads | Former `guest_id_documents.storage_path`, now only verified links in `legacy_guest_id_media.storage_path` |
| `transport-pickup-photos` | Fleet pickup photos | `transport_pickup_profiles.photo_path` |
| `payment-proofs` | Legacy manual receipts | `payments.proof_storage_path` |
| `payment-qr` | Legacy destination QR | `hotel_operational_policies.gcash_qr_storage_path` |
| `website-images` | Landing images | `website_landing_images.storage_key` |
| `location-images` | Location images | `website_location_images.storage_key` |

Only the first two are in scope. `room-photos` is public. The inventory describes declared buckets, with no assertion about hosted contents.

## Checks

Node 22.22.2 passed 30 focused Vitest tests and 3,162 tests in 332 files using a 20-second per-test timeout. Both TypeScript checks passed. Lint passed with the six existing warnings in the two protected files. Changed files passed with zero warnings.
Both normal and legacy room-ID migration replays passed on isolated loopback databases, along with the new SQL scenarios, 20 existing business-rule checks and the breakfast workflow suite. Storage removal was tested with mocks.
The local production build passed. Apply `20261214010000_guest_hold_limit.sql` then `20261214020000_identity_media_retention.sql` before deployment.
