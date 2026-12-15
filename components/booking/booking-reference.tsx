"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";

export function BookingReference({ value }: { value: string }) {
  const [result, setResult] = useState<"idle" | "copied" | "manual">("idle");

  useEffect(() => {
    if (result !== "copied") return;
    const timeout = window.setTimeout(() => setResult("idle"), 2500);
    return () => window.clearTimeout(timeout);
  }, [result]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setResult("copied");
    } catch {
      setResult("manual");
    }
  }

  return (
    <div className="booking-reference">
      <span>Booking reference</span>
      <strong>{value}</strong>
      <button type="button" onClick={copy} aria-label="Copy booking reference" data-copied={result === "copied" || undefined}>
        {result === "copied" ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
        <span aria-live="polite">{result === "copied" ? "Copied" : "Copy"}</span>
      </button>
      {result === "manual" && <small role="status">Select the reference to copy it manually.</small>}
    </div>
  );
}
