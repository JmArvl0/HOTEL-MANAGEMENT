/**
 * Error monitoring (Task 35). Every server request error and every browser error
 * boundary ends here. Each event is written to the server log as one JSON line
 * tagged [haven-error] (visible in the hosting provider's log viewer) and, when
 * ERROR_WEBHOOK_URL is set, posted to that webhook (Slack, Discord, or any
 * endpoint that accepts JSON). No guest data leaves: messages are trimmed and
 * emails, phone numbers, tokens and long digit runs are masked before sending.
 */
export type ErrorSource = "server" | "browser";
export type ErrorEvent = {
  source: ErrorSource;
  message: string;
  name?: string;
  digest?: string;
  path?: string;
  method?: string;
  route?: string;
  kind?: string;
};

const MAX = 300;
const REPEAT_WINDOW_MS = 60_000;
const recent = new Map<string, number>();

export function redact(text: string) {
  return text
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email]")
    .replace(/\b(?:eyJ[\w-]+\.[\w-]+\.[\w-]+|[A-Za-z0-9_-]{32,})\b/g, "[token]")
    .replace(/\+?\d[\d\s-]{8,}\d/g, "[number]")
    .slice(0, MAX);
}

/** Paths keep their shape but lose ids and query strings: /booking/review/[id]. */
export function safePath(path: string | undefined) {
  if (!path) return undefined;
  const bare = path.split(/[?#]/)[0];
  return bare.split("/").map(part => /^[0-9a-f-]{16,}$/i.test(part) || /\d{4,}/.test(part) ? "[id]" : part).join("/").slice(0, 160);
}

export function buildErrorRecord(event: ErrorEvent, now = new Date()) {
  return {
    at: now.toISOString(),
    source: event.source,
    name: event.name?.slice(0, 60),
    message: redact(event.message || "Unknown error"),
    digest: event.digest?.slice(0, 40),
    path: safePath(event.path),
    method: event.method?.slice(0, 10),
    route: event.route?.slice(0, 120),
    kind: event.kind?.slice(0, 40),
    release: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? process.env.NEXT_PUBLIC_RELEASE ?? undefined,
  };
}

/** True the first time a fingerprint is seen within a minute; repeats are dropped. */
export function firstInWindow(fingerprint: string, now = Date.now()) {
  const last = recent.get(fingerprint);
  if (last !== undefined && now - last < REPEAT_WINDOW_MS) return false;
  recent.set(fingerprint, now);
  if (recent.size > 500) for (const [key, at] of recent) if (now - at >= REPEAT_WINDOW_MS) recent.delete(key);
  return true;
}

export async function reportError(event: ErrorEvent) {
  const record = buildErrorRecord(event);
  if (!firstInWindow(`${record.source}|${record.path}|${record.message}`)) return;
  console.error("[haven-error]", JSON.stringify(record));
  const url = process.env.ERROR_WEBHOOK_URL;
  if (!url) return;
  try {
    const where = [record.method, record.path].filter(Boolean).join(" ");
    const text = `Haven ${record.source} error${where ? ` on ${where}` : ""}: ${record.message}${record.digest ? ` (digest ${record.digest})` : ""}`;
    await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      // `text` for Slack, `content` for Discord, the full record for anything else.
      body: JSON.stringify({ text, content: text, record }),
      signal: AbortSignal.timeout(3000),
    });
  } catch {
    // Monitoring must never break the request it is reporting on.
  }
}
