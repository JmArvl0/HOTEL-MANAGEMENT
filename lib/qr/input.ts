export function roomTokenFromHash(hash: string) {
  return /^#room=([A-Za-z0-9_-]{43})$/.exec(hash)?.[1] ?? null;
}

/** A placard link is data, never a navigation target for the scanner. Older
 * placards and Express Passes contain the bare token. */
export function qrTokenFromInput(value: string): string {
  const input = value.trim();
  if (!/^https?:\/\//i.test(input)) return input;
  try {
    const url = new URL(input);
    if (url.pathname === "/scan" && !url.search) return roomTokenFromHash(url.hash) ?? input;
  } catch { /* Leave unknown input to the usual invalid-code handling. */ }
  return input;
}
