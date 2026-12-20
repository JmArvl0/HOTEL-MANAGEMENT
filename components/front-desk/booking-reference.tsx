"use client";

import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";

export function BookingReference({ code }: { code: string }) {
  const [feedback, setFeedback] = useState("");
  useEffect(() => {
    if (!feedback) return;
    const timeout = window.setTimeout(() => setFeedback(""), 2200);
    return () => clearTimeout(timeout);
  }, [feedback]);
  async function copy() {
    try { await navigator.clipboard.writeText(code); setFeedback("Copied"); }
    catch { setFeedback("Select the reference to copy"); }
  }
  return <div className="booking-reference">
    <span>{code}</span>
    <button type="button" aria-label={`Copy reference ${code}`} onClick={copy} title="Copy reference">
      {feedback === "Copied" ? <Check size={14} /> : <Copy size={13} />}
    </button>
    <span role="status">{feedback}</span>
  </div>;
}
