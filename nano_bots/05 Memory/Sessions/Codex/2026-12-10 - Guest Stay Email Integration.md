# 2026-12-10 - Guest Stay Email Integration

The email changes from the mixed December 8 commit now form their own change.
They cover confirmation after Xendit settles an online booking, a receipt after
Front Desk checks out a fully settled folio, and the shared email envelope.

Verified typecheck, scoped lint and 43 focused tests. Isolated real Next.js,
PostgreSQL and PostgREST exercised settlement, checkout and both replays.
The test receiver captured one confirmation and one receipt at
stay-email-qa@example.invalid. The Xendit and Resend endpoints were represented
by local provider fixtures. No external email or payment was sent.
