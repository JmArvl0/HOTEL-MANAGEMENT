/**
 * Pure OTP email content + address masking. No I/O, no secrets — safe to
 * unit test and safe to import anywhere (the transporter stays server-only).
 */

export const OTP_CODE_LENGTH = 6;
export const OTP_CODE_PATTERN = /^\d{6}$/;

/** m***@example.com — the verify screen names the mailbox, never the address. */
export function maskEmail(email: unknown): string {
  if (typeof email !== "string") return "***";
  const at = email.indexOf("@");
  if (at <= 0) return "***";
  return `${email[0]}***${email.slice(at)}`;
}

export type OtpEmailMessage = { subject: string; html: string; text: string };

/**
 * Connectivity probe content. Carries NO code and states so explicitly — a
 * test message must never be confusable with a real verification code.
 */
export function buildTestEmail(): OtpEmailMessage {
  const subject = "HAVEN email delivery test";
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#f8f6f1;font-family:Georgia,serif;color:#103e48">
<div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #dce4e1;border-radius:12px;padding:32px">
<p style="letter-spacing:.2em;font-size:12px;color:#084b55;margin:0 0 16px">HAVEN HOTEL &amp; RESIDENCES</p>
<h1 style="font-size:20px;margin:0 0 12px">Email delivery is working</h1>
<p style="font-size:14px;margin:0">This is a connectivity test requested by a HAVEN administrator. It contains no verification code and authorizes nothing.</p>
<p style="font-size:12px;color:#8a8a8a;margin:32px 0 0">Sent by HAVEN account security.</p>
</div></body></html>`;
  const text = ["HAVEN HOTEL & RESIDENCES", "", "Email delivery is working", "", "This is a connectivity test requested by a HAVEN administrator. It contains no verification code and authorizes nothing."].join("\n");
  return { subject, html, text };
}

export function buildPasswordResetOtpEmail(input: { code: string; ttlMinutes: number }): OtpEmailMessage {
  const minutes = Math.max(1, Math.round(input.ttlMinutes));
  const subject = `Your HAVEN password-reset code: ${input.code}`;
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#f8f6f1;font-family:Georgia,serif;color:#103e48">
<div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #dce4e1;border-radius:12px;padding:32px">
<p style="letter-spacing:.2em;font-size:12px;color:#084b55;margin:0 0 16px">HAVEN HOTEL &amp; RESIDENCES</p>
<h1 style="font-size:20px;margin:0 0 12px">Your password-reset code</h1>
<p style="font-size:14px;margin:0 0 16px">Use this code to verify your password-reset request. It expires in ${minutes} minute${minutes === 1 ? "" : "s"} and can be used once.</p>
<p style="font-size:32px;letter-spacing:.35em;font-weight:bold;color:#084b55;margin:0 0 16px">${input.code}</p>
<p style="font-size:13px;margin:0">If you did not request a password reset, ignore this message — nothing changes without this code.</p>
<p style="font-size:12px;color:#8a8a8a;margin:32px 0 0">Sent by HAVEN account security. Never share this code with anyone.</p>
</div></body></html>`;
  const text = [
    "HAVEN HOTEL & RESIDENCES",
    "",
    "Your password-reset code",
    "",
    `Use this code to verify your password-reset request: ${input.code}`,
    `It expires in ${minutes} minute${minutes === 1 ? "" : "s"} and can be used once.`,
    "",
    "If you did not request a password reset, ignore this message.",
    "Never share this code with anyone.",
  ].join("\n");
  return { subject, html, text };
}

export function buildPasswordChangedEmail(): OtpEmailMessage {
  const subject = "Your HAVEN password was changed";
  const text = "Your HAVEN account password was changed. If you did not make this change, contact the hotel Front Desk immediately.";
  return { subject, text, html: `<p>${text}</p>` };
}

