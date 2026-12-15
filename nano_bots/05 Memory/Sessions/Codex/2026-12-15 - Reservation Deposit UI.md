# Reservation Deposit UI

Review and Payment now share a header with the live countdown, room summary
and mobile return links. Review shows the required deposit and balance alongside
guest information. The Xendit selector shows the amount left for later alongside
the deposit option. The payment action names the chosen wallet and amount.
The hold, pricing, guest access and payment APIs are unchanged.

Verified typecheck, scoped ESLint, 84 focused tests, 3,266 tests overall and
a local production build. The design skill's lint flagged only a shadow reset.
Edge exercised the two route components in an isolated test harness with sample
hold data, a simplified portal shell and blocked payment requests at 320–1440px.
Checked wallet and amount changes, the mobile summary, the urgent timer,
full-only payment, unavailable checkout and a dark-mode full payment.
No real OTP, authenticated hold, payment or provider callback was exercised.
