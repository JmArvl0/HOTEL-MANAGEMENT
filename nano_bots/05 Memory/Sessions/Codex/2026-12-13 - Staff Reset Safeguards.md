# Staff reset safeguards

Local branch `codex/haven-staff-reset` from `origin/main` at `65a6d585`. No migration, deployment, live database connection or external email.

- Production staff reset links require the HTTPS origin of `NEXTAUTH_URL`. The guest cookie flow is unchanged.
- The route checks the hashed link before bcrypt. The existing RPC consumes it under lock. The returned ID drives the change notice and separate alerts to other active Owners and Admins after an Owner, Admin or Manager reset.
- The Admin and Owner audit view signs existing private selfie paths for 60 seconds and returns 404 when absent. No application code calls the removed staging RPC.
- Node 22.22.2 passed 32 focused tests at the default timeout and all 3,143 tests in 327 files with a 20-second per-test timeout. Both type checks passed. ESLint found zero errors and 67 unrelated warnings. Changed code passed with no warnings.
- The production build passed. Against loopback data fixtures and a local TLS mail server, a manager received the configured link and one change notice, and the Owner and Admin each received a separate alert. No link, code, password or IP appeared in the post-reset messages. Unknown and reused links returned 409.
