/** Server-only guest email. The durable delivery claim guards automatic sends. */
import { createHash } from "node:crypto";
import { z } from "zod";
import { smtpConfigured, smtpSender, smtpTransporter } from "@/lib/otp-transport";

export type EmailFailureReason = "unconfigured" | "failed";
export type EmailResult = { ok: true; providerId: string } | { ok: false; reason: EmailFailureReason; message: string };

export const emailConfigured = smtpConfigured;

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  idempotencyKey?: string;
  /** Base64-encoded files such as the guest's PDF receipt. */
  attachments?: { filename: string; content: string }[];
}

const mailbox = z.string().trim().email();

export async function sendEmail(message: EmailMessage): Promise<EmailResult> {
  try {
    const transport = smtpTransporter();
    if (!transport) return { ok: false, reason: "unconfigured", message: "SMTP is not configured on the server." };
    // Nodemailer accepts recipient lists. Only a single guest mailbox is allowed.
    const recipient = mailbox.safeParse(message.to);
    if (!recipient.success) return { ok: false, reason: "failed", message: "Add an email address before sending this email." };
    const from = smtpSender();
    const domain = from.match(/@([a-z0-9.-]+)>?$/i)?.[1];
    const messageId = message.idempotencyKey && domain
      ? `<${createHash("sha256").update(message.idempotencyKey).digest("hex")}@${domain}>`
      : undefined;
    const info = await transport.sendMail({
      from, to: recipient.data, subject: message.subject, html: message.html, messageId,
      attachments: message.attachments?.map(file => ({
        filename: file.filename, content: Buffer.from(file.content, "base64"),
      })),
      disableFileAccess: true, disableUrlAccess: true,
    });
    if (!info.messageId || !info.accepted?.includes(recipient.data)) {
      return { ok: false, reason: "failed", message: "The email provider did not return a delivery receipt." };
    }
    return { ok: true, providerId: info.messageId };
  } catch {
    return { ok: false, reason: "failed", message: "Email delivery request failed." };
  }
}

export interface GuestEmailOptions {
  /** Absolute https image (for example a room photo). Local paths cannot load in email clients. */
  heroImage?: string;
  heroAlt?: string;
  /** Short inbox preview text, hidden in the body. */
  preheader?: string;
}

const isHttpsUrl = (value: string | undefined): value is string => Boolean(value && /^https:\/\//.test(value));

/**
 * The branded envelope every guest email shares. Table-based, inline-styled,
 * and light-only so it reads the same in Gmail, Outlook and Apple Mail.
 * `heading` and `bodyHtml` are trusted HTML fragments; callers escape values.
 */
export function guestEmailHtml(heading: string, bodyHtml: string, options: GuestEmailOptions = {}): string {
  const hero = isHttpsUrl(options.heroImage)
    ? `<tr><td style="padding:0"><img src="${escapeEmailText(options.heroImage)}" width="600" alt="${escapeEmailText(options.heroAlt ?? "")}" style="display:block;width:100%;max-width:600px;height:auto;border:0;outline:none;text-decoration:none"></td></tr>`
    : "";
  const preheader = options.preheader
    ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${escapeEmailText(options.preheader)}</div>`
    : "";
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f4efe8;-webkit-font-smoothing:antialiased">
${preheader}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4efe8;padding:32px 12px">
<tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:20px;overflow:hidden;font-family:'Helvetica Neue',Arial,sans-serif;color:#2b1d14">
<tr><td style="background:#2b1d14;padding:22px 32px;text-align:left">
  <span style="font-family:Georgia,'Times New Roman',serif;font-size:15px;letter-spacing:.32em;color:#f4efe8">HAVEN</span>
  <span style="font-size:10px;letter-spacing:.3em;color:#b89362;margin-left:10px">HOTEL &amp; RESIDENCES</span>
</td></tr>
${hero}
<tr><td style="padding:36px 36px 8px">
  <h1 style="font-family:Georgia,'Times New Roman',serif;font-weight:400;font-size:28px;line-height:1.25;margin:0 0 18px;color:#2b1d14">${heading}</h1>
  ${bodyHtml}
</td></tr>
<tr><td style="padding:28px 36px 36px">
  <div style="border-top:1px solid #eadfd2;padding-top:20px;font-size:12px;line-height:1.6;color:#8a7360">
    Sent by the HAVEN Hotel &amp; Residences guest portal. Sign in to view your reservation details.
  </div>
</td></tr>
</table>
</td></tr></table>
</body></html>`;
}

export function escapeEmailText(value: unknown) {
  return String(value ?? "").replace(/[&<>"']/g, character =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!);
}