export function buildPrivilegedResetEmail(email: string, role: string, changedAt: Date): OtpEmailMessage {
  const time = changedAt.toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" });
  const subject = "HAVEN security alert: password reset";
  const text = `The password for ${email} (${role}) was reset on ${time} (Manila time). If this was not expected, suspend the account in Admin > Users.`;
  const html = `<p>${text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")}</p>`;
  return { subject, text, html };
}

export function buildRecoveryLinkEmail(input: { link: string }): OtpEmailMessage {
  const subject = "Your HAVEN password-reset link";
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#f8f6f1;font-family:Georgia,serif;color:#103e48">
<div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #dce4e1;border-radius:12px;padding:32px">
<p style="letter-spacing:.2em;font-size:12px;color:#084b55;margin:0 0 16px">HAVEN HOTEL &amp; RESIDENCES</p>
<h1 style="font-size:20px;margin:0 0 12px">Reset your password</h1>
<p style="font-size:14px;margin:0 0 16px">Your identity code was verified. This one-time link expires after one hour and cannot be reused.</p>
<p style="font-size:14px;margin:0 0 16px"><a href="${input.link}">Choose a new password</a></p>
<p style="font-size:13px;margin:0">If you did not request this, ignore this message.</p>
<p style="font-size:12px;color:#8a8a8a;margin:32px 0 0">Sent by HAVEN account security.</p>
</div></body></html>`;
  const text = [
    "HAVEN HOTEL & RESIDENCES",
    "",
    "Reset your password",
    "",
    "Your identity code was verified. Open this one-time link (expires in one hour) to choose a new password:",
    input.link,
    "",
    "If you did not request this, ignore this message.",
  ].join("\n");
  return { subject, html, text };
}

export function buildGuestLoginOtpEmail(input: { code: string; ttlMinutes: number }): OtpEmailMessage {
  const minutes = Math.max(1, Math.round(input.ttlMinutes));
  const validity = `It expires in ${minutes} minute${minutes === 1 ? "" : "s"} and can be used once.`;
  const subject = `Your HAVEN sign-in code: ${input.code}`;
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#f8f6f1;font-family:Georgia,serif;color:#103e48">
<div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #dce4e1;border-radius:12px;padding:32px">
<p style="letter-spacing:.2em;font-size:12px;color:#084b55;margin:0 0 16px">HAVEN HOTEL &amp; RESIDENCES</p>
<h1 style="font-size:20px;margin:0 0 12px">Your sign-in code</h1>
<p style="font-size:14px;margin:0 0 16px">Enter this code on the sign-in page to open your guest account. ${validity}</p>
<p style="font-size:32px;letter-spacing:.35em;font-weight:bold;color:#084b55;margin:0 0 16px">${input.code}</p>
<p style="font-size:13px;margin:0">If you did not ask for this code, ignore this message. Nobody can sign in without it.</p>
<p style="font-size:12px;color:#8a8a8a;margin:32px 0 0">Sent by HAVEN account security. Never share this code with anyone.</p>
</div></body></html>`;
  const text = ["HAVEN HOTEL & RESIDENCES", "", "Your sign-in code", "", `Enter this code on the sign-in page to open your guest account: ${input.code}`, validity, "",
    "If you did not ask for this code, ignore this message. Nobody can sign in without it.", "Never share this code with anyone."].join("\n");
  return { subject, html, text };
}

