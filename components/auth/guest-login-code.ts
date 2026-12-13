import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
import type { EmailCode } from "@/components/booking/email-code-step";

const post = (path: string, body: object) =>
  fetchPublic(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** Ask for a guest sign-in code. The answer is the same whether or not the email has an account. */
export async function requestLoginCode(email: string): Promise<{ code: EmailCode; error?: undefined } | { error: string }> {
  const fallback = "We couldn't send the code. Check your email address and try again.";
  try {
    const response = await post("/api/auth/email-code", { email });
    const body = await readResponse(response);
    if (!response.ok || typeof body.challengeId !== "string") return { error: userMessage(body.error, fallback) };
    return { code: { email: email.trim().toLowerCase(), challengeId: body.challengeId, expiresAt: body.expiresAt, resendAvailableAt: body.resendAvailableAt } };
  } catch { return { error: fallback }; }
}

/** Resolves to nothing once the guest is signed in. `spent` means only a new code can work. */
export async function confirmLoginCode(challengeId: string, code: string): Promise<{ error: string; spent: boolean } | undefined> {
  const fallback = "We couldn't check the code. Try again.";
  try {
    const response = await post("/api/auth/email-code/verify", { challengeId, code });
    const body = await readResponse(response);
    if (!response.ok) return { error: userMessage(body.error, fallback), spent: body.code === "CODE_SPENT" };
  } catch { return { error: fallback, spent: false }; }
}

/** A used-up code can't be entered again, so let the guest ask for a new one right away. */
export const spentCode = (code: EmailCode): EmailCode => ({ ...code, expiresAt: new Date(0).toISOString(), resendAvailableAt: new Date(0).toISOString() });
