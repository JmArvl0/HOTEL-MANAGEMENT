# 2026-12-12 - SMTP Production Verification

Vercel reported Ready for main 0ffef152, then for the SMTP release 6031fc64.
The production alias haven-hotel-management-ten.vercel.app returned HTTP 200.
The custom domain hotel-management-system.horecaos.net still returned 503.

The Xendit test wallet completed a synthetic PHP 100 stay. The live reservation
was confirmed with a PHP 30 deposit and PHP 70 stay payment. Front Desk checkout
and a replay with the same key both returned 200. The folio finished paid with
zero due and only one checkout audit event. The guest delivery ledger showed
one sent attempt and a message ID per email. Both messages were opened in the
requested Gmail Inbox in Brave. The receipt showed PHP 100 paid in full.

Both test logins were suspended, the room and type retired and the unassigned
synthetic cleaning task cancelled. The test stay, payments and audit history
remain. No real funds moved. No migration or domain configuration was changed.
