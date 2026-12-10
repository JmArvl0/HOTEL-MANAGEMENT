/**
 * Server-side transactional email via Resend's HTTP API — plain fetch, no SDK.
 * Server-only: RESEND_API_KEY is read only here, never a NEXT_PUBLIC_ variable.
 *
 * Same contract as lib/ai/gemini-client: every call returns a discriminated
 * result and NEVER throws, so an email outage can only skip a notification —
 * reservations, payments and housekeeping keep working. A missing key is not
 * an error: the system is designed to run without any email provider.
 */

export type EmailFailureReason = "unconfigured" | "failed";
export type EmailResult = { ok: true; providerId?: string } | { ok: false; reason: EmailFailureReason; message: string };

const blank = (value: string | undefined) => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

export const emailConfigured = () => Boolean(blank(process.env.RESEND_API_KEY));
const fromAddress = () => blank(process.env.RESEND_FROM) ?? "Haven Hotel <onboarding@resend.dev>";

const RESEND_ENDPOINT = "https://api.resend.com/emails";
const TIMEOUT_MS = 10_000;

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  idempotencyKey?: string;
  /** Base64 file payloads (Resend's own shape). Optional — most mail has none. */
  attachments?: { filename: string; content: string }[];
}

export async function sendEmail(message: EmailMessage): Promise<EmailResult> {
  const key = blank(process.env.RESEND_API_KEY);
  if (!key) return { ok: false, reason: "unconfigured", message: "RESEND_API_KEY is not configured on the server." };
  if (!blank(message.to)) return { ok: false, reason: "failed", message: "Add an email address before sending this email." };
  try {
    const response = await fetch(RESEND_ENDPOINT, {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json",
        ...(message.idempotencyKey ? { "idempotency-key": message.idempotencyKey } : {}) },
      body: JSON.stringify({
        from: fromAddress(),
        to: message.to,
        subject: message.subject,
        html: message.html,
        ...(message.attachments?.length ? { attachments: message.attachments } : {})
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    // The response body is never forwarded anywhere; only the status decides.
    if (!response.ok) return { ok: false, reason: "failed", message: `Resend responded ${response.status}.` };
    const body = await response.json().catch(() => null) as { id?: unknown } | null;
    return typeof body?.id === "string" ? { ok: true, providerId: body.id } : { ok: false, reason: "failed", message: "The email provider did not return a delivery receipt." };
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