/** Sent when a booking code claims an account whose email nobody had confirmed before. */
export function buildPasswordRemovedEmail(): OtpEmailMessage {
  const subject = "Your HAVEN password was removed";
  const lines = [
    "You confirmed this email while booking. An account already used this address, but its email had never been confirmed.",
    "To keep the account yours, we removed its old password and signed out other devices. You can sign in with a code sent to this email, and create a new password from your profile.",
  ];
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#f8f6f1;font-family:Georgia,serif;color:#103e48">
<div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #dce4e1;border-radius:12px;padding:32px">
<p style="letter-spacing:.2em;font-size:12px;color:#084b55;margin:0 0 16px">HAVEN HOTEL &amp; RESIDENCES</p>
<h1 style="font-size:20px;margin:0 0 12px">Your old password was removed</h1>
${lines.map(line => `<p style="font-size:14px;margin:0 0 16px">${line}</p>`).join("\n")}
<p style="font-size:12px;color:#8a8a8a;margin:32px 0 0">Sent by HAVEN account security.</p>
</div></body></html>`;
  return { subject, html, text: ["HAVEN HOTEL & RESIDENCES", "", ...lines].join("\n") };
}

export function buildBookingOtpEmail(input: { code: string; ttlMinutes: number }): OtpEmailMessage {
  const minutes = Math.max(1, Math.round(input.ttlMinutes));
  const validity = `It expires in ${minutes} minute${minutes === 1 ? "" : "s"} and can be used once.`;
  const subject = `Your HAVEN booking code: ${input.code}`;
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#f8f6f1;font-family:Georgia,serif;color:#103e48">
<div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #dce4e1;border-radius:12px;padding:32px">
<p style="letter-spacing:.2em;font-size:12px;color:#084b55;margin:0 0 16px">HAVEN HOTEL &amp; RESIDENCES</p>
<h1 style="font-size:20px;margin:0 0 12px">Confirm your email</h1>
<p style="font-size:14px;margin:0 0 16px">Enter this code on the booking page to hold your room. ${validity}</p>
<p style="font-size:32px;letter-spacing:.35em;font-weight:bold;color:#084b55;margin:0 0 16px">${input.code}</p>
<p style="font-size:13px;margin:0">If you are not booking a room at HAVEN, ignore this message. Nothing is booked without this code.</p>
<p style="font-size:12px;color:#8a8a8a;margin:32px 0 0">Sent by HAVEN reservations. Never share this code with anyone.</p>
</div></body></html>`;
  const text = [
    "HAVEN HOTEL & RESIDENCES",
    "",
    "Confirm your email",
    "",
    `Enter this code on the booking page to hold your room: ${input.code}`,
    validity,
    "",
    "If you are not booking a room at HAVEN, ignore this message. Nothing is booked without this code.",
    "Never share this code with anyone.",
  ].join("\n");
  return { subject, html, text };
}

export function buildOtpEmail(input: { code: string; ttlMinutes: number }): OtpEmailMessage {
  const minutes = Math.max(1, Math.round(input.ttlMinutes));
  const subject = `Your HAVEN verification code: ${input.code}`;
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#f8f6f1;font-family:Georgia,serif;color:#103e48">
<div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #dce4e1;border-radius:12px;padding:32px">
<p style="letter-spacing:.2em;font-size:12px;color:#084b55;margin:0 0 16px">HAVEN HOTEL &amp; RESIDENCES</p>
<h1 style="font-size:20px;margin:0 0 12px">Your verification code</h1>
<p style="font-size:14px;margin:0 0 16px">Use this code to finish signing in to HAVEN. It expires in ${minutes} minute${minutes === 1 ? "" : "s"} and can be used once.</p>
<p style="font-size:32px;letter-spacing:.35em;font-weight:bold;color:#084b55;margin:0 0 16px">${input.code}</p>
<p style="font-size:13px;margin:0">If you did not request this login, ignore this message — your password alone cannot complete a sign-in while verification is required.</p>
<p style="font-size:12px;color:#8a8a8a;margin:32px 0 0">Sent by HAVEN account security. Never share this code with anyone.</p>
</div></body></html>`;
  const text = [
    "HAVEN HOTEL & RESIDENCES",
    "",
    "Your verification code",
    "",
    `Use this code to finish signing in to HAVEN: ${input.code}`,
    `It expires in ${minutes} minute${minutes === 1 ? "" : "s"} and can be used once.`,
    "",
    "If you did not request this login, ignore this message.",
    "Never share this code with anyone.",
  ].join("\n");
  return { subject, html, text };
}
