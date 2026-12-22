# Front Desk end-to-end follow-up verification
21 December 2026, Edge on the local production build with the configured Supabase database. A temporary Front Desk QA account signed in through the standard login screen. The selected synthetic guest, email and instructions had test markers. The outbound leg had no prior log entries.

| Manual action | HTTP | Rows verified after save |
|---|---|---|
| Contact attempted with a scheduled reminder | 201 | 1 |
| Contact reached | 201 | 2 |
| Escalated | 201 | 3 |
| Resolved | 201 | 4 |

The Open follow-ups count changed from one to zero on resolution. After a full page reload the same request showed all four notes newest first. Direct server reads verified four distinct event IDs, correct actor IDs, matching notes and strictly increasing timestamps. Request status and version, fare posting timestamp, Fleet status and delivery attempts were unchanged.

The temporary account was disabled and locked. Reload redirected to login. Four QA entries remained for audit. No actual Fleet contact, deployment or billing operation.

[Latest entries](live-history.png) and [earlier entries](live-older.png) show overlapping portions of the same scrollable history.
