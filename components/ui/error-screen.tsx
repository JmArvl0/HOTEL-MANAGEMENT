"use client";

import { useEffect } from "react";
import { reportClientError } from "@/lib/report-client-error";

/** The last-resort error page for guests and staff. Every color is set here, because it can
 * show without the app's styles and must stay readable in either theme. */
export function ErrorScreen({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error("Haven page error:", error);
    reportClientError(error);
  }, [error]);
  return <div role="alert" style={{
    display: "grid", placeItems: "center", minHeight: "100dvh", padding: 24, boxSizing: "border-box", textAlign: "center",
    background: "#0f141b", color: "#e8edf4", fontFamily: "var(--font-sans), system-ui, -apple-system, Segoe UI, sans-serif",
  }}>
    <div style={{ maxWidth: 480, width: "100%" }}>
      <h1 style={{ fontSize: "clamp(28px, 5vw, 40px)", fontWeight: 700, margin: "0 0 12px", letterSpacing: "-0.025em", color: "#e8edf4" }}>Something went wrong</h1>
      <p style={{ fontSize: 14, color: "#93a0b4", lineHeight: 1.6, margin: "0 0 24px" }}>This page stopped working. Try again, or reload the page if it keeps happening.</p>
      <button type="button" onClick={retry} style={{
        minHeight: 44, padding: "12px 24px", fontSize: 14, fontWeight: 600, borderRadius: 10,
        background: "#e8edf4", color: "#111827", border: "none", cursor: "pointer",
      }}>Try again</button>
    </div>
  </div>;
}
