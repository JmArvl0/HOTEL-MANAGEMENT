/** Sends a browser error-boundary error to /api/monitoring/client-error (best effort). */
export function reportClientError(error: Error & { digest?: string }) {
  try {
    const body = JSON.stringify({
      message: String(error?.message ?? "Unknown error").slice(0, 2000),
      name: error?.name?.slice(0, 100),
      digest: error?.digest?.slice(0, 100),
      path: typeof window === "undefined" ? undefined : window.location.pathname.slice(0, 500),
    });
    void fetch("/api/monitoring/client-error", { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true }).catch(() => {});
  } catch {
    // never throw from an error boundary
  }
}
