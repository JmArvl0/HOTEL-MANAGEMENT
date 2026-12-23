# Haven Security 2Y

Haven Access 2X was committed locally as c2e8e881. Haven Security is a separate local change. Shared Fleet notes and unrelated files stay outside this scope.

- Admin Security Configuration now links the OTP, session, dated connection and reset indicators to the sign-in steps, mail checks and recovery inbox. Unverified guests still need email verification when routine OTP is off. Cookie protections reflect the existing settings.
- Policy review and the five recent revisions share a field comparison. The server requires a fresh recorded connection check and code setup on OTP activation. Disabling OTP and unrelated edits still work during a mail outage. Version conflicts require a reload.
- The recovery inbox filters and pages on the server, including all dates and custom hotel dates. Requested does not imply delivered. The legacy viewer stays guarded. No migration or new permissions.
- Used isolated snapshots from 2X with only scoped code. The checkpoint passed 3,732 tests in 402 files. After mobile, validation, mail outcome and regression updates, typecheck, scoped ESLint and 204 focused tests passed. Offline Edge covered 320–1350 px, light/dark, keyboard, review dialogs, rejected save, filtering, pagination and mobile navigation across pages.
- Samples only. No live database, real SMTP, production account mutations, Finance integration, push or deployment. Live end-to-end checks remain unverified.
- Production build passed with 169 static pages. Next reported nested lockfiles in the isolated test copy.
