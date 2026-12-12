# 2026-12-12 - SMTP Guest Delivery

The production environment had SMTP settings but no transactional API key.
The requested SMTP-only change uses one TLS transporter, checks acceptance of
one guest address, and preserves receipt attachments and database event keys.
Notification display helpers now live separately from the server mailer.

The first local build failed while the bell imported the server module.
After the split, typecheck, scoped lint, 2,998 tests and the production build
passed. The configured SMTP service also passed an authenticated handshake.
No schema changes were needed.
