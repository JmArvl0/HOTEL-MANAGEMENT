# Current-status HAVEN AI recommendation acceptance note

Status: local implementation staged; database migration and scheduler are not active.

## Implemented code path

- The placement GET validates the signed-in role and module, reads permitted aggregate HAVEN facts, and reads a saved result. It makes no Gemini call. A changed source fingerprint, expired result, or changed prompt version is marked stale. Missing or failed source/storage reads do not become zero-valued guidance.
- The background worker is protected by `CRON_SECRET`. It reconciles a bounded set of placements, claims at most two queued jobs, asks Gemini to choose approved fact and action IDs, re-reads facts, and saves only when the queue generation is still current. A hotel-record transaction only queues metadata; it never calls Gemini.
- The peek and drawer show the server-owned next step, analysis time, current source facts, and the selected supporting fact. A visible module polls the read-only GET every 60 seconds and on focus. Manual Ask remains a separate explicit POST.
- Placements lacking an authorized fact builder or suitable action remain unavailable. Manager's standalone HAVEN AI page has no contextual card.

## Release gates

1. A project member with migration access must compare the linked Supabase migration ledger and live objects with local files, including `20261118010000_ai_module_assistants.sql`. The current signed-in account received HTTP 403 for `supabase migration list --linked`. Only then should `supabase/pending/ai_placement_recommendations.sql` receive a verified migration number and be applied with `supabase db push`.
2. Replay the SQL on a local or staging PostgreSQL instance, verify the service-role-only tables and RPCs, then test duplicate updates, concurrent claims, trigger failure isolation, daily provider budget, retries, and retention against a real database. Docker was unavailable in this local session.
3. Configure a supported scheduler interval for `/api/ai/recommendations/worker`. Vercel Hobby cron is limited to daily runs; a 10-minute schedule requires a suitable hosting plan or scheduler. Until scheduled, no automatic recommendation is generated.
4. Perform authenticated browser checks in Front Desk Bookings, Housekeeping, and an Owner/Admin placement, including narrow layout, a relevant record update, a source outage, and a delayed worker response. Current Owner/Admin placements have no approved fact source and must show unavailable rather than fictional guidance.
5. Run a bounded staging Gemini pass to review relevance and cost before production use.

The code has not been deployed, and no database migration has been applied.
