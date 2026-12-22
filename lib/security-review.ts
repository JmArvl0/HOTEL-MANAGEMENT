const HISTORY_FIELDS: [string, string, string][] = [
  ["persistentSessionEnabled", "persistent_session_enabled", "Persistent login"],
  ["cookieEnabled", "cookie_enabled", "Cookie policy"],
  ["idleTimeoutMinutes", "idle_timeout_minutes", "Inactivity timeout"],
  ["absoluteSessionMinutes", "absolute_session_minutes", "Maximum session lifetime"],
  ["loginOtpEnabled", "login_otp_enabled", "Login OTP"],
  ["otpTtlSeconds", "otp_ttl_seconds", "OTP validity"],
  ["otpResendCooldownSeconds", "otp_resend_cooldown_seconds", "Resend cooldown"],
  ["otpMaxAttempts", "otp_max_attempts", "Maximum attempts"],
];

export function historyValue(key: string, value: unknown) {
  if (value == null) return "—";
  if (typeof value === "boolean") return value ? "On" : "Off";
  if (key === "otpTtlSeconds") return Number(value) / 60 + " min";
  if (key === "otpResendCooldownSeconds") return value + " sec";
  if (key === "idleTimeoutMinutes" || key === "absoluteSessionMinutes") {
    const minutes = Number(value);
    return minutes % 60 === 0 ? minutes / 60 + " h" : minutes + " min";
  }
  return String(value);
}

export type Change = { label: string; from: string; to: string };
export type Revision = { updatedAt: string; updatedBy: string; version?: number; reason?: string; changes: Change[] };
export function policyChanges(before: Record<string, unknown>, after: Record<string, unknown>): Change[] {
  return HISTORY_FIELDS
    .filter(([key, old]) => Object.hasOwn(after, key) && before[old] !== after[key])
    .map(([key, old, label]) => ({ label, from: historyValue(key, before[old]), to: historyValue(key, after[key]) }));
}
